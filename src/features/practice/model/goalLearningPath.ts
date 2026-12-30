import { PRACTICE_TOPICS, type PracticeTopic } from '@/features/practice/model/curriculum';
import { MASTERY_LEVELS, masteryBand, type MasteryLevel, type TopicMastery } from '@/features/practice/model/mastery';
import { unmetPrerequisites } from '@/features/practice/model/prerequisites';
import { DIAGNOSTIC_PRACTICE_ITEMS } from '@/features/practice/study/diagnosticVariants';

export type LearningGoal = { kind: 'rating'; rating: number } | { kind: 'topic'; topicId: string };

const topics = new Map(PRACTICE_TOPICS.map(topic => [topic.id, topic]));

export function parseLearningGoal(value: unknown): LearningGoal | null {
  if (!value || typeof value !== 'object' || !('kind' in value)) return null;
  if (value.kind === 'rating' && 'rating' in value && typeof value.rating === 'number'
    && Number.isSafeInteger(value.rating) && value.rating >= 800 && value.rating <= 3500 && value.rating % 100 === 0) {
    return { kind: 'rating', rating: value.rating };
  }
  if (value.kind === 'topic' && 'topicId' in value && typeof value.topicId === 'string' && topics.has(value.topicId)) {
    return { kind: 'topic', topicId: value.topicId };
  }
  return null;
}

