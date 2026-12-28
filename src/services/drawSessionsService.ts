import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

export type DrawSessionId =
  | 'eid_ul_fitr'
  | 'eid_ul_adha'
  | 'pohela_boishakh'
  | 'victory_day'
  | 'year_end_mega';

export type DrawSessionStatus = 'not_set' | 'upcoming' | 'live_now' | 'ended';

export interface AnnualDrawSession {
  id: DrawSessionId;
  order: number;
  name: string;
  drawAtMs: number | null;
  updatedAt: number | null;
}

export interface AnnualDrawSessionsPayload {
  maxSessions: 5;
  sessions: AnnualDrawSession[];
  serverNowMs: number;
  updatedAt: number;
}

const LIVE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour active draw window on the scheduled date

const FIXED_SESSION_DEFS: ReadonlyArray<{ id: DrawSessionId; order: number; name: string }> = [
  { id: 'eid_ul_fitr', order: 1, name: 'Eid-ul-Fitr Special Draw' },
  { id: 'eid_ul_adha', order: 2, name: 'Eid-ul-Adha Special Draw' },
  { id: 'pohela_boishakh', order: 3, name: 'Pohela Boishakh Special Draw' },
  { id: 'victory_day', order: 4, name: 'Victory Day Special Draw' },
  { id: 'year_end_mega', order: 5, name: 'Year-End Mega Draw' },
];

export function createInitialDrawSessions(): AnnualDrawSession[] {
  return FIXED_SESSION_DEFS.map((def) => ({
    id: def.id,
    order: def.order,
    name: def.name,
    drawAtMs: null,
    updatedAt: null,
  }));
}

function parseSessionDoc(
  def: { id: DrawSessionId; order: number; name: string },
  data: Record<string, unknown> | undefined,
): AnnualDrawSession {
  if (!data) {
    return { id: def.id, order: def.order, name: def.name, drawAtMs: null, updatedAt: null };
  }
  const drawAtMs =
    typeof data.drawAtMs === 'number' && Number.isFinite(data.drawAtMs) && data.drawAtMs > 0
      ? data.drawAtMs
      : null;
  const updatedAt =
    data.updatedAt instanceof Timestamp
      ? data.updatedAt.toMillis()
      : typeof data.updatedAt === 'number'
        ? data.updatedAt
        : null;
  return {
    id: def.id,
    order: def.order,
    name: def.name,
    drawAtMs,
    updatedAt,
  };
}

function buildPayload(sessions: AnnualDrawSession[]): AnnualDrawSessionsPayload {
  const nowMs = Date.now();
  const latestUpdate = sessions.reduce((max, s) => Math.max(max, s.updatedAt ?? 0), 0);
  return {
    maxSessions: 5,
    sessions: [...sessions].sort((a, b) => a.order - b.order),
    serverNowMs: nowMs,
    updatedAt: latestUpdate || nowMs,
  };
}

export function getDrawSessionStatus(drawAtMs: number | null, nowMs: number): DrawSessionStatus {
  if (drawAtMs === null) return 'not_set';
  if (nowMs < drawAtMs) return 'upcoming';
  if (nowMs < drawAtMs + LIVE_WINDOW_MS) return 'live_now';
  return 'ended';
}

export function formatCountdownParts(remainingMs: number): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const safe = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return { days, hours, minutes, seconds };
}

export function formatSessionDateTime(ms: number | null): string {
  if (ms === null) return 'Date Not Set';
  try {
    return new Date(ms).toLocaleString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Date Not Set';
  }
}

export function msToDateTimeLocalInput(ms: number | null): string {
  if (ms === null) return '';
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function fetchAnnualDrawSessions(): Promise<AnnualDrawSessionsPayload> {
  const snaps = await Promise.all(
    FIXED_SESSION_DEFS.map((def) => getDoc(doc(db, 'annualDrawSessions', def.id))),
  );
  const sessions = FIXED_SESSION_DEFS.map((def, i) =>
    parseSessionDoc(def, snaps[i].exists() ? (snaps[i].data() as Record<string, unknown>) : undefined),
  );
  return buildPayload(sessions);
}

export function subscribeAnnualDrawSessions(
  onUpdate: (payload: AnnualDrawSessionsPayload) => void,
  onError?: (err: unknown) => void,
): () => void {
  const state = new Map<DrawSessionId, AnnualDrawSession>();
  for (const def of FIXED_SESSION_DEFS) {
    state.set(def.id, {
      id: def.id,
      order: def.order,
      name: def.name,
      drawAtMs: null,
      updatedAt: null,
    });
  }

  const unsubs: Unsubscribe[] = FIXED_SESSION_DEFS.map((def) =>
    onSnapshot(
      doc(db, 'annualDrawSessions', def.id),
      (snapshot) => {
        state.set(
          def.id,
          parseSessionDoc(
            def,
            snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : undefined,
          ),
        );
        onUpdate(buildPayload(Array.from(state.values())));
      },
      (error) => {
        console.error(`Failed to subscribe to annualDrawSessions/${def.id}:`, error);
        onError?.(error);
      },
    ),
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function updateDrawSessionDate(
  sessionId: DrawSessionId,
  drawAtMs: number | null,
): Promise<AnnualDrawSessionsPayload> {
  const currentUser = auth.currentUser;
  if (
    !currentUser ||
    currentUser.emailVerified !== true ||
    currentUser.email?.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()
  ) {
    throw new Error('Unauthorized: Please sign in as the authorized administrator.');
  }

  const def = FIXED_SESSION_DEFS.find((d) => d.id === sessionId);
  if (!def) {
    throw new Error('Invalid draw session ID.');
  }

  const sanitizedMs =
    drawAtMs === null
      ? null
      : typeof drawAtMs === 'number' && Number.isFinite(drawAtMs) && drawAtMs > 0
        ? Math.floor(drawAtMs)
        : null;

  try {
    await setDoc(doc(db, 'annualDrawSessions', def.id), {
      id: def.id,
      order: def.order,
      name: def.name,
      drawAtMs: sanitizedMs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `annualDrawSessions/${def.id}`);
  }

  return fetchAnnualDrawSessions();
}
