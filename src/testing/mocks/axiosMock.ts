export interface MockConfig {
  url?: string;
  baseURL?: string;
  method?: string;
  data?: unknown;
  headers?: Record<string, unknown>;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  withCredentials?: boolean;
}

export interface MockRequest {
  method: string;
  url: string;
  body: unknown;
  config: MockConfig;
}

export interface MockResponse {
  status: number;
  data: unknown;
  headers?: Record<string, unknown>;
}

export interface AxiosMockState {
  requests: MockRequest[];
  handle: (request: MockRequest) => MockResponse | Promise<MockResponse>;
  reset: () => void;
}

interface ResponseHandler {
  onFulfilled?: (response: unknown) => unknown;
  onRejected?: (error: unknown) => unknown;
}

export interface AxiosMock {
  axios: unknown;
  state: AxiosMockState;
}

export function createAxiosMock(): AxiosMock {
  const requestHandlers: Array<(config: MockConfig) => MockConfig> = [];
  const responseHandlers: ResponseHandler[] = [];

  const state: AxiosMockState = {
    requests: [],
    handle: () => ({ status: 200, data: { success: true, data: [] } }),
    reset: () => {
      state.requests.length = 0;
    },
  };

  async function dispatch(method: string, url: string, body: unknown, config: MockConfig): Promise<unknown> {
    let merged: MockConfig = { ...config, url, method, data: body };
    for (const handler of requestHandlers) {
      merged = handler(merged);
    }

    const request: MockRequest = { method, url, body, config: merged };
    state.requests.push(request);

    const result = await state.handle(request);
    const response = {
      data: result.data,
      status: result.status,
      statusText: result.status === 200 ? 'OK' : 'Error',
      headers: result.headers ?? {},
      config: merged,
    };

    if (result.status >= 200 && result.status < 300) {
      let value: unknown = response;
      for (const handler of responseHandlers) {
        if (handler.onFulfilled) value = handler.onFulfilled(value);
      }
      return value;
    }

    const error = {
      isAxiosError: true,
      name: 'AxiosError',
      message: `Request failed with status code ${result.status}`,
      code: 'ERR_BAD_REQUEST',
      response,
      config: merged,
    };

    for (const handler of responseHandlers) {
      if (!handler.onRejected) continue;
      const outcome = await handler.onRejected(error);
      if (outcome instanceof Error) throw outcome;
      throw new Error('The rejected response was not an Error');
    }
    throw error;
  }

  const client = {
    defaults: { baseURL: '/api', timeout: 30000, headers: {} },
    interceptors: {
      request: {
        use: (handler: (config: MockConfig) => MockConfig) => {
          requestHandlers.push(handler);
          return handler;
        },
      },
      response: {
        use: (onFulfilled?: (response: unknown) => unknown, onRejected?: (error: unknown) => unknown) => {
          responseHandlers.push({ onFulfilled, onRejected });
          return onFulfilled;
        },
      },
    },
    request: dispatch,
    get: (url: string, config?: MockConfig) => dispatch('get', url, undefined, config ?? {}),
    post: (url: string, body?: unknown, config?: MockConfig) => dispatch('post', url, body, config ?? {}),
    put: (url: string, body?: unknown, config?: MockConfig) => dispatch('put', url, body, config ?? {}),
    delete: (url: string, config?: MockConfig) => dispatch('delete', url, undefined, config ?? {}),
  };

  const axios = {
    create: () => client,
    isAxiosError: (payload: unknown) =>
      typeof payload === 'object' && payload !== null && 'isAxiosError' in payload && payload.isAxiosError === true,
  };

  return { axios, state };
}
