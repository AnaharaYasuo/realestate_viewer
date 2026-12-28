'use client';

import { useSyncExternalStore } from 'react';

export interface BlockingLoadSnapshot {
  active: boolean;
  count: number;
  label: string;
}

const DEFAULT_LABEL = 'APIレスポンスを待機中...';

const SERVER_SNAPSHOT: BlockingLoadSnapshot = Object.freeze({
  active: false,
  count: 0,
  label: DEFAULT_LABEL,
});

let nextTokenId = 1;
const activeRequests = new Map<number, string>();
const listeners = new Set<() => void>();
let currentSnapshot: BlockingLoadSnapshot = SERVER_SNAPSHOT;

function rebuildSnapshot(): void {
  const count = activeRequests.size;
  if (count === 0) {
    currentSnapshot = SERVER_SNAPSHOT;
  } else {
    let latestLabel = DEFAULT_LABEL;
    for (const label of activeRequests.values()) {
      latestLabel = label;
    }
    currentSnapshot = Object.freeze({
      active: true,
      count,
      label: latestLabel,
    });
  }
}

function notify(): void {
  rebuildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Starts a reference-counted blocking loading session and returns an idempotent
 * disposer that MUST be called when the async operation settles.
 */
export function beginBlockingLoad(label = DEFAULT_LABEL): () => void {
  const id = nextTokenId++;
  const normalizedLabel = label.trim() || DEFAULT_LABEL;
  activeRequests.set(id, normalizedLabel);
  notify();

  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (activeRequests.delete(id)) {
      notify();
    }
  };
}

/**
 * Wraps an async task with the global blocking loading overlay, guaranteeing
 * cleanup in a finally block even if the task throws or rejects.
 */
export async function withBlockingLoad<T>(
  label: string,
  task: () => Promise<T>
): Promise<T> {
  const end = beginBlockingLoad(label);
  try {
    return await task();
  } finally {
    end();
  }
}

export function subscribeBlockingLoad(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBlockingLoadSnapshot(): BlockingLoadSnapshot {
  return currentSnapshot;
}

export function useBlockingLoadingState(): BlockingLoadSnapshot {
  return useSyncExternalStore(
    subscribeBlockingLoad,
    getBlockingLoadSnapshot,
    () => SERVER_SNAPSHOT
  );
}

/** Test-only helper to reset state between test cases. */
export function resetBlockingLoadingForTest(): void {
  activeRequests.clear();
  notify();
}
