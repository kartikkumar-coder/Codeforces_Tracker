import { describe, expect, it } from 'vitest';
import { requestedTopic, updateTopicRequest } from '@/features/practice/model/topicRequest';

describe('public topic practice requests', () => {
  it('accepts only curated topics on the Practice route', () => {
    expect(requestedTopic('/practice', '?topic=prefix-sums')).toBe('prefix-sums');
    expect(requestedTopic('/practice/', '?topic=unknown')).toBeNull();
    expect(requestedTopic('/practice', '?topic=%2Fother')).toBeNull();
    expect(requestedTopic('/settings', '?topic=prefix-sums')).toBeNull();
  });

  it('updates only an existing topic parameter and preserves other URL state', () => {
    window.history.replaceState({ page: 'practice' }, '', '/practice?topic=prefix-sums&source=lesson#guide');
    try {
      updateTopicRequest('binary-search');
      expect(window.location.search).toBe('?topic=binary-search&source=lesson');
      expect(window.location.hash).toBe('#guide');
      expect(window.history.state).toEqual({ page: 'practice' });
      updateTopicRequest(null);
      expect(window.location.search).toBe('?source=lesson');
      updateTopicRequest('implementation');
      expect(window.location.search).toBe('?source=lesson');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});