export interface DiagnosticQuestion {
  id: string;
  topicId: string;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

function question(topicId: string, prompt: string, options: readonly string[], correctIndex: number, explanation: string, variant = 1): DiagnosticQuestion {
  return { id: topicId + '-' + variant, topicId, prompt, options, correctIndex, explanation };
}

/** Short conceptual questions are guidance only and never count as solved problems. */
export const DIAGNOSTIC_QUESTIONS: readonly DiagnosticQuestion[] = [
  question('implementation', 'A zero-based array has n elements. What is its last valid index when n > 0?',
    ['n', 'n − 1', 'n + 1'], 1, 'The indices run from 0 through n − 1.'),
  question('brute-force', 'How many unordered pairs of distinct items are there among n items?',
    ['n(n − 1)/2', 'n²', '2n'], 0, 'Each pair is counted twice in n(n − 1).'),
  question('sorting', 'After sorting, how can you find whether any values repeat?',
    ['Compare adjacent values', 'Compare only endpoints', 'Check the middle value'], 0, 'Equal values are adjacent in sorted order.'),
  question('prefix-sums', 'For prefix[0] = 0 and prefix[i+1] = prefix[i] + a[i], what is the sum of a[l..r] inclusive?',
    ['prefix[r] − prefix[l]', 'prefix[r+1] − prefix[l]', 'prefix[r+1] + prefix[l]'], 1, 'Subtract the sum before l from the sum through r.'),
  question('two-pointers', 'In a sorted array, a pair sum is too small. Which pointer moves to increase it?',
    ['Move the left pointer right', 'Move the right pointer left', 'Either pointer'], 0, 'Moving the left pointer right can increase the sum.'),
  question('binary-search', 'What property is needed to binary search for a true boundary?',
    ['All values are distinct', 'The predicate is monotone', 'The answer is even'], 1, 'A monotone predicate changes from false to true at most once.'),
  question('greedy', 'What helps justify a greedy choice for an optimization problem?',
    ['It works on one example', 'It always chooses the largest item', 'An exchange argument proves it safe'], 2, 'An exchange argument can transform an optimal solution to use the choice.'),
  question('data-structures', 'Which structure removes the most recently added item first?',
    ['Queue', 'Stack', 'Set'], 1, 'A stack follows last in, first out.'),
  question('backtracking', 'After exploring one branch with a mutable choice, what should happen before the next branch?',
    ['Keep every change', 'Restore the prior state', 'Restart the entire search'], 1, 'Undoing the choice prevents one branch from affecting another.'),
  question('number-theory', 'What does gcd(a, b) equal when b > 0?',
    ['gcd(b, a mod b)', 'gcd(a + b, b + 1)', 'a × b'], 0, 'Euclid’s algorithm preserves the greatest common divisor under this replacement.'),
  question('strings', 'What is a direct way to test whether two strings are anagrams?',
    ['Compare their first characters', 'Compare character frequencies', 'Compare only their lengths'], 1, 'Anagrams have the same count of each character.'),
  question('graphs', 'In an unweighted graph, which traversal finds the fewest edges from a start?',
    ['Breadth first search', 'Any depth first search', 'Sorting vertices'], 0, 'Breadth first search visits vertices in increasing edge distance.'),
  question('trees', 'A tree has n vertices. How many edges does it have?',
    ['n', 'n − 1', '2n'], 1, 'A connected acyclic tree with n vertices has n − 1 edges.'),
  question('shortest-paths', 'When is standard Dijkstra’s algorithm guaranteed to work?',
    ['All edge weights are nonnegative', 'Every edge weight is negative', 'Only when the graph is a tree'], 0, 'Nonnegative weights make a settled shortest distance final.'),
  question('dsu', 'What does path compression do in a disjoint set union?',
    ['Sort all edges', 'Point visited nodes toward their root', 'Split every set'], 1, 'Compression shortens future find operations.'),
  question('dp', 'What must a dynamic programming state describe?',
    ['Only the final answer', 'A subproblem sufficient for transitions', 'Every possible input at once'], 1, 'A state records the information needed to combine subproblems.'),
  question('bitmasks', 'How do you test whether bit i is set in mask?',
    ['(mask & (1 << i)) != 0', '(mask | (1 << i)) == 0', 'mask + i == 0'], 0, 'Bitwise AND isolates the bit at position i.'),
  question('combinatorics', 'How many ways can you choose one of n distinct items?',
    ['n!', 'n', 'n²'], 1, 'Each of the n items is one possible choice.'),
  question('segment-tree', 'Which operation can a basic sum segment tree support efficiently?',
    ['Point updates and range sums', 'Only full array sorting', 'Finding all permutations'], 0, 'A segment tree combines interval sums and updates a root path.'),
  question('divide-conquer', 'What is the key step after solving independent halves in merge sort?',
    ['Discard one half', 'Merge the sorted halves', 'Try every permutation'], 1, 'Merging produces the sorted result for the full interval.'),
];

/** Additional application questions retain the IDs used by existing saved diagnostics. */
export const DIAGNOSTIC_VARIANTS: readonly DiagnosticQuestion[] = [
  question('implementation', 'A loop starts at i = 0 and runs while i < 3, increasing i by 1 each time. Which indices are visited?',
    ['0, 1, 2', '1, 2, 3', '0, 1, 2, 3'], 0, 'The condition is checked before each iteration. The loop stops when i reaches 3.', 2),
  question('implementation', 'A running total starts at 5. The next values are −2 and 4. What is the total after processing both?',
    ['7', '3', '11'], 0, 'Update the total in order. 5 − 2 = 3, then 3 + 4 = 7.', 3),
  question('sorting', 'After sorting [4, 2, 4, 1], which positions should you compare to detect the duplicate?',
    ['The first and last', 'The last two', 'The first two'], 1, 'The sorted array is [1, 2, 4, 4], so the last two values match.', 2),
  question('sorting', 'You sort pairs by score and need to report the original position of each item. What should you keep with each score?',
    ['Only the number of items', 'The largest score', 'Its original index'], 2, 'Store the original index alongside each score before sorting.', 3),
  ...Object.entries(DIAGNOSTIC_PRACTICE_ITEMS).flatMap(([topicId, items]) => items.map((item, index) => {
    const position = (topicId.length + index) % 3;
    const options = [...item.alternatives];
    options.splice(position, 0, item.correct);
    return question(topicId, item.prompt, options, position, item.explanation, index + 2);
  })),
];

const diagnosticBank = [...DIAGNOSTIC_QUESTIONS, ...DIAGNOSTIC_VARIANTS];
const diagnosticById = new Map(diagnosticBank.map(item => [item.id, item]));

export interface DiagnosticAnswer { questionId: string; optionIndex: number }
export interface DiagnosticResult { answers: DiagnosticAnswer[]; completedAt: number }

export function parseDiagnosticResult(value: unknown): DiagnosticResult | null {
  if (!value || typeof value !== 'object' || !('answers' in value) || !Array.isArray(value.answers)
    || !('completedAt' in value) || typeof value.completedAt !== 'number'
    || !Number.isSafeInteger(value.completedAt) || value.completedAt < 0 || value.completedAt > 8_640_000_000_000_000
    || value.answers.length === 0 || value.answers.length > 5) return null;
  const answers: DiagnosticAnswer[] = [];
  const seen = new Set<string>();
  for (const answer of value.answers as unknown[]) {
    if (!answer || typeof answer !== 'object' || !('questionId' in answer) || typeof answer.questionId !== 'string'
      || !('optionIndex' in answer) || typeof answer.optionIndex !== 'number' || !Number.isInteger(answer.optionIndex)) return null;
    const item = diagnosticById.get(answer.questionId);
    if (!item || seen.has(item.topicId) || answer.optionIndex < 0 || answer.optionIndex >= item.options.length) return null;
    seen.add(item.topicId);
    answers.push({ questionId: item.id, optionIndex: answer.optionIndex });
  }
  return { answers, completedAt: value.completedAt };
}

export function getDiagnosticSummary(answers: readonly DiagnosticAnswer[]) {
  const valid = parseDiagnosticResult({ answers, completedAt: 0 });
  const entries = valid?.answers ?? [];
  let correct = 0;
  const weakTopicIds: string[] = [];
  for (const answer of entries) {
    const item = diagnosticById.get(answer.questionId)!;
    if (item.correctIndex === answer.optionIndex) correct++;
    else weakTopicIds.push(item.topicId);
  }
  return { answered: entries.length, correct, weakTopicIds, confidence: entries.length >= 4 ? 'medium' as const : 'low' as const };
}

/** Select up to five questions, prioritizing prerequisites and the chosen topic. */
export function getDiagnosticQuestions(goal: LearningGoal, previous: DiagnosticResult | null = null): DiagnosticQuestion[] {
  const selected = parseLearningGoal(goal);
  if (!selected) return [];
  const ordered: string[] = [];
  const prior = previous ? parseDiagnosticResult(previous) : null;
  const selectVariant = (base: DiagnosticQuestion): DiagnosticQuestion => {
    const last = prior?.answers.map(answer => diagnosticById.get(answer.questionId)).find(item => item?.topicId === base.topicId);
    if (!last) return base;
    const variants = diagnosticBank.filter(item => item.topicId === base.topicId);
    return variants[(variants.findIndex(item => item.id === last.id) + 1) % variants.length] ?? base;
  };
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const topic = topics.get(id);
    if (!topic) return;
    for (const prerequisite of topic.prerequisites) visit(prerequisite);
    ordered.push(id);
  };
  if (selected.kind === 'topic') {
    visit(selected.topicId);
    // Keep the target and its immediate prerequisites when the chain exceeds the budget.
    let focused = ordered;
    if (ordered.length > 5) {
      const priority = new Set([selected.topicId, ...(topics.get(selected.topicId)?.prerequisites ?? [])]);
      for (const id of ordered) {
        if (priority.size >= 5) break;
        priority.add(id);
      }
      focused = ordered.filter(id => priority.has(id)).slice(0, 5);
    }
    const rest = PRACTICE_TOPICS.map(t => t.id).filter(id => !focused.includes(id));
    return [...focused, ...rest].slice(0, 5).map(id => DIAGNOSTIC_QUESTIONS.find(q => q.topicId === id)!).filter(Boolean).map(selectVariant);
  }
  const eligible = DIAGNOSTIC_QUESTIONS
    .filter(q => (topics.get(q.topicId)?.minimumRating ?? Infinity) <= selected.rating)
    .sort((a, b) => topics.get(a.topicId)!.minimumRating - topics.get(b.topicId)!.minimumRating);
  if (eligible.length <= 5) return eligible.map(selectVariant);
  // Sample across the eligible range so higher goals also assess later topics.
  return Array.from({ length: 5 }, (_, index) => selectVariant(eligible[Math.round(index * (eligible.length - 1) / 4)]));
}

