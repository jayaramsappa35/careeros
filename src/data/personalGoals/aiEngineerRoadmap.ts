import type { PersonalGoalTemplate } from '../../types/personalGoals.ts';
import { AI_ROADMAP_STAGES_PART1 } from './aiRoadmapPart1.ts';
import { AI_ROADMAP_STAGE9 } from './aiRoadmapStage9.ts';
import { AI_ROADMAP_STAGES_PART2 } from './aiRoadmapPart2.ts';
import { AI_ROADMAP_PDF_ADDITIONS } from './aiRoadmapExtras.ts';

const BASE_AI_STAGES = [
  ...AI_ROADMAP_STAGES_PART1,
  AI_ROADMAP_STAGE9,
  ...AI_ROADMAP_STAGES_PART2,
];

export const GOAL_AI_ENGINEER_ROADMAP: PersonalGoalTemplate = {
  goalKey: 'goal-ai-engineer',
  title: 'Become an AI Engineer',
  description:
    'Complete 17-stage AI Engineering curriculum covering Python/Data Science, ML/DL math, LLM internals, Transformers, Pre-trained Models & APIs, Prompt/Context Engineering, RAG & Vector DBs, Fine-tuning & RL alignment, LLM Inference Engineering, Agents, Multimodal AI, Evals/Safety/Security, AI System Design, Tools, From-Scratch Builds, and Research Papers.',
  category: 'Personal Goal',
  priority: 'Critical',
  stages: BASE_AI_STAGES.map((st) => {
    const extras = AI_ROADMAP_PDF_ADDITIONS[st.stageKey] || [];
    if (extras.length === 0) return st;
    const seen = new Set(st.concepts.map((c) => c.conceptKey));
    return {
      ...st,
      concepts: [...st.concepts, ...extras.filter((e) => !seen.has(e.conceptKey))],
    };
  }),
};

/**
 * Maps legacy v1 AI Engineer concept keys -> new v2 concept keys so any prior
 * progress, notes, minutes, assessments, or verifications carry forward seamlessly.
 */
export const LEGACY_AI_CONCEPT_KEY_MAP: Record<string, string> = {
  'ai-c-py-functions': 'ai-c-python-foundations',
  'ai-c-py-structures': 'ai-c-python-foundations',
  'ai-c-py-files-async': 'ai-c-python-foundations',
  'ai-c-git-venv': 'ai-c-python-foundations',
  'ai-c-cli-apis': 'ai-c-python-foundations',
  'ai-c-jupyter-testing': 'ai-c-python-foundations',
  'ai-c-linalg': 'ai-c-numpy',
  'ai-c-calc-prob': 'ai-c-maths-gd',
  'ai-c-stats-distributions': 'ai-c-seaborn',
  'ai-c-pandas-eda': 'ai-c-pandas',
  'ai-c-splitting-leakage': 'ai-c-ml-overview',
  'ai-c-feature-eng': 'ai-c-pandas',
  'ai-c-ml-supervised': 'ai-c-sup-unsup',
  'ai-c-ml-metrics': 'ai-c-ml-overview',
  'ai-c-ml-unsupervised': 'ai-c-sup-unsup',
  'ai-c-pytorch-loop': 'ai-c-pytorch',
  'ai-c-dl-optimization': 'ai-c-dl-optimizers',
  'ai-c-dl-cnn-transfer': 'ai-c-dl-neural-networks',
  'ai-c-nlp-text': 'ai-c-tokenization',
  'ai-c-nlp-embeddings': 'ai-c-embeddings',
  'ai-c-nlp-ner-sentiment': 'ai-c-sup-unsup',
  'ai-c-attention': 'ai-c-attention-mech',
  'ai-c-llm-decoding': 'ai-c-inf-sampling',
  'ai-c-llm-finetune-vs-rag': 'ai-c-lora-qlora',
  'ai-c-genai-structured': 'ai-c-prompt-eng',
  'ai-c-genai-evals': 'ai-c-eval-llms-agents',
  'ai-c-genai-multimodal': 'ai-c-multimodal-ai',
  'ai-c-rag-pipeline': 'ai-c-rag',
  'ai-c-rag-indexing': 'ai-c-vector-dbs',
  'ai-c-rag-evaluation': 'ai-c-eval-llms-agents',
  'ai-c-agent-loops': 'ai-c-ai-agent',
  'ai-c-agent-memory': 'ai-c-agent-memory',
  'ai-c-agent-eval': 'ai-c-eval-llms-agents',
  'ai-c-prod-ops': 'ai-c-inf-autoscale-obs',
  'ai-c-prod-caching': 'ai-c-inf-prefix-caching',
  'ai-c-prod-deploy': 'ai-c-inf-vllm-engines',
};
