"use client";

import { useSyncExternalStore } from "react";
import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import {
  db,
  handleFirestoreError,
  OperationType,
  syncUserProfile,
} from "./firebase";

export const SYNCABLE_STORE_KEYS = [
  "dayline_planner_v1",
  "dayline_library_v1",
  "dayline_calendar_v1",
  "dayline_health_v1",
  "dayline_money_v1",
  "dayline_journal_v1",
  "dayline_review_v1",
  "dayline_plans_v1",
  "dayline_family_v1",
  "vaultline_demo_profile_v1",
  "vaultline_demo_accounts_v1",
  "vaultline_demo_entries_v1",
] as const;

export type SyncableStoreKey = (typeof SYNCABLE_STORE_KEYS)[number];

const ALLOWED_SET = new Set<string>(SYNCABLE_STORE_KEYS);
const ARRAY_STORE_KEYS = new Set<string>([
  "vaultline_demo_accounts_v1",
  "vaultline_demo_entries_v1",
]);

const PUSH_DEBOUNCE_MS = 1200;
const MAX_DATA_URL_LENGTH = 80_000;

export interface StoreSyncHandler {
  getSnapshot: () => unknown;
  applyRemote: (value: unknown) => void;
}

export interface CloudSyncStatus {
  state: "idle" | "syncing" | "synced" | "error";
  lastSyncedAt: number | null;
  error: string | null;
}

let syncStatus: CloudSyncStatus = { state: "idle", lastSyncedAt: null, error: null };
const statusListeners = new Set<() => void>();

function setSyncStatus(next: Partial<CloudSyncStatus>) {
  syncStatus = { ...syncStatus, ...next };
  statusListeners.forEach((l) => l());
}

export function useCloudSyncStatus(): CloudSyncStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => syncStatus,
    () => syncStatus,
  );
}

const handlers = new Map<string, StoreSyncHandler>();
const pushTimers = new Map<string, number>();
const pendingKeys = new Set<string>();
const lastSyncedHash = new Map<string, string>();

let activeUid: string | null = null;
let sessionToken = 0;
let hydrated = false;
let applyingRemote = false;
let unsubSnapshot: Unsubscribe | null = null;

export function registerSyncHandler(key: string, handler: StoreSyncHandler) {
  if (!ALLOWED_SET.has(key)) return;
  handlers.set(key, handler);
}

function sanitizeValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") {
    // Drop oversized inline base64 images so Firestore documents stay well under the 1 MiB limit
    if (value.startsWith("data:image/") && value.length > MAX_DATA_URL_LENGTH) {
      return undefined;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeValue(item))
      .map((item) => (item === undefined ? null : item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = sanitizeValue(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return undefined;
}

function wrapPayload(key: string, rawValue: unknown): Record<string, unknown> {
  const clean = sanitizeValue(rawValue);
  if (ARRAY_STORE_KEYS.has(key)) {
    return { items: Array.isArray(clean) ? clean : [] };
  }
  if (clean && typeof clean === "object" && !Array.isArray(clean)) {
    return clean as Record<string, unknown>;
  }
  return {};
}

function unwrapPayload(key: string, payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return undefined;
  if (ARRAY_STORE_KEYS.has(key)) {
    const items = (payload as { items?: unknown }).items;
    return Array.isArray(items) ? items : [];
  }
  return payload;
}

function stableHash(key: string, rawValue: unknown): string {
  try {
    return JSON.stringify(wrapPayload(key, rawValue));
  } catch {
    return "";
  }
}

function readLocalRaw(key: string): unknown | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return undefined;
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function writeLocalRaw(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function applyRemoteValue(key: string, remoteValue: unknown) {
  const hash = stableHash(key, remoteValue);
  if (hash && lastSyncedHash.get(key) === hash) return;
  if (hash) lastSyncedHash.set(key, hash);

  applyingRemote = true;
  try {
    writeLocalRaw(key, remoteValue);
    const handler = handlers.get(key);
    if (handler) {
      handler.applyRemote(remoteValue);
    }
  } finally {
    applyingRemote = false;
  }
}

async function pushStoreNow(uid: string, key: string, value: unknown, token: number) {
  if (!ALLOWED_SET.has(key) || activeUid !== uid || sessionToken !== token) return;
  const payload = wrapPayload(key, value);
  const hash = JSON.stringify(payload);
  if (lastSyncedHash.get(key) === hash) return;

  const docPath = `users/${uid}/stores/${key}`;
  try {
    await setDoc(doc(db, "users", uid, "stores", key), {
      uid,
      storeKey: key,
      payload,
      clientUpdatedAt: Date.now(),
      updatedAt: serverTimestamp(),
    });
    if (sessionToken !== token) return;
    lastSyncedHash.set(key, hash);
    setSyncStatus({ state: "synced", lastSyncedAt: Date.now(), error: null });
  } catch (err) {
    if (sessionToken !== token) return;
    const message = err instanceof Error ? err.message : "Cloud sync write failed.";
    setSyncStatus({ state: "error", error: message });
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Logged with full context by handleFirestoreError; avoid crashing UI
    }
  }
}

export function scheduleCloudPush(key: string, value?: unknown) {
  if (!ALLOWED_SET.has(key) || applyingRemote) return;
  const uid = activeUid;
  if (!uid) return;

  if (!hydrated) {
    pendingKeys.add(key);
    return;
  }

  const prevTimer = pushTimers.get(key);
  if (prevTimer) window.clearTimeout(prevTimer);

  const token = sessionToken;
  const timer = window.setTimeout(() => {
    pushTimers.delete(key);
    const snapshot = value !== undefined ? value : handlers.get(key)?.getSnapshot() ?? readLocalRaw(key);
    if (snapshot === undefined) return;
    void pushStoreNow(uid, key, snapshot, token);
  }, PUSH_DEBOUNCE_MS);

  pushTimers.set(key, timer);
}

export async function forceSyncNow(): Promise<void> {
  const uid = activeUid;
  if (!uid) return;
  const token = sessionToken;
  setSyncStatus({ state: "syncing", error: null });

  // Flush any pending debounced writes first
  const keysToFlush = new Set<string>([...pushTimers.keys(), ...pendingKeys]);
  for (const key of pushTimers.keys()) {
    const t = pushTimers.get(key);
    if (t) window.clearTimeout(t);
  }
  pushTimers.clear();
  pendingKeys.clear();

  for (const key of keysToFlush) {
    const snap = handlers.get(key)?.getSnapshot() ?? readLocalRaw(key);
    if (snap !== undefined) {
      await pushStoreNow(uid, key, snap, token);
    }
  }

  // Pull latest cloud state
  const colPath = `users/${uid}/stores`;
  try {
    const q = query(collection(db, colPath), where("uid", "==", uid), limit(20));
    const snap = await getDocs(q);
    if (sessionToken !== token) return;
    snap.forEach((docSnap) => {
      const key = docSnap.id;
      if (!ALLOWED_SET.has(key)) return;
      const data = docSnap.data() as { payload?: unknown };
      const val = unwrapPayload(key, data.payload);
      if (val !== undefined) {
        applyRemoteValue(key, val);
      }
    });
    setSyncStatus({ state: "synced", lastSyncedAt: Date.now(), error: null });
  } catch (err) {
    if (sessionToken !== token) return;
    const message = err instanceof Error ? err.message : "Cloud sync refresh failed.";
    setSyncStatus({ state: "error", error: message });
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      // Logged safely
    }
  }
}

export function stopCloudSync() {
  sessionToken += 1;
  activeUid = null;
  hydrated = false;
  if (unsubSnapshot) {
    unsubSnapshot();
    unsubSnapshot = null;
  }
  for (const t of pushTimers.values()) {
    window.clearTimeout(t);
  }
  pushTimers.clear();
  pendingKeys.clear();
  lastSyncedHash.clear();
  setSyncStatus({ state: "idle", lastSyncedAt: null, error: null });
}

export function startCloudSync(user: User) {
  if (!user.uid || !user.emailVerified) return;
  if (activeUid === user.uid && unsubSnapshot) return;

  stopCloudSync();
  activeUid = user.uid;
  const uid = user.uid;
  const token = sessionToken;
  setSyncStatus({ state: "syncing", error: null });

  void (async () => {
    try {
      // Ensure /users/{uid} exists before writing to /users/{uid}/stores/*
      await syncUserProfile(user);
    } catch (err) {
      console.error("Profile sync before cloud hydration failed:", err);
    }
    if (sessionToken !== token) return;

    const colPath = `users/${uid}/stores`;
    const storesQuery = query(collection(db, colPath), where("uid", "==", uid), limit(20));

    // 1. Initial pull so returning PC/phone immediately gets saved cloud books & data
    const remoteKeys = new Set<string>();
    try {
      const snap = await getDocs(storesQuery);
      if (sessionToken !== token) return;
      snap.forEach((docSnap) => {
        const key = docSnap.id;
        if (!ALLOWED_SET.has(key)) return;
        remoteKeys.add(key);
        const data = docSnap.data() as { payload?: unknown };
        const val = unwrapPayload(key, data.payload);
        if (val !== undefined) {
          applyRemoteValue(key, val);
        }
      });
    } catch (err) {
      if (sessionToken !== token) return;
      const message = err instanceof Error ? err.message : "Could not load synced data.";
      setSyncStatus({ state: "error", error: message });
      try {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } catch {
        // Logged safely
      }
      return;
    }

    if (sessionToken !== token) return;
    hydrated = true;

    // 2. One-time seed from localStorage for stores that exist locally (e.g. books saved on phone earlier)
    //    but don't have a cloud snapshot yet.
    const uploads: Promise<void>[] = [];
    for (const key of SYNCABLE_STORE_KEYS) {
      if (remoteKeys.has(key) && !pendingKeys.has(key)) continue;
      const localVal = pendingKeys.has(key)
        ? handlers.get(key)?.getSnapshot() ?? readLocalRaw(key)
        : readLocalRaw(key);
      if (localVal !== undefined) {
        uploads.push(pushStoreNow(uid, key, localVal, token));
      }
    }
    pendingKeys.clear();
    if (uploads.length > 0) {
      await Promise.allSettled(uploads);
    }

    if (sessionToken !== token) return;
    setSyncStatus({ state: "synced", lastSyncedAt: Date.now(), error: null });

    // 3. Live real-time listener so changes on phone reflect automatically on PC
    unsubSnapshot = onSnapshot(
      storesQuery,
      (snapshot) => {
        if (sessionToken !== token) return;
        let updatedAny = false;
        snapshot.docChanges().forEach((change) => {
          if (change.type === "removed") return;
          if (change.doc.metadata.hasPendingWrites) return;
          const key = change.doc.id;
          if (!ALLOWED_SET.has(key)) return;
          const data = change.doc.data() as { payload?: unknown };
          const val = unwrapPayload(key, data.payload);
          if (val !== undefined) {
            applyRemoteValue(key, val);
            updatedAny = true;
          }
        });
        if (updatedAny) {
          setSyncStatus({ state: "synced", lastSyncedAt: Date.now(), error: null });
        }
      },
      (error) => {
        if (sessionToken !== token) return;
        const message = error instanceof Error ? error.message : "Live cloud sync stopped.";
        setSyncStatus({ state: "error", error: message });
        try {
          handleFirestoreError(error, OperationType.LIST, colPath);
        } catch {
          // Logged safely
        }
      },
    );
  })();
}