export interface GoalPathStep {
  topicId: string;
  level: MasteryLevel;
  ready: boolean;
  available: boolean;
  blockedBy: string[];
  reason: string;
}

interface PathInput {
  goal: LearningGoal;
  masteries: ReadonlyMap<string, TopicMastery>;
  diagnostic?: DiagnosticResult | null;
  availableTopicIds?: ReadonlySet<string>;
  skipped?: readonly string[];
  includeCompleted?: boolean;
}

/** Build a prerequisite ordered path. A quiz can prioritize a topic, never mark it mastered. */
export function getGoalLearningPath({ goal, masteries, diagnostic, availableTopicIds, skipped = [], includeCompleted = false }: PathInput): GoalPathStep[] {
  const selected = parseLearningGoal(goal);
  if (!selected) return [];
  const result = diagnostic ? parseDiagnosticResult(diagnostic) : null;
  const weak = new Set(getDiagnosticSummary(result?.answers ?? []).weakTopicIds);
  const candidates: PracticeTopic[] = selected.kind === 'topic'
    ? [topics.get(selected.topicId)!]
    : PRACTICE_TOPICS.filter(t => t.minimumRating <= selected.rating);
  const ordered: PracticeTopic[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (topic: PracticeTopic) => {
    if (visited.has(topic.id) || visiting.has(topic.id)) return;
    visiting.add(topic.id);
    for (const id of topic.prerequisites) {
      const prerequisite = topics.get(id);
      if (prerequisite) visit(prerequisite);
    }
    visiting.delete(topic.id);
    visited.add(topic.id);
    ordered.push(topic);
  };
  // Prioritize diagnostic gaps while preserving prerequisite order and curriculum tie breaks.
  for (const topic of [...candidates].sort((a, b) => Number(weak.has(b.id)) - Number(weak.has(a.id)))) visit(topic);
  const requiredLevels = (topic: PracticeTopic) => selected.kind === 'topic'
    ? topic.id === selected.topicId ? MASTERY_LEVELS.length : 1
    : Math.max(1, MASTERY_LEVELS.findIndex(level => level.id === masteryBand(topic, selected.rating)) + 1);
  return ordered.filter(topic => !skipped.includes(topic.id) && (includeCompleted || (masteries.get(topic.id)?.completedLevels ?? 0) < requiredLevels(topic))).map(topic => {
    const blockedBy = unmetPrerequisites(topic, masteries, skipped);
    const level = masteries.get(topic.id)?.nextLevel ?? 'foundation';
    const available = availableTopicIds ? availableTopicIds.has(topic.id) : true;
    const reason = blockedBy.length ? 'Complete the foundation for ' + blockedBy.map(id => topics.get(id)?.title ?? id).join(', ') + ' first.'
      : weak.has(topic.id) ? 'Your diagnostic suggests reviewing this topic.'
      : selected.kind === 'topic' && selected.topicId === topic.id ? 'This topic is your selected goal.'
      : 'This topic supports your rating goal or its prerequisites.';
    return { topicId: topic.id, level, ready: blockedBy.length === 0, available, blockedBy, reason };
  });
}

/** Offer a voluntary fresh check when completed milestones rely on self-reports. */
export function getGoalEvidenceReview(input: Omit<PathInput, 'includeCompleted'>): { topicId: string; level: MasteryLevel } | null {
  const candidates = getGoalLearningPath({ ...input, includeCompleted: true }).filter(step => {
    const mastery = input.masteries.get(step.topicId);
    return step.ready && !!mastery && mastery.completedLevels > 0 && mastery.selfReported > 0;
  });
  const fraction = (id: string) => {
    const mastery = input.masteries.get(id)!;
    return mastery.accepted / Math.max(1, mastery.total);
  };
  const first = candidates.sort((a, b) => fraction(a.topicId) - fraction(b.topicId))[0];
  if (!first) return null;
  const completed = input.masteries.get(first.topicId)!.completedLevels;
  return { topicId: first.topicId, level: MASTERY_LEVELS[Math.min(completed, MASTERY_LEVELS.length) - 1].id };
}
