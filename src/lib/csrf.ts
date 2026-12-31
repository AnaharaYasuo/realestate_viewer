const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface OriginCheckRequestLike {
  method: string;
  url?: string;
  nextUrl?: { origin?: string };
  headers: { get(name: string): string | null };
}

export function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

export function isSameOriginRequest(
  req: OriginCheckRequestLike,
  options?: { appOrigin?: string; nodeEnv?: string }
): boolean {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return true;
  }

  const appOriginRaw = options?.appOrigin ?? process.env.APP_ORIGIN?.trim();
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV;

  const configuredOrigin = normalizeOrigin(appOriginRaw);
  const requestOrigin = normalizeOrigin(req.nextUrl?.origin || req.url);
  const hostHeader = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const protoHeader =
    req.headers.get('x-forwarded-proto') || (nodeEnv === 'production' ? 'https' : 'http');
  const derivedOrigin = hostHeader ? normalizeOrigin(`${protoHeader}://${hostHeader}`) : null;

  const allowedOrigins = new Set<string>(
    [configuredOrigin, requestOrigin, derivedOrigin].filter((v): v is string => Boolean(v))
  );

  const incomingOrigin = normalizeOrigin(req.headers.get('origin'));
  if (incomingOrigin) {
    return allowedOrigins.has(incomingOrigin);
  }

  const incomingReferer = normalizeOrigin(req.headers.get('referer'));
  if (incomingReferer) {
    return allowedOrigins.has(incomingReferer);
  }

  // Fallback for non-browser / same-site requests with explicit custom header
  return req.headers.get('x-requested-with') === 'estatescope-web';
}
