import samsungUltraImg from '../assets/images/android_samsung_s25_1798301545320.jpg';
import oneplusProImg from '../assets/images/oneplus_prize_1798261917425.jpg';
import pixelVisorImg from '../assets/images/android_pixel_pro_1798301545184.jpg';
import xiaomiOpticsImg from '../assets/images/android_xiaomi_ultra_1798301546406.jpg';
import rogPerformanceImg from '../assets/images/android_asus_gaming_1798301545043.jpg';
import { auth } from '../lib/firebase';

export const REFERRAL_TARGET = 100;
export const WINNERS_COUNT = 5;
const DEVICE_ID_KEY = 'the_unknown_device_id_v1';
const TRACKING_TOKEN_KEY = 'the_unknown_ref_tracking_v1';
const CAPTURED_REF_KEY = 'the_unknown_invited_by_v1';

export type ParticipantStatus = 'pending' | 'approved' | 'rejected';

export interface AndroidPrizeInfo {
  id: string;
  label: string;
  subtitle: string;
  image: string;
}

export const ANDROID_PRIZE_GALLERY: AndroidPrizeInfo[] = [
  {
    id: 'samsung_ultra',
    label: 'Titanium Flagship Android Ultra',
    subtitle: 'Pro camera array & AMOLED display',
    image: samsungUltraImg,
  },
  {
    id: 'oneplus_pro',
    label: 'OnePlus Flagship Android',
    subtitle: 'High-refresh speed & fast charging',
    image: oneplusProImg,
  },
  {
    id: 'pixel_visor',
    label: 'Obsidian Visor Android Pro',
    subtitle: 'Clean Android & computational camera',
    image: pixelVisorImg,
  },
  {
    id: 'xiaomi_optics',
    label: 'Emerald Optics Android Ultra',
    subtitle: 'Circular precision camera flagship',
    image: xiaomiOpticsImg,
  },
  {
    id: 'rog_performance',
    label: 'Crimson Performance Android',
    subtitle: 'Gaming-grade thermal flagship',
    image: rogPerformanceImg,
  },
];

export function getPrizeImageById(prizeId: string): string {
  return ANDROID_PRIZE_GALLERY.find((p) => p.id === prizeId)?.image ?? oneplusProImg;
}

export interface PublicWinnerEntry {
  rank: number;
  displayName: string;
  district: string;
  referralCode: string;
  prizeId: string;
  prizeLabel: string;
}

export interface ReferralDrawResult {
  drawId: string;
  drawnAtMs: number;
  totalEligibleParticipants: number;
  randomSeedHash: string;
  winners: PublicWinnerEntry[];
}

export interface ReferralPublicSummary {
  targetParticipants: number;
  winnersCount: number;
  verifiedParticipantsCount: number;
  totalEligibleReferrals: number;
  pendingCount: number;
  campaignClosed: boolean;
  drawCompleted: boolean;
  drawResult: ReferralDrawResult | null;
  updatedAt: number;
}

export interface MyReferralStatus {
  id: string;
  displayName: string;
  district: string;
  thana: string;
  status: ParticipantStatus;
  rejectionReason: string;
  referralCode: string | null;
  verifiedReferralCount: number;
  targetReferrals: number;
  submittedAtMs: number;
  reviewedAtMs: number | null;
  campaignClosed: boolean;
  drawCompleted: boolean;
}

export interface AdminInviteeRecord {
  id: string;
  displayName: string;
  district: string;
  approvedAtMs: number;
}

export interface AdminReferralParticipant {
  id: string;
  fullName: string;
  mobileNumber: string;
  fullAddress: string;
  district: string;
  thana: string;
  referredByCode: string | null;
  status: ParticipantStatus;
  rejectionReason: string;
  referralCode: string | null;
  verifiedReferralCount: number;
  verifiedInvitees: AdminInviteeRecord[];
  submittedAtMs: number;
  reviewedAtMs: number | null;
}

export interface AdminReferralOverview {
  targetParticipants: number;
  winnersCount: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  campaignClosed: boolean;
  drawCompleted: boolean;
  drawResult: ReferralDrawResult | null;
  participants: AdminReferralParticipant[];
  updatedAt: number;
}

