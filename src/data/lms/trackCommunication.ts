import type { LmsTrack } from '../../types/lms.ts';

export const TRACK_COMMUNICATION: LmsTrack = {
  slug: 'english-communication',
  title: 'English Communication and Professional Development',
  shortTitle: 'Comm / Eng',
  description:
    'Speaking fluency drills, random JAM topics, precision vocabulary, grammar self-correction, structured presentations, and engineering mock interviews.',
  levelLabel: 'Everyday Clarity to Executive Tech Storytelling',
  sortOrder: 4,
  stages: [
    {
      slug: 'comm-stage-1-fluency',
      stageNumber: 1,
      levelLabel: 'Core Fluency',
      title: 'Spoken Clarity, Grammar Precision & Vocabulary',
      summary: 'Eliminate filler words, speak in crisp structured sentences, and replace vague phrases with exact engineering vocabulary.',
      modules: [
        {
          slug: 'comm-mod-speaking',
          code: 'COM-1.1',
          title: 'Daily Speaking, JAM & Grammar Self-Audit',
          summary: 'Timed speaking drills with structured self-evaluation and real grammar correction logs.',
          topics: [
            {
              slug: 'comm-top-jam-fluency',
              trackSlug: 'english-communication',
              stageSlug: 'comm-stage-1-fluency',
              moduleSlug: 'comm-mod-speaking',
              code: 'COM-1.1.1',
              title: 'Structured Speaking (PREP), Vocabulary & Filler Control',
              description: 'Speak confidently for 60–120 seconds on impromptu technical or everyday topics using Point → Reason → Example → Point.',
              difficulty: 'Foundation',
              objectives: [
                'Replace rambling introductions with a direct 1-sentence thesis.',
                'Reduce filler words ("um", "like", "basically", "actually") using deliberate 1-second pauses.',
                'Maintain active tense consistency and clear subject-verb agreement.',
              ],
              prerequisites: [],
              subtopics: [
                { slug: 'comm-sub-prep', code: '1.1.1a', title: 'PREP Framework & Pacing', description: 'Open with the conclusion first.', estimatedMinutes: 30 },
                { slug: 'comm-sub-grammar', code: '1.1.1b', title: 'Tense Consistency & Article Usage', description: 'Spot and log recurring grammar slips.', estimatedMinutes: 30 },
              ],
              lessons: [
                { slug: 'comm-les-f-1', code: 'L1', title: 'The Pause-Over-Filler Technique', summary: 'Silent 1-second pauses sound sharper and more senior than "um".', estimatedMinutes: 25 },
                { slug: 'comm-les-f-2', code: 'L2', title: 'Active Verbs & Concise Technical English', summary: 'Turn 28-word sentences into crisp 12-word statements.', estimatedMinutes: 25 },
              ],
              conceptExplanation:
                'Clarity beats complex vocabulary every time. Structure spontaneous answers using PREP: state your Point in one sentence, give your Reason, share one concrete Example with numbers or facts, and close by restating the Point. Record yourself, listen once without judgment, count filler words, and write 3 sharper rewrites.',
              syntaxExamples: [
                {
                  label: 'PREP Spoken Template',
                  language: 'text',
                  code: `Point:   "Hybrid search beats pure vector search for technical docs."
Reason:  "Embeddings blur exact IDs and error codes, while BM25 matches them verbatim."
Example: "Adding BM25 + RRF raised our Recall@5 from 0.61 to 0.86."
Point:   "That is why production RAG should combine lexical and dense retrieval."`,
                },
              ],
              practiceExercises: [
                { key: 'comm-ex-jam-3', title: '3× 90-Second Recorded JAM Drills', prompt: 'Pick 3 random topics below, record yourself aloud without reading notes, and transcribe 3 grammar improvements.', difficulty: 'Easy', estimatedMinutes: 35, deliverable: 'Audio link + self-critique notes' },
              ],
              codingAssignments: [],
              questions: [
                {
                  id: 'comm-q-f-1',
                  prompt: 'When opening a 90-second answer in a standup or interview, what works strongest?',
                  options: ['Starting with every minor detail in order', 'Leading with the core conclusion in 1 sentence, then giving reason and example', 'Speaking as fast as possible', 'Using buzzwords to sound formal'],
                  correctIndex: 1,
                  explanation: 'Top-down delivery keeps listeners engaged and shows clarity of thought.',
                },
              ],
              assessmentType: 'mock_interview',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Record 3 timed speaking drills + grammar notes'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach recording/reflection evidence + fluency rating >= 4'],
              resources: [{ title: 'Google Technical Writing Courses', url: 'https://developers.google.com/tech-writing', kind: 'Course' }],
              commonMistakes: ['Apologizing before speaking ("Sorry if my English is bad")', 'Using passive voice that hides ownership'],
              revisionQuestions: ['Which 2 filler words appear most often in your recordings?', 'Rewrite one passive sentence using an active verb.'],
              commSpec: {
                speakingExercise: 'Record a 90-second voice note answering one random prompt below with zero script. Count filler words on playback and rewrite your weakest sentence.',
                randomTopicPrompts: [
                  'Explain a database index to a non-technical friend.',
                  'Should teams adopt AI tools automatically or gate them with evaluations?',
                  'Walk through a bug that taught you something lasting.',
                  'Compare learning fast versus mastering fundamentals deeply.',
                  'Pitch a weekend side project in 60 seconds.',
                ],
                vocabulary: [
                  { term: 'bottleneck', meaning: 'The single step constraining overall throughput.', example: 'Retrieval latency became our primary bottleneck.' },
                  { term: 'trade-off', meaning: 'Balancing two competing goals where improving one costs the other.', example: 'Cross-encoders offer a clear accuracy-versus-latency trade-off.' },
                  { term: 'idempotent', meaning: 'Producing the same outcome even if executed multiple times.', example: 'Our sync endpoint is idempotent via clientMutationId.' },
                  { term: 'mitigate', meaning: 'Reduce the severity or probability of a risk.', example: 'Schema validation mitigates malformed LLM outputs.' },
                ],
                grammarFocus: 'Subject-verb agreement, definite/indefinite articles (a/an/the), and keeping past/present tense consistent within one story.',
                fluencyChecklist: [
                  'Opened with a clear 1-sentence thesis (Point)',
                  'Used fewer than 3 filler words per minute',
                  'Spoke at steady pace with deliberate pauses',
                  'Included at least one concrete example or metric',
                  'Logged 2+ specific grammar or vocabulary refinements',
                ],
                presentationTask: 'Deliver a 3-minute slide-free walkthrough of one project you built: Problem → Architecture → Key Metric → Next Improvement.',
              },
              estimatedMinutes: 120,
            },
          ],
        },
      ],
    },
    {
      slug: 'comm-stage-2-professional',
      stageNumber: 2,
      levelLabel: 'Professional & Hiring',
      title: 'Technical Storytelling, RFCs & Interview Mastery',
      summary: 'Present architecture decisions persuasively, navigate GD/behavioral rounds, and communicate trade-offs clearly.',
      modules: [
        {
          slug: 'comm-mod-interviews',
          code: 'COM-2.1',
          title: 'STAR Behavioral, Design Docs & Presentations',
          summary: 'Convert real verified work into concise STAR stories and compelling system walkthroughs.',
          topics: [
            {
              slug: 'comm-top-star-rfc',
              trackSlug: 'english-communication',
              stageSlug: 'comm-stage-2-professional',
              moduleSlug: 'comm-mod-interviews',
              code: 'COM-2.1.1',
              title: 'STAR Interview Stories & 5-Minute Project Demos',
              description: 'Present technical decisions, failures, and measurable outcomes clearly under interview time constraints.',
              difficulty: 'Intermediate',
              objectives: [
                'Draft 4 authentic STAR stories backed by your actual projects and metrics.',
                'Write a 1-page ADR/RFC articulating context, alternatives, and risks.',
                'Answer clarifying questions calmly without losing narrative structure.',
              ],
              prerequisites: ['comm-top-jam-fluency'],
              subtopics: [
                { slug: 'comm-sub-star', code: '2.1.1a', title: 'STAR Framing Without Fluff', description: 'Keep Situation brief; focus 70% on Action & Result.', estimatedMinutes: 35 },
                { slug: 'comm-sub-demo', code: '2.1.1b', title: 'Live Demo Pacing & Honest Limits', description: 'Communicate trade-offs and failure recovery clearly.', estimatedMinutes: 35 },
              ],
              lessons: [
                { slug: 'comm-les-sr-1', code: 'L1', title: 'Building an ADR in 1 Page', summary: 'Context, options considered, decision, and consequences.', estimatedMinutes: 30 },
                { slug: 'comm-les-sr-2', code: 'L2', title: 'Handling Follow-Up Pushback Professionally', summary: 'Acknowledge trade-offs without getting defensive.', estimatedMinutes: 30 },
              ],
              conceptExplanation:
                'Senior communication is measured by signal density. In STAR stories, spend 10% on Situation, 15% on Task, 55% on specific Actions *you* took, and 20% on measurable Results + what you would do differently next time.',
              syntaxExamples: [
                {
                  label: '1-Page ADR Structure',
                  language: 'markdown',
                  code: `# ADR: Hybrid Search Over Dense-Only RAG
## Context & Constraints
Users search exact ticket IDs alongside natural-language questions (<500ms p95).
## Options Considered
1. Dense vectors only  2. BM25 only  3. Hybrid BM25 + pgvector via RRF
## Decision & Trade-offs
Choose Option 3. Slight index complexity; big Recall@5 gain on exact identifiers.`,
                },
              ],
              practiceExercises: [
                { key: 'comm-ex-demo-5', title: '5-Minute Recorded Architecture Demo', prompt: 'Record a walkthrough of your best project including one failed approach and final metrics.', difficulty: 'Medium', estimatedMinutes: 60, deliverable: 'Video/audio link + ADR markdown' },
              ],
              codingAssignments: [],
              questions: [
                {
                  id: 'comm-q-sr-1',
                  prompt: 'Which portion of a STAR behavioral answer deserves the majority of your speaking time?',
                  options: ['Long background story', 'Specific technical actions you executed and reasoning behind them', 'Listing teammates', 'Reading job requirements'],
                  correctIndex: 1,
                  explanation: 'Interviewers evaluate your decision-making, ownership, and execution through your Actions and measurable Results.',
                },
              ],
              assessmentType: 'mock_interview',
              miniProject: {
                title: 'Interview Storytelling Portfolio Pack',
                description: 'Assemble 4 written STAR stories, 1 published ADR, and 1 recorded 5-minute demo.',
                deliverables: ['ADR markdown', 'STAR doc', 'Recording URL'],
                estimatedMinutes: 150,
              },
              completionCriteria: ['Complete both lessons', 'Draft ADR + record 5-min demo'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach recording or ADR evidence'],
              resources: [{ title: 'ADR GitHub Guide', url: 'https://adr.github.io/', kind: 'Docs' }],
              commonMistakes: ['Saying "we" for everything so the interviewer cannot tell what you built', 'Hiding project limitations instead of framing honest trade-offs'],
              revisionQuestions: ['What metric changed because of your action?', 'Which rejected alternative might become right at 10× scale?'],
              commSpec: {
                speakingExercise: 'Answer "Tell me about a time an approach failed and how you recovered" in 2 minutes using STAR.',
                randomTopicPrompts: [
                  'How do you decide when to optimize latency vs ship faster?',
                  'Walk me through your most complex database schema choice.',
                  'Explain a technical disagreement you resolved constructively.',
                ],
                vocabulary: [
                  { term: 'pragmatic', meaning: 'Prioritizing practical outcomes over theoretical perfection.', example: 'We took a pragmatic approach by starting with a SQL index before adding Redis.' },
                  { term: 'ambiguous', meaning: 'Open to multiple interpretations requiring clarification.', example: 'Before coding ambiguous specs, I confirm acceptance criteria.' },
                  { term: 'measurable', meaning: 'Quantifiable with concrete baseline and outcome metrics.', example: 'Every optimization claim should pair with a measurable benchmark.' },
                ],
                grammarFocus: 'Strong past-tense action verbs ("implemented", "benchmarked", "reduced", "resolved") rather than weak fillers ("helped with", "did").',
                fluencyChecklist: [
                  'Kept Situation/Task under 30 seconds',
                  'Used clear "I" ownership statements for personal work',
                  'Quantified at least one concrete outcome',
                  'Mentioned what you learned or would change',
                ],
                presentationTask: 'Deliver a mock 5-minute demo to a peer or mirror, recording Q&A follow-ups.',
              },
              estimatedMinutes: 150,
            },
          ],
        },
      ],
    },
  ],
};
