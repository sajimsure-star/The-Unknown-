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
  updateDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

export const NAGAD_NUMBER = '01982796538';
export const TICKET_PRICE_BDT = 10;
export const MAX_TICKETS_PER_ORDER = 100;
export const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
export const SAVED_REFS_STORAGE_KEY = 'the_unknown_lottery_refs_v1';

export type PrizeOption = 'iphone_17' | 'oneplus';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export const PRIZE_LABELS: Record<PrizeOption, string> = {
  iphone_17: 'Apple iPhone 17',
  oneplus: 'OnePlus Android Phone',
};

export interface LotteryConfig {
  title: string;
  prizeOption: PrizeOption;
  prizeLabel: string;
  ticketPriceBdt: number;
  nagadNumber: string;
  salesEnabled: boolean;
  legalVerified: boolean;
  startAtMs: number;
  endAtMs: number;
  approvedTicketsCount: number;
  participantsCount: number;
  winnerAnnounced: boolean;
  winningTicketNumber: string;
  winnerDisplayName: string;
  drawId: string;
  drawnAtMs: number;
  updatedAt?: Timestamp | null;
}

export interface AdminStats {
  totalCollectedBdt: number;
  approvedOrdersCount: number;
  pendingOrdersCount: number;
  rejectedOrdersCount: number;
  updatedAt?: Timestamp | null;
}

export interface PaymentRequest {
  refCode: string;
  nagadTxnId: string;
  nagadTxnIdNormalized: string;
  ticketQty: number;
  amountBdt: number;
  status: PaymentStatus;
  ticketNumbers: string[];
  customerSubmitted: boolean;
  rejectionReason: string;
  submittedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  approvedAtMs: number;
}

export interface CustomerDetail {
  refCode: string;
  fullName: string;
  mobileNumber: string;
  deliveryAddress: string;
  submittedAt?: Timestamp | null;
}

export interface ApprovedTicket {
  ticketNumber: string;
  refCode: string;
  issuedAt?: Timestamp | null;
}

export interface DrawRecord {
  drawId: string;
  prizeOption: PrizeOption;
  prizeLabel: string;
  winningTicketNumber: string;
  winnerDisplayName: string;
  totalApprovedTickets: number;
  totalParticipants: number;
  randomSeedHash: string;
  drawnAtMs: number;
  createdAt?: Timestamp | null;
}

export interface AdminDashboardData {
  config: LotteryConfig;
  stats: AdminStats;
  requests: PaymentRequest[];
  customers: Record<string, CustomerDetail>;
  tickets: ApprovedTicket[];
  drawHistory: DrawRecord[];
}

export function createDefaultLotteryConfig(nowMs: number = Date.now()): LotteryConfig {
  return {
    title: 'THE UNKNOWN – LUCKY MOBILE DRAW',
    prizeOption: 'iphone_17',
    prizeLabel: PRIZE_LABELS.iphone_17,
    ticketPriceBdt: TICKET_PRICE_BDT,
    nagadNumber: NAGAD_NUMBER,
    salesEnabled: false,
    legalVerified: false,
    startAtMs: nowMs,
    endAtMs: nowMs + ONE_YEAR_MS,
    approvedTicketsCount: 0,
    participantsCount: 0,
    winnerAnnounced: false,
    winningTicketNumber: '',
    winnerDisplayName: '',
    drawId: '',
    drawnAtMs: 0,
  };
}

export function createDefaultAdminStats(): AdminStats {
  return {
    totalCollectedBdt: 0,
    approvedOrdersCount: 0,
    pendingOrdersCount: 0,
    rejectedOrdersCount: 0,
  };
}

export function isAuthorizedAdminUser(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.emailVerified === true &&
      user.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase(),
  );
}

function assertAuthorizedAdmin(): void {
  if (!isAuthorizedAdminUser()) {
    throw new Error('Unauthorized: Admin access is restricted to the authorized account.');
  }
}

/**
 * Syncs client clock offset against the server HTTP Date header on the same origin.
 * Returns milliseconds to add to Date.now() to approximate server UTC time.
 */
