import { describe, expect, it } from 'vitest';
import { InMemoryCareerStore } from '../src/careers/store';
import { handleRequest } from '../src/index';
import { interviewQuestionRepository } from '../src/interviews/questionRepository';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { InMemoryScenarioSessionStore } from '../src/store';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';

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

function fixture() {
  const scenarios = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const assignments = new InMemoryCareerAssignmentStore();
  const call = (input: Request, config: Parameters<typeof handleRequest>[2] = {}) =>
    handleRequest(input, scenarios, config, interviews, careers, undefined, assignments);
  return { scenarios, interviews, careers, assignments, call };
}

async function apply(call: ReturnType<typeof fixture>['call'], vacancyId: string, cookie?: string) {
  const response = await call(request('/api/job-applications', 'POST', { vacancyId }, cookie));
  const payload = await json(response);
  const resolvedCookie = cookie ?? response.headers.get('Set-Cookie')!.split(';')[0]!;
  return { response, application: payload.data, cookie: resolvedCookie };
}

async function completeInterview(
  call: ReturnType<typeof fixture>['call'],
  application: any,
  cookie: string,
  correctAnswers: number,
) {
  await call(request(`/api/interview-invitations/${application.invitation.id}/accept`, 'POST', {}, cookie));
  let view = (await json(await call(request('/api/interview-attempts', 'POST', {
    invitationId: application.invitation.id,
  }, cookie)))).data;
  for (let index = 0; index < 10; index += 1) {
    const trusted = interviewQuestionRepository.getQuestion(view.currentQuestion.key)!;
    const choiceId = index < correctAnswers
      ? trusted.correctAnswer
      : trusted.choices.find((choice) => choice.id !== trusted.correctAnswer)!.id;
    view = (await json(await call(request(`/api/interview-attempts/${view.attempt.id}/answers`, 'POST', {
      questionKey: trusted.key, choiceId, expectedVersion: view.attempt.version, requestId: `answer-${application.id}-${index}`,
    }, cookie)))).data;
  }
  return view;
}

