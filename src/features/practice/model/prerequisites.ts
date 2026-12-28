import type { PracticeTopic } from '@/features/practice/model/curriculum';
import type { TopicMastery } from '@/features/practice/model/mastery';

/** Foundation readiness unlocks recommendations. Explicit skips also unlock them. */
export function unmetPrerequisites(
  topic: PracticeTopic, masteries: ReadonlyMap<string, TopicMastery>, skipped: readonly string[] = [],
): string[] {
  const bypassed = new Set(skipped);
  return topic.prerequisites.filter(id => !bypassed.has(id) && (masteries.get(id)?.completedLevels ?? 0) < 1);
}
