import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import samsungUltraImg from '../assets/images/android_samsung_s25_1798301545320.jpg';
import oneplusProImg from '../assets/images/oneplus_prize_1798261917425.jpg';
import pixelVisorImg from '../assets/images/android_pixel_pro_1798301545184.jpg';
import xiaomiOpticsImg from '../assets/images/android_xiaomi_ultra_1798301546406.jpg';
import rogPerformanceImg from '../assets/images/android_asus_gaming_1798301545043.jpg';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

export const REFERRAL_TARGET = 100;
export const WINNERS_COUNT = 5;
const DEVICE_ID_KEY = 'the_unknown_device_id_v1';
const TRACKING_TOKEN_KEY = 'the_unknown_ref_tracking_v1';
const CAPTURED_REF_KEY = 'the_unknown_invited_by_v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIN_DWELL_MS = 1800;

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

let cachedCampaignFlags = { campaignClosed: false, drawCompleted: false };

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

function getUpgradeConsoleUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return '';
}

function extractErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isQuotaError(error: unknown): boolean {
  const code = extractErrorCode(error);
  const msg = extractErrorMessage(error);
  return code === 'resource-exhausted' || msg.includes('Quota exceeded');
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomReferralCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `REF-${suffix}`;
}

function randomIntSecure(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limitVal = maxUint32 - (maxUint32 % maxExclusive);
  const arr = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(arr);
    value = arr[0];
  } while (value >= limitVal);
  return value % maxExclusive;
}

function secureShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomIntSecure(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle?.digest) {
    throw new Error('Secure browser hashing (Web Crypto) is unavailable. Please open this site over HTTPS in a modern browser.');
  }
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bengaliDigitsToAscii(input: string): string {
  const map: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
  };
  return input.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

function normalizeMobile(raw: string): string {
  const digits = bengaliDigitsToAscii(raw).replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

function toPublicDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Participant';
  if (parts.length === 1) return parts[0].slice(0, 50);
  const lastChars = Array.from(parts[parts.length - 1]);
  const lastInitial = (lastChars[0] ?? '').toUpperCase();
  return `${parts[0]} ${lastInitial}.`.slice(0, 60);
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function parseCampaignDoc(data: Record<string, unknown>): ReferralPublicSummary {
  const summary: ReferralPublicSummary = {
    targetParticipants:
      typeof data.targetParticipants === 'number' ? data.targetParticipants : REFERRAL_TARGET,
    winnersCount: typeof data.winnersCount === 'number' ? data.winnersCount : WINNERS_COUNT,
    verifiedParticipantsCount:
      typeof data.verifiedParticipantsCount === 'number' ? data.verifiedParticipantsCount : 0,
    totalEligibleReferrals:
      typeof data.totalEligibleReferrals === 'number' ? data.totalEligibleReferrals : 0,
    pendingCount: typeof data.pendingCount === 'number' ? data.pendingCount : 0,
    campaignClosed: Boolean(data.campaignClosed),
    drawCompleted: Boolean(data.drawCompleted),
    drawResult: (data.drawResult as ReferralDrawResult | null) ?? null,
    updatedAt: timestampToMs(data.updatedAt),
  };
  cachedCampaignFlags = {
    campaignClosed: summary.campaignClosed,
    drawCompleted: summary.drawCompleted,
  };
  return summary;
}

function assertAuthorizedAdmin(): void {
  const user = auth.currentUser;
  if (
    !user ||
    user.emailVerified !== true ||
    user.email?.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()
  ) {
    throw new Error('Unauthorized: Please sign in as the authorized administrator.');
  }
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 16) return existing;
    const created = randomHex(16);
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
  const ref = doc(db, 'referralCampaign', 'current');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        const empty = createInitialPublicSummary();
        cachedCampaignFlags = { campaignClosed: false, drawCompleted: false };
        onUpdate(empty);
        return;
      }
      onUpdate(parseCampaignDoc(snapshot.data() as Record<string, unknown>));
    },
    (error) => {
      console.error('Failed to subscribe to referralCampaign/current:', error);
      onError?.(error);
    },
  );
}