export async function syncServerTimeOffset(): Promise<number> {
  try {
    const before = Date.now();
    const response = await fetch(window.location.href, {
      method: 'HEAD',
      cache: 'no-store',
    });
    const after = Date.now();
    const dateHeader = response.headers.get('date');
    if (!dateHeader) return 0;
    const serverMs = Date.parse(dateHeader);
    if (Number.isNaN(serverMs)) return 0;
    const midpoint = Math.round((before + after) / 2);
    return serverMs - midpoint;
  } catch {
    return 0;
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cryptoRandomString(length: number): string {
  const bytes = new Uint8Array(length * 2);
  crypto.getRandomValues(bytes);
  let out = '';
  let i = 0;
  while (out.length < length) {
    if (i >= bytes.length) {
      crypto.getRandomValues(bytes);
      i = 0;
    }
    const v = bytes[i++];
    // Rejection sample to avoid modulo bias (32 divides 256 evenly, so no bias needed)
    out += CODE_ALPHABET[v % CODE_ALPHABET.length];
  }
  return out;
}

export function secureRandomIndex(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error('Invalid random upper bound.');
  }
  const range = 0x100000000;
  const limitVal = Math.floor(range / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limitVal) {
      return buf[0] % maxExclusive;
    }
  }
}

export function generateRefCode(): string {
  return `UNK-${cryptoRandomString(12)}`;
}

export function generateTicketNumber(): string {
  return `UNK-T${cryptoRandomString(10)}`;
}

export function generateDrawId(): string {
  return `DRAW-${Date.now().toString(36).toUpperCase()}-${cryptoRandomString(6)}`;
}

export async function computeSha256Hex(payload: string): Promise<string> {
  const encoded = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function formatLongCountdown(remainingMs: number): {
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

export function saveRefCodeLocal(refCode: string): void {
  try {
    const existing = loadSavedRefCodesLocal();
    const next = [refCode, ...existing.filter((item) => item !== refCode)].slice(0, 20);
    window.localStorage.setItem(SAVED_REFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function loadSavedRefCodesLocal(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_REFS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string =>
        typeof item === 'string' && /^[A-Za-z0-9_-]{8,32}$/.test(item),
    );
  } catch {
    return [];
  }
}

export function subscribeLotteryConfig(
  onData: (config: LotteryConfig, existsInDb: boolean) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const ref = doc(db, 'lotteryConfig', 'current');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as LotteryConfig, true);
      } else {
        onData(createDefaultLotteryConfig(), false);
      }
    },
    (error) => {
      console.error('Failed to subscribe to lotteryConfig/current:', error);
      onError?.(error);
    },
  );
}

export async function fetchDrawHistory(maxCount = 20): Promise<DrawRecord[]> {
  try {
    const safeLimit = Math.min(Math.max(1, maxCount), 50);
    const q = query(
      collection(db, 'drawHistory'),
      orderBy('drawnAtMs', 'desc'),
      limit(safeLimit),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as DrawRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'drawHistory');
  }
}

export async function fetchPaymentRequestByRef(
  rawRefCode: string,
): Promise<PaymentRequest | null> {
  const refCode = rawRefCode.trim().toUpperCase();
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(refCode)) {
    throw new Error('Please enter a valid payment reference code.');
  }
  try {
    const snap = await getDoc(doc(db, 'paymentRequests', refCode));
    if (!snap.exists()) return null;
    return snap.data() as PaymentRequest;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `paymentRequests/${refCode}`);
  }
}

