import { auth } from '../lib/firebase';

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

export function createInitialDrawSessions(): AnnualDrawSession[] {
  return [
    { id: 'eid_ul_fitr', order: 1, name: 'Eid-ul-Fitr Special Draw', drawAtMs: null, updatedAt: null },
    { id: 'eid_ul_adha', order: 2, name: 'Eid-ul-Adha Special Draw', drawAtMs: null, updatedAt: null },
    { id: 'pohela_boishakh', order: 3, name: 'Pohela Boishakh Special Draw', drawAtMs: null, updatedAt: null },
    { id: 'victory_day', order: 4, name: 'Victory Day Special Draw', drawAtMs: null, updatedAt: null },
    { id: 'year_end_mega', order: 5, name: 'Year-End Mega Draw', drawAtMs: null, updatedAt: null },
  ];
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
  const res = await fetch('/api/draw-sessions', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Unable to load annual draw sessions.');
  }
  return (await res.json()) as AnnualDrawSessionsPayload;
}

export function subscribeAnnualDrawSessions(
  onUpdate: (payload: AnnualDrawSessionsPayload) => void,
  onError?: (err: unknown) => void,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;

  const fetchInitial = async () => {
    try {
      const data = await fetchAnnualDrawSessions();
      if (!closed) onUpdate(data);
    } catch (error) {
      if (!closed) onError?.(error);
    }
  };

  const connect = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      source = new EventSource('/api/draw-sessions/stream');
      source.onmessage = (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(event.data) as AnnualDrawSessionsPayload;
          if (Array.isArray(parsed.sessions) && parsed.sessions.length === 5) {
            onUpdate(parsed);
          }
        } catch {
          // Ignore keepalive frames
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed && retryTimer === null) {
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void fetchInitial();
            connect();
          }, 4000);
        }
      };
    } catch (error) {
      onError?.(error);
    }
  };

  void fetchInitial();
  connect();

  return () => {
    closed = true;
    source?.close();
    if (retryTimer !== null) window.clearTimeout(retryTimer);
  };
}

export async function updateDrawSessionDate(
  sessionId: DrawSessionId,
  drawAtMs: number | null,
): Promise<AnnualDrawSessionsPayload> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Unauthorized: Please sign in as the administrator.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch(`/api/draw-sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ drawAtMs }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & Partial<AnnualDrawSessionsPayload>;
  if (!res.ok || !Array.isArray(body.sessions)) {
    throw new Error(body.error || 'Could not update draw session date.');
  }
  return body as AnnualDrawSessionsPayload;
}
