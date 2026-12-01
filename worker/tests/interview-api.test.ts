import { describe, expect, it } from 'vitest';
import { handleRequest } from '../src/index';
import { interviewQuestionRepository } from '../src/interviews/questionRepository';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { InMemoryScenarioSessionStore } from '../src/store';

function request(path: string, method = 'GET', payload?: unknown, cookie?: string): Request {
  return new Request(`http://local.test${path}`, {
    method,
    headers: {
      ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

async function json(response: Response): Promise<any> { return response.json(); }

async function createAcceptedInterview(store: InMemoryInterviewStore, trackId = 'dotnet-developer', companyId = 'nexa-technologies') {
  const scenarioStore = new InMemoryScenarioSessionStore();
  const createdResponse = await handleRequest(
    request('/api/dev/interview-invitations', 'POST', { trackId, configurationId: 'entry-level', companyId }),
    scenarioStore,
    { enableDevelopmentInterviews: true },
    store,
  );
  const created = await json(createdResponse);
  const cookie = createdResponse.headers.get('Set-Cookie')!.split(';')[0]!;
  const acceptedResponse = await handleRequest(
    request(`/api/interview-invitations/${created.data.id}/accept`, 'POST', {}, cookie),
    scenarioStore,
    {},
    store,
  );
  expect(acceptedResponse.status).toBe(200);
  return { scenarioStore, cookie, invitation: created.data };
}

describe('interview HTTP API security and persistence', () => {
  it('enforces Interview Lab server-side and returns safe catalog metadata', async () => {
    const scenarioStore = new InMemoryScenarioSessionStore();
    const store = new InMemoryInterviewStore();
    const catalog = await handleRequest(request('/api/interview-catalog'), scenarioStore, {}, store);
    const catalogPayload = await json(catalog);
    expect(catalogPayload.data.tracks.map((track: any) => track.id)).toEqual(['dotnet-developer', 'it-support']);
    expect(catalogPayload.data.companies.map((company: any) => company.visualTheme)).toEqual(['corporate', 'startup', 'it-services']);
    expect(JSON.stringify(catalogPayload)).not.toContain('bankId');

    const disabled = await handleRequest(
      request('/api/dev/interview-invitations', 'POST', { trackId: 'dotnet-developer', configurationId: 'entry-level' }),
      scenarioStore,
      {},
      store,
    );
    expect(disabled.status).toBe(404);
  });

  it('preserves trusted external company metadata from invitation through attempt history', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store, 'it-support', 'northstar-it-services');
    expect(invitation).toMatchObject({
      company: { id: 'northstar-it-services', name: 'Northstar IT Services', visualTheme: 'it-services' },
      interviewMode: 'onsite',
      location: 'Northstar IT Services — Interview Room',
    });
    const started = await json(await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    ));
    expect(started.data.invitation.company.id).toBe('northstar-it-services');
    const history = await json(await handleRequest(request('/api/interview-attempts', 'GET', undefined, cookie), scenarioStore, {}, store));
    expect(history.data[0]).toMatchObject({ companyId: 'northstar-it-services', companyTheme: 'it-services' });
  });

  it('creates, accepts, starts, and resumes the same persisted question order', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    const startedResponse = await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    );
    const started = await json(startedResponse);
    expect(startedResponse.status).toBe(201);
    expect(started.data.currentQuestion.position).toBe(1);
    const resumed = await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    );
    const resumedPayload = await json(resumed);
    expect(resumedPayload.data.attempt.id).toBe(started.data.attempt.id);
    expect(resumedPayload.data.currentQuestion).toEqual(started.data.currentQuestion);
  });

  it('keeps .NET and IT Support attempts isolated to their configured banks', async () => {
    for (const [trackId, bankPrefix] of [['dotnet-developer', 'dotnet@2.0:'], ['it-support', 'it-support@1.0:']] as const) {
      const store = new InMemoryInterviewStore();
      const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store, trackId);
      const started = await handleRequest(
        request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
      );
      const payload = await json(started);
      expect(payload.data.currentQuestion.key.startsWith(bankPrefix)).toBe(true);
    }
  });

  it('does not leak answers before completion and ignores forged scoring fields', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    const startedResponse = await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    );
    const started = await json(startedResponse);
    const serialized = JSON.stringify(started);
    for (const hidden of ['correctChoiceId', 'correctAnswer', 'explanation', 'percentage', 'evaluation']) expect(serialized).not.toContain(hidden);
    const current = interviewQuestionRepository.getQuestion(started.data.currentQuestion.key)!;
    const answered = await handleRequest(request(
      `/api/interview-attempts/${started.data.attempt.id}/answers`,
      'POST',
      {
        questionKey: current.key,
        choiceId: current.correctAnswer,
        expectedVersion: started.data.attempt.version,
        requestId: 'secure-answer-1',
        score: 999,
        correct: false,
      },
      cookie,
    ), scenarioStore, {}, store);
    const answerPayload = await json(answered);
    expect(answerPayload.data).not.toHaveProperty('score');
    expect(answerPayload.data).not.toHaveProperty('correct');
    expect(answerPayload.data.attempt).not.toHaveProperty('score');
    expect(JSON.stringify(answerPayload)).not.toContain('correctAnswer');
    expect(answerPayload.data.attempt.answered).toBe(1);
  });

  it('rejects forged question and choice references with friendly errors', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    const started = await json(await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    ));
    const forgedQuestion = await handleRequest(request(
      `/api/interview-attempts/${started.data.attempt.id}/answers`, 'POST',
      { questionKey: 'dotnet@2.0:Forged:1', choiceId: 'A', expectedVersion: 1, requestId: 'forged-question' }, cookie,
    ), scenarioStore, {}, store);
    expect(forgedQuestion.status).toBe(422);
    const forgedChoice = await handleRequest(request(
      `/api/interview-attempts/${started.data.attempt.id}/answers`, 'POST',
      { questionKey: started.data.currentQuestion.key, choiceId: 'Z', expectedVersion: 1, requestId: 'forged-choice' }, cookie,
    ), scenarioStore, {}, store);
    expect(forgedChoice.status).toBe(422);
  });

  it('makes duplicate answers idempotent and rejects stale different submissions', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    const started = await json(await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    ));
    const question = interviewQuestionRepository.getQuestion(started.data.currentQuestion.key)!;
    const payload = { questionKey: question.key, choiceId: question.correctAnswer, expectedVersion: 1, requestId: 'same-answer' };
    const first = await json(await handleRequest(request(`/api/interview-attempts/${started.data.attempt.id}/answers`, 'POST', payload, cookie), scenarioStore, {}, store));
    const repeated = await json(await handleRequest(request(`/api/interview-attempts/${started.data.attempt.id}/answers`, 'POST', payload, cookie), scenarioStore, {}, store));
    expect(repeated.data.attempt.version).toBe(first.data.attempt.version);
    expect(repeated.data.attempt.answered).toBe(1);
    const stale = await handleRequest(request(
      `/api/interview-attempts/${started.data.attempt.id}/answers`, 'POST',
      { questionKey: first.data.currentQuestion.key, choiceId: 'A', expectedVersion: 1, requestId: 'different-answer' }, cookie,
    ), scenarioStore, {}, store);
    expect(stale.status).toBe(409);
    expect(await json(stale)).toMatchObject({ error: { code: 'STALE_INTERVIEW' } });
  });

  it('isolates attempts by HttpOnly cookie identity', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    const started = await json(await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    ));
    const other = await handleRequest(
      request(`/api/interview-attempts/${started.data.attempt.id}`, 'GET', undefined, 'techlife_dev_session=other-interview-owner-0001'),
      scenarioStore, {}, store,
    );
    expect(other.status).toBe(404);
  });

  it('completes ten answers, persists an Excellent result, and reveals authorized review', async () => {
    const store = new InMemoryInterviewStore();
    const { scenarioStore, cookie, invitation } = await createAcceptedInterview(store);
    let view = (await json(await handleRequest(
      request('/api/interview-attempts', 'POST', { invitationId: invitation.id }, cookie), scenarioStore, {}, store,
    ))).data;
    for (let index = 0; index < 10; index += 1) {
      const trusted = interviewQuestionRepository.getQuestion(view.currentQuestion.key)!;
      view = (await json(await handleRequest(request(
        `/api/interview-attempts/${view.attempt.id}/answers`, 'POST',
        { questionKey: trusted.key, choiceId: trusted.correctAnswer, expectedVersion: view.attempt.version, requestId: `complete-${index}` }, cookie,
      ), scenarioStore, {}, store))).data;
    }
    expect(view.attempt.status).toBe('completed');
    expect(view.result).toMatchObject({ correctAnswers: 10, percentage: 100, evaluation: { id: 'excellent' } });
    expect(view.result.review).toHaveLength(10);
    expect(view.result.categoryPerformance).toHaveLength(10);
    const history = await json(await handleRequest(request('/api/interview-attempts', 'GET', undefined, cookie), scenarioStore, {}, store));
    expect(history.data).toHaveLength(1);
    expect(history.data[0].result.percentage).toBe(100);
  });
});