export async function checkReferralCode(
  code: string,
): Promise<{ valid: boolean; referrerName?: string }> {
  const cleaned = code.trim().toUpperCase();
  if (!/^REF-[A-Z0-9]{6,12}$/.test(cleaned)) return { valid: false };
  try {
    const snap = await getDoc(doc(db, 'referralCodes', cleaned));
    if (!snap.exists()) return { valid: false };
    const data = snap.data();
    if (data.active !== true || typeof data.referrerName !== 'string') {
      return { valid: false };
    }
    return { valid: true, referrerName: data.referrerName };
  } catch (error) {
    console.error('Failed to validate referral code:', error);
    return { valid: false };
  }
}

function formatRegistrationError(error: unknown, campaignClosed = false): string {
  const code = extractErrorCode(error);
  const msg = extractErrorMessage(error);

  if (isQuotaError(error)) {
    return `Daily Firebase database quota exceeded. Quota resets at midnight Pacific. Upgrade or inspect usage at ${getUpgradeConsoleUrl()}`;
  }
  if (code === 'permission-denied' || msg.includes('permission-denied')) {
    if (campaignClosed) {
      return 'This campaign has reached 100 verified participants and is now closed to new entries.';
    }
    return 'This mobile number or device has already been registered for the Lucky Draw, or the submission was blocked by Firebase security rules.';
  }
  if (code === 'already-exists' || msg.includes('already-exists')) {
    return 'This mobile number or device has already been registered for the Lucky Draw.';
  }
  if (code === 'invalid-argument') {
    return 'Some registration details could not be accepted by Firebase (invalid-argument). Please review your entries and try again.';
  }
  if (code === 'failed-precondition') {
    return 'Database precondition check failed (failed-precondition). Please refresh the page and try again.';
  }
  if (code === 'unauthenticated') {
    return 'Firebase rejected the request as unauthenticated (unauthenticated). Please refresh the page and try again.';
  }
  if (code === 'aborted') {
    return 'Another registration was processed at the same moment (aborted). Please try submitting again.';
  }
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('offline') ||
    msg.includes('network')
  ) {
    return 'Network error connecting to Firebase. Please check your internet connection and try again.';
  }
  const suffix = code ? ` (${code})` : '';
  return `Could not submit your registration${suffix}. Please check your details and try again.`;
}

