"use client";

import { useSyncExternalStore } from "react";
import { registerSyncHandler, scheduleCloudPush } from "../../lib/cloudSync";

/**
 * A tiny localStorage-backed store synced to Firestore per signed-in user.
 * Every page keeps its own slice:
 *
 *   const health = createStore("dayline_health_v1", SEED);
 *   const s = health.use();            // null during server render
 *   health.update((s) => ({ ...s, ... }));
 */
export function createStore<T>(key: string, seed: T) {
  let state = seed;
  let loaded = false;
  const listeners = new Set<() => void>();

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = localStorage.getItem(key);
      if (raw) state = { ...seed, ...JSON.parse(raw) };
    } catch {
      /* keep the seed */
    }
  };

  const applyLocal = (next: T) => {
    state = next;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* storage blocked: still works for this visit */
    }
    listeners.forEach((l) => l());
  };

  const update = (fn: (s: T) => T) => {
    load();
    applyLocal(fn(state));
    scheduleCloudPush(key, state);
  };

  const subscribe = (l: () => void) => {
    load();
    listeners.add(l);
    return () => listeners.delete(l);
  };

  const use = (): T | null =>
    useSyncExternalStore(
      subscribe,
      () => {
        load();
        return state;
      },
      () => null,
    );

  const get = () => {
    load();
    return state;
  };

  const reset = () => update(() => seed);

  registerSyncHandler(key, {
    getSnapshot: () => {
      load();
      return state;
    },
    applyRemote: (remote) => {
      loaded = true;
      if (remote && typeof remote === "object") {
        applyLocal({ ...seed, ...(remote as Partial<T>) });
      }
    },
  });

  return { use, update, get, reset, subscribe, key };
}

/** Every store registers here so "Reset demo" can clear them all. */
export const RESETTERS: (() => void)[] = [];
export function registerStore<T>(key: string, seed: T) {
  const s = createStore(key, seed);
  RESETTERS.push(s.reset);
  return s;
}
