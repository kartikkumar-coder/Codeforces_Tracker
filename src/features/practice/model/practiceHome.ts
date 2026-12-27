import type { DailyPlan, TrainingTask } from '@/features/practice/model/trainingStore';

/** The saved checklist remains authoritative until the learner rebuilds it. */
export function nextTrainingTask(plan: DailyPlan, completed: readonly string[]): TrainingTask | undefined {
  const done = new Set(completed);
  return plan.tasks.find(task => !done.has(task.id));
}