export async function registerParticipant(params: {
  fullName: string;
  mobileNumber: string;
  fullAddress: string;
  district: string;
  thana: string;
  referredByCode?: string;
  website?: string;
  formOpenedAtMs: number;
}): Promise<{ id: string; lookupToken: string; status: ParticipantStatus }> {
  // Anti-bot honeypot
  if (typeof params.website === 'string' && params.website.trim().length > 0) {
    throw new Error('Submission rejected by automated spam check.');
  }

  // Anti-bot dwell time
  if (params.formOpenedAtMs > 0 && Date.now() - params.formOpenedAtMs < MIN_DWELL_MS) {
    throw new Error('Please take a moment to review your details before submitting.');
  }

  const fullName = params.fullName.trim();
  const fullAddress = params.fullAddress.trim();
  const district = params.district.trim();
  const thana = params.thana.trim();
  const normalizedMobile = normalizeMobile(params.mobileNumber);

  if (fullName.length < 2 || fullName.length > 100) {
    throw new Error('Please enter your Full Name (2 to 100 characters).');
  }
  if (!/^[0-9]{10,15}$/.test(normalizedMobile)) {
    throw new Error('Please enter a valid Mobile Number (e.g. 01XXXXXXXXX).');
  }
  if (fullAddress.length < 6 || fullAddress.length > 400) {
    throw new Error('Please enter your complete delivery address.');
  }
  if (district.length < 2 || district.length > 80) {
    throw new Error('Please select your District (জেলা).');
  }
  if (thana.length < 2 || thana.length > 100) {
    throw new Error('Please enter your Thana / Upazila (থানা / উপজেলা).');
  }

  const rawRef = params.referredByCode?.trim().toUpperCase() ?? '';
  const referredByCode = /^REF-[A-Z0-9]{6,12}$/.test(rawRef) ? rawRef : '';

  const participantId = `PAR-${randomHex(8).toUpperCase()}`;
  const lookupToken = `CHK-${randomHex(12).toUpperCase()}`;
  const displayName = toPublicDisplayName(fullName);
  const nowMs = Date.now();

  const firebaseMeta = {
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    participantId,
    lookupToken,
  };

  let mobileHash = '';
  let deviceIdHash = '';
  try {
    const deviceIdRaw = getOrCreateDeviceId();
    [mobileHash, deviceIdHash] = await Promise.all([
      sha256Hex(normalizedMobile),
      sha256Hex(deviceIdRaw),
    ]);
  } catch (error) {
    console.error('[LuckyDraw] Step 1 (hash) failed:', {
      ...firebaseMeta,
      code: extractErrorCode(error),
      message: extractErrorMessage(error),
    });
    throw error instanceof Error ? error : new Error('Could not prepare registration security checks.');
  }

  // Step 2: Check whether /referralCampaign/current exists and is still open
  let campaignDocExists = false;
  try {
    const campaignSnap = await getDoc(doc(db, 'referralCampaign', 'current'));
    if (campaignSnap.exists()) {
      campaignDocExists = true;
      const campaignData = campaignSnap.data();
      if (campaignData.campaignClosed === true || campaignData.drawCompleted === true) {
        console.warn('[LuckyDraw] Step 2 (campaign check): campaign closed', firebaseMeta);
        throw new Error(
          'This campaign has reached 100 verified participants and is now closed to new entries.',
        );
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('now closed to new entries')) {
      throw error;
    }
    console.error('[LuckyDraw] Step 2 (getDoc referralCampaign/current) failed:', {
      ...firebaseMeta,
      code: extractErrorCode(error),
      message: extractErrorMessage(error),
    });
    throw new Error(formatRegistrationError(error));
  }

  // Step 3: Commit atomic batch enforcing Pending Approval + duplicate mobile/device locks
  const batch = writeBatch(db);

  // 1. Strictly private PII record (readable solely by Admin)
  batch.set(doc(db, 'referralParticipants', participantId), {
    id: participantId,
    fullName,
    mobileNumber: normalizedMobile,
    mobileHash,
    fullAddress,
    district,
    thana,
    deviceIdHash,
    referredByCode,
    status: 'pending',
    rejectionReason: '',
    referralCode: '',
    lookupToken,
    verifiedReferralCount: 0,
    submittedAt: serverTimestamp(),
    submittedAtMs: nowMs,
    updatedAt: serverTimestamp(),
    reviewedAtMs: 0,
  });

  // 2. Public non-PII status tracker keyed by unguessable CHK-... token
  batch.set(doc(db, 'referralStatuses', lookupToken), {
    id: participantId,
    lookupToken,
    displayName,
    district,
    thana,
    status: 'pending',
    rejectionReason: '',
    referralCode: '',
    verifiedReferralCount: 0,
    targetReferrals: REFERRAL_TARGET,
    submittedAtMs: nowMs,
    reviewedAtMs: 0,
    updatedAt: serverTimestamp(),
  });

  // 3. Immutable duplicate mobile hash lock (fails atomically if phone already registered)
  batch.set(doc(db, 'usedMobileHashes', mobileHash), {
    participantId,
    createdAt: serverTimestamp(),
  });

  // 4. Immutable duplicate device hash lock (fails atomically if device already registered)
  batch.set(doc(db, 'usedDeviceHashes', deviceIdHash), {
    participantId,
    createdAt: serverTimestamp(),
  });

  // 5. Increment public pendingCount atomically when campaign doc already exists
  if (campaignDocExists) {
    batch.update(doc(db, 'referralCampaign', 'current'), {
      pendingCount: increment(1),
      lastPendingParticipantId: participantId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    const code = extractErrorCode(error);
    const message = extractErrorMessage(error);
    console.error('[LuckyDraw] Step 3 (batch.commit) failed:', {
      ...firebaseMeta,
      code,
      message,
      campaignDocExists,
      paths: [
        `referralParticipants/${participantId}`,
        `referralStatuses/${lookupToken}`,
        `usedMobileHashes/${mobileHash.slice(0, 12)}...`,
        `usedDeviceHashes/${deviceIdHash.slice(0, 12)}...`,
        ...(campaignDocExists ? ['referralCampaign/current'] : []),
      ],
      authSignedIn: Boolean(auth.currentUser),
    });

    let closedNow = false;
    if (code === 'permission-denied' || message.includes('permission-denied')) {
      try {
        const recheck = await getDoc(doc(db, 'referralCampaign', 'current'));
        closedNow = Boolean(
          recheck.exists() &&
            (recheck.data().campaignClosed === true || recheck.data().drawCompleted === true),
        );
      } catch {
        closedNow = false;
      }
    }
    throw new Error(formatRegistrationError(error, closedNow));
  }

  saveTrackingTokenLocal(lookupToken);
  return {
    id: participantId,
    lookupToken,
    status: 'pending',
  };
}

export async function fetchMyReferralStatus(lookupToken: string): Promise<MyReferralStatus> {
  const cleaned = lookupToken.trim().toUpperCase();
  if (!/^CHK-[A-F0-9]{24}$/.test(cleaned)) {
    throw new Error('No registration found for that tracking code.');
  }

  try {
    const snap = await getDoc(doc(db, 'referralStatuses', cleaned));
    if (!snap.exists()) {
      throw new Error('No registration found for that tracking code.');
    }
    const data = snap.data();
    return {
      id: String(data.id),
      displayName: String(data.displayName ?? 'Participant'),
      district: String(data.district ?? ''),
      thana: String(data.thana ?? ''),
      status: (data.status as ParticipantStatus) ?? 'pending',
      rejectionReason: String(data.rejectionReason ?? ''),
      referralCode:
        typeof data.referralCode === 'string' && data.referralCode.length > 0
          ? data.referralCode
          : null,
      verifiedReferralCount:
        typeof data.verifiedReferralCount === 'number' ? data.verifiedReferralCount : 0,
      targetReferrals:
        typeof data.targetReferrals === 'number' ? data.targetReferrals : REFERRAL_TARGET,
      submittedAtMs: typeof data.submittedAtMs === 'number' ? data.submittedAtMs : Date.now(),
      reviewedAtMs:
        typeof data.reviewedAtMs === 'number' && data.reviewedAtMs > 0 ? data.reviewedAtMs : null,
      campaignClosed: cachedCampaignFlags.campaignClosed,
      drawCompleted: cachedCampaignFlags.drawCompleted,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('No registration found')) {
      throw error;
    }
    if (isQuotaError(error)) {
      throw new Error(`Daily Firebase database quota exceeded. Check ${getUpgradeConsoleUrl()}`);
    }
    throw new Error('Unable to check registration status right now. Please try again.');
  }
}

export async function fetchAdminReferralOverview(): Promise<AdminReferralOverview> {
  assertAuthorizedAdmin();

  try {
    const [campaignSnap, participantsSnap] = await Promise.all([
      getDoc(doc(db, 'referralCampaign', 'current')),
      getDocs(
        query(
          collection(db, 'referralParticipants'),
          orderBy('submittedAtMs', 'desc'),
          limit(250),
        ),
      ),
    ]);

    const participants: AdminReferralParticipant[] = participantsSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id ?? docSnap.id),
        fullName: String(d.fullName ?? ''),
        mobileNumber: String(d.mobileNumber ?? ''),
        fullAddress: String(d.fullAddress ?? ''),
        district: String(d.district ?? ''),
        thana: String(d.thana ?? ''),
        referredByCode:
          typeof d.referredByCode === 'string' && d.referredByCode.length > 0
            ? d.referredByCode
            : null,
        status: (d.status as ParticipantStatus) ?? 'pending',
        rejectionReason: String(d.rejectionReason ?? ''),
        referralCode:
          typeof d.referralCode === 'string' && d.referralCode.length > 0 ? d.referralCode : null,
        verifiedReferralCount:
          typeof d.verifiedReferralCount === 'number' ? d.verifiedReferralCount : 0,
        verifiedInvitees: [],
        submittedAtMs: typeof d.submittedAtMs === 'number' ? d.submittedAtMs : 0,
        reviewedAtMs:
          typeof d.reviewedAtMs === 'number' && d.reviewedAtMs > 0 ? d.reviewedAtMs : null,
      };
    });

    // Load verified invitees subcollections only for referrers who actually have invitees
    await Promise.all(
      participants
        .filter((p) => p.status === 'approved' && p.referralCode && p.verifiedReferralCount > 0)
        .map(async (p) => {
          try {
            const inviteesSnap = await getDocs(
              query(
                collection(db, 'referralInvitees', p.referralCode!, 'items'),
                orderBy('approvedAtMs', 'desc'),
                limit(150),
              ),
            );
            p.verifiedInvitees = inviteesSnap.docs.map((inv) => {
              const idata = inv.data();
              return {
                id: String(idata.id ?? inv.id),
                displayName: String(idata.displayName ?? ''),
                district: String(idata.district ?? ''),
                approvedAtMs: typeof idata.approvedAtMs === 'number' ? idata.approvedAtMs : 0,
              };
            });
          } catch {
            p.verifiedInvitees = [];
          }
        }),
    );

    const approvedCount = participants.filter((p) => p.status === 'approved').length;
    const pendingCount = participants.filter((p) => p.status === 'pending').length;
    const rejectedCount = participants.filter((p) => p.status === 'rejected').length;
    const totalEligibleReferrals = participants
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + p.verifiedReferralCount, 0);

    const existingCampaign = campaignSnap.exists()
      ? parseCampaignDoc(campaignSnap.data() as Record<string, unknown>)
      : null;

    const drawCompleted = existingCampaign?.drawCompleted ?? false;
    const campaignClosed = existingCampaign?.campaignClosed ?? false;
    const drawResult = existingCampaign?.drawResult ?? null;

    // Initialize or reconcile public campaign summary singleton once when needed
    if (
      !existingCampaign ||
      (!drawCompleted &&
        (existingCampaign.verifiedParticipantsCount !== approvedCount ||
          existingCampaign.pendingCount !== pendingCount ||
          existingCampaign.totalEligibleReferrals !== totalEligibleReferrals))
    ) {
      await setDoc(doc(db, 'referralCampaign', 'current'), {
        targetParticipants: REFERRAL_TARGET,
        winnersCount: WINNERS_COUNT,
        verifiedParticipantsCount: approvedCount,
        totalEligibleReferrals,
        pendingCount,
        campaignClosed,
        drawCompleted,
        lastPendingParticipantId: '',
        drawResult,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        console.warn('Could not sync referralCampaign/current summary:', err);
      });
    }

    return {
      targetParticipants: REFERRAL_TARGET,
      winnersCount: WINNERS_COUNT,
      approvedCount,
      pendingCount,
      rejectedCount,
      campaignClosed,
      drawCompleted,
      drawResult,
      participants,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'referralParticipants');
  }
}

