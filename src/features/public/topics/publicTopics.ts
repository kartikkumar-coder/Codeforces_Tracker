import { PRACTICE_TOPICS, type PracticeTopic } from '@/features/practice/model/curriculum';
import { MASTERY_STUDY } from '@/features/practice/model/masteryStudy';
import { STUDY_REASONING } from '@/features/practice/study/reasoning';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import { WORKED_QUESTIONS } from '@/features/public/topics/workedQuestions';

export type TopicRoute = { kind: 'index' } | { kind: 'topic'; id: string } | { kind: 'missing' };

export function topicPath(id: string): string {
  return `/topics/${id}/`;
}

export function topicPracticePath(id: string, level: MasteryLevel): string {
  const query = new URLSearchParams({ topic: id, level });
  return `/practice?${query}#practice-topic-problems`;
}

/** A suggested first pass through the foundations, in prerequisite order. */
export const BEGINNER_TOPIC_IDS = ['implementation', 'brute-force', 'sorting'] as const;

export function beginnerTopics(): PracticeTopic[] {
  return BEGINNER_TOPIC_IDS.flatMap(id => {
    const topic = PRACTICE_TOPICS.find(item => item.id === id);
    return topic ? [topic] : [];
  });
}

/** Only exact curated slugs can select a public lesson. */
export function parseTopicRoute(pathname: string): TopicRoute | null {
  if (pathname === '/topics' || pathname === '/topics/') return { kind: 'index' };
  if (!pathname.startsWith('/topics/')) return null;
  const match = /^\/topics\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(pathname);
  const id = match?.[1];
  return id && PRACTICE_TOPICS.some(topic => topic.id === id) ? { kind: 'topic', id } : { kind: 'missing' };
}

export function publicTopic(id: string) {
  const topic = PRACTICE_TOPICS.find(item => item.id === id);
  const study = MASTERY_STUDY[id];
  if (!topic || !study) return null;
  return { topic, study, check: STUDY_REASONING[id]?.checks.foundation,
    workedQuestion: WORKED_QUESTIONS.find(question => question.topicId === id) };
}

export function topicGroups(): { stage: string; topics: PracticeTopic[] }[] {
  return [...new Set(PRACTICE_TOPICS.map(topic => topic.stage))].map(stage => ({
    stage, topics: PRACTICE_TOPICS.filter(topic => topic.stage === stage),
  }));
}

export function topicMetadata(route: TopicRoute) {
  if (route.kind === 'index') return {
    title: 'Competitive programming topics | CF Tracker',
    description: 'Browse guided competitive programming lessons, worked examples and practice paths by topic.',
    path: '/topics/',
  };
  const lesson = route.kind === 'topic' ? publicTopic(route.id) : null;
  if (!lesson) return { title: 'Topic not found | CF Tracker', description: 'This topic is not in the public curriculum.', path: null };
  return { title: `${lesson.topic.title} lesson | CF Tracker`,
    description: lesson.workedQuestion ? lesson.workedQuestion.question + ' ' + lesson.topic.goal : lesson.topic.goal,
    path: topicPath(lesson.topic.id) };
}
