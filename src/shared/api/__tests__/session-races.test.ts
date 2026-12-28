import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cfApi } from '@/shared/api/api';
import { resetAccountStoreForTests, useAccountStore } from '@/shared/state/accountStore';

const wire = (id: string) => ({ id, email: id + '@example.test', is_admin: false,
  created_at: '2026-01-01T00:00:00Z', last_login_at: null });

function response(config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse {
  return { config, data, status, statusText: String(status), headers: {} };
}

function unauthorized(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, response(config, {}, 401));
}

const originalAdapter = cfApi.client.defaults.adapter;
beforeEach(() => { resetAccountStoreForTests(); });
afterEach(() => { cfApi.client.defaults.adapter = originalAdapter; resetAccountStoreForTests(); });

describe('session response ordering', () => {
  it.each(['A', 'B'])('ignores an old 401 after re-login as %s', async next => {
    let rejectOld!: () => void;
    let started!: () => void;
    const ready = new Promise<void>(resolve => { started = resolve; });
    let loginId = 'A';
    const adapter: AxiosAdapter = async config => {
      if (config.url === '/auth/login') return response(config, { user: wire(loginId) });
      return new Promise((_resolve, reject) => {
        rejectOld = () => reject(unauthorized(config));
        started();
      });
    };
    cfApi.client.defaults.adapter = adapter;
    await useAccountStore.getState().loginAccount('a@example.test', 'password');
    const old = cfApi.client.get('/auth/me').catch(() => undefined);
    await ready;
    loginId = next;
    await useAccountStore.getState().loginAccount('next@example.test', 'password');
    rejectOld();
    await old;
    expect(useAccountStore.getState()).toMatchObject({ status: 'authenticated', account: { id: next } });
  });

  it('clears the current session on a current protected 401', async () => {
    cfApi.client.defaults.adapter = async config => {
      if (config.url === '/auth/login') return response(config, { user: wire('A') });
      throw unauthorized(config);
    };
    await useAccountStore.getState().loginAccount('a@example.test', 'password');
    await expect(cfApi.client.get('/auth/me')).rejects.toThrow();
    expect(useAccountStore.getState()).toMatchObject({ status: 'anonymous', account: null });
  });

  it.each(['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password'])(
    'does not clear a session for a credential failure at %s', async url => {
      cfApi.client.defaults.adapter = async config => {
        if (config.url === '/auth/login' && config.data.includes('good')) return response(config, { user: wire('A') });
        throw unauthorized(config);
      };
      await useAccountStore.getState().loginAccount('a@example.test', 'good password');
      await expect(cfApi.client.post(url, { password: 'wrong' })).rejects.toThrow();
      expect(useAccountStore.getState()).toMatchObject({ status: 'authenticated', account: { id: 'A' } });
    },
  );
});
