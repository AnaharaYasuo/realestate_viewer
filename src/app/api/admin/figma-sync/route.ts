import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest, verifyRequestSession } from '@/lib/auth-session';

const FIGMA_API_ORIGIN = 'https://api.figma.com';
const FILE_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;
const NODE_ID_RE = /^[0-9]+:[0-9]+$/;
const OUTPUT_DIR = path.resolve(process.cwd(), '.figma-sync');

function getFigmaToken(): string {
  return (process.env.FIGMA_ACCESS_TOKEN || process.env.FIGMA_TOKEN || '').trim();
}

function extractFileKey(input: string): string {
  const raw = input.trim();
  if (!raw) return '';
  if (FILE_KEY_RE.test(raw)) return raw;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname !== 'www.figma.com' && parsed.hostname !== 'figma.com') return '';
    const match = parsed.pathname.match(/^\/(?:file|design)\/([A-Za-z0-9_-]{8,128})(?:\/|$)/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

function assertSafeOutputPath(baseDir: string, ...segments: string[]): string {
  const target = path.resolve(baseDir, ...segments);
  const normalizedBase = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  if (!target.startsWith(normalizedBase)) {
    throw new Error('Unsafe output path blocked.');
  }
  return target;
}

function isAllowedFigmaImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 's3-alpha-sig.figma.com' ||
      host.endsWith('.figma.com') ||
      host === 'figma-alpha-api.s3.us-west-2.amazonaws.com' ||
      host.endsWith('.amazonaws.com')
    );
  } catch {
    return false;
  }
}

