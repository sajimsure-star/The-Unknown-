import { auth } from './firebase';

export interface PublicSwitchStatus {
  enabled: boolean;
  updatedAt: number;
}

export interface AdminSwitchInfo extends PublicSwitchStatus {
  emailConfigured: boolean;
  emailProvider: string;
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Not signed in.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

/**
 * Subscribes to live public Admin Sign-In button visibility from the backend server.
 * Immediately hydrates via GET /api/admin-switch/status and receives zero-refresh updates via SSE.
 */
export function subscribeAdminLoginSwitch(
  onUpdate: (enabled: boolean) => void,
  onError?: (error: unknown) => void,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;

  const fetchInitial = async () => {
    try {
      const res = await fetch('/api/admin-switch/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PublicSwitchStatus;
      if (!closed && typeof data.enabled === 'boolean') {
        onUpdate(data.enabled);
      }
    } catch (error) {
      if (!closed) {
        onError?.(error);
      }
    }
  };

  const connectStream = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      source = new EventSource('/api/admin-switch/stream');
      source.onmessage = (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(event.data) as PublicSwitchStatus;
          if (typeof parsed.enabled === 'boolean') {
            onUpdate(parsed.enabled);
          }
        } catch {
          // Ignore malformed keepalive payload
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed && retryTimer === null) {
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void fetchInitial();
            connectStream();
          }, 4000);
        }
      };
    } catch (error) {
      onError?.(error);
    }
  };

  void fetchInitial();
  connectStream();

  return () => {
    closed = true;
    source?.close();
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
    }
  };
}

export async function notifyAdminAutoHide(): Promise<PublicSwitchStatus | null> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/admin-switch/auto-hide', {
      method: 'POST',
      headers,
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicSwitchStatus;
  } catch {
    return null;
  }
}

export async function fetchAdminSwitchInfo(): Promise<AdminSwitchInfo> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-switch/admin-status', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error('Could not load Admin Sign-In switch status.');
  }
  return (await res.json()) as AdminSwitchInfo;
}

export async function setAdminSwitchStatus(enabled: boolean): Promise<PublicSwitchStatus> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-switch/set-status', {
    method: 'POST',
    headers,
    body: JSON.stringify({ enabled }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & Partial<PublicSwitchStatus>;
  if (!res.ok || typeof body.enabled !== 'boolean') {
    throw new Error(body.error || 'Could not update Admin Sign-In visibility.');
  }
  return { enabled: body.enabled, updatedAt: body.updatedAt ?? Date.now() };
}

export async function sendAdminControlEmail(): Promise<{ sent: boolean; expiresInMinutes?: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-switch/send-email', {
    method: 'POST',
    headers,
  });
  const body = (await res.json().catch(() => ({}))) as {
    sent?: boolean;
    expiresInMinutes?: number;
    error?: string;
  };
  if (!res.ok || !body.sent) {
    throw new Error(body.error || 'Could not send control email.');
  }
  return { sent: true, expiresInMinutes: body.expiresInMinutes };
}
