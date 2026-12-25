import type { LmsTrack } from '../../types/lms.ts';

export const TRACK_ESSENTIAL_AI: LmsTrack = {
  slug: 'essential-ai-concepts',
  title: 'Essential AI Concepts',
  shortTitle: 'Core AI',
  description:
    'Clear mental models for how AI & LLMs actually work: tokens, context windows, temperature, prompting, grounding, hallucinations, privacy, safety, and critical evaluation.',
  levelLabel: 'Mental Models for Every Builder',
  sortOrder: 5,
  stages: [
    {
      slug: 'eai-stage-1-how-llms-work',
      stageNumber: 1,
      levelLabel: 'Foundations',
      title: 'How Modern AI & LLMs Actually Work',
      summary: 'Replace hype with accurate intuition on tokens, probabilities, context limits, hallucinations, and cost.',
      modules: [
        {
          slug: 'eai-mod-mental-models',
          code: 'EAI-1.1',
          title: 'Tokens, Probabilities, Hallucinations & Grounding',
          summary: 'Understand why LLMs excel at synthesis yet invent facts without retrieval and verification.',
          topics: [
            {
              slug: 'eai-top-tokens-sampling',
              trackSlug: 'essential-ai-concepts',
              stageSlug: 'eai-stage-1-how-llms-work',
              moduleSlug: 'eai-mod-mental-models',
              code: 'EAI-1.1.1',
              title: 'Tokens, Context Windows, Temperature & Hallucinations',
              description: 'Know what models literally see, why sampling controls creativity vs precision, and why fluent text ≠ factual truth.',
              difficulty: 'Foundation',
              objectives: [
                'Explain subword tokenization and estimate token cost accurately.',
                'Choose temperature, top-p, and structured formats matching task risk.',
                'Explain why next-token prediction naturally produces plausible hallucinations.',
              ],
              prerequisites: [],
              subtopics: [
                { slug: 'eai-sub-tokens', code: '1.1.1a', title: 'Subword Tokenization & Context Limits', description: 'Why models sometimes stumble on character counting or math.', estimatedMinutes: 25 },
                { slug: 'eai-sub-hallucination', code: '1.1.1b', title: 'Probabilistic Generation & Grounding', description: 'Mitigate confident fabrications with sources.', estimatedMinutes: 30 },
              ],
              lessons: [
                { slug: 'eai-les-t-1', code: 'L1', title: 'Next-Token Prediction Without a Fact Table', summary: 'LLMs predict statistically likely continuations, not DB lookups.', estimatedMinutes: 25 },
                { slug: 'eai-les-t-2', code: 'L2', title: 'Context Engineering & Attention Budgets', summary: 'Long contexts still lose nuance when noisy or unstructured.', estimatedMinutes: 25 },
              ],
              conceptExplanation:
                'An LLM splits text into numeric tokens (roughly 0.75 English words each) and predicts a probability distribution over the next token given the preceding context window. Temperature reshapes that distribution: near 0 favors deterministic high-probability choices; higher values sample lower-probability creative continuations. Because models optimize fluency rather than verified database lookups, they can state falsehoods confidently unless grounded in retrieved sources and checked deterministically.',
              syntaxExamples: [
                {
                  label: 'Token Budget Rule of Thumb',
                  language: 'text',
                  code: `~100 English words ≈ 130–140 tokens
10,000 tokens ≈ ~25–30 pages of prose
Total cost = (input_tokens × input_rate) + (output_tokens × output_rate)`,
                },
              ],
              practiceExercises: [
                { key: 'eai-ex-prompt-ab', title: 'Temperature & Verification Experiment', prompt: 'Run the same factual and creative prompt at temperature 0 vs 1.0 and document hallucination differences.', difficulty: 'Easy', estimatedMinutes: 30, deliverable: 'Comparison table markdown' },
              ],
              codingAssignments: [],
              questions: [
                {
                  id: 'eai-q-t-1',
                  prompt: 'Why can an LLM produce very confident, grammatically flawless wrong answers?',
                  options: [
                    'It always copies from Wikipedia incorrectly',
                    'It predicts statistically plausible next tokens rather than querying a verified truth database',
                    'It forgets English grammar at low temperature',
                    'It runs out of RAM immediately',
                  ],
                  correctIndex: 1,
                  explanation: 'High linguistic fluency comes from probability modeling over training text, which does not guarantee factual accuracy.',
                },
              ],
              assessmentType: 'concept_quiz',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Submit temperature comparison table'],
              masteryCriteria: ['Score >= 70% on quiz', 'Attach comparison evidence'],
              resources: [{ title: 'OpenAI Prompt Engineering Guide', url: 'https://platform.openai.com/docs/guides/prompt-engineering', kind: 'Docs' }],
              commonMistakes: ['Assuming longer prompts always beat structured concise prompts', 'Trusting unverified citations generated from memory'],
              revisionQuestions: ['What does temperature=0 guarantee vs NOT guarantee?', 'Why do LLMs fail at counting letters in a word?'],
              estimatedMinutes: 90,
            },
          ],
        },
      ],
    },
    {
      slug: 'eai-stage-2-safe-usage',
      stageNumber: 2,
      levelLabel: 'Critical Practice',
      title: 'Prompt Strategy, Safety, Privacy & Critical Evaluation',
      summary: 'Apply AI critically without leaking sensitive data, losing original thinking, or deploying unchecked outputs.',
      modules: [
        {
          slug: 'eai-mod-responsible-ai',
          code: 'EAI-2.1',
          title: 'RAG vs Fine-Tuning, Privacy & Evaluation Habits',
          summary: 'Choose the right AI pattern and build human verification into every workflow.',
          topics: [
            {
              slug: 'eai-top-patterns-safety',
              trackSlug: 'essential-ai-concepts',
              stageSlug: 'eai-stage-2-safe-usage',
              moduleSlug: 'eai-mod-responsible-ai',
              code: 'EAI-2.1.1',
              title: 'When to Use Prompting vs RAG vs Fine-Tuning & AI Privacy',
              description: 'Pick the simplest reliable pattern, protect private data, and verify high-stakes claims independently.',
              difficulty: 'Intermediate',
              objectives: [
                'Apply the ladder: clear prompt → few-shot + schema → RAG → fine-tuning.',
                'Identify secrets, PII, and regulated data that must never enter public prompts.',
                'Spot automation bias and build lightweight verification checklists.',
              ],
              prerequisites: ['eai-top-tokens-sampling'],
              subtopics: [
                { slug: 'eai-sub-ladder', code: '2.1.1a', title: 'Complexity Ladder (Prompt → RAG → FT)', description: 'Solve with the cheapest maintainable layer first.', estimatedMinutes: 25 },
                { slug: 'eai-sub-privacy', code: '2.1.1b', title: 'Privacy, Injection & Bias Risks', description: 'Use AI securely in real teams.', estimatedMinutes: 30 },
              ],
              lessons: [
                { slug: 'eai-les-ps-1', code: 'L1', title: 'Decision Framework for Real AI Features', summary: 'Stop fine-tuning when fresh facts are missing.', estimatedMinutes: 25 },
                { slug: 'eai-les-ps-2', code: 'L2', title: 'Data Privacy, Redaction & Source Verification', summary: 'Never paste API keys, passwords, or private customer PII.', estimatedMinutes: 25 },
              ],
              conceptExplanation:
                'Always start with the lowest-complexity reliable approach: (1) concise instructions + examples, (2) structured output validation, (3) RAG for fresh or private citable facts, (4) fine-tuning only when style/routing/latency still falls short on thousands of labeled examples. Protect privacy by redacting credentials and customer identifiers before calling external models, and treat generated claims as drafts requiring verification.',
              syntaxExamples: [
                {
                  label: 'Verification Prompt Pattern',
                  language: 'text',
                  code: `Task: Summarize risks ONLY from the source block below.
Rules:
- Cite the exact section title for every claim.
- If a detail is not in the source, write "Not specified".
- Do not infer dates or metrics.`,
                },
              ],
              practiceExercises: [
                { key: 'eai-ex-decision-doc', title: 'Personal AI Workflow Rubric', prompt: 'Document 3 real workflows noting: model pattern, verification step, and privacy boundary.', difficulty: 'Easy', estimatedMinutes: 35, deliverable: 'Rubric markdown' },
              ],
              codingAssignments: [],
              questions: [
                {
                  id: 'eai-q-ps-1',
                  prompt: 'When you need an AI assistant to answer questions using policies updated every morning, which approach fits best?',
                  options: ['Fine-tune base weights every hour', 'Retrieval-Augmented Generation (RAG) with fresh index + citations', 'Raise temperature', 'Ask the model to guess'],
                  correctIndex: 1,
                  explanation: 'RAG injects fresh, access-controlled facts immediately with traceable citations and zero retraining.',
                },
              ],
              assessmentType: 'stage_assessment',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Write personal AI workflow rubric'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach workflow rubric evidence'],
              resources: [{ title: 'NIST AI Risk Management Framework', url: 'https://www.nist.gov/itl/ai-risk-management-framework', kind: 'Docs' }],
              commonMistakes: ['Pasting private tokens/env files into public chat tools', 'Over-engineering with agents when a 5-line prompt or SQL query suffices'],
              revisionQuestions: ['What is automation bias?', 'Give one task where fine-tuning beats RAG.'],
              estimatedMinutes: 95,
            },
          ],
        },
      ],
    },
  ],
};
