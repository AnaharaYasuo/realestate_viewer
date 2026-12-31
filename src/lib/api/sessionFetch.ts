export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface SessionFetcherOptions {
  /** Refreshes the HttpOnly Firebase session cookie via SDK refresh token. Returns true if renewed. */
  refreshSession: () => Promise<boolean>;
  /** Invoked once when 401 cannot be recovered (refresh token expired / revoked / signed out). */
  onSessionExpired?: () => void;
  fetchImpl?: FetchLike;
}

function mergeHeaders(base?: HeadersInit): Headers {
  const headers = new Headers(base);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  headers.set('X-Requested-With', 'estatescope-web');
  return headers;
}

/**
 * Wraps fetch with:
 * - Same-origin HttpOnly cookie credentials + CSRF custom header
 * - Single-flight 401 silent session refresh (concurrent 401s share a single refresh call)
 * - Automatic single retry after refresh succeeds
 */
export function createSessionFetcher(options: SessionFetcherOptions): FetchLike {
  const baseFetch: FetchLike =
    options.fetchImpl ?? ((input, init) => fetch(input, init));
  let inflightRefresh: Promise<boolean> | null = null;

  async function runSingleFlightRefresh(): Promise<boolean> {
    if (!inflightRefresh) {
      inflightRefresh = options
        .refreshSession()
        .catch(() => false)
        .finally(() => {
          inflightRefresh = null;
        });
    }
    return inflightRefresh;
  }

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const requestInit: RequestInit = {
      ...init,
      credentials: 'same-origin',
      headers: mergeHeaders(init?.headers),
    };

    const firstRes = await baseFetch(input, requestInit);
    if (firstRes.status !== 401) {
      return firstRes;
    }

    const refreshed = await runSingleFlightRefresh();
    if (!refreshed) {
      options.onSessionExpired?.();
      return firstRes;
    }

    const retryRes = await baseFetch(input, requestInit);
    if (retryRes.status === 401) {
      options.onSessionExpired?.();
    }
    return retryRes;
  };
}
