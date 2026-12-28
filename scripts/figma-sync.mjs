#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';

const FIGMA_API_ORIGIN = 'https://api.figma.com';
const FILE_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;
const NODE_ID_RE = /^[0-9]+:[0-9]+$/;
const OUTPUT_DIR = path.resolve(process.cwd(), '.figma-sync');

function parseArgs(argv) {
  const opts = {
    file: '',
    ids: [],
    images: false,
    scale: 2,
    depth: 2,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--file' && argv[i + 1]) {
      opts.file = argv[++i];
    } else if (arg === '--ids' && argv[i + 1]) {
      opts.ids = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === '--images') {
      opts.images = true;
    } else if (arg === '--scale' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 1 && n <= 4) opts.scale = n;
    } else if (arg === '--depth' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isInteger(n) && n >= 1 && n <= 4) opts.depth = n;
    }
  }
  return opts;
}

function extractFileKey(input) {
  const raw = (input || '').trim();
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

function assertSafeOutputPath(baseDir, ...segments) {
  const target = path.resolve(baseDir, ...segments);
  const normalizedBase = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  if (!target.startsWith(normalizedBase)) {
    throw new Error(`Unsafe output path blocked: ${target}`);
  }
  return target;
}

function isAllowedFigmaImageUrl(rawUrl) {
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

async function figmaGet(pathname, token, searchParams = {}) {
  const url = new URL(pathname, FIGMA_API_ORIGIN);
  for (const [k, v] of Object.entries(searchParams)) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'X-Figma-Token': token,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Figma API ${res.status} on ${pathname}: ${errText.slice(0, 300)}`);
  }
  return res.json();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const token = (process.env.FIGMA_ACCESS_TOKEN || process.env.FIGMA_TOKEN || '').trim();
  const fileKey = extractFileKey(opts.file || process.env.FIGMA_FILE_KEY || '');

  if (!token) {
    console.error(
      'FIGMA_ACCESS_TOKEN が未設定です。AI Studio の Settings -> Secrets に FIGMA_ACCESS_TOKEN を登録してください。'
    );
    process.exit(1);
  }

  if (!fileKey) {
    console.error(
      'FIGMA_FILE_KEY が未設定または不正です。Settings -> Secrets に FIGMA_FILE_KEY を設定するか、--file <URLまたはFileKey> を指定してください。'
    );
    process.exit(1);
  }

  for (const id of opts.ids) {
    if (!NODE_ID_RE.test(id)) {
      console.error(`不正なノードID形式です: ${id} (例: 1:2)`);
      process.exit(1);
    }
  }

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  // 1. Lightweight file overview (depth=2 avoids large-file timeout)
  const overview = await figmaGet(`/v1/files/${fileKey}`, token, { depth: opts.depth });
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

  // 2. Fetch detailed node trees in batches via /nodes
  const targetIds =
    opts.ids.length > 0
      ? opts.ids
      : pages.flatMap((p) => p.frames.map((f) => f.id)).filter((id) => NODE_ID_RE.test(id));

  const nodesById = {};
  const batchSize = 8;
  for (let i = 0; i < targetIds.length; i += batchSize) {
    const batch = targetIds.slice(i, i + batchSize);
    const chunk = await figmaGet(`/v1/files/${fileKey}/nodes`, token, {
      ids: batch.join(','),
    });
    Object.assign(nodesById, chunk.nodes || {});
  }

  await fs.writeFile(
    assertSafeOutputPath(OUTPUT_DIR, 'nodes.json'),
    JSON.stringify({ fileKey, version: overview.version, nodes: nodesById }, null, 2),
    'utf-8'
  );

  // 3. Best-effort fetch of local Figma Variables (requires Enterprise/scope; gracefully skipped on 403)
  let variablesStatus = 'skipped';
  try {
    const variables = await figmaGet(`/v1/files/${fileKey}/variables/local`, token);
    await fs.writeFile(
      assertSafeOutputPath(OUTPUT_DIR, 'variables.json'),
      JSON.stringify(variables, null, 2),
      'utf-8'
    );
    variablesStatus = 'saved';
  } catch (err) {
    variablesStatus = `unavailable (${err instanceof Error ? err.message.slice(0, 80) : 'error'})`;
  }

  // 4. Optional PNG render export via /images
  let downloadedImages = 0;
  if (opts.images && targetIds.length > 0) {
    const imgDir = assertSafeOutputPath(OUTPUT_DIR, 'images');
    await fs.mkdir(imgDir, { recursive: true });
    const imgRes = await figmaGet(`/v1/images/${fileKey}`, token, {
      ids: targetIds.join(','),
      format: 'png',
      scale: opts.scale,
    });
    const imageMap = imgRes.images || {};
    for (const [nodeId, imageUrl] of Object.entries(imageMap)) {
      if (!NODE_ID_RE.test(nodeId) || typeof imageUrl !== 'string' || !isAllowedFigmaImageUrl(imageUrl)) {
        continue;
      }
      const res = await fetch(imageUrl, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      const safeFilename = `${nodeId.replace(':', '_')}.png`;
      await fs.writeFile(assertSafeOutputPath(imgDir, safeFilename), buf);
      downloadedImages += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        fileName: overview.name,
        version: overview.version,
        lastModified: overview.lastModified,
        pageCount: pages.length,
        fetchedNodeCount: Object.keys(nodesById).length,
        variablesStatus,
        downloadedImages,
        outputDir: '.figma-sync/',
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
