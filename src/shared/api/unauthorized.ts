/**
 * A tiny registry for "the server rejected this request as unauthenticated".
 *
 * The API client owns the axios interceptor that detects a `401`; the account
 * store owns the state that has to be cleared. Keeping the bridge here means
 * neither module has to import the other, so there is no import cycle and no
 * risk of the client re-fetching after a rejection.
 *
 * A `401` never deletes anything server-side: it only clears the CLIENT's
 * signed-in state. The account's server-side data is left untouched.
 */

type UnauthorizedListener = () => void;

const listeners = new Set<UnauthorizedListener>();

/** Notify every subscriber that the server answered with `401`. */
export function notifyUnauthorized(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error('An unauthorized listener failed', error);
    }
  }
}

/** Subscribe to `401` responses. Returns an unsubscribe function. */
export function subscribeUnauthorized(listener: UnauthorizedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drop every subscriber. Used by the unit tests to isolate state. */
export function resetUnauthorizedListenersForTests(): void {
  listeners.clear();
}
