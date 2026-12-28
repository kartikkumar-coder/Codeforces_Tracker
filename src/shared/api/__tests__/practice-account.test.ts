import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';
import { createAxiosMock } from '@/testing/mocks/axiosMock';

const mocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));
vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/testing/mocks/axiosMock');
  mocks.current = create();
  return { default: mocks.current.axios };
});
function mock() {
  if (!mocks.current) throw new Error('Missing Axios mock');
  return mocks.current.state;
}

beforeEach(() => {
  mock().reset();
  mock().handle = () => ({ status: 200, data: { success: true, data: { items: [], saved: 0, solved: 0 } } });
});

describe('practice account binding', () => {
  it('sends the expected account on every queue request', async () => {
    const item = { contestId: 2001, index: 'A', name: 'Fixture', solved: false };
    await cfApi.listPractice('tourist', 'account-a');
    await cfApi.getPracticeProgress('tourist', 'account-a');
    await cfApi.savePractice('tourist', 'account-a', item);
    await cfApi.markPracticeSolved('tourist', 'account-a', { ...item, solved: true });
    await cfApi.removePractice('tourist', 'account-a', 2001, 'A');
    expect(mock().requests.map(request => [request.method, request.url, request.config.headers])).toEqual([
      ['get', '/auth/practice/tourist', { 'X-Practice-Account': 'account-a' }],
      ['get', '/auth/practice/tourist/progress', { 'X-Practice-Account': 'account-a' }],
      ['post', '/auth/practice/tourist', { 'X-Practice-Account': 'account-a' }],
      ['put', '/auth/practice/tourist/solved', { 'X-Practice-Account': 'account-a' }],
      ['delete', '/auth/practice/tourist/2001/A', { 'X-Practice-Account': 'account-a' }],
    ]);
  });

  it('propagates an account mismatch instead of treating it as a saved queue', async () => {
    mock().handle = () => ({ status: 412, data: { detail: 'Account changed.' } });
    await expect(cfApi.savePractice('tourist', 'account-a', { contestId: 1, index: 'A', name: 'Fixture', solved: false })).rejects.toBeTruthy();
    expect(mock().requests).toHaveLength(1);
  });
});
