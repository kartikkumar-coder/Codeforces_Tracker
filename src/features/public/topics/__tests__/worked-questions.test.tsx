import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PublicTopicSite } from '@/features/public/topics/PublicTopicSite';
import { beginnerTopics, publicTopic, topicMetadata, topicPath, topicPracticePath } from '@/features/public/topics/publicTopics';
import { WORKED_QUESTIONS } from '@/features/public/topics/workedQuestions';

describe('public worked questions', () => {
  it('provides a question-led walkthrough for every featured beginner lesson', () => {
    for (const topic of beginnerTopics()) {
      const question = publicTopic(topic.id)?.workedQuestion;
      expect(question?.steps.length).toBeGreaterThanOrEqual(3);
      expect(question?.relatedTopicId).not.toBe(topic.id);
      if (!question) throw new Error('Missing beginner walkthrough');
      expect(topicMetadata({ kind: 'topic', id: topic.id }).description).toContain(question.question);
    }
  });

  it('links each original question to a real lesson and a relevant next topic', () => {
    render(<PublicTopicSite pathname="/topics/" />);
    const section = screen.getByRole('region', { name: 'Questions with worked answers' });
    expect(within(section).getAllByRole('link')).toHaveLength(WORKED_QUESTIONS.length);
    expect(new Set(WORKED_QUESTIONS.map(q => q.topicId)).size).toBe(WORKED_QUESTIONS.length);
    for (const question of WORKED_QUESTIONS) {
      expect(publicTopic(question.topicId)?.workedQuestion).toBe(question);
      expect(publicTopic(question.relatedTopicId)).toBeTruthy();
      expect(within(section).getByRole('link', { name: question.question }))
        .toHaveAttribute('href', topicPath(question.topicId) + '#worked-question');
    }
  });

  it.each(WORKED_QUESTIONS)('renders the $topicId walkthrough and optional answer', question => {
    render(<PublicTopicSite pathname={topicPath(question.topicId)} />);
    const section = screen.getByRole('region', { name: question.question });
    expect(section).toHaveAttribute('id', 'worked-question');
    expect(within(section).getByText(question.setup)).toBeVisible();
    expect(within(section).getAllByRole('listitem')).toHaveLength(question.steps.length);
    expect(within(section).getByRole('link', { name: "Practice this question's topic" }))
      .toHaveAttribute('href', topicPracticePath(question.topicId, 'foundation'));
    expect(within(section).getAllByRole('link')[0]).toHaveAttribute('href', topicPath(question.relatedTopicId));
    fireEvent.click(within(section).getByText('Try a related check'));
    expect(within(section).getByText(question.check)).toBeVisible();
    fireEvent.click(within(section).getByText('Show the answer'));
    expect(within(section).getByText(question.answer)).toBeVisible();
  });

  it('checks the range, search and graph example calculations independently', () => {
    const a = [4, -1, 3, 2];
    const prefix = [0];
    for (const value of a) prefix.push(prefix[prefix.length - 1] + value);
    expect(prefix).toEqual([0, 4, 3, 6, 8]);
    expect(prefix[4] - prefix[1]).toBe(4);
    expect(prefix[3] - prefix[2]).toBe(3);
    expect(prefix[2] - prefix[0]).toBe(3);
    const first = (threshold: number) => Array.from({ length: 10 }, (_, i) => i + 1).find(x => x * x >= threshold);
    expect(first(30)).toBe(6);
    expect(first(37)).toBe(7);
    const edges = [[1, 2], [1, 3], [2, 4], [3, 4]];
    const distance = new Map([[1, 0]]);
    const queue = [1];
    for (let i = 0; i < queue.length; i++) {
      const vertex = queue[i];
      for (const [a, b] of edges) {
        const next = a === vertex ? b : b === vertex ? a : null;
        if (next !== null && !distance.has(next)) {
          distance.set(next, distance.get(vertex)! + 1);
          queue.push(next);
        }
      }
    }
    expect([...distance.entries()]).toEqual([[1, 0], [2, 1], [3, 1], [4, 2]]);
    expect(distance.has(5)).toBe(false);
  });

  it('checks the beginner examples and their edge cases independently', () => {
    const changes = (values: number[]) => values.slice(1).filter((value, i) => value !== values[i]).length;
    expect(changes([3, 3, 1, 4, 4, 2])).toBe(3);
    expect(changes([5, 2, 2, 5])).toBe(2);
    expect(changes([])).toBe(0);
    expect(changes([1])).toBe(0);
    const pairs = (values: number[], target: number) => values.flatMap((a, i) =>
      values.flatMap((b, j) => j > i && a + b === target ? [[i, j]] : []));
    expect(pairs([4, 1, 6, 3], 7)).toEqual([[0, 3], [1, 2]]);
    expect(pairs([2, 2], 4)).toEqual([[0, 1]]);
    expect(pairs([2], 4)).toEqual([]);
    const differences = (values: number[]) => values.slice().sort((a, b) => a - b)
      .map((value, i, sorted) => i ? value - sorted[i - 1] : Infinity).slice(1);
    expect(differences([9, 2, 6, 3])).toEqual([1, 3, 3]);
    expect(Math.min(...differences([8, 8, 1]))).toBe(0);
  });
});
