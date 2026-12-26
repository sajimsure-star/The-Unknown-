import { auth } from './firebase';

export interface AdminSignInStatusResponse {
  admin_signin_visible: boolean;
  updatedAt: number;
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
 * Subscribes to live public Admin Sign-In button visibility (admin_signin_visible)
 * with instant Server-Sent Events updates and automatic reconnect.
 */
export function subscribeAdminSignInVisible(
  onUpdate: (visible: boolean) => void,
  onError?: (error: unknown) => void,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;

  const fetchInitial = async () => {
    try {
      const res = await fetch('/api/admin-signin/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as AdminSignInStatusResponse;
      if (!closed && typeof data.admin_signin_visible === 'boolean') {
        onUpdate(data.admin_signin_visible);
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
      source = new EventSource('/api/admin-signin/stream');
      source.onmessage = (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(event.data) as AdminSignInStatusResponse;
          if (typeof parsed.admin_signin_visible === 'boolean') {
            onUpdate(parsed.admin_signin_visible);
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

export async function fetchAdminSignInStatus(): Promise<AdminSignInStatusResponse> {
  const res = await fetch('/api/admin-signin/status', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Could not load Admin Sign-In visibility status.');
  }
  return (await res.json()) as AdminSignInStatusResponse;
}

export async function notifyAdminAutoHide(): Promise<AdminSignInStatusResponse | null> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/admin-signin/auto-hide', {
      method: 'POST',
      headers,
    });
    if (!res.ok) return null;
    return (await res.json()) as AdminSignInStatusResponse;
  } catch {
    return null;
  }
}

export async function setAdminSignInVisibility(
  visible: boolean,
): Promise<AdminSignInStatusResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-signin/visibility', {
    method: 'POST',
    headers,
    body: JSON.stringify({ admin_signin_visible: visible }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & Partial<AdminSignInStatusResponse>;
  if (!res.ok || typeof body.admin_signin_visible !== 'boolean') {
    throw new Error(body.error || 'Could not update Admin Sign-In visibility.');
  }
  return {
    admin_signin_visible: body.admin_signin_visible,
    updatedAt: body.updatedAt ?? Date.now(),
  };
}
