/**
 * Global one-door-per-24-hours restriction manager for THE UNKNOWN.
 * Once a visitor enters any single door, ALL doors are locked for that visitor
 * for 24 hours from the entry timestamp. Persists in both localStorage and a
 * long-lived cookie so refreshing or reopening the website never resets the timer.
 */

export const DOOR_LOCK_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours in ms
export const VISITOR_ID_KEY = 'the_unknown_visitor_id';
export const GLOBAL_LOCK_STORAGE_KEY = 'the_unknown_global_lock_v1';
const GLOBAL_LOCK_COOKIE_KEY = 'the_unknown_glock';
const LEGACY_LOCKS_STORAGE_KEY = 'the_unknown_door_locks_v1';
const LEGACY_LOCKS_COOKIE_KEY = 'the_unknown_door_locks';
const VISITOR_COOKIE_KEY = 'the_unknown_vid';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const LOCK_MESSAGE =
  'You have already entered one door. Come back after your 24-hour waiting period.';

export interface GlobalDoorLock {
  doorId: number;
  openedAt: number;
  expiresAt: number;
}

interface StoredGlobalPayload {
  visitorId: string;
  lock: GlobalDoorLock | null;
}

interface LegacyLocksPayload {
  visitorId?: string;
  locks?: Record<string, { openedAt?: number; expiresAt?: number }>;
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

function deleteCookie(name: string): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // Ignore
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
    // Ignore quota or privacy-mode errors
  }
}

function safeLocalRemove(key: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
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

function sanitizeGlobalLock(raw: unknown, now: number): GlobalDoorLock | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<GlobalDoorLock>;
  const doorId = Number(candidate.doorId);
  const openedAt = Number(candidate.openedAt);
  const expiresAt = Number(candidate.expiresAt);

  if (!Number.isInteger(doorId) || doorId <= 0) return null;
  if (!Number.isFinite(openedAt) || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= openedAt) return null;

  // Enforce true 24-hour cap relative to opening time
  const normalizedExpiry = Math.min(expiresAt, openedAt + DOOR_LOCK_DURATION_MS);
  if (normalizedExpiry <= now) return null;

  return {
    doorId,
    openedAt,
    expiresAt: normalizedExpiry,
  };
}

function parseGlobalPayload(raw: string | null): GlobalDoorLock | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredGlobalPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed.lock ?? null;
  } catch {
    return null;
  }
}

function extractLatestLegacyLock(raw: string | null, now: number): GlobalDoorLock | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LegacyLocksPayload;
    if (!parsed?.locks || typeof parsed.locks !== 'object') return null;

    let latest: GlobalDoorLock | null = null;
    for (const [idStr, record] of Object.entries(parsed.locks)) {
      const sanitized = sanitizeGlobalLock(
        { doorId: Number(idStr), openedAt: record?.openedAt, expiresAt: record?.expiresAt },
        now,
      );
      if (sanitized && (!latest || sanitized.expiresAt > latest.expiresAt)) {
        latest = sanitized;
      }
    }
    return latest;
  } catch {
    return null;
  }
}

function persistGlobalLock(visitorId: string, lock: GlobalDoorLock | null): void {
  if (!lock) {
    safeLocalRemove(GLOBAL_LOCK_STORAGE_KEY);
    deleteCookie(GLOBAL_LOCK_COOKIE_KEY);
    return;
  }
  const serialized = JSON.stringify({ visitorId, lock });
  safeLocalSet(GLOBAL_LOCK_STORAGE_KEY, serialized);
  writeCookie(GLOBAL_LOCK_COOKIE_KEY, serialized, ONE_YEAR_SECONDS);
}

/**
 * Loads the active global 24-hour lock across localStorage, cookie backup, and any
 * active legacy per-door lock (keeping the latest valid expiry).
 */
export function loadActiveGlobalLock(now: number = Date.now()): GlobalDoorLock | null {
  const visitorId = getOrCreateVisitorId();

  const candidates: Array<GlobalDoorLock | null> = [
    sanitizeGlobalLock(parseGlobalPayload(safeLocalGet(GLOBAL_LOCK_STORAGE_KEY)), now),
    sanitizeGlobalLock(parseGlobalPayload(readCookie(GLOBAL_LOCK_COOKIE_KEY)), now),
    extractLatestLegacyLock(safeLocalGet(LEGACY_LOCKS_STORAGE_KEY), now),
    extractLatestLegacyLock(readCookie(LEGACY_LOCKS_COOKIE_KEY), now),
  ];

  let active: GlobalDoorLock | null = null;
  for (const candidate of candidates) {
    if (candidate && (!active || candidate.expiresAt > active.expiresAt)) {
      active = candidate;
    }
  }

  // Clean up legacy stores once migrated or expired
  if (safeLocalGet(LEGACY_LOCKS_STORAGE_KEY)) safeLocalRemove(LEGACY_LOCKS_STORAGE_KEY);
  if (readCookie(LEGACY_LOCKS_COOKIE_KEY)) deleteCookie(LEGACY_LOCKS_COOKIE_KEY);

  persistGlobalLock(visitorId, active);
  return active;
}

/**
 * Locks ALL doors for the next 24 hours starting from the exact entry timestamp.
 */
export function lockAllDoorsFor24Hours(doorId: number, now: number = Date.now()): GlobalDoorLock {
  const visitorId = getOrCreateVisitorId();
  const lock: GlobalDoorLock = {
    doorId,
    openedAt: now,
    expiresAt: now + DOOR_LOCK_DURATION_MS,
  };
  persistGlobalLock(visitorId, lock);
  return lock;
}

/**
 * Clears the persisted lock when its 24-hour waiting period has expired.
 */
export function clearGlobalLockIfExpired(
  lock: GlobalDoorLock | null,
  now: number = Date.now(),
): GlobalDoorLock | null {
  if (!lock) return null;
  if (lock.expiresAt > now) return lock;

  const visitorId = getOrCreateVisitorId();
  persistGlobalLock(visitorId, null);
  return null;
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
