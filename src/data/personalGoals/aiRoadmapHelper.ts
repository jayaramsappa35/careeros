import type { ConceptTemplate } from '../../types/personalGoals.ts';

export interface AiConceptInput {
  key: string;
  title: string;
  explain: string;
  why: string;
  prereqs: string[];
  learn: string[];
  examples: string[];
  task: string[];
  mistakes: string[];
  outcome: string;
  checklist: string[];
  criteria?: string[];
  quiz: [string, [string, string, string, string], 0 | 1 | 2 | 3, string];
  mins?: number;
}

export function aiConcept(i: AiConceptInput): ConceptTemplate {
  const [miniCheckQuestion, miniCheckOptions, miniCheckCorrectIndex, miniCheckExplanation] = i.quiz;
  return {
    conceptKey: i.key,
    title: i.title,
    simpleExplanation: i.explain,
    whyLearn: i.why,
    prerequisites: i.prereqs,
    smallerConcepts: i.learn,
    practicalExamples: i.examples,
    exercises: i.task,
    commonMistakes: i.mistakes,
    expectedOutcome: i.outcome,
    outcomeChecklist: i.checklist,
    completionCriteria: i.criteria || [
      'Summarize the concept accurately in your own notes',
      'Complete the hands-on practice task with concrete output',
      'Pass the outcome verification check inside the Done flow',
    ],
    miniCheckQuestion,
    miniCheckOptions,
    miniCheckCorrectIndex,
    miniCheckExplanation,
    estimatedMinutes: i.mins ?? 45,
  };
}