async function generateUniqueReferralCode(): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = randomReferralCode();
    const existing = await getDoc(doc(db, 'referralCodes', candidate));
    if (!existing.exists()) {
      return candidate;
    }
  }
  throw new Error('Could not generate a unique referral code. Please try again.');
}

export async function approveReferralParticipant(participantId: string): Promise<{
  referralCode: string;
  drawTriggered: boolean;
  drawResult: ReferralDrawResult | null;
}> {
  assertAuthorizedAdmin();

  const participantRef = doc(db, 'referralParticipants', participantId);
  const participantSnap = await getDoc(participantRef);
  if (!participantSnap.exists()) {
    throw new Error('Participant record not found.');
  }

  const pData = participantSnap.data();
  if (pData.status !== 'pending') {
    throw new Error('This participant has already been reviewed.');
  }

  const lookupToken = String(pData.lookupToken ?? '');
  const fullName = String(pData.fullName ?? '');
  const district = String(pData.district ?? '');
  const displayName = toPublicDisplayName(fullName);
  const referredByCode =
    typeof pData.referredByCode === 'string' && pData.referredByCode.length > 0
      ? pData.referredByCode
      : '';

  const newReferralCode = await generateUniqueReferralCode();
  const nowMs = Date.now();

  // Check if referredByCode maps to an active approved referrer (prevent self-referral)
  let validReferrer: {
    code: string;
    participantId: string;
    lookupToken: string;
  } | null = null;

  if (referredByCode && referredByCode !== newReferralCode) {
    const refCodeSnap = await getDoc(doc(db, 'referralCodes', referredByCode));
    if (refCodeSnap.exists() && refCodeSnap.data().active === true) {
      const refPid = String(refCodeSnap.data().participantId ?? '');
      if (refPid && refPid !== participantId) {
        const refParticipantSnap = await getDoc(doc(db, 'referralParticipants', refPid));
        if (refParticipantSnap.exists() && refParticipantSnap.data().status === 'approved') {
          validReferrer = {
            code: referredByCode,
            participantId: refPid,
            lookupToken: String(refParticipantSnap.data().lookupToken ?? ''),
          };
        }
      }
    }
  }

  // Gather current counts & approved pool to detect automatic 100-participant draw
  const [campaignSnap, allParticipantsSnap] = await Promise.all([
    getDoc(doc(db, 'referralCampaign', 'current')),
    getDocs(
      query(collection(db, 'referralParticipants'), orderBy('submittedAtMs', 'asc'), limit(250)),
    ),
  ]);

  const currentCampaign = campaignSnap.exists() ? campaignSnap.data() : null;
  const alreadyDrawn = currentCampaign?.drawCompleted === true;
  let drawResult: ReferralDrawResult | null =
    (currentCampaign?.drawResult as ReferralDrawResult | null) ?? null;
  let drawTriggered = false;

  const approvedPool: Array<{ displayName: string; district: string; referralCode: string }> = [];
  let pendingRemaining = 0;
  let totalReferrals = 0;

  for (const dSnap of allParticipantsSnap.docs) {
    const d = dSnap.data();
    if (dSnap.id === participantId) {
      approvedPool.push({
        displayName,
        district,
        referralCode: newReferralCode,
      });
    } else if (d.status === 'approved' && typeof d.referralCode === 'string') {
      approvedPool.push({
        displayName: toPublicDisplayName(String(d.fullName ?? '')),
        district: String(d.district ?? ''),
        referralCode: d.referralCode,
      });
      totalReferrals += typeof d.verifiedReferralCount === 'number' ? d.verifiedReferralCount : 0;
    } else if (d.status === 'pending') {
      pendingRemaining += 1;
    }
  }

  if (validReferrer) {
    totalReferrals += 1;
  }

  const nextApprovedCount = approvedPool.length;
  let nextCampaignClosed = Boolean(currentCampaign?.campaignClosed);
  let nextDrawCompleted = alreadyDrawn;

  if (nextApprovedCount >= REFERRAL_TARGET && !alreadyDrawn) {
    const shuffledWinners = secureShuffle(approvedPool).slice(0, WINNERS_COUNT);
    const shuffledPrizes = secureShuffle(ANDROID_PRIZE_GALLERY);
    const winners: PublicWinnerEntry[] = shuffledWinners.map((winner, idx) => ({
      rank: idx + 1,
      displayName: winner.displayName,
      district: winner.district,
      referralCode: winner.referralCode,
      prizeId: shuffledPrizes[idx].id,
      prizeLabel: shuffledPrizes[idx].label,
    }));

    const seedEntropy = `${randomHex(32)}|${nowMs}|${nextApprovedCount}|${winners
      .map((w) => w.referralCode)
      .join(',')}`;
    const randomSeedHash = await sha256Hex(seedEntropy);

    drawResult = {
      drawId: `DRAW-${randomHex(6).toUpperCase()}`,
      drawnAtMs: nowMs,
      totalEligibleParticipants: nextApprovedCount,
      randomSeedHash,
      winners,
    };
    nextCampaignClosed = true;
    nextDrawCompleted = true;
    drawTriggered = true;
  }

  const batch = writeBatch(db);

  // 1. Approve participant record
  batch.update(participantRef, {
    status: 'approved',
    referralCode: newReferralCode,
    rejectionReason: '',
    reviewedAtMs: nowMs,
    updatedAt: serverTimestamp(),
  });

  // 2. Unlock public status tracker with referral code
  if (lookupToken) {
    batch.update(doc(db, 'referralStatuses', lookupToken), {
      status: 'approved',
      referralCode: newReferralCode,
      rejectionReason: '',
      reviewedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Create public referral code registry entry
  batch.set(doc(db, 'referralCodes', newReferralCode), {
    referralCode: newReferralCode,
    participantId,
    referrerName: displayName,
    verifiedReferralCount: 0,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4. Credit valid referrer (+1) & record invitee in private subcollection
  if (validReferrer) {
    batch.update(doc(db, 'referralParticipants', validReferrer.participantId), {
      verifiedReferralCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (validReferrer.lookupToken) {
      batch.update(doc(db, 'referralStatuses', validReferrer.lookupToken), {
        verifiedReferralCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'referralCodes', validReferrer.code), {
      verifiedReferralCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'referralInvitees', validReferrer.code, 'items', participantId), {
      id: participantId,
      displayName,
      district,
      approvedAtMs: nowMs,
      createdAt: serverTimestamp(),
    });
  }

  // 5. Update (or initialize) campaign summary singleton unless already locked by a completed draw
  if (!alreadyDrawn) {
    batch.set(doc(db, 'referralCampaign', 'current'), {
      targetParticipants: REFERRAL_TARGET,
      winnersCount: WINNERS_COUNT,
      verifiedParticipantsCount: nextApprovedCount,
      totalEligibleReferrals: totalReferrals,
      pendingCount: pendingRemaining,
      campaignClosed: nextCampaignClosed,
      drawCompleted: nextDrawCompleted,
      lastPendingParticipantId: '',
      drawResult,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `referralParticipants/${participantId}`);
  }

  return {
    referralCode: newReferralCode,
    drawTriggered,
    drawResult,
  };
}

export async function rejectReferralParticipant(
  participantId: string,
  reason: string,
): Promise<void> {
  assertAuthorizedAdmin();

  const participantRef = doc(db, 'referralParticipants', participantId);
  const participantSnap = await getDoc(participantRef);
  if (!participantSnap.exists()) {
    throw new Error('Participant record not found.');
  }

  const pData = participantSnap.data();
  if (pData.status !== 'pending') {
    throw new Error('This participant has already been reviewed.');
  }

  const lookupToken = String(pData.lookupToken ?? '');
  const trimmedReason = reason.trim().slice(0, 200);
  const nowMs = Date.now();

  const campaignSnap = await getDoc(doc(db, 'referralCampaign', 'current'));
  const currentCampaign = campaignSnap.exists() ? campaignSnap.data() : null;
  const alreadyDrawn = currentCampaign?.drawCompleted === true;

  const batch = writeBatch(db);

  batch.update(participantRef, {
    status: 'rejected',
    rejectionReason: trimmedReason,
    reviewedAtMs: nowMs,
    updatedAt: serverTimestamp(),
  });

  if (lookupToken) {
    batch.update(doc(db, 'referralStatuses', lookupToken), {
      status: 'rejected',
      rejectionReason: trimmedReason,
      reviewedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
  }

  if (currentCampaign && !alreadyDrawn) {
    const nextPending = Math.max(
      0,
      (typeof currentCampaign.pendingCount === 'number' ? currentCampaign.pendingCount : 1) - 1,
    );
    batch.set(doc(db, 'referralCampaign', 'current'), {
      targetParticipants: REFERRAL_TARGET,
      winnersCount: WINNERS_COUNT,
      verifiedParticipantsCount:
        typeof currentCampaign.verifiedParticipantsCount === 'number'
          ? currentCampaign.verifiedParticipantsCount
          : 0,
      totalEligibleReferrals:
        typeof currentCampaign.totalEligibleReferrals === 'number'
          ? currentCampaign.totalEligibleReferrals
          : 0,
      pendingCount: nextPending,
      campaignClosed: Boolean(currentCampaign.campaignClosed),
      drawCompleted: false,
      lastPendingParticipantId: '',
      drawResult: (currentCampaign.drawResult as ReferralDrawResult | null) ?? null,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `referralParticipants/${participantId}`);
  }
}
