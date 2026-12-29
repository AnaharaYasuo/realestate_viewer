#!/usr/bin/env node
/**
 * Run commands inside the EstateScope Viewer Docker devcontainer without installing Python on the host.
 *
 * Examples:
 *   node scripts/dev-exec.mjs -- python3 scripts/stitch_guard.py --verify-manifest .
 *   node scripts/dev-exec.mjs --worktree feat-76-triage-ia-redesign -- git push -u origin feat-76-triage-ia-redesign
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
let worktree = '';
let cmdStart = 0;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--worktree' && i + 1 < args.length) {
    worktree = args[i + 1];
    i += 1;
    cmdStart = i + 1;
  } else if (args[i] === '--') {
    cmdStart = i + 1;
    break;
  } else {
    cmdStart = i;
    break;
  }
}

const command = args.slice(cmdStart);
if (command.length === 0) {
  console.error('Usage: node scripts/dev-exec.mjs [--worktree <branch>] -- <command...>');
  process.exit(1);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const localRoot = path.resolve(scriptDir, '..');
const wtMarker = `${path.sep}.worktrees${path.sep}`;
const repoRoot = localRoot.includes(wtMarker)
  ? path.resolve(localRoot, '..', '..')
  : localRoot;

let composeFile = path.join(repoRoot, 'docker-compose.dev.yml');
if (!fs.existsSync(composeFile)) {
  composeFile = path.join(localRoot, 'docker-compose.dev.yml');
}

function runQuiet(bin, binArgs, extraEnv = {}) {
  return spawnSync(bin, binArgs, {
    stdio: 'ignore',
    env: { ...process.env, ...extraEnv },
  });
}

// Start Docker daemon headlessly on Windows if not running (headless backend only, no desktop GUI)
if (runQuiet('docker', ['ps']).status !== 0) {
  if (process.platform === 'win32') {
    spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        'Start-Process -FilePath "C:\\Program Files\\Docker\\Docker\\resources\\com.docker.backend.exe" -ArgumentList "-with-frontend=false" -WindowStyle Hidden',
      ],
      { stdio: 'ignore' }
    );
    let ready = false;
    for (let i = 0; i < 30; i += 1) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
      if (runQuiet('docker', ['ps']).status === 0) {
        ready = true;
        break;
      }
    }
    if (!ready) {
      console.error('Docker backend failed to start.');
      process.exit(1);
    }
  } else {
    console.error('Docker daemon is not running.');
    process.exit(1);
  }
}

const composeEnv = { ...process.env, WORKSPACE_ROOT: repoRoot };
const running = spawnSync(
  'docker',
  ['inspect', '-f', '{{.State.Running}}', 'realestate-viewer-dev'],
  { encoding: 'utf8' }
);
if (running.status !== 0 || (running.stdout || '').trim() !== 'true') {
  const up = spawnSync('docker', ['compose', '-f', composeFile, 'up', '-d'], {
    stdio: 'inherit',
    env: composeEnv,
  });
  if (up.status !== 0) {
    process.exit(up.status ?? 1);
  }
}

let ghToken = (process.env.GH_TOKEN || '').trim();
if (!ghToken) {
  const tokenRes = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8' });
  if (tokenRes.status === 0) {
    ghToken = (tokenRes.stdout || '').trim();
  }
}

const workdir = worktree ? `/workspace/.worktrees/${worktree}` : '/workspace';
const execArgs = ['compose', '-f', composeFile, 'exec', '-T', '-w', workdir];
if (ghToken) {
  execArgs.push('-e', `GH_TOKEN=${ghToken}`);
}
execArgs.push('dev', ...command);

const res = spawnSync('docker', execArgs, {
  stdio: 'inherit',
  env: composeEnv,
});
process.exit(res.status ?? 1);
