import { useEffect, useState } from 'react';
import { collection, onSnapshot, type DocumentData, type QuerySnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import config from '../firebase-applet-config.json';

export type CatalogRole = 'pending' | 'viewer' | 'editor';
export const VIEWER_CACHE_TTL_MS = 5 * 60 * 1000;
type CollectionName = 'recipes' | 'categories';
type Identified = { id: string };
type Manifest = { verifiedAt: number; ids: string[] };

const manifestKey = (name: CollectionName) =>
  `sabor-catalog-v1:${config.projectId}:${config.firestoreDatabaseId}:${name}`;

function manifest(name: CollectionName): Manifest | null {
  try {
    const value = JSON.parse(localStorage.getItem(manifestKey(name)) || 'null');
    if (!value || !Number.isFinite(value.verifiedAt) || !Array.isArray(value.ids) ||
        value.ids.some((id: unknown) => typeof id !== 'string')) return null;
    return value;
  } catch { return null; }
}
function rememberManifest(name: CollectionName, ids: string[]): void {
  try {
    // No recipe content is stored here; Firestore's existing IndexedDB cache holds it.
    localStorage.setItem(manifestKey(name), JSON.stringify({ verifiedAt: Date.now(), ids: [...ids].sort() }));
  } catch { /* private mode/storage quota: always fall back to a live query */ }
}
export function cacheIsComplete(value: Manifest | null, ids: string[]): boolean {
  if (!value || value.ids.length !== ids.length) return false;
  const sorted = [...ids].sort();
  return value.ids.every((id, i) => id === sorted[i]);
}
export function cacheTimeRemaining(value: Manifest | null, ids: string[], now = Date.now()): number {
  if (!cacheIsComplete(value, ids) || !value || now < value.verifiedAt) return 0;
  return Math.max(0, VIEWER_CACHE_TTL_MS - (now - value.verifiedAt));
}

interface CatalogState<T extends Identified> {
  data: T[];
  complete: boolean;
  serverConfirmed: boolean;
  role: CatalogRole;
  error: string;
}
export function useCatalogCollection<T extends Identified>(name: CollectionName, role: CatalogRole, retry: number) {
  const [state, setState] = useState<CatalogState<T>>({
    data: [], complete: false, serverConfirmed: false, role: 'pending', error: '',
  });

  useEffect(() => {
    setState(old => ({ ...old, role, serverConfirmed: false, error: '' }));
    // Resolve Google editor privileges first. This prevents opening a second server
    // query on startup just because auth was still loading.
    if (role === 'pending') return;

    let closed = false, live = false, switching = false, generation = 0;
    let unsubscribe: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    let current = new Map<string, T>(), currentData: T[] = [], received = false;
    let deadline = 0;

    const clearTimer = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const scheduleLive = () => {
      if (closed || live || switching) return;
      switching = true;
      clearTimer();
      // Some cache SDK callbacks may be immediate. Defer until registration has
      // returned its unsubscribe and retire the cache listener before going live.
      queueMicrotask(() => {
        if (closed) return;
        unsubscribe?.();
        attach(true);
      });
    };
    const refreshIfDue = () => {
      if (!live && !closed && deadline <= Date.now() && document.visibilityState !== 'hidden') scheduleLive();
    };
    const waitForFreshnessDeadline = (delay: number) => {
      clearTimer();
      deadline = Date.now() + delay;
      timer = setTimeout(refreshIfDue, delay);
    };
    const attach = (server: boolean) => {
      live = server;
      const version = ++generation;
      current = new Map();
      currentData = [];
      received = false;
      unsubscribe = onSnapshot(collection(db, name), {
        includeMetadataChanges: true,
        source: server ? 'default' : 'cache',
      }, (snapshot: QuerySnapshot<DocumentData>) => {
        if (closed || generation !== version) return;
        const ids = snapshot.docs.map(d => d.id);
        const authoritative = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
        const saved = manifest(name);
        const completeCache = !snapshot.metadata.hasPendingWrites && cacheIsComplete(saved, ids);
        if (authoritative) rememberManifest(name, ids);
        const complete = authoritative || completeCache;
        // Keep the local listener's query state in sync even if an incomplete
        // snapshot isn't suitable for publication. Metadata-only confirmations
        // then publish the *correct* current data, not older in-memory rows.
        const changes = snapshot.docChanges();
        if (!received || changes.length) {
          if (!received) snapshot.docs.forEach(d => current.set(d.id, { ...d.data(), id: d.id } as T));
          else changes.forEach(change => {
            if (change.type === 'removed') current.delete(change.doc.id);
            else current.set(change.doc.id, { ...change.doc.data(), id: change.doc.id } as T);
          });
          received = true;
          currentData = Array.from(current.values());
        }
        const data = currentData;
        setState(old => {
          // Don't let an unconfirmed empty result or partial offline cache replace
          // a complete catalog. Pending optimistic editor writes can still render.
          const keep = !complete && !snapshot.metadata.hasPendingWrites &&
            (old.complete || snapshot.empty);
          return { data: keep ? old.data : data, complete: keep ? old.complete : complete,
            role, serverConfirmed: role === 'editor' && authoritative, error: '' };
        });
        if (!server) {
          const remaining = completeCache ? cacheTimeRemaining(saved, ids) : 0;
          if (remaining > 0) waitForFreshnessDeadline(remaining);
          else scheduleLive();
        }
      }, error => {
        if (closed || generation !== version) return;
        console.error(name + ' read failed', error);
        if (!server) {
          // Cache API/storage denied: fall back to a normal live query once.
          scheduleLive();
        } else {
          // No automated retry/reconnect loop on quota/resource failures.
          setState(old => ({ ...old, serverConfirmed: false, error: error.code || 'unknown' }));
        }
      });
    };

    // Editors require an authoritative server snapshot; explicit retry does too.
    // A viewer may skip the initial network query only for a verified complete
    // cache. After at most five minutes, the active page returns to live updates.
    attach(role === 'editor' || retry > 0);
    window.addEventListener('online', refreshIfDue);
    document.addEventListener('visibilitychange', refreshIfDue);
    return () => {
      closed = true;
      clearTimer();
      unsubscribe?.();
      window.removeEventListener('online', refreshIfDue);
      document.removeEventListener('visibilitychange', refreshIfDue);
    };
  }, [name, role, retry]);

  return { ...state, serverConfirmed: state.role === role && role === 'editor' && state.serverConfirmed };
}
