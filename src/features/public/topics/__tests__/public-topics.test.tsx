import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { beginnerTopics, parseTopicRoute, publicTopic, topicGroups, topicMetadata, topicPath } from '@/features/public/topics/publicTopics';
import { PublicTopicSite } from '@/features/public/topics/PublicTopicSite';

describe('public curriculum', () => {
  it('offers a real beginner route with prerequisites already introduced', () => {
    const starters = beginnerTopics();
    expect(starters.map(topic => topic.id)).toEqual(['implementation', 'brute-force', 'sorting']);
    const introduced = new Set<string>();
    for (const topic of starters) {
      expect(topic.prerequisites.every(id => introduced.has(id))).toBe(true);
      introduced.add(topic.id);
    }
    render(<PublicTopicSite pathname="/topics/" />);
    const section = screen.getByRole('region', { name: 'Start here if you’re new' });
    expect(section).toHaveAttribute('id', 'start-here');
    expect(within(section).getAllByRole('link').map(link => link.getAttribute('href')))
      .toEqual(starters.map(topic => topicPath(topic.id)));
  });

  it('has a complete, uniquely addressable lesson and metadata for every curated topic', () => {
    const ids = new Set(PRACTICE_TOPICS.map(topic => topic.id));
    expect(ids.size).toBe(PRACTICE_TOPICS.length);
    expect(topicGroups().flatMap(group => group.topics)).toHaveLength(ids.size);
    const titles = new Set<string>();
    for (const topic of PRACTICE_TOPICS) {
      expect(topic.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(topic.prerequisites.every(id => ids.has(id))).toBe(true);
      const route = parseTopicRoute(topicPath(topic.id));
      expect(route).toEqual({ kind: 'topic', id: topic.id });
      const lesson = publicTopic(topic.id);
      expect(lesson?.study.foundation.theory.length).toBeGreaterThan(0);
      expect(lesson?.study.foundation.example.length).toBeGreaterThan(0);
      expect(lesson?.check?.explanation).toBeTruthy();
      if (!route) throw new Error('Expected a topic route');
      const metadata = topicMetadata(route);
      expect(metadata.path).toBe(topicPath(topic.id));
      expect(metadata.description).toBe(lesson?.workedQuestion
        ? lesson.workedQuestion.question + ' ' + topic.goal : topic.goal);
      titles.add(metadata.title);
    }
    expect(titles.size).toBe(ids.size);
  });

  it('rejects unknown and malformed paths without selecting an arbitrary lesson', () => {
    expect(parseTopicRoute('/topics')).toEqual({ kind: 'index' });
    expect(parseTopicRoute('/topics/prefix-sums')).toEqual({ kind: 'topic', id: 'prefix-sums' });
    for (const path of ['/topics/unknown/', '/topics/Prefix-sums/', '/topics/prefix-sums/extra', '/topics/%2F/']) {
      expect(parseTopicRoute(path)).toEqual({ kind: 'missing' });
    }
    expect(parseTopicRoute('/topics-other')).toBeNull();
    expect(topicMetadata({ kind: 'missing' }).path).toBeNull();
  });

  it('renders navigable lessons with real explanations and keyboard disclosure controls', () => {
    const view = render(<PublicTopicSite pathname="/topics/" />);
    expect(screen.getAllByRole('link', { name: /Answer repeated range sum queries/ })[0]).toHaveAttribute('href', '/topics/prefix-sums/');
    view.rerender(<PublicTopicSite pathname="/topics/prefix-sums/" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Prefix sums' })).toBeVisible();
    expect(screen.getByText('Try this first.').parentElement).toHaveTextContent(publicTopic('prefix-sums')!.study.foundation.practice);
    expect(screen.getByRole('link', { name: 'Practice Prefix sums' })).toHaveAttribute('href', '/practice?topic=prefix-sums&level=foundation#practice-topic-problems');
    expect(screen.getByRole('link', { name: 'Practice developing Prefix sums' })).toHaveAttribute('href', '/practice?topic=prefix-sums&level=developing#practice-topic-problems');
    const hint = screen.getByText('Show a hint');
    fireEvent.click(hint);
    expect(hint.closest('details')).toHaveAttribute('open');
    expect(within(screen.getByRole('navigation', { name: 'Related topics' })).getByRole('link', { name: 'Implementation' })).toHaveAttribute('href', '/topics/implementation/');
    view.rerender(<PublicTopicSite pathname="/topics/no-such-topic/" />);
    expect(screen.getByRole('heading', { name: 'Topic not found' })).toBeVisible();
  });
});
