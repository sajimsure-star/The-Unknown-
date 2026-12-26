export interface ParsedYouTubeVideo {
  videoId: string;
  isShort: boolean;
  startSeconds: number | null;
  embedUrl: string;
  watchUrl: string;
}

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function parseStartSeconds(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  // Support formats like 1m30s, 2h3m4s, 90s
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

/**
 * Automatically detects standard YouTube watch URLs, youtu.be short links,
 * YouTube Shorts, live URLs, and embed URLs (including youtube-nocookie.com).
 * Returns null for non-YouTube URLs so MP4/WebM sources continue unaffected.
 */
export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeVideo | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
  let candidateId = '';
  let isShort = false;

  if (host === 'youtu.be') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    candidateId = parts[0] || '';
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parsed.pathname === '/watch') {
      candidateId = parsed.searchParams.get('v') || '';
    } else if (parts[0] === 'embed' && parts[1]) {
      candidateId = parts[1];
    } else if (parts[0] === 'shorts' && parts[1]) {
      candidateId = parts[1];
      isShort = true;
    } else if (parts[0] === 'live' && parts[1]) {
      candidateId = parts[1];
    } else if (parts[0] === 'v' && parts[1]) {
      candidateId = parts[1];
    }
  } else {
    return null;
  }

  if (!YOUTUBE_ID_PATTERN.test(candidateId)) {
    return null;
  }

  const startSeconds =
    parseStartSeconds(parsed.searchParams.get('start')) ??
    parseStartSeconds(parsed.searchParams.get('t'));

  const params = new URLSearchParams({
    autoplay: '1',
    playsinline: '1',
    controls: '1',
    fs: '1',
    rel: '0',
    modestbranding: '1',
    enablejsapi: '1',
  });

  if (startSeconds !== null && startSeconds > 0) {
    params.set('start', String(startSeconds));
  }

  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    params.set('origin', window.location.origin);
  }

  const embedUrl = `https://www.youtube.com/embed/${candidateId}?${params.toString()}`;
  const watchUrl =
    startSeconds !== null && startSeconds > 0
      ? `https://www.youtube.com/watch?v=${candidateId}&t=${startSeconds}s`
      : `https://www.youtube.com/watch?v=${candidateId}`;

  return {
    videoId: candidateId,
    isShort,
    startSeconds,
    embedUrl,
    watchUrl,
  };
}

export type YouTubeCheckStatus =
  | { status: 'available'; title?: string }
  | { status: 'unavailable'; reason: string }
  | { status: 'restricted'; reason: string }
  | { status: 'unknown' };

/**
 * Checks whether a YouTube video exists and permits embedding via YouTube's official oEmbed endpoint.
 * Never attempts to bypass YouTube playback or embedding restrictions.
 */
export async function checkYouTubeEmbedAvailability(
  watchUrl: string,
  signal?: AbortSignal,
): Promise<YouTubeCheckStatus> {
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
    const res = await fetch(endpoint, { signal });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { title?: string };
      return { status: 'available', title: data.title };
    }
    if (res.status === 404 || res.status === 400) {
      return {
        status: 'unavailable',
        reason: 'This YouTube video is unavailable, private, or has been removed.',
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        status: 'restricted',
        reason: 'The video owner has disabled embedded playback or restricted this video on external websites.',
      };
    }
    return { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  }
}

export function getYouTubePlayerErrorMessage(errorCode: number): string {
  switch (errorCode) {
    case 2:
      return 'This YouTube video link is invalid or malformed.';
    case 5:
      return 'This video could not be played in the embedded player.';
    case 100:
      return 'This YouTube video is unavailable, private, or has been deleted.';
    case 101:
    case 150:
    case 153:
      return 'The video owner has restricted or disabled embedded playback for this video.';
    default:
      return 'This YouTube video cannot be played right now inside the embedded player.';
  }
}