describe('Phase 5 career HTTP API', () => {
  it('lists six safe vacancies across both tracks and the existing three companies', async () => {
    const { call } = fixture();
    const response = await call(request('/api/jobs'));
    const payload = await json(response);
    expect(response.status).toBe(200);
    expect(payload.data).toHaveLength(6);
    expect(new Set(payload.data.map((item: any) => item.trackId))).toEqual(new Set(['dotnet-developer', 'it-support']));
    expect(new Set(payload.data.map((item: any) => item.company.id))).toEqual(new Set([
      'nexa-technologies', 'pixelforge-labs', 'northstar-it-services',
    ]));
    expect(JSON.stringify(payload)).not.toContain('bankId');
  });

  it('creates one owner-scoped application and application-linked invitation idempotently', async () => {
    const { call } = fixture();
    const first = await apply(call, 'nexa-junior-dotnet-001');
    const repeated = await apply(call, 'nexa-junior-dotnet-001', first.cookie);
    expect(first.response.status).toBe(201);
    expect(repeated.application.id).toBe(first.application.id);
    expect(first.application).toMatchObject({
      status: 'interview_invited', vacancyId: 'nexa-junior-dotnet-001',
      invitation: { applicationId: first.application.id, vacancyId: 'nexa-junior-dotnet-001', source: 'application' },
    });
    const list = await json(await call(request('/api/job-applications', 'GET', undefined, first.cookie)));
    expect(list.data).toHaveLength(1);
  });

  it('rejects invalid vacancies and isolates application ownership by cookie', async () => {
    const { call } = fixture();
    const missing = await call(request('/api/job-applications', 'POST', { vacancyId: 'missing-role' }));
    expect(missing.status).toBe(404);
    const created = await apply(call, 'nexa-junior-dotnet-001');
    const other = await call(request(`/api/job-applications/${created.application.id}`, 'GET', undefined,
      'techlife_dev_session=other-career-owner-0001'));
    expect(other.status).toBe(404);
  });

  it('withdraws an invited application idempotently and closes its invitation', async () => {
    const { call } = fixture();
    const created = await apply(call, 'northstar-junior-support-001');
    const first = await call(request(`/api/job-applications/${created.application.id}/withdraw`, 'POST', {}, created.cookie));
    const repeated = await call(request(`/api/job-applications/${created.application.id}/withdraw`, 'POST', {}, created.cookie));
    expect(first.status).toBe(200);
    expect((await json(first)).data.status).toBe('withdrawn');
    expect((await json(repeated)).data.status).toBe('withdrawn');
    const accept = await call(request(
      `/api/interview-invitations/${created.application.invitation.id}/accept`, 'POST', {}, created.cookie,
    ));
    expect(accept.status).toBe(410);
  });

  it('keeps multiple vacancies independent and selects the correct question bank', async () => {
    const { call } = fixture();
    const dotnet = await apply(call, 'nexa-junior-dotnet-001');
    const support = await apply(call, 'northstar-it-support-001', dotnet.cookie);
    expect(support.application.id).not.toBe(dotnet.application.id);
    await call(request(`/api/interview-invitations/${support.application.invitation.id}/accept`, 'POST', {}, support.cookie));
    const started = await json(await call(request('/api/interview-attempts', 'POST', {
      invitationId: support.application.invitation.id,
    }, support.cookie)));
    expect(started.data.currentQuestion.key.startsWith('it-support@1.0:')).toBe(true);
    const applications = await json(await call(request('/api/job-applications', 'GET', undefined, support.cookie)));
    expect(applications.data).toHaveLength(2);
    expect(applications.data.find((item: any) => item.id === dotnet.application.id).status).toBe('interview_invited');
  });

  it('links accept, start, resume, and completion transitions to only the originating application', async () => {
    const { call } = fixture();
    const created = await apply(call, 'nexa-junior-dotnet-001');
    await call(request(`/api/interview-invitations/${created.application.invitation.id}/accept`, 'POST', {}, created.cookie));
    let application = (await json(await call(request(`/api/job-applications/${created.application.id}`, 'GET', undefined, created.cookie)))).data;
    expect(application.status).toBe('interview_accepted');
    const firstStart = await json(await call(request('/api/interview-attempts', 'POST', {
      invitationId: created.application.invitation.id,
    }, created.cookie)));
    const resumed = await json(await call(request('/api/interview-attempts', 'POST', {
      invitationId: created.application.invitation.id,
    }, created.cookie)));
    expect(resumed.data.attempt.id).toBe(firstStart.data.attempt.id);
    application = (await json(await call(request(`/api/job-applications/${created.application.id}`, 'GET', undefined, created.cookie)))).data;
    expect(application).toMatchObject({ status: 'interview_in_progress', interviewAttemptId: firstStart.data.attempt.id });
    const completed = await completeInterview(call, created.application, created.cookie, 7);
    expect(completed.result.percentage).toBe(70);
    application = (await json(await call(request(`/api/job-applications/${created.application.id}`, 'GET', undefined, created.cookie)))).data;
    expect(application.status).toBe('interview_completed');
  });

  it('creates a deterministic offer at the 70 percent boundary without auto-employment', async () => {
    const { call } = fixture();
    const created = await apply(call, 'nexa-junior-dotnet-001');
    await completeInterview(call, created.application, created.cookie, 7);
    const decisionResponse = await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie));
    const decision = (await json(decisionResponse)).data;
    expect(decision).toMatchObject({ status: 'offer_issued', decision: { outcome: 'offer', interviewPercentage: 70, requiredPercentage: 70 }, offer: { status: 'offered' } });
    const profile = (await json(await call(request('/api/career-profile', 'GET', undefined, created.cookie)))).data;
    expect(profile.employmentStatus).toBe('unemployed');
    const repeated = (await json(await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie)))).data;
    expect(repeated.offer.id).toBe(decision.offer.id);
  });

  it('rejects a non-qualifying result without creating an offer or employment', async () => {
    const { call } = fixture();
    const created = await apply(call, 'northstar-it-support-001');
    await completeInterview(call, created.application, created.cookie, 6);
    const application = (await json(await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie)))).data;
    expect(application).toMatchObject({ status: 'rejected', decision: { outcome: 'rejected', interviewPercentage: 60, requiredPercentage: 70 } });
    expect(application.offer).toBeUndefined();
    const profile = (await json(await call(request('/api/career-profile', 'GET', undefined, created.cookie)))).data;
    expect(profile.currentEmployment).toBeUndefined();
  });

  it('enforces the selective 80 percent boundary reproducibly', async () => {
    for (const [correct, expected] of [[7, 'rejected'], [8, 'offer_issued']] as const) {
      const { call } = fixture();
      const created = await apply(call, 'nexa-graduate-software-001');
      await completeInterview(call, created.application, created.cookie, correct);
      const application = (await json(await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie)))).data;
      expect(application.status).toBe(expected);
      expect(application.decision.requiredPercentage).toBe(80);
    }
  });

  it('accepts an offer idempotently and persists the correct employment record', async () => {
    const { call } = fixture();
    const created = await apply(call, 'pixelforge-junior-backend-001');
    await completeInterview(call, created.application, created.cookie, 10);
    const application = (await json(await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie)))).data;
    const accepted = (await json(await call(request(`/api/job-offers/${application.offer.id}/accept`, 'POST', {}, created.cookie)))).data;
    const repeated = (await json(await call(request(`/api/job-offers/${application.offer.id}/accept`, 'POST', {}, created.cookie)))).data;
    expect(accepted.currentEmployment).toMatchObject({ companyId: 'pixelforge-labs', positionTitle: 'Junior Backend Developer', trackId: 'dotnet-developer', status: 'active' });
    expect(repeated.currentEmployment.id).toBe(accepted.currentEmployment.id);
    expect(repeated.employmentHistory).toHaveLength(1);
    expect(repeated.applications[0].status).toBe('hired');
  });

  it('declines an offer without employment and cannot later accept it', async () => {
    const { call } = fixture();
    const created = await apply(call, 'pixelforge-helpdesk-001');
    await completeInterview(call, created.application, created.cookie, 10);
    const application = (await json(await call(request(`/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie)))).data;
    const declined = (await json(await call(request(`/api/job-offers/${application.offer.id}/decline`, 'POST', {}, created.cookie)))).data;
    expect(declined.status).toBe('offer_declined');
    const invalidAccept = await call(request(`/api/job-offers/${application.offer.id}/accept`, 'POST', {}, created.cookie));
    expect(invalidAccept.status).toBe(409);
    const profile = (await json(await call(request('/api/career-profile', 'GET', undefined, created.cookie)))).data;
    expect(profile.employmentStatus).toBe('unemployed');
  });

  it('rejects missing and cross-owner offer access', async () => {
    const { call } = fixture();
    const missing = await call(request('/api/job-offers/not-a-real-offer/accept', 'POST', {}));
    expect(missing.status).toBe(404);
    const created = await apply(call, 'pixelforge-helpdesk-001');
    await completeInterview(call, created.application, created.cookie, 10);
    const application = (await json(await call(request(
      `/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie,
    )))).data;
    const otherOwner = await call(request(
      `/api/job-offers/${application.offer.id}`, 'GET', undefined, 'techlife_dev_session=other-career-owner-0002',
    ));
    expect(otherOwner.status).toBe(404);
  });

  it('explicitly accepting a later offer ends the prior employment and preserves history', async () => {
    const { call } = fixture();
    const first = await apply(call, 'nexa-junior-dotnet-001');
    await completeInterview(call, first.application, first.cookie, 10);
    const firstDecision = (await json(await call(request(`/api/job-applications/${first.application.id}/process-decision`, 'POST', {}, first.cookie)))).data;
    await call(request(`/api/job-offers/${firstDecision.offer.id}/accept`, 'POST', {}, first.cookie));
    const second = await apply(call, 'northstar-it-support-001', first.cookie);
    await completeInterview(call, second.application, second.cookie, 10);
    const secondDecision = (await json(await call(request(`/api/job-applications/${second.application.id}/process-decision`, 'POST', {}, second.cookie)))).data;
    const switched = (await json(await call(request(`/api/job-offers/${secondDecision.offer.id}/accept`, 'POST', {}, second.cookie)))).data;
    expect(switched.currentEmployment.companyId).toBe('northstar-it-services');
    expect(switched.employmentHistory).toHaveLength(2);
    expect(switched.employmentHistory.find((item: any) => item.applicationId === first.application.id).status).toBe('ended');
  });

  it('does not allow Interview Lab results to manufacture a hiring decision', async () => {
    const { call } = fixture();
    const createdResponse = await call(request('/api/dev/interview-invitations', 'POST', {
      trackId: 'dotnet-developer', configurationId: 'entry-level', companyId: 'nexa-technologies',
    }), { enableDevelopmentInterviews: true });
    const created = (await json(createdResponse)).data;
    expect(created.source).toBe('development');
    const cookie = createdResponse.headers.get('Set-Cookie')!.split(';')[0]!;
    const decision = await call(request(`/api/job-applications/${created.id}/process-decision`, 'POST', {}, cookie));
    expect(decision.status).toBe(404);
  });

  it('enforces normal work eligibility while preserving the server-controlled Scenario Lab bypass', async () => {
    const { call } = fixture();
    const catalogResponse = await call(request('/api/scenarios'));
    const scenarioId = (await json(catalogResponse)).data[0].id;
    const cookie = catalogResponse.headers.get('Set-Cookie')!.split(';')[0]!;
    const blocked = await call(request('/api/scenario-sessions', 'POST', { scenarioId }, cookie), { enforceEmployment: true });
    expect(blocked.status).toBe(403);
    expect(await json(blocked)).toMatchObject({ error: { code: 'EMPLOYMENT_REQUIRED' } });
    const lab = await call(request('/api/scenario-sessions', 'POST', { scenarioId, development: true }, cookie), {
      enforceEmployment: true, enableDevelopmentAssignments: true,
    });
    expect(lab.status).toBe(201);
  });

  it('allows both supported employments to start only their trusted career-track work', async () => {
    for (const [vacancyId, expectedTrack, unrelatedScenarioId] of [
      ['nexa-junior-dotnet-001', 'dotnet-developer', 'IT-WORK-B-001'],
      ['northstar-it-support-001', 'it-support', 'NET-WORK-B-001'],
    ] as const) {
      const { call } = fixture();
      const created = await apply(call, vacancyId);
      await completeInterview(call, created.application, created.cookie, 10);
      const application = (await json(await call(request(
        `/api/job-applications/${created.application.id}/process-decision`, 'POST', {}, created.cookie,
      )))).data;
      await call(request(`/api/job-offers/${application.offer.id}/accept`, 'POST', {}, created.cookie));
      const deliveryResponse = await call(request('/api/career-assignment', 'GET', undefined, created.cookie), { enforceEmployment: true });
      const delivery = (await json(deliveryResponse)).data;
      expect(delivery.assignment).toMatchObject({ careerTrack: expectedTrack });
      if (delivery.record) {
        await call(request(`/api/career-assignments/${delivery.record.id}/accept`, 'POST', {}, created.cookie), { enforceEmployment: true });
      }
      const scenarioId = delivery.assignment?.id ?? 'NET-WORK-B-001';
      const start = await call(request('/api/scenario-sessions', 'POST', { scenarioId }, created.cookie), {
        enforceEmployment: true,
      });
      expect(start.status).toBe(201);
      const unrelated = await call(request('/api/scenario-sessions', 'POST', { scenarioId: unrelatedScenarioId }, created.cookie), {
        enforceEmployment: true,
      });
      expect(unrelated.status).toBe(403);
      expect(await json(unrelated)).toMatchObject({ error: { code: 'ASSIGNMENT_NOT_ACCEPTED' } });
    }
  });
});

