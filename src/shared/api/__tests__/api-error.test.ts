import { describe, expect, it } from 'vitest';
import { ApiError, isApiError, toApiError } from '@/shared/api/apiError';
import type { ApiErrorKind } from '@/shared/api/apiError';

type DetailPayload = string | ReadonlyArray<{ readonly msg: string }>;

interface FakeAxiosError {
  isAxiosError: true;
  message: string;
  code?: string;
  response?: {
    status: number;
    data: { detail: DetailPayload | undefined };
  };
}

function makeAxiosError(init: {
  status?: number;
  detail?: DetailPayload;
  code?: string;
  message?: string;
}): FakeAxiosError {
  const error: FakeAxiosError = {
    isAxiosError: true,
    message: init.message ?? 'Request failed with status code ' + (init.status ?? 0),
  };
  if (init.code !== undefined) {
    error.code = init.code;
  }
  if (init.status !== undefined) {
    error.response = { status: init.status, data: { detail: init.detail } };
  }
  return error;
}

const HTTP_STATUS_CASES: ReadonlyArray<{
  readonly status: number;
  readonly kind: ApiErrorKind;
}> = [
  { status: 404, kind: 'not-found' },
  { status: 502, kind: 'unreachable' },
  { status: 503, kind: 'unreachable' },
  { status: 504, kind: 'timeout' },
  { status: 429, kind: 'rate-limited' },
  { status: 500, kind: 'server' },
  { status: 422, kind: 'invalid' },
];

const RESPONSE_LESS_CODES = ['ECONNREFUSED', 'ERR_NETWORK', 'ERR_BAD_RESPONSE'] as const;

describe('toApiError', () => {
  it.each(HTTP_STATUS_CASES)('classifies HTTP $status as $kind', ({ status, kind }) => {
    const error = toApiError(makeAxiosError({ status }));

    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
  });

  it.each([400, 403, 405, 410])(
    'never reports HTTP %i as not-found, whatever the detail text says',
    (status) => {
      const error = toApiError(makeAxiosError({ status, detail: 'Codeforces user not found.' }));

      expect(error.kind).not.toBe('not-found');
      expect(error.status).toBe(status);
      expect(error.detail).toBe('codeforces user not found.');
    }
  );

  it('reports only HTTP 404 as not-found', () => {
    const error = toApiError(makeAxiosError({ status: 404, detail: 'User not found' }));

    expect(error.kind).toBe('not-found');
    expect(error.status).toBe(404);
  });

  it('keeps HTTP 400 invalid when the detail is unrelated to a missing user', () => {
    const error = toApiError(
      makeAxiosError({ status: 400, detail: 'Handle must contain 1 to 24 characters.' })
    );

    expect(error.kind).toBe('invalid');
    expect(error.status).toBe(400);
    expect(error.detail).toBe('handle must contain 1 to 24 characters.');
  });

  it('joins FastAPI 422 detail items into a single detail text', () => {
    const error = toApiError(
      makeAxiosError({
        status: 422,
        detail: [{ msg: 'Handle must contain 1 to 24 characters.' }, { msg: 'Handle is reserved.' }],
      })
    );

    expect(error.kind).toBe('invalid');
    expect(error.detail).toBe('handle must contain 1 to 24 characters. handle is reserved.');
  });

  it.each(RESPONSE_LESS_CODES)('classifies the response-less failure %s as unreachable', (code) => {
    const error = toApiError(makeAxiosError({ code, message: 'Network Error' }));

    expect(error.kind).toBe('unreachable');
    expect(error.status).toBeUndefined();
  });

  it('classifies an aborted request as timeout', () => {
    const error = toApiError(makeAxiosError({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' }));

    expect(error.kind).toBe('timeout');
    expect(error.status).toBeUndefined();
  });

  it('classifies a plain Error as unknown', () => {
    const error = toApiError(new Error('boom'));

    expect(error.kind).toBe('unknown');
    expect(isApiError(error)).toBe(true);
  });

  it('returns an existing ApiError unchanged', () => {
    const original = new ApiError({
      kind: 'unreachable',
      message: 'Backend is unreachable. It may be starting up.',
      status: 502,
    });

    const converted = toApiError(original);

    expect(converted).toBe(original);
    expect(converted.kind).toBe('unreachable');
    expect(converted.status).toBe(502);
  });

  it('classifies an add-friend conflict without losing the detail', () => {
    const error = toApiError(
      makeAxiosError({
        status: 409,
        detail: 'Friend list limit reached (50). Remove a friend before adding another.',
      }),
      'add'
    );

    expect(error.kind).not.toBe('unreachable');
    expect(error.status).toBe(409);
    expect(error.detail).toBe(
      'friend list limit reached (50). remove a friend before adding another.'
    );
  });

  it('classifies a remove-friend miss as not-found without losing the detail', () => {
    const error = toApiError(
      makeAxiosError({ status: 404, detail: 'Friend is not in this application-level list.' }),
      'remove'
    );

    expect(error.kind).toBe('not-found');
    expect(error.status).toBe(404);
    expect(error.detail).toBe('friend is not in this application-level list.');
  });
});

describe('isApiError', () => {
  it('accepts ApiError instances and rejects other values', () => {
    expect(isApiError(new ApiError({ kind: 'unknown', message: 'x' }))).toBe(true);
    expect(isApiError(new Error('x'))).toBe(false);
    expect(isApiError(undefined)).toBe(false);
  });
});