async function figmaGet<T>(
  pathname: string,
  token: string,
  searchParams: Record<string, string | number | undefined> = {}
): Promise<T> {
  if (!pathname.startsWith('/v1/') || pathname.includes('..') || pathname.includes('\\')) {
    throw new Error('Invalid Figma API pathname.');
  }
  const url = new URL(pathname, FIGMA_API_ORIGIN);
  if (url.origin !== FIGMA_API_ORIGIN) {
    throw new Error('Blocked cross-origin Figma API request.');
  }
  for (const [k, v] of Object.entries(searchParams)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'X-Figma-Token': token,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Figma API ${res.status}: ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as T;
}

export async function GET(req: NextRequest) {
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: '管理者権限が必要です。' }, { status: 403 });
  }

  const token = getFigmaToken();
  const configuredFileKey = extractFileKey(process.env.FIGMA_FILE_KEY || '');
  const verify = new URL(req.url).searchParams.get('verify') === '1';

  let tokenValid: boolean | null = null;
  let figmaHandle: string | null = null;
  let verifyError: string | null = null;

  if (verify && token) {
    try {
      const me = await figmaGet<{ handle?: string; email?: string }>('/v1/me', token);
      tokenValid = true;
      figmaHandle = me.handle || null;
    } catch (err) {
      tokenValid = false;
      verifyError = err instanceof Error ? err.message : '検証に失敗しました。';
    }
  }

  let lastManifest: Record<string, unknown> | null = null;
  try {
    const raw = await fs.readFile(assertSafeOutputPath(OUTPUT_DIR, 'manifest.json'), 'utf-8');
    lastManifest = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    lastManifest = null;
  }

  return NextResponse.json({
    tokenConfigured: Boolean(token),
    fileKeyConfigured: Boolean(configuredFileKey),
    tokenValid,
    figmaHandle,
    verifyError,
    lastManifest,
  });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'CSRF 検証エラーです。' }, { status: 403 });
  }
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: '管理者権限が必要です。' }, { status: 403 });
  }

  const token = getFigmaToken();
  if (!token) {
    return NextResponse.json(
      { error: 'FIGMA_ACCESS_TOKEN がサーバー環境変数に設定されていません。' },
      { status: 400 }
    );
  }

  let body: {
    file?: unknown;
    ids?: unknown;
    images?: unknown;
    scale?: unknown;
    depth?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }

  const fileInput = typeof body.file === 'string' && body.file.trim() ? body.file : process.env.FIGMA_FILE_KEY || '';
  const fileKey = extractFileKey(fileInput);
  if (!fileKey) {
    return NextResponse.json(
      { error: '有効な FIGMA_FILE_KEY または Figma URL を指定してください。' },
      { status: 400 }
    );
  }

  const requestedIds = Array.isArray(body.ids)
    ? body.ids.filter((v): v is string => typeof v === 'string' && NODE_ID_RE.test(v.trim())).map((v) => v.trim())
    : [];

  const depthRaw = typeof body.depth === 'number' ? Math.trunc(body.depth) : 2;
  const depth = Math.min(4, Math.max(1, Number.isFinite(depthRaw) ? depthRaw : 2));
  const scaleRaw = typeof body.scale === 'number' ? body.scale : 2;
  const scale = Math.min(4, Math.max(1, Number.isFinite(scaleRaw) ? scaleRaw : 2));
  const includeImages = body.images === true;

  try {
    await fs.mkdir(OUTPUT_DIR, { recursive: true });

    interface FigmaFrameSummary {
      id: string;
      name: string;
      type: string;
      absoluteBoundingBox?: Record<string, number>;
    }
    interface FigmaOverview {
      name: string;
      lastModified: string;
      version: string;
      document?: {
        children?: Array<{
          id: string;
          name: string;
          children?: FigmaFrameSummary[];
        }>;
      };
    }

    const safeFileKey = encodeURIComponent(fileKey);
    const overview = await figmaGet<FigmaOverview>(`/v1/files/${safeFileKey}`, token, { depth });
    const pages = (overview.document?.children || []).map((page) => ({
      id: page.id,
      name: page.name,
      frames: (page.children || [])
        .filter((child) => ['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'].includes(child.type))
        .map((frame) => ({
          id: frame.id,
          name: frame.name,
          type: frame.type,
          bounds: frame.absoluteBoundingBox || null,
        })),
    }));

    const manifest = {
      fetchedAt: new Date().toISOString(),
      fileKey,
      name: overview.name,
      lastModified: overview.lastModified,
      version: overview.version,
      pages,
    };

    await fs.writeFile(
      assertSafeOutputPath(OUTPUT_DIR, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8'
    );

    const targetIds =
      requestedIds.length > 0
        ? requestedIds
        : pages.flatMap((p) => p.frames.map((f) => f.id)).filter((id) => NODE_ID_RE.test(id));

    const nodesById: Record<string, unknown> = {};
    const batchSize = 8;
    for (let i = 0; i < targetIds.length; i += batchSize) {
      const batch = targetIds.slice(i, i + batchSize);
      const chunk = await figmaGet<{ nodes?: Record<string, unknown> }>(
        `/v1/files/${safeFileKey}/nodes`,
        token,
        { ids: batch.join(',') }
      );
      Object.assign(nodesById, chunk.nodes || {});
    }

    await fs.writeFile(
      assertSafeOutputPath(OUTPUT_DIR, 'nodes.json'),
      JSON.stringify({ fileKey, version: overview.version, nodes: nodesById }, null, 2),
      'utf-8'
    );

    let variablesStatus = 'skipped';
    try {
      const variables = await figmaGet<Record<string, unknown>>(
        `/v1/files/${safeFileKey}/variables/local`,
        token
      );
      await fs.writeFile(
        assertSafeOutputPath(OUTPUT_DIR, 'variables.json'),
        JSON.stringify(variables, null, 2),
        'utf-8'
      );
      variablesStatus = 'saved';
    } catch {
      variablesStatus = 'unavailable';
    }

    let downloadedImages = 0;
    if (includeImages && targetIds.length > 0) {
      const imgDir = assertSafeOutputPath(OUTPUT_DIR, 'images');
      await fs.mkdir(imgDir, { recursive: true });
      const imgRes = await figmaGet<{ images?: Record<string, string | null> }>(
        `/v1/images/${safeFileKey}`,
        token,
        { ids: targetIds.join(','), format: 'png', scale }
      );
      const imageMap = imgRes.images || {};
      for (const [nodeId, imageUrl] of Object.entries(imageMap)) {
        if (!NODE_ID_RE.test(nodeId) || typeof imageUrl !== 'string' || !isAllowedFigmaImageUrl(imageUrl)) {
          continue;
        }
        const imgFetch = await fetch(imageUrl, { signal: AbortSignal.timeout(30000) });
        if (!imgFetch.ok) continue;
        const buf = Buffer.from(await imgFetch.arrayBuffer());
        const safeFilename = `${nodeId.replace(':', '_')}.png`;
        await fs.writeFile(assertSafeOutputPath(imgDir, safeFilename), buf);
        downloadedImages += 1;
      }
    }

    return NextResponse.json({
      status: 'ok',
      fileName: overview.name,
      version: overview.version,
      lastModified: overview.lastModified,
      pageCount: pages.length,
      pages: pages.map((p) => ({
        id: p.id,
        name: p.name,
        frameCount: p.frames.length,
        frames: p.frames.map((f) => ({ id: f.id, name: f.name, type: f.type })),
      })),
      fetchedNodeCount: Object.keys(nodesById).length,
      variablesStatus,
      downloadedImages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Figma API 取得に失敗しました。' },
      { status: 502 }
    );
  }
}