export function createInitialPublicSummary(): ReferralPublicSummary {
  return {
    targetParticipants: REFERRAL_TARGET,
    winnersCount: WINNERS_COUNT,
    verifiedParticipantsCount: 0,
    totalEligibleReferrals: 0,
    pendingCount: 0,
    campaignClosed: false,
    drawCompleted: false,
    drawResult: null,
    updatedAt: Date.now(),
  };
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 16) return existing;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const created = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `fallback-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  }
}

export function captureReferralCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('ref')?.trim().toUpperCase();
    if (fromUrl && /^REF-[A-Z0-9]{6,12}$/.test(fromUrl)) {
      window.localStorage.setItem(CAPTURED_REF_KEY, fromUrl);
      return fromUrl;
    }
    const stored = window.localStorage.getItem(CAPTURED_REF_KEY)?.trim().toUpperCase();
    if (stored && /^REF-[A-Z0-9]{6,12}$/.test(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage error
  }
  return '';
}

export function saveTrackingTokenLocal(token: string): void {
  try {
    window.localStorage.setItem(TRACKING_TOKEN_KEY, token);
  } catch {
    // Ignore
  }
}

export function loadTrackingTokenLocal(): string {
  try {
    const raw = window.localStorage.getItem(TRACKING_TOKEN_KEY)?.trim().toUpperCase() ?? '';
    return /^CHK-[A-F0-9]{24}$/.test(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function buildReferralShareUrl(referralCode: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?ref=${encodeURIComponent(referralCode)}#lucky-draw`;
}

export function subscribeReferralPublicStatus(
  onUpdate: (summary: ReferralPublicSummary) => void,
  onError?: (err: unknown) => void,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;

  const fetchInitial = async () => {
    try {
      const res = await fetch('/api/referral/public-status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ReferralPublicSummary;
      if (!closed) onUpdate(data);
    } catch (error) {
      if (!closed) onError?.(error);
    }
  };

  const connect = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      source = new EventSource('/api/referral/stream');
      source.onmessage = (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(event.data) as ReferralPublicSummary;
          if (typeof parsed.verifiedParticipantsCount === 'number') {
            onUpdate(parsed);
          }
        } catch {
          // Ignore malformed keepalive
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

export async function checkReferralCode(
  code: string,
): Promise<{ valid: boolean; referrerName?: string }> {
  const cleaned = code.trim().toUpperCase();
  if (!/^REF-[A-Z0-9]{6,12}$/.test(cleaned)) return { valid: false };
  try {
    const res = await fetch(`/api/referral/check-code/${encodeURIComponent(cleaned)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return { valid: false };
    return (await res.json()) as { valid: boolean; referrerName?: string };
  } catch {
    return { valid: false };
  }
}

export async function registerParticipant(params: {
  fullName: string;
  mobileNumber: string;
  fullAddress: string;
  district: string;
  thana: string;
  referredByCode?: string;
  website?: string; // honeypot
  formOpenedAtMs: number;
}): Promise<{ id: string; lookupToken: string; status: ParticipantStatus }> {
  const res = await fetch('/api/referral/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      deviceId: getOrCreateDeviceId(),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    lookupToken?: string;
    status?: ParticipantStatus;
    error?: string;
  };
  if (!res.ok || !body.lookupToken || !body.id) {
    throw new Error(body.error || 'Could not submit your registration. Please try again.');
  }
  saveTrackingTokenLocal(body.lookupToken);
  return {
    id: body.id,
    lookupToken: body.lookupToken,
    status: body.status ?? 'pending',
  };
}

export async function fetchMyReferralStatus(lookupToken: string): Promise<MyReferralStatus> {
  const cleaned = lookupToken.trim().toUpperCase();
  const res = await fetch(`/api/referral/my-status/${encodeURIComponent(cleaned)}`, {
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & Partial<MyReferralStatus>;
  if (!res.ok || !body.id) {
    throw new Error(body.error || 'No registration found for that tracking code.');
  }
  return body as MyReferralStatus;
}

async function getAdminBearerHeaders(): Promise<HeadersInit> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Unauthorized: Please sign in as the administrator.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export async function fetchAdminReferralOverview(): Promise<AdminReferralOverview> {
  const headers = await getAdminBearerHeaders();
  const res = await fetch('/api/referral/admin/overview', {
    headers,
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & Partial<AdminReferralOverview>;
  if (!res.ok || !Array.isArray(body.participants)) {
    throw new Error(body.error || 'Failed to load referral participants.');
  }
  return body as AdminReferralOverview;
}

export async function approveReferralParticipant(participantId: string): Promise<{
  referralCode: string;
  drawTriggered: boolean;
  drawResult: ReferralDrawResult | null;
}> {
  const headers = await getAdminBearerHeaders();
  const res = await fetch('/api/referral/admin/approve', {
    method: 'POST',
    headers,
    body: JSON.stringify({ participantId }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    referralCode?: string;
    drawTriggered?: boolean;
    drawResult?: ReferralDrawResult | null;
  };
  if (!res.ok || !body.referralCode) {
    throw new Error(body.error || 'Could not approve participant.');
  }
  return {
    referralCode: body.referralCode,
    drawTriggered: Boolean(body.drawTriggered),
    drawResult: body.drawResult ?? null,
  };
}

export async function rejectReferralParticipant(
  participantId: string,
  reason: string,
): Promise<void> {
  const headers = await getAdminBearerHeaders();
  const res = await fetch('/api/referral/admin/reject', {
    method: 'POST',
    headers,
    body: JSON.stringify({ participantId, reason }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not reject participant.');
  }
}