export async function submitPaymentRequest(params: {
  nagadTxnId: string;
  ticketQty: number;
}): Promise<PaymentRequest> {
  const txnId = params.nagadTxnId.trim();
  const qty = Math.floor(params.ticketQty);

  if (!/^[A-Za-z0-9]{6,24}$/.test(txnId)) {
    throw new Error(
      'Enter a valid Nagad Transaction ID (6 to 24 letters and numbers, no spaces).',
    );
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_TICKETS_PER_ORDER) {
    throw new Error(`Select between 1 and ${MAX_TICKETS_PER_ORDER} tickets.`);
  }

  const normalizedTxnId = txnId.toUpperCase();
  const refCode = generateRefCode();
  const amountBdt = qty * TICKET_PRICE_BDT;

  const batch = writeBatch(db);
  const requestRef = doc(db, 'paymentRequests', refCode);
  const usedTxnRef = doc(db, 'usedTxnIds', normalizedTxnId);

  batch.set(requestRef, {
    refCode,
    nagadTxnId: txnId,
    nagadTxnIdNormalized: normalizedTxnId,
    ticketQty: qty,
    amountBdt,
    status: 'pending',
    ticketNumbers: [],
    customerSubmitted: false,
    rejectionReason: '',
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    approvedAtMs: 0,
  });

  batch.set(usedTxnRef, {
    refCode,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (rawMsg.includes('permission-denied')) {
      throw new Error(
        'Submission could not be completed. Ticket sales may currently be paused, outside the active window, or this Nagad Transaction ID has already been submitted.',
      );
    }
    throw new Error('Could not submit payment request. Please check your connection and try again.');
  }

  saveRefCodeLocal(refCode);

  return {
    refCode,
    nagadTxnId: txnId,
    nagadTxnIdNormalized: normalizedTxnId,
    ticketQty: qty,
    amountBdt,
    status: 'pending',
    ticketNumbers: [],
    customerSubmitted: false,
    rejectionReason: '',
    approvedAtMs: 0,
  };
}

export async function submitCustomerDetails(params: {
  refCode: string;
  fullName: string;
  mobileNumber: string;
  deliveryAddress: string;
}): Promise<void> {
  const refCode = params.refCode.trim().toUpperCase();
  const fullName = params.fullName.trim();
  const mobileNumber = params.mobileNumber.trim();
  const deliveryAddress = params.deliveryAddress.trim();

  if (!/^[A-Za-z0-9_-]{8,32}$/.test(refCode)) {
    throw new Error('Invalid reference code.');
  }
  if (fullName.length < 2 || fullName.length > 100) {
    throw new Error('Full Name must be between 2 and 100 characters.');
  }
  if (!/^[0-9+\-\s]{7,20}$/.test(mobileNumber)) {
    throw new Error('Enter a valid Mobile Number (7 to 20 digits).');
  }
  if (deliveryAddress.length < 8 || deliveryAddress.length > 400) {
    throw new Error('Enter your full delivery address (at least 8 characters).');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'customerDetails', refCode), {
    refCode,
    fullName,
    mobileNumber,
    deliveryAddress,
    submittedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'paymentRequests', refCode), {
    customerSubmitted: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (rawMsg.includes('permission-denied')) {
      throw new Error(
        'Customer details could not be saved. Make sure this ticket is approved and details have not already been submitted.',
      );
    }
    throw new Error('Could not save customer details. Please try again.');
  }
}

/* ==================== ADMIN-ONLY OPERATIONS ==================== */

export async function ensureInitialConfigAndStats(): Promise<{
  config: LotteryConfig;
  stats: AdminStats;
}> {
  assertAuthorizedAdmin();

  const configRef = doc(db, 'lotteryConfig', 'current');
  const statsRef = doc(db, 'adminStats', 'summary');

  try {
    const [cfgSnap, statsSnap] = await Promise.all([getDoc(configRef), getDoc(statsRef)]);
    const batch = writeBatch(db);
    let needsCommit = false;

    const config = cfgSnap.exists()
      ? (cfgSnap.data() as LotteryConfig)
      : createDefaultLotteryConfig(Date.now());
    const stats = statsSnap.exists()
      ? (statsSnap.data() as AdminStats)
      : createDefaultAdminStats();

    if (!cfgSnap.exists()) {
      batch.set(configRef, {
        ...config,
        updatedAt: serverTimestamp(),
      });
      needsCommit = true;
    }

    if (!statsSnap.exists()) {
      batch.set(statsRef, {
        ...stats,
        updatedAt: serverTimestamp(),
      });
      needsCommit = true;
    }

    if (needsCommit) {
      await batch.commit();
    }

    return { config, stats };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'lotteryConfig/current');
  }
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardData> {
  assertAuthorizedAdmin();

  const { config, stats } = await ensureInitialConfigAndStats();

  try {
    const [reqSnap, custSnap, ticketsSnap, drawsSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'paymentRequests'), orderBy('submittedAt', 'desc'), limit(200)),
      ),
      getDocs(query(collection(db, 'customerDetails'), limit(200))),
      getDocs(query(collection(db, 'approvedTickets'), limit(500))),
      getDocs(
        query(collection(db, 'drawHistory'), orderBy('drawnAtMs', 'desc'), limit(50)),
      ),
    ]);

    const customers: Record<string, CustomerDetail> = {};
    for (const d of custSnap.docs) {
      const data = d.data() as CustomerDetail;
      customers[data.refCode] = data;
    }

    return {
      config,
      stats,
      requests: reqSnap.docs.map((d) => d.data() as PaymentRequest),
      customers,
      tickets: ticketsSnap.docs.map((d) => d.data() as ApprovedTicket),
      drawHistory: drawsSnap.docs.map((d) => d.data() as DrawRecord),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminDashboard');
  }
}

