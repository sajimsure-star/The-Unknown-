/**
 * Independent 24-hour per-door restriction manager for THE UNKNOWN.
 * Persists a unique visitor identifier and per-door opening/expiry timestamps
 * in both localStorage and a long-lived cookie so locks survive page refreshes,
 * browser restarts, and tab reopens while automatically unlocking after 24 hours.
 */

export const DOOR_LOCK_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours in ms
export const VISITOR_ID_KEY = 'the_unknown_visitor_id';
export const DOOR_LOCKS_STORAGE_KEY = 'the_unknown_door_locks_v1';
const DOOR_LOCKS_COOKIE_KEY = 'the_unknown_door_locks';
const VISITOR_COOKIE_KEY = 'the_unknown_vid';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export interface DoorLockRecord {
  openedAt: number;
  expiresAt: number;
}

export type DoorLocksMap = Record<number, DoorLockRecord>;

interface StoredPayload {
  visitorId: string;
  locks: DoorLocksMap;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie ? document.cookie.split('; ') : [];
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      try {
        return decodeURIComponent(part.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (typeof document === 'undefined') return;
  try {
    const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore cookie errors in restricted contexts
  }
}

function safeLocalGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore quota or privacy-mode storage errors
  }
}

function generateVisitorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateVisitorId(): string {
  const fromStorage = safeLocalGet(VISITOR_ID_KEY);
  const fromCookie = readCookie(VISITOR_COOKIE_KEY);
  const existing = fromStorage || fromCookie;

  if (existing && existing.length >= 6) {
    if (!fromStorage) safeLocalSet(VISITOR_ID_KEY, existing);
    if (!fromCookie) writeCookie(VISITOR_COOKIE_KEY, existing, ONE_YEAR_SECONDS);
    return existing;
  }

  const nextId = generateVisitorId();
  safeLocalSet(VISITOR_ID_KEY, nextId);
  writeCookie(VISITOR_COOKIE_KEY, nextId, ONE_YEAR_SECONDS);
  return nextId;
}

function sanitizeLocks(raw: unknown, now: number): DoorLocksMap {
  const clean: DoorLocksMap = {};
  if (!raw || typeof raw !== 'object') return clean;

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const doorId = Number(key);
    if (!Number.isInteger(doorId) || doorId <= 0 || !value || typeof value !== 'object') {
      continue;
    }

    const record = value as Partial<DoorLockRecord>;
    const openedAt = Number(record.openedAt);
    const expiresAt = Number(record.expiresAt);

    if (!Number.isFinite(openedAt) || !Number.isFinite(expiresAt)) continue;
    if (expiresAt <= openedAt) continue;

    // Enforce the true 24-hour cap relative to opening time (prevents corrupted/far-future locks)
    const normalizedExpiry = Math.min(expiresAt, openedAt + DOOR_LOCK_DURATION_MS);

    if (normalizedExpiry > now) {
      clean[doorId] = {
        openedAt,
        expiresAt: normalizedExpiry,
      };
    }
  }

  return clean;
}

function parseStoredPayload(raw: string | null): StoredPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.visitorId === 'string' && parsed.locks && typeof parsed.locks === 'object') {
      return {
        visitorId: parsed.visitorId,
        locks: parsed.locks,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function persistPayload(visitorId: string, locks: DoorLocksMap): void {
  const serialized = JSON.stringify({ visitorId, locks });
  safeLocalSet(DOOR_LOCKS_STORAGE_KEY, serialized);
  writeCookie(DOOR_LOCKS_COOKIE_KEY, serialized, ONE_YEAR_SECONDS);
}

/**
 * Loads active (unexpired) per-door locks, merging localStorage and cookie backups.
 * Keeps whichever valid active lock expires latest so clearing only one store doesn't
 * accidentally erase an active restriction.
 */
export function loadActiveDoorLocks(now: number = Date.now()): DoorLocksMap {
  const visitorId = getOrCreateVisitorId();
  const storagePayload = parseStoredPayload(safeLocalGet(DOOR_LOCKS_STORAGE_KEY));
  const cookiePayload = parseStoredPayload(readCookie(DOOR_LOCKS_COOKIE_KEY));

  const storageLocks = sanitizeLocks(storagePayload?.locks, now);
  const cookieLocks = sanitizeLocks(cookiePayload?.locks, now);

  const merged: DoorLocksMap = { ...storageLocks };
  for (const [idStr, record] of Object.entries(cookieLocks)) {
    const id = Number(idStr);
    if (!merged[id] || record.expiresAt > merged[id].expiresAt) {
      merged[id] = record;
    }
  }

  persistPayload(visitorId, merged);
  return merged;
}

/**
 * Checks whether a specific door is currently locked.
 */
export function getActiveLockForDoor(doorId: number, now: number = Date.now()): DoorLockRecord | null {
  const active = loadActiveDoorLocks(now);
  const lock = active[doorId];
  if (!lock || lock.expiresAt <= now) return null;
  return lock;
}

/**
 * Locks a single specific door for exactly 24 hours without affecting any other door.
 */
export function lockDoorFor24Hours(doorId: number, now: number = Date.now()): DoorLocksMap {
  const visitorId = getOrCreateVisitorId();
  const current = loadActiveDoorLocks(now);

  const updated: DoorLocksMap = {
    ...current,
    [doorId]: {
      openedAt: now,
      expiresAt: now + DOOR_LOCK_DURATION_MS,
    },
  };

  persistPayload(visitorId, updated);
  return updated;
}

/**
 * Removes any locks whose 24-hour expiry has passed and persists the cleaned map.
 */
export function pruneExpiredLocks(locks: DoorLocksMap, now: number = Date.now()): {
  next: DoorLocksMap;
  changed: boolean;
} {
  let changed = false;
  const next: DoorLocksMap = {};

  for (const [idStr, record] of Object.entries(locks)) {
    const id = Number(idStr);
    if (record && record.expiresAt > now) {
      next[id] = record;
    } else {
      changed = true;
    }
  }

  if (changed) {
    const visitorId = getOrCreateVisitorId();
    persistPayload(visitorId, next);
  }

  return { next, changed };
}

/**
 * Formats remaining milliseconds into strict HH:MM:SS (e.g. "23:59:58").
 */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ].join(':');
}
