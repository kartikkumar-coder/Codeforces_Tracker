import axios from 'axios';

export type ApiErrorKind =
  | 'not-found'
  | 'unreachable'
  | 'server'
  | 'timeout'
  | 'rate-limited'
  | 'invalid'
  | 'unknown';

interface ApiErrorInit {
  kind: ApiErrorKind;
  message: string;
  status?: number;
  detail?: string;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly detail?: string;

  constructor(init: ApiErrorInit) {
    super(init.message, { cause: init.cause });
    this.name = 'ApiError';
    this.kind = init.kind;
    this.status = init.status;
    this.detail = init.detail;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

type FriendAction = 'add' | 'remove';

interface ApiErrorResponseData {
  readonly detail?: unknown;
}

const MESSAGES = {
  rateLimited: 'Too many requests. Please wait a moment.',
  server: 'Server error. Please try again later.',
  timeout: 'Request timed out. Please try again.',
  unreachable: 'Backend is unreachable. It may be starting up.',
  notFound: 'User not found. Please check the handle.',
  invalidHandle: 'Enter a valid Codeforces handle.',
  invalidRequest: 'Invalid request.',
  unexpected: 'An unexpected error occurred.',
  friendLimitReached: 'Friend list limit reached (50). Remove a friend before adding another.',
  friendAlreadyAdded: 'This handle is already in the application-level friend list.',
  friendSelfAdd: 'You cannot add your own handle.',
  friendNotInList: 'This handle is not in the application-level friend list.',
} as const;

export const BACKEND_UNAVAILABLE_MESSAGE = MESSAGES.unreachable;
export const USER_NOT_FOUND_MESSAGE = MESSAGES.notFound;

function extractDetail(detailValue: unknown): string {
  if (typeof detailValue === 'string') {
    return detailValue.toLowerCase();
  }
  if (Array.isArray(detailValue)) {
    const items: unknown[] = detailValue;
    return items
      .map((item) => {
        if (
          typeof item === 'object' &&
          item !== null &&
          'msg' in item &&
          typeof item.msg === 'string'
        ) {
          return item.msg;
        }
        return '';
      })
      .filter((message) => message.length > 0)
      .join(' ')
      .toLowerCase();
  }
  return '';
}

function classify(
  status: number | undefined,
  detail: string,
  code: string | undefined,
  hasResponse: boolean
): ApiErrorKind {
  if (code === 'ECONNABORTED') return 'timeout';
  if (!hasResponse) return 'unreachable';

  switch (status) {
    case 404:
      return 'not-found';
    case 502:
    case 503:
      return 'unreachable';
    case 504:
      return 'timeout';
    case 429:
      return 'rate-limited';
    case 500:
      return 'server';
    case 422:
      return 'invalid';
    case 400:
      return 'invalid';
    default:
      if (status !== undefined && status >= 500) return 'server';
      if (detail.includes('rate limit')) return 'rate-limited';
      return 'unknown';
  }
}

function messageFor(
  kind: ApiErrorKind,
  status: number | undefined,
  detail: string,
  friendAction: FriendAction | undefined,
  originalMessage: string | undefined
): string {
  if (friendAction === 'add') {
    if (status === 409) {
      return detail.includes('limit reached')
        ? MESSAGES.friendLimitReached
        : MESSAGES.friendAlreadyAdded;
    }
    if (status === 400 && detail.includes('cannot be added to its own')) {
      return MESSAGES.friendSelfAdd;
    }
    if (status === 404) {
      return MESSAGES.notFound;
    }
  }
  if (friendAction === 'remove' && status === 404) {
    return MESSAGES.friendNotInList;
  }

  switch (kind) {
    case 'rate-limited':
      return MESSAGES.rateLimited;
    case 'server':
      return MESSAGES.server;
    case 'timeout':
      return MESSAGES.timeout;
    case 'unreachable':
      return MESSAGES.unreachable;
    case 'not-found':
      return MESSAGES.notFound;
    case 'invalid':
      return status === 422 ? MESSAGES.invalidHandle : MESSAGES.invalidRequest;
    case 'unknown':
      return originalMessage !== undefined && originalMessage.length > 0
        ? originalMessage
        : MESSAGES.unexpected;
  }
}

export function toApiError(error: unknown, friendAction?: 'add' | 'remove'): ApiError {
  if (isApiError(error)) {
    return error;
  }

  if (!axios.isAxiosError(error)) {
    const originalMessage = error instanceof Error ? error.message : undefined;
    return new ApiError({
      kind: 'unknown',
      message: messageFor('unknown', undefined, '', friendAction, originalMessage),
      cause: error,
    });
  }

  const status = error.response?.status;
  const responseData: ApiErrorResponseData | undefined = error.response?.data;
  const detail = extractDetail(responseData?.detail);
  const kind = classify(status, detail, error.code, error.response !== undefined);
  const message = messageFor(kind, status, detail, friendAction, error.message);

  return new ApiError({
    kind,
    message,
    status,
    detail: detail.length > 0 ? detail : undefined,
    cause: error,
  });
}
