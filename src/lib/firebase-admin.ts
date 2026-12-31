import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

const globalForFirebaseAdmin = globalThis as unknown as {
  __estateScopeFirebaseAdminApp?: App;
};

function stripSurroundingQuotes(raw: string): string {
  const isDoubleQuoted = raw.startsWith('"') && raw.endsWith('"');
  const isSingleQuoted = raw.startsWith("'") && raw.endsWith("'");
  return isDoubleQuoted || isSingleQuoted ? raw.slice(1, -1).trim() : raw;
}

function decodeServiceAccountText(raw: string): string | null {
  const text = stripSurroundingQuotes(raw);
  if (text.startsWith('{')) return text;
  try {
    const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
    return decoded.startsWith('{') ? decoded : null;
  } catch {
    return null;
  }
}

function parseServiceAccountFromEnv(): {
  projectId?: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const raw = process.env.GCP_SERVICE_ACCOUNT_KEY_JSON?.trim();
  if (!raw) return null;
  const text = decodeServiceAccountText(raw);
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
    const privateKey =
      typeof parsed.private_key === 'string'
        ? parsed.private_key.replaceAll('\\n', '\n').trim()
        : '';
    const projectId = typeof parsed.project_id === 'string' ? parsed.project_id.trim() : undefined;
    if (!clientEmail || !privateKey) return null;
    return { projectId, clientEmail, privateKey };
  } catch {
    return null;
  }
}

export function getFirebaseProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    'sumifu'
  );
}

export function getFirebaseAdminApp(): App {
  if (globalForFirebaseAdmin.__estateScopeFirebaseAdminApp) {
    return globalForFirebaseAdmin.__estateScopeFirebaseAdminApp;
  }
  const existing = getApps();
  if (existing.length > 0) {
    globalForFirebaseAdmin.__estateScopeFirebaseAdminApp = existing[0];
    return existing[0];
  }

  const projectId = getFirebaseProjectId();
  const isEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim());
  const sa = parseServiceAccountFromEnv();

  let app: App;
  if (isEmulator) {
    app = initializeApp({ projectId });
  } else if (sa) {
    app = initializeApp({
      credential: cert({
        projectId: sa.projectId || projectId,
        clientEmail: sa.clientEmail,
        privateKey: sa.privateKey,
      }),
      projectId: sa.projectId || projectId,
    });
  } else {
    // Keyless ADC on Cloud Run (uses attached service account)
    app = initializeApp({
      credential: applicationDefault(),
      projectId,
    });
  }

  globalForFirebaseAdmin.__estateScopeFirebaseAdminApp = app;
  return app;
}

export function getFirebaseAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}
