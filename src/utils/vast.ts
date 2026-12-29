export const VAST_AD_URL =
  'https://amusedstudent.com/d.mgFzz_dfGcNavfZcGBUs/eedmW9JuMZBUGlvk_P/Thcz3VOuTDg/w/MQTAMHtFNvz/cV5qOnDzAKxQN/wk';

export type VastTrackingEvent =
  | 'start'
  | 'firstQuartile'
  | 'midpoint'
  | 'thirdQuartile'
  | 'complete'
  | 'skip';

export interface ParsedVastAd {
  mediaUrl: string;
  mediaType: string;
  durationSec: number | null;
  skipOffsetSec: number;
  clickThroughUrl: string | null;
  clickTrackingUrls: string[];
  impressionUrls: string[];
  trackingEvents: Record<VastTrackingEvent, string[]>;
}

const DEFAULT_SKIP_OFFSET_SEC = 5;
const VAST_TIMEOUT_MS = 4500;
const MAX_WRAPPER_DEPTH = 3;

function isSafeHttpUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed);
}

function parseTimeToSeconds(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

function parseSkipOffset(raw: string | null | undefined, durationSec: number | null): number {
  if (!raw) return DEFAULT_SKIP_OFFSET_SEC;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number(trimmed.slice(0, -1));
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100 && durationSec && durationSec > 0) {
      return Math.max(0, Math.round((durationSec * pct) / 100));
    }
    return DEFAULT_SKIP_OFFSET_SEC;
  }
  const parsed = parseTimeToSeconds(trimmed);
  return parsed !== null ? Math.max(0, Math.round(parsed)) : DEFAULT_SKIP_OFFSET_SEC;
}

function getElementsByLocalName(parent: ParentNode, localName: string): Element[] {
  const all = Array.from(parent.querySelectorAll('*'));
  return all.filter((el) => el.localName.toLowerCase() === localName.toLowerCase());
}

function pickBestMediaFile(mediaFiles: Element[]): { url: string; type: string } | null {
  const candidates: Array<{ url: string; type: string; score: number }> = [];

  for (const mf of mediaFiles) {
    const url = mf.textContent?.trim();
    if (!isSafeHttpUrl(url)) continue;

    const mime = (mf.getAttribute('type') || '').toLowerCase();
    const delivery = (mf.getAttribute('delivery') || 'progressive').toLowerCase();
    const width = Number(mf.getAttribute('width') || 0);

    // Restrict strictly to universally playable HTML5 video formats
    let score = 0;
    if (mime.includes('mp4')) score += 100;
    else if (mime.includes('webm')) score += 80;
    else if (mime.includes('ogg')) score += 60;
    else if (url.match(/\.mp4(\?|$)/i)) score += 95;
    else if (url.match(/\.webm(\?|$)/i)) score += 75;
    else continue;

    if (delivery === 'progressive') score += 30;
    if (width >= 480 && width <= 1280) score += 20;
    else if (width > 0) score += 10;

    candidates.push({ url, type: mime || 'video/mp4', score });
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length === 0) return null;
  return { url: candidates[0].url, type: candidates[0].type };
}

function createEmptyTracking(): Record<VastTrackingEvent, string[]> {
  return {
    start: [],
    firstQuartile: [],
    midpoint: [],
    thirdQuartile: [],
    complete: [],
    skip: [],
  };
}

function mergeTracking(
  target: Record<VastTrackingEvent, string[]>,
  source: Record<VastTrackingEvent, string[]>,
): void {
  (Object.keys(target) as VastTrackingEvent[]).forEach((key) => {
    target[key].push(...source[key]);
  });
}

function extractTrackingFromNode(node: Element): Record<VastTrackingEvent, string[]> {
  const map = createEmptyTracking();
  for (const tr of getElementsByLocalName(node, 'Tracking')) {
    const evt = tr.getAttribute('event') as VastTrackingEvent | null;
    const url = tr.textContent?.trim();
    if (evt && evt in map && isSafeHttpUrl(url)) {
      map[evt].push(url);
    }
  }
  return map;
}

export function fireVastTrackingUrls(urls: string[]): void {
  for (const url of urls) {
    if (!isSafeHttpUrl(url)) continue;
    try {
      const img = new Image();
      img.referrerPolicy = 'no-referrer-when-downgrade';
      img.src = url;
    } catch {
      // Non-blocking tracking beacon; never interrupt video playback
    }
  }
}

async function fetchXmlWithTimeout(url: string, parentSignal: AbortSignal): Promise<string | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), VAST_TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer-when-downgrade',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Fetches and parses a VAST 2.0/3.0/4.x XML document (supporting InLine and Wrapper tags).
 * Returns null cleanly on any HTTP, CORS, timeout, empty, or unsupported response
 * so the main door video immediately plays without blocking visitors.
 */
export async function fetchAndParseVast(
  vastUrl: string,
  signal: AbortSignal,
  depth = 0,
  accumulatedImpressions: string[] = [],
  accumulatedTracking: Record<VastTrackingEvent, string[]> = createEmptyTracking(),
  accumulatedClickTracking: string[] = [],
): Promise<ParsedVastAd | null> {
  if (!isSafeHttpUrl(vastUrl) || depth > MAX_WRAPPER_DEPTH || signal.aborted) {
    return null;
  }

  const xmlText = await fetchXmlWithTimeout(vastUrl, signal);
  if (!xmlText || signal.aborted) return null;

  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) return null;

  const impressions = [
    ...accumulatedImpressions,
    ...getElementsByLocalName(doc, 'Impression')
      .map((el) => el.textContent?.trim())
      .filter(isSafeHttpUrl),
  ];

  const tracking = createEmptyTracking();
  mergeTracking(tracking, accumulatedTracking);
  mergeTracking(tracking, extractTrackingFromNode(doc.documentElement));

  const clickTracking = [
    ...accumulatedClickTracking,
    ...getElementsByLocalName(doc, 'ClickTracking')
      .map((el) => el.textContent?.trim())
      .filter(isSafeHttpUrl),
  ];

  // Follow VAST Wrapper redirect if present
  const wrapperUriNode = getElementsByLocalName(doc, 'VASTAdTagURI')[0];
  if (wrapperUriNode) {
    const nextUrl = wrapperUriNode.textContent?.trim();
    if (isSafeHttpUrl(nextUrl)) {
      return fetchAndParseVast(nextUrl, signal, depth + 1, impressions, tracking, clickTracking);
    }
    return null;
  }

  // Parse InLine linear media file
  const mediaFiles = getElementsByLocalName(doc, 'MediaFile');
  const bestMedia = pickBestMediaFile(mediaFiles);
  if (!bestMedia) return null;

  const linearNode = getElementsByLocalName(doc, 'Linear')[0];
  const durationNode = getElementsByLocalName(doc, 'Duration')[0];
  const durationSec = parseTimeToSeconds(durationNode?.textContent);
  const skipOffsetSec = parseSkipOffset(linearNode?.getAttribute('skipoffset'), durationSec);

  const clickThroughRaw = getElementsByLocalName(doc, 'ClickThrough')[0]?.textContent?.trim();
  const clickThroughUrl = isSafeHttpUrl(clickThroughRaw) ? clickThroughRaw : null;

  return {
    mediaUrl: bestMedia.url,
    mediaType: bestMedia.type,
    durationSec,
    skipOffsetSec,
    clickThroughUrl,
    clickTrackingUrls: clickTracking,
    impressionUrls: impressions,
    trackingEvents: tracking,
  };
}
