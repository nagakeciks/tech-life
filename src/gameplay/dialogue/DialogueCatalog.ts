import type { DialogueDefinition } from './DialogueTypes';

export const DIALOGUE_CATALOG: readonly DialogueDefinition[] = [
  {
    id: 'MGR-001', role: 'manager', topic: 'First Day at Work', startNodeId: 'welcome', priority: 80,
    requirements: { employment: ['employed'], newlyEmployed: true },
    nodes: [
      { id: 'welcome', speaker: 'npc', text: 'Welcome to {companyName}. Your role as {positionTitle} starts with careful work, clear updates, and asking for help before a risk becomes a problem.', choices: [
        { id: 'responsibilities', text: 'What should I focus on first?', nextNodeId: 'focus' },
        { id: 'assistance', text: 'How should I ask for assistance?', nextNodeId: 'help' },
        { id: 'expectations', text: 'What does good work look like here?', nextNodeId: 'quality' },
      ] },
      { id: 'focus', speaker: 'npc', text: 'Read the assignment carefully, confirm what evidence is available, and keep a brief record of what you tried. Completing work matters, but so does making your reasoning easy to review.', choices: [
        { id: 'confirm', text: 'I will investigate and document before acting.', nextNodeId: 'close' },
        { id: 'clarify', text: 'I will clarify the goal if the request is ambiguous.', nextNodeId: 'close' },
      ] },
      { id: 'help', speaker: 'npc', text: 'Bring the facts you have, the checks you performed, and the specific uncertainty blocking you. That gives a teammate enough context to help without repeating your investigation.', choices: [
        { id: 'understood', text: 'Understood. I will bring evidence, not just a problem.', nextNodeId: 'close' },
      ] },
      { id: 'quality', speaker: 'npc', text: 'Reliable work is tested, documented, and communicated at the right time. A thoughtful escalation is better than a silent guess that creates a larger incident.', choices: [
        { id: 'ready', text: 'That gives me a clear standard to work toward.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'Good. Take the work one decision at a time, and keep the team informed. You are not expected to know everything on day one.', choices: [], end: true },
    ],
  },
  {
    id: 'MGR-002', role: 'manager', topic: 'Current Work Assignment', startNodeId: 'check-in', priority: 120,
    requirements: { assignmentStatuses: ['accepted', 'in_progress'] },
    nodes: [
      { id: 'check-in', speaker: 'npc', text: 'How is “{assignmentTitle}” progressing? I do not need a guessed solution—give me the clearest status you can support.', choices: [
        { id: 'started', text: 'I have started investigating the available evidence.', nextNodeId: 'investigate' },
        { id: 'reviewing', text: 'I am still separating facts from assumptions.', nextNodeId: 'evidence' },
        { id: 'guidance', text: 'I need guidance before I take a risky step.', nextNodeId: 'escalate' },
      ] },
      { id: 'investigate', speaker: 'npc', text: 'That is the right direction. Keep the scope controlled, record what each check proves, and test any remediation before you present it as complete.', choices: [
        { id: 'update', text: 'I will send an update when the evidence changes the plan.', nextNodeId: 'close' },
      ] },
      { id: 'evidence', speaker: 'npc', text: 'Good. A useful progress update can say what is confirmed, what remains uncertain, and what you will inspect next. It does not need to pretend the answer is already known.', choices: [
        { id: 'structured', text: 'I will structure my next update that way.', nextNodeId: 'close' },
      ] },
      { id: 'escalate', speaker: 'npc', text: 'Escalate with a narrow question, the evidence collected so far, and the impact of waiting. Do not bypass investigation, but do not let uncertainty hide a growing risk.', choices: [
        { id: 'prepare', text: 'I will prepare the evidence and state the risk clearly.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'Keep working from verified evidence. I care about a professional investigation and a safe outcome, not a rushed guess.', choices: [], end: true },
    ],
  },
  {
    id: 'MGR-003', role: 'manager', topic: 'Work Completed', startNodeId: 'review', priority: 105,
    requirements: { minimumCompletedAssignments: 1 },
    nodes: [
      { id: 'review', speaker: 'npc', text: 'You have completed {completedAssignments} normal assignment{completedAssignmentsPlural}. Before the next one, what would you carry forward from that work?', choices: [
        { id: 'documentation', text: 'I would improve the investigation notes and handoff.', nextNodeId: 'docs' },
        { id: 'testing', text: 'I would make the validation step more explicit.', nextNodeId: 'test' },
        { id: 'reflection', text: 'I would identify the earliest useful signal I missed.', nextNodeId: 'learn' },
      ] },
      { id: 'docs', speaker: 'npc', text: 'Strong documentation explains the observed problem, the evidence, the action taken, and how the result was verified. It lets the next person trust the work without reconstructing it.', choices: [
        { id: 'template', text: 'I will use that structure on the next assignment.', nextNodeId: 'close' },
      ] },
      { id: 'test', speaker: 'npc', text: 'A fix is not complete until its expected behavior and important side effects are checked. State what you tested so the team knows the boundary of your confidence.', choices: [
        { id: 'boundary', text: 'I will document both the test and its limits.', nextNodeId: 'close' },
      ] },
      { id: 'learn', speaker: 'npc', text: 'That reflection is useful when it changes the next investigation. Turn it into a concrete habit: a log to check, a question to ask, or a test to run earlier.', choices: [
        { id: 'habit', text: 'I will turn the lesson into a repeatable check.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'Good. Quality improves when the lesson from one assignment becomes part of the next one.', choices: [], end: true },
    ],
  },
  {
    id: 'MGR-004', role: 'manager', topic: 'Career Development', startNodeId: 'growth', priority: 10,
    preferredWhen: { promotionStatuses: ['eligible', 'pending', 'promoted', 'complete'] },
    nodes: [
      { id: 'growth', speaker: 'npc', text: {
        default: 'Career details are not fully available right now, so I will not make claims about eligibility. We can still discuss habits that support steady professional growth.',
        dotnet: 'Your development path grows through reliable engineering work, technical depth, and clear collaboration. The formal career record—not this conversation—determines promotion readiness.',
        itSupport: 'Your support path grows through dependable restoration, sound investigation, and clear customer communication. The formal career record—not this conversation—determines promotion readiness.',
      }, choices: [
        { id: 'skills', text: 'Which kind of skill development should I prioritize?', nextNodeId: 'skill' },
        { id: 'performance', text: 'How should I think about performance feedback?', nextNodeId: 'feedback' },
        { id: 'goals', text: 'How can I prepare for more responsibility?', nextNodeId: 'responsibility' },
      ] },
      { id: 'skill', speaker: 'npc', text: 'Build depth in the work you perform repeatedly, then broaden into the systems around it. Evidence of consistent practice matters more than collecting disconnected facts.', choices: [
        { id: 'plan', text: 'I will connect learning goals to real work.', nextNodeId: 'close' },
      ] },
      { id: 'feedback', speaker: 'npc', text: 'Treat performance information as a pattern, not a single verdict. Look for repeatable strengths, recurring risks, and one concrete behavior you can improve next.', choices: [
        { id: 'pattern', text: 'I will look for patterns and specific actions.', nextNodeId: 'close' },
      ] },
      { id: 'responsibility', speaker: 'npc', text: 'Show that you can make safe decisions, communicate uncertainty, and help work move across team boundaries. Formal promotion decisions remain in the career process.', choices: [
        { id: 'prepare', text: 'I will focus on readiness without assuming an outcome.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'That is a sound approach. Keep building evidence through your work, and use the official career view for your current eligibility and any proposal.', choices: [], end: true },
    ],
  },
  {
    id: 'MENTOR-001', role: 'mentor', topic: 'Troubleshooting Approach', startNodeId: 'method', priority: 10,
    nodes: [
      { id: 'method', speaker: 'npc', text: 'When a problem first appears, what keeps you from guessing too early?', choices: [
        { id: 'evidence', text: 'Collect evidence that distinguishes likely causes.', nextNodeId: 'isolate' },
        { id: 'reproduce', text: 'Reproduce the symptom under controlled conditions.', nextNodeId: 'control' },
        { id: 'scope', text: 'Define what is affected and what still works.', nextNodeId: 'boundary' },
      ] },
      { id: 'isolate', speaker: 'npc', text: 'Exactly. A useful check should make at least one explanation more or less likely. Otherwise it creates activity without reducing uncertainty.', choices: [
        { id: 'next', text: 'Then I should choose the next check by information value.', nextNodeId: 'close' },
      ] },
      { id: 'control', speaker: 'npc', text: 'A controlled reproduction gives you a baseline. Change one meaningful factor at a time, and keep the original symptom available for comparison.', choices: [
        { id: 'compare', text: 'I will preserve a baseline before changing anything.', nextNodeId: 'close' },
      ] },
      { id: 'boundary', speaker: 'npc', text: 'Scope is evidence. A healthy neighboring component can be as informative as a failing one because it narrows the boundary of the fault.', choices: [
        { id: 'map', text: 'I will map the working and failing boundaries first.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'Good troubleshooting turns uncertainty into smaller, testable questions. The final fix should be verified against the evidence that led you there.', choices: [], end: true },
    ],
  },
  {
    id: 'MENTOR-002', role: 'mentor', topic: 'Technical Learning', startNodeId: 'track', priority: 70,
    requirements: { employment: ['employed'], careerTracks: ['dotnet-developer', 'it-support'] },
    nodes: [
      { id: 'track', speaker: 'npc', text: {
        default: 'Build technical knowledge around observable behavior, small experiments, and clear notes.',
        dotnet: 'For .NET work, connect debugging, tests, API behavior, and code quality. Learn to explain not only what changed, but why the test proves the behavior is safer.',
        itSupport: 'For IT support, connect incident evidence, endpoint state, networking, identity, and service restoration. Learn to prove which layer is failing before changing it.',
      }, choices: [
        { id: 'practice', text: 'How should I practice without memorizing isolated fixes?', nextNodeId: 'experiments' },
        { id: 'quality', text: 'How do I know when my technical explanation is strong?', nextNodeId: 'explain' },
      ] },
      { id: 'experiments', speaker: 'npc', text: {
        default: 'Use a small reproducible case, predict what a check will show, then compare the result with your prediction.',
        dotnet: 'Create a small failing test or request, inspect the behavior, and change one condition at a time. A debugger is most useful when you already have a question for it.',
        itSupport: 'Reproduce safely, capture the current state, and test one layer at a time. A command or tool is useful when you know which hypothesis its output will challenge.',
      }, choices: [{ id: 'journal', text: 'I will record predictions as well as results.', nextNodeId: 'close' }] },
      { id: 'explain', speaker: 'npc', text: 'A strong explanation connects symptom, evidence, mechanism, action, and verification. If one link is missing, state the uncertainty instead of filling it with confidence.', choices: [
        { id: 'chain', text: 'I will use that chain when I review my work.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'That discipline will transfer across tools and technologies. The goal is not to memorize every answer; it is to make your investigation reproducible.', choices: [], end: true },
    ],
  },
  {
    id: 'MENTOR-003', role: 'mentor', topic: 'Handling Difficult Problems', startNodeId: 'uncertainty', priority: 100,
    requirements: { assignmentStatuses: ['accepted', 'in_progress'] },
    nodes: [
      { id: 'uncertainty', speaker: 'npc', text: 'Difficult problems feel smaller when you separate what is known, what is assumed, and what decision is actually due next. Where are you stuck?', choices: [
        { id: 'too-many', text: 'There are too many plausible causes.', nextNodeId: 'partition' },
        { id: 'risk', text: 'The next test could affect a live service.', nextNodeId: 'safety' },
        { id: 'escalation', text: 'I am unsure whether to continue or escalate.', nextNodeId: 'escalate' },
      ] },
      { id: 'partition', speaker: 'npc', text: 'Group causes by the evidence that would distinguish them. Start with a safe check that rules out an entire group, not the most dramatic theory.', choices: [
        { id: 'groups', text: 'I will choose a check that divides the problem space.', nextNodeId: 'close' },
      ] },
      { id: 'safety', speaker: 'npc', text: 'Pause before a destructive or hard-to-reverse step. Seek a lower-risk reproduction, a read-only check, a backup, or an approved change window. Urgency does not remove the need for control.', choices: [
        { id: 'control', text: 'I will reduce the blast radius before testing.', nextNodeId: 'close' },
      ] },
      { id: 'escalate', speaker: 'npc', text: 'Escalate when impact is growing, required authority is missing, or further investigation costs more than specialist help. Include the timeline, evidence, and the precise decision you need.', choices: [
        { id: 'package', text: 'I will make the escalation actionable.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'Good. You do not need certainty about the final answer to make the next safe, evidence-producing decision.', choices: [], end: true },
    ],
  },
  {
    id: 'MENTOR-004', role: 'mentor', topic: 'Professional Growth', startNodeId: 'growth', priority: 85,
    requirements: { minimumCompletedAssignments: 1 },
    nodes: [
      { id: 'growth', speaker: 'npc', text: 'Completed work gives you something valuable: evidence about how you think under real constraints. What kind of growth are you aiming for next?', choices: [
        { id: 'mistakes', text: 'I want to learn more effectively from mistakes.', nextNodeId: 'retrospective' },
        { id: 'teams', text: 'I want to collaborate better across teams.', nextNodeId: 'interfaces' },
        { id: 'advanced', text: 'I want to prepare for more advanced responsibilities.', nextNodeId: 'ownership' },
      ] },
      { id: 'retrospective', speaker: 'npc', text: 'Review the decision process without turning it into blame. Ask which signal was available, why it was missed, and which habit or guardrail would change the next attempt.', choices: [
        { id: 'guardrail', text: 'I will finish retrospectives with a practical change.', nextNodeId: 'close' },
      ] },
      { id: 'interfaces', speaker: 'npc', text: 'Cross-team work improves when you make ownership, evidence, and handoff expectations explicit. Share observations without presenting assumptions as another team’s fault.', choices: [
        { id: 'handoff', text: 'I will make handoffs specific and respectful.', nextNodeId: 'close' },
      ] },
      { id: 'ownership', speaker: 'npc', text: 'Advanced responsibility means managing risk and ambiguity, not merely taking larger tasks. Practice defining scope, communicating tradeoffs, and leaving a system easier to operate.', choices: [
        { id: 'readiness', text: 'I will practice ownership in the work I already have.', nextNodeId: 'close' },
      ] },
      { id: 'close', speaker: 'npc', text: 'That is the right scale. Sustainable growth is visible in repeated decisions, not one impressive moment.', choices: [], end: true },
    ],
  },
  {
    id: 'COL-001', role: 'colleague', topic: 'Morning Greeting', startNodeId: 'morning', priority: 20,
    nodes: [
      { id: 'morning', speaker: 'npc', text: 'Morning! I am getting settled and deciding what deserves attention first. How are you starting the day?', choices: [
        { id: 'plan', text: 'I am reviewing priorities before I dive in.', nextNodeId: 'priorities' },
        { id: 'steady', text: 'One task at a time. I want a steady start.', nextNodeId: 'pace' },
        { id: 'hello', text: 'Just saying hello before work begins.', nextNodeId: 'friendly' },
      ] },
      { id: 'priorities', speaker: 'npc', text: 'Same here. Five quiet minutes choosing the right first task can save an hour of reacting to the loudest one.', choices: [{ id: 'agree', text: 'A calm plan sounds good.', nextNodeId: 'close' }] },
      { id: 'pace', speaker: 'npc', text: 'That is a good rhythm. I try to finish a clear checkpoint before switching contexts, unless something genuinely urgent arrives.', choices: [{ id: 'checkpoint', text: 'I will aim for clear checkpoints too.', nextNodeId: 'close' }] },
      { id: 'friendly', speaker: 'npc', text: 'I appreciate that. A quick hello makes the office feel less like a collection of ticket queues.', choices: [{ id: 'smile', text: 'Exactly. Have a good day.', nextNodeId: 'close' }] },
      { id: 'close', speaker: 'npc', text: 'You too. I will let you get to it—hope the day starts smoothly.', choices: [], end: true },
    ],
  },
  {
    id: 'COL-002', role: 'colleague', topic: 'Coffee Break', startNodeId: 'break', priority: 20,
    nodes: [
      { id: 'break', speaker: 'npc', text: 'I am taking a short coffee break before my attention turns into guesswork. Want to pause for a minute?', choices: [
        { id: 'pause', text: 'A short reset would help.', nextNodeId: 'reset' },
        { id: 'water', text: 'I will stretch and get some water instead.', nextNodeId: 'alternative' },
        { id: 'return', text: 'I need to finish a checkpoint first.', nextNodeId: 'checkpoint' },
      ] },
      { id: 'reset', speaker: 'npc', text: 'Good call. A real break is brief and deliberate—no pretending to rest while replaying the same problem in your head.', choices: [{ id: 'breathe', text: 'I will step away properly for a moment.', nextNodeId: 'close' }] },
      { id: 'alternative', speaker: 'npc', text: 'That works just as well. The point is to move, look away from the screen, and come back with a little more attention.', choices: [{ id: 'refresh', text: 'I will be back with a clearer head.', nextNodeId: 'close' }] },
      { id: 'checkpoint', speaker: 'npc', text: 'Makes sense. Leave yourself a note about the next step, then take the break. It is easier to return when you do not have to reconstruct your place.', choices: [{ id: 'note', text: 'I will leave a restart note first.', nextNodeId: 'close' }] },
      { id: 'close', speaker: 'npc', text: 'Perfect. Then back to work—refreshed, not derailed.', choices: [], end: true },
    ],
  },
  {
    id: 'COL-003', role: 'colleague', topic: 'Team Collaboration', startNodeId: 'team', priority: 20,
    nodes: [
      { id: 'team', speaker: 'npc', text: 'Teamwork gets tricky when everyone has only one piece of the picture. What makes a handoff useful to you?', choices: [
        { id: 'observations', text: 'Separate direct observations from assumptions.', nextNodeId: 'facts' },
        { id: 'owner', text: 'Name the decision and who owns the next step.', nextNodeId: 'ownership' },
        { id: 'context', text: 'Include enough context to avoid repeating work.', nextNodeId: 'summary' },
      ] },
      { id: 'facts', speaker: 'npc', text: 'Absolutely. “We observed this” and “we suspect this” are both useful, but only when the receiver can tell which is which.', choices: [{ id: 'label', text: 'I will label evidence and hypotheses clearly.', nextNodeId: 'close' }] },
      { id: 'ownership', speaker: 'npc', text: 'That prevents the quiet gap where everyone thinks someone else is acting. A good handoff ends with an explicit owner and expected follow-up.', choices: [{ id: 'explicit', text: 'I will make the next action explicit.', nextNodeId: 'close' }] },
      { id: 'summary', speaker: 'npc', text: 'Yes—symptom, scope, evidence, actions already taken, and the exact help needed. Enough to continue, not a wall of unfiltered logs.', choices: [{ id: 'concise', text: 'Useful context, kept concise.', nextNodeId: 'close' }] },
      { id: 'close', speaker: 'npc', text: 'That is how a group becomes a team: each person makes the next person’s work clearer.', choices: [], end: true },
    ],
  },
  {
    id: 'COL-004', role: 'colleague', topic: 'End-of-Day Conversation', startNodeId: 'wrap', priority: 20,
    nodes: [
      { id: 'wrap', speaker: 'npc', text: 'Whenever you wrap up today, what will help tomorrow-you pick things up without carrying work in your head all evening?', choices: [
        { id: 'accomplishment', text: 'I will note what I completed and what remains.', nextNodeId: 'note' },
        { id: 'prepare', text: 'I will choose the first sensible step for tomorrow.', nextNodeId: 'tomorrow' },
        { id: 'balance', text: 'I will close the loop, then disconnect from work.', nextNodeId: 'boundary' },
      ] },
      { id: 'note', speaker: 'npc', text: 'That is a useful finish. A short factual note beats trying to preserve every detail in memory overnight.', choices: [{ id: 'brief', text: 'I will keep it brief and specific.', nextNodeId: 'close' }] },
      { id: 'tomorrow', speaker: 'npc', text: 'A clear first step lowers the cost of starting again. It is not a promise that the game day is ending—just good preparation for whenever it does.', choices: [{ id: 'first-step', text: 'I will leave one clear starting point.', nextNodeId: 'close' }] },
      { id: 'boundary', speaker: 'npc', text: 'Good boundary. Rest is part of staying reliable. The calendar only changes through the proper end-workday control, not through this chat.', choices: [{ id: 'disconnect', text: 'Agreed. I will finish deliberately and switch off.', nextNodeId: 'close' }] },
      { id: 'close', speaker: 'npc', text: 'Sounds good. Whenever your day actually ends, I hope you leave it in a state you can trust tomorrow.', choices: [], end: true },
    ],
  },
] as const;