export async function updateCampaignSettings(params: {
  salesEnabled: boolean;
  legalVerified: boolean;
  startAtMs: number;
  endAtMs: number;
  winnerAlreadyAnnounced: boolean;
}): Promise<void> {
  assertAuthorizedAdmin();

  if (params.salesEnabled && !params.legalVerified) {
    throw new Error(
      'You must confirm legal verification before enabling ticket sales.',
    );
  }

  if (params.winnerAlreadyAnnounced) {
    await updateDoc(doc(db, 'lotteryConfig', 'current'), {
      salesEnabled: false,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  if (params.endAtMs <= params.startAtMs) {
    throw new Error('Final draw date must be after the lottery start date.');
  }

  try {
    await updateDoc(doc(db, 'lotteryConfig', 'current'), {
      salesEnabled: params.salesEnabled,
      legalVerified: params.legalVerified,
      startAtMs: Math.round(params.startAtMs),
      endAtMs: Math.round(params.endAtMs),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'lotteryConfig/current');
  }
}

export async function approvePaymentRequest(
  request: PaymentRequest,
  existingTicketSet: Set<string>,
  currentRequestsPendingCount: number,
  currentStats: AdminStats,
): Promise<string[]> {
  assertAuthorizedAdmin();

  if (request.status !== 'pending') {
    throw new Error('Only pending payment requests can be approved.');
  }

  const generated: string[] = [];
  const used = new Set(existingTicketSet);

  for (let i = 0; i < request.ticketQty; i++) {
    let candidate = generateTicketNumber();
    let attempts = 0;
    while (used.has(candidate)) {
      attempts++;
      if (attempts > 50) {
        throw new Error('Could not generate unique ticket numbers. Please retry.');
      }
      candidate = generateTicketNumber();
    }
    used.add(candidate);
    generated.push(candidate);
  }

  const approvedAtMs = Date.now();
  const batch = writeBatch(db);

  for (const ticketNumber of generated) {
    batch.set(doc(db, 'approvedTickets', ticketNumber), {
      ticketNumber,
      refCode: request.refCode,
      issuedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'paymentRequests', request.refCode), {
    status: 'approved',
    ticketNumbers: generated,
    approvedAtMs,
    rejectionReason: '',
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'lotteryConfig', 'current'), {
    approvedTicketsCount: increment(request.ticketQty),
    participantsCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'adminStats', 'summary'), {
    totalCollectedBdt: increment(request.amountBdt),
    approvedOrdersCount: increment(1),
    pendingOrdersCount: Math.max(0, Math.min(currentStats.pendingOrdersCount, currentRequestsPendingCount) - 1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return generated;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `approvePaymentRequest/${request.refCode}`,
    );
  }
}

export async function rejectPaymentRequest(
  request: PaymentRequest,
  reason: string,
  currentRequestsPendingCount: number,
  currentStats: AdminStats,
): Promise<void> {
  assertAuthorizedAdmin();

  if (request.status !== 'pending') {
    throw new Error('Only pending payment requests can be rejected.');
  }

  const safeReason = (reason.trim() || 'Payment could not be verified.').slice(0, 200);
  const batch = writeBatch(db);

  batch.update(doc(db, 'paymentRequests', request.refCode), {
    status: 'rejected',
    rejectionReason: safeReason,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'adminStats', 'summary'), {
    rejectedOrdersCount: increment(1),
    pendingOrdersCount: Math.max(0, Math.min(currentStats.pendingOrdersCount, currentRequestsPendingCount) - 1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `rejectPaymentRequest/${request.refCode}`,
    );
  }
}

export async function executeOfficialDraw(
  config: LotteryConfig,
  serverNowMs: number,
): Promise<DrawRecord> {
  assertAuthorizedAdmin();

  if (config.winnerAnnounced) {
    throw new Error('A winner has already been officially announced for this campaign.');
  }
  if (config.approvedTicketsCount <= 0) {
    throw new Error('No approved tickets exist yet to run a draw.');
  }
  if (serverNowMs < config.endAtMs) {
    throw new Error('The official draw can only run after the campaign end date has passed.');
  }

  try {
    const ticketsSnap = await getDocs(query(collection(db, 'approvedTickets'), limit(5000)));
    const eligibleTickets = ticketsSnap.docs.map((d) => d.data() as ApprovedTicket);

    if (eligibleTickets.length === 0) {
      throw new Error('No eligible approved tickets found.');
    }

    const ticketByNumber = new Map<string, ApprovedTicket>();
    for (const t of eligibleTickets) {
      ticketByNumber.set(t.ticketNumber, t);
    }

    // Request unbiased cryptographically strong selection of BOTH ticket and smartphone prize on the server
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Unauthorized: Please sign in as the administrator.');
    }
    const idToken = await currentUser.getIdToken();
    const serverRes = await fetch('/api/lottery/random-draw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        eligibleTicketNumbers: eligibleTickets.map((t) => t.ticketNumber),
        endAtMs: config.endAtMs,
      }),
    });

    const drawResult = (await serverRes.json().catch(() => ({}))) as {
      error?: string;
      drawId?: string;
      winningTicketNumber?: string;
      prizeOption?: PrizeOption;
      prizeLabel?: string;
      totalApprovedTickets?: number;
      drawnAtMs?: number;
      randomSeedHash?: string;
    };

    if (
      !serverRes.ok ||
      !drawResult.drawId ||
      !drawResult.winningTicketNumber ||
      !drawResult.prizeOption ||
      !drawResult.prizeLabel ||
      !drawResult.drawnAtMs ||
      !drawResult.randomSeedHash
    ) {
      throw new Error(drawResult.error || 'Server-side random draw failed. Please try again.');
    }

    const winningTicket = ticketByNumber.get(drawResult.winningTicketNumber);
    if (!winningTicket) {
      throw new Error('Selected winning ticket could not be matched against eligible records.');
    }

    let winnerDisplayName = 'Verified Ticket Holder';
    const custSnap = await getDoc(doc(db, 'customerDetails', winningTicket.refCode));
    if (custSnap.exists()) {
      const details = custSnap.data() as CustomerDetail;
      if (details.fullName && details.fullName.trim().length > 0) {
        winnerDisplayName = details.fullName.trim().slice(0, 100);
      }
    }

    const record: DrawRecord = {
      drawId: drawResult.drawId,
      prizeOption: drawResult.prizeOption,
      prizeLabel: drawResult.prizeLabel,
      winningTicketNumber: winningTicket.ticketNumber,
      winnerDisplayName,
      totalApprovedTickets: drawResult.totalApprovedTickets ?? eligibleTickets.length,
      totalParticipants: Math.max(1, config.participantsCount),
      randomSeedHash: drawResult.randomSeedHash,
      drawnAtMs: drawResult.drawnAtMs,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'drawHistory', record.drawId), {
      ...record,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'lotteryConfig', 'current'), {
      prizeOption: record.prizeOption,
      prizeLabel: record.prizeLabel,
      winnerAnnounced: true,
      winningTicketNumber: record.winningTicketNumber,
      winnerDisplayName: record.winnerDisplayName,
      drawId: record.drawId,
      drawnAtMs: record.drawnAtMs,
      salesEnabled: false,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'executeOfficialDraw');
  }
}
