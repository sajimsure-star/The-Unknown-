import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';

export const REFERRAL_CAMPAIGN_TARGET = 100;
export const REFERRAL_WINNERS_COUNT = 5;

export interface AndroidPrizeOption {
  id: string;
  label: string;
  subtitle: string;
}

export const ANDROID_PRIZE_POOL: AndroidPrizeOption[] = [
  {
    id: 'samsung_ultra',
    label: 'Titanium Flagship Android Ultra',
    subtitle: 'Pro camera array & AMOLED display',
  },
  {
    id: 'oneplus_pro',
    label: 'OnePlus Flagship Android',
    subtitle: 'High-refresh speed & fast charging',
  },
  {
    id: 'pixel_visor',
    label: 'Obsidian Visor Android Pro',
    subtitle: 'Clean Android & computational camera',
  },
  {
    id: 'xiaomi_optics',
    label: 'Emerald Optics Android Ultra',
    subtitle: 'Circular precision camera flagship',
  },
  {
    id: 'rog_performance',
    label: 'Crimson Performance Android',
    subtitle: 'Gaming-grade thermal flagship',
  },
];

export type ParticipantStatus = 'pending' | 'approved' | 'rejected';

export interface VerifiedInviteeRecord {
  id: string;
  displayName: string;
  district: string;
  approvedAtMs: number;
}

export interface ReferralParticipant {
  id: string;
  fullName: string;
  mobileNumber: string;
  mobileHash: string;
  fullAddress: string;
  district: string;
  thana: string;
  deviceIdHash: string;
  ipHash: string;
  referredByCode: string | null;
  status: ParticipantStatus;
  rejectionReason: string;
  referralCode: string | null;
  lookupToken: string;
  verifiedReferralCount: number;
  verifiedInvitees: VerifiedInviteeRecord[];
  referralCounted: boolean;
  submittedAtMs: number;
  reviewedAtMs: number | null;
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

interface ReferralDbState {
  campaignClosed: boolean;
  drawCompleted: boolean;
  drawResult: ReferralDrawResult | null;
  participants: ReferralParticipant[];
  updatedAt: number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 5;
const MIN_DWELL_MS = 1800;

function cryptoCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  // Normalize Bangladesh country prefix so +8801XXXXXXXXX, 8801XXXXXXXXX, and 01XXXXXXXXX match
  if (digits.startsWith('880') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

function toPublicDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Participant';
  if (parts.length === 1) return parts[0].slice(0, 40);
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`.slice(0, 40);
}

function secureShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function registerReferralRoutes(
  app: Express,
  dataDir: string,
  verifyAuthorizedAdminBearer: (req: Request) => Promise<boolean>,
): void {
  const dbFile = path.join(dataDir, 'referral-lottery-db.json');
  const rateBuckets = new Map<string, number[]>();
  const sseClients = new Set<Response>();

  function ensureDir(): void {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    }
  }

  function readDb(): ReferralDbState {
    ensureDir();
    if (!fs.existsSync(dbFile)) {
      const initial: ReferralDbState = {
        campaignClosed: false,
        drawCompleted: false,
        drawResult: null,
        participants: [],
        updatedAt: Date.now(),
      };
      writeDb(initial);
      return initial;
    }

    try {
      const raw = fs.readFileSync(dbFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ReferralDbState>;
      return {
        campaignClosed: Boolean(parsed.campaignClosed),
        drawCompleted: Boolean(parsed.drawCompleted),
        drawResult: parsed.drawResult ?? null,
        participants: Array.isArray(parsed.participants) ? parsed.participants : [],
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    } catch (error) {
      console.error('Failed to read referral-lottery-db.json:', error);
      return {
        campaignClosed: false,
        drawCompleted: false,
        drawResult: null,
        participants: [],
        updatedAt: Date.now(),
      };
    }
  }

  function writeDb(state: ReferralDbState): void {
    ensureDir();
    const tmp = `${dbFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, dbFile);
  }

  function buildPublicSummary(state: ReferralDbState) {
    const approved = state.participants.filter((p) => p.status === 'approved');
    const pendingCount = state.participants.filter((p) => p.status === 'pending').length;
    const totalEligibleReferrals = approved.filter((p) => Boolean(p.referredByCode)).length;
    return {
      targetParticipants: REFERRAL_CAMPAIGN_TARGET,
      winnersCount: REFERRAL_WINNERS_COUNT,
      verifiedParticipantsCount: approved.length,
      totalEligibleReferrals,
      pendingCount,
      campaignClosed: state.campaignClosed,
      drawCompleted: state.drawCompleted,
      drawResult: state.drawResult,
      prizes: ANDROID_PRIZE_POOL,
      updatedAt: state.updatedAt,
    };
  }

  function broadcastSummary(state: ReferralDbState): void {
    const payload = `data: ${JSON.stringify(buildPublicSummary(state))}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function checkRateLimit(ipHash: string): boolean {
    const now = Date.now();
    const list = (rateBuckets.get(ipHash) ?? []).filter((ts) => ts > now - RATE_WINDOW_MS);
    if (list.length >= RATE_MAX_ATTEMPTS) {
      rateBuckets.set(ipHash, list);
      return false;
    }
    list.push(now);
    rateBuckets.set(ipHash, list);
    return true;
  }

  function executeFiveWinnerDrawIfReady(state: ReferralDbState): boolean {
    if (state.drawCompleted) return false;
    const eligible = state.participants.filter((p) => p.status === 'approved' && p.referralCode);
    if (eligible.length < REFERRAL_CAMPAIGN_TARGET) return false;

    state.campaignClosed = true;

    const shuffledParticipants = secureShuffle(eligible);
    const chosenParticipants = shuffledParticipants.slice(0, REFERRAL_WINNERS_COUNT);
    const shuffledPrizes = secureShuffle(ANDROID_PRIZE_POOL);

    const winners: PublicWinnerEntry[] = chosenParticipants.map((p, idx) => {
      const prize = shuffledPrizes[idx % shuffledPrizes.length];
      return {
        rank: idx + 1,
        displayName: toPublicDisplayName(p.fullName),
        district: p.district,
        referralCode: p.referralCode || '',
        prizeId: prize.id,
        prizeLabel: prize.label,
      };
    });

    const drawnAtMs = Date.now();
    const drawNonce = crypto.randomBytes(24).toString('hex');
    const drawId = `REF-DRAW-${drawnAtMs.toString(36).toUpperCase()}-${cryptoCode(6)}`;
    const hashInput = `${drawId}|${drawnAtMs}|${eligible.length}|${winners
      .map((w) => `${w.rank}:${w.referralCode}:${w.prizeId}`)
      .join(',')}|${drawNonce}`;
    const randomSeedHash = sha256(hashInput);

    state.drawResult = {
      drawId,
      drawnAtMs,
      totalEligibleParticipants: eligible.length,
      randomSeedHash,
      winners,
    };
    state.drawCompleted = true;
    return true;
  }

  // 1. Public campaign status (ZERO private phone numbers or addresses exposed!)
  app.get('/api/referral/public-status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPublicSummary(readDb()));
  });

  // 2. Real-time SSE stream for instant public count/progress/winner updates
  app.get('/api/referral/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(buildPublicSummary(readDb()))}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // 3. Validate whether a shared referral code belongs to an approved participant (no PII exposed!)
  app.get('/api/referral/check-code/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^REF-[A-Z0-9]{6,12}$/.test(code)) {
      res.json({ valid: false });
      return;
    }
    const state = readDb();
    const match = state.participants.find(
      (p) => p.status === 'approved' && p.referralCode === code,
    );
    if (!match) {
      res.json({ valid: false });
      return;
    }
    res.json({
      valid: true,
      referrerName: toPublicDisplayName(match.fullName),
    });
  });

  // 4. Free participant registration with anti-bot, anti-duplicate, and self-referral checks
  app.post('/api/referral/register', (req: Request, res: Response) => {
    const ipHash = sha256(getClientIp(req));
    if (!checkRateLimit(ipHash)) {
      res.status(429).json({
        error: 'Too many submissions from this connection. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = req.body as {
      fullName?: unknown;
      mobileNumber?: unknown;
      fullAddress?: unknown;
      district?: unknown;
      thana?: unknown;
      referredByCode?: unknown;
      deviceId?: unknown;
      website?: unknown; // hidden honeypot field
      formOpenedAtMs?: unknown;
    };

    // Anti-bot honeypot check
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      res.status(400).json({ error: 'Submission rejected by automated spam check.' });
      return;
    }

    // Anti-bot dwell time check
    const openedAt = typeof body.formOpenedAtMs === 'number' ? body.formOpenedAtMs : 0;
    if (openedAt > 0 && Date.now() - openedAt < MIN_DWELL_MS) {
      res.status(400).json({ error: 'Please take a moment to review your details before submitting.' });
      return;
    }

    const state = readDb();
    if (state.campaignClosed || state.drawCompleted) {
      res.status(400).json({
        error: 'This campaign has reached 100 verified participants and is now closed to new entries.',
      });
      return;
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const mobileRaw = typeof body.mobileNumber === 'string' ? body.mobileNumber.trim() : '';
    const fullAddress = typeof body.fullAddress === 'string' ? body.fullAddress.trim() : '';
    const district = typeof body.district === 'string' ? body.district.trim() : '';
    const thana = typeof body.thana === 'string' ? body.thana.trim() : '';
    const deviceRaw = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const refRaw = typeof body.referredByCode === 'string' ? body.referredByCode.trim().toUpperCase() : '';

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Please enter your Full Name (2 to 100 characters).' });
      return;
    }

    const normalizedMobile = normalizeMobile(mobileRaw);
    if (!/^[0-9]{10,15}$/.test(normalizedMobile)) {
      res.status(400).json({ error: 'Please enter a valid Mobile Number.' });
      return;
    }

    if (fullAddress.length < 6 || fullAddress.length > 400) {
      res.status(400).json({ error: 'Please enter your complete delivery address.' });
      return;
    }

    if (district.length < 2 || district.length > 80) {
      res.status(400).json({ error: 'Please select your District (জেলা).' });
      return;
    }

    if (thana.length < 2 || thana.length > 100) {
      res.status(400).json({ error: 'Please enter your Thana / Upazila (থানা / উপজেলা).' });
      return;
    }

    if (deviceRaw.length < 12 || deviceRaw.length > 128) {
      res.status(400).json({ error: 'Browser verification failed. Please refresh and try again.' });
      return;
    }

    const mobileHash = sha256(normalizedMobile);
    const deviceIdHash = sha256(deviceRaw);

    // Prevent duplicate mobile numbers (excluding previously rejected records so real people can resubmit accurately)
    if (
      state.participants.some(
        (p) => p.status !== 'rejected' && p.mobileHash === mobileHash,
      )
    ) {
      res.status(409).json({
        error: 'This mobile number is already registered in this campaign. Duplicate registrations are not allowed.',
      });
      return;
    }

    // Prevent repeat registrations from the same browser/device
    if (
      state.participants.some(
        (p) => p.status !== 'rejected' && p.deviceIdHash === deviceIdHash,
      )
    ) {
      res.status(409).json({
        error: 'A registration has already been submitted from this device. Only one entry per person is permitted.',
      });
      return;
    }

    // Validate optional referral code & strictly block self-referrals
    let validReferredBy: string | null = null;
    if (refRaw) {
      const referrer = state.participants.find(
        (p) => p.status === 'approved' && p.referralCode === refRaw,
      );
      if (referrer) {
        if (referrer.deviceIdHash === deviceIdHash || referrer.mobileHash === mobileHash) {
          res.status(400).json({
            error: 'Self-referrals are strictly prohibited.',
          });
          return;
        }
        validReferredBy = referrer.referralCode;
      }
    }

    const participant: ReferralParticipant = {
      id: `PART-${cryptoCode(10)}`,
      fullName,
      mobileNumber: mobileRaw,
      mobileHash,
      fullAddress,
      district,
      thana,
      deviceIdHash,
      ipHash,
      referredByCode: validReferredBy,
      status: 'pending',
      rejectionReason: '',
      referralCode: null,
      lookupToken: `CHK-${crypto.randomBytes(12).toString('hex').toUpperCase()}`,
      verifiedReferralCount: 0,
      verifiedInvitees: [],
      referralCounted: false,
      submittedAtMs: Date.now(),
      reviewedAtMs: null,
    };

    state.participants.unshift(participant);
    state.updatedAt = Date.now();
    writeDb(state);
    broadcastSummary(state);

    res.status(201).json({
      id: participant.id,
      lookupToken: participant.lookupToken,
      status: participant.status,
      district: participant.district,
      referredByCode: participant.referredByCode,
      submittedAtMs: participant.submittedAtMs,
    });
  });

  // 5. Participant private status check (by unguessable lookupToken — returns own referral link & progress ONLY)
  app.get('/api/referral/my-status/:lookupToken', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = String(req.params.lookupToken || '').trim().toUpperCase();
    if (!/^CHK-[A-F0-9]{24}$/.test(token)) {
      res.status(400).json({ error: 'Invalid status tracking code.' });
      return;
    }

    const state = readDb();
    const found = state.participants.find((p) => p.lookupToken === token);
    if (!found) {
      res.status(404).json({ error: 'No registration found for that tracking code.' });
      return;
    }

    res.json({
      id: found.id,
      displayName: toPublicDisplayName(found.fullName),
      district: found.district,
      thana: found.thana,
      status: found.status,
      rejectionReason: found.rejectionReason,
      referralCode: found.referralCode,
      verifiedReferralCount: found.verifiedReferralCount,
      targetReferrals: REFERRAL_CAMPAIGN_TARGET,
      submittedAtMs: found.submittedAtMs,
      reviewedAtMs: found.reviewedAtMs,
      campaignClosed: state.campaignClosed,
      drawCompleted: state.drawCompleted,
    });
  });

  // 6. Admin-only full overview (strictly verified sajimsure@gmail.com)
  app.get('/api/referral/admin/overview', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const state = readDb();
    const approvedCount = state.participants.filter((p) => p.status === 'approved').length;
    const pendingCount = state.participants.filter((p) => p.status === 'pending').length;
    const rejectedCount = state.participants.filter((p) => p.status === 'rejected').length;

    const sanitizedParticipants = state.participants.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      mobileNumber: p.mobileNumber,
      fullAddress: p.fullAddress,
      district: p.district,
      thana: p.thana,
      referredByCode: p.referredByCode,
      status: p.status,
      rejectionReason: p.rejectionReason,
      referralCode: p.referralCode,
      verifiedReferralCount: p.verifiedReferralCount,
      verifiedInvitees: p.verifiedInvitees,
      submittedAtMs: p.submittedAtMs,
      reviewedAtMs: p.reviewedAtMs,
    }));

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      targetParticipants: REFERRAL_CAMPAIGN_TARGET,
      winnersCount: REFERRAL_WINNERS_COUNT,
      approvedCount,
      pendingCount,
      rejectedCount,
      campaignClosed: state.campaignClosed,
      drawCompleted: state.drawCompleted,
      drawResult: state.drawResult,
      participants: sanitizedParticipants,
      updatedAt: state.updatedAt,
    });
  });

  // 7. Admin-only approve participant (+ atomic referral count increment + auto-close & 5-winner draw at 100)
  app.post('/api/referral/admin/approve', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { participantId } = req.body as { participantId?: unknown };
    if (typeof participantId !== 'string' || !/^PART-[A-Z0-9]{10}$/.test(participantId)) {
      res.status(400).json({ error: 'Invalid participant ID.' });
      return;
    }

    const state = readDb();
    if (state.drawCompleted) {
      res.status(400).json({ error: 'Campaign is already closed and 5 winners have been drawn.' });
      return;
    }

    const target = state.participants.find((p) => p.id === participantId);
    if (!target) {
      res.status(404).json({ error: 'Participant not found.' });
      return;
    }
    if (target.status !== 'pending') {
      res.status(400).json({ error: 'Only pending participants can be approved.' });
      return;
    }

    // Generate strictly unique referralCode
    const existingCodes = new Set(
      state.participants.map((p) => p.referralCode).filter((c): c is string => Boolean(c)),
    );
    let newCode = `REF-${cryptoCode(8)}`;
    while (existingCodes.has(newCode)) {
      newCode = `REF-${cryptoCode(8)}`;
    }

    const now = Date.now();
    target.status = 'approved';
    target.referralCode = newCode;
    target.rejectionReason = '';
    target.reviewedAtMs = now;

    // Atomically increment referrer's verified referral count ONLY once & strictly block self-referrals
    if (target.referredByCode && !target.referralCounted) {
      const referrer = state.participants.find(
        (p) =>
          p.status === 'approved' &&
          p.id !== target.id &&
          p.referralCode === target.referredByCode &&
          p.deviceIdHash !== target.deviceIdHash &&
          p.mobileHash !== target.mobileHash,
      );
      if (referrer) {
        referrer.verifiedReferralCount += 1;
        referrer.verifiedInvitees.push({
          id: target.id,
          displayName: toPublicDisplayName(target.fullName),
          district: target.district,
          approvedAtMs: now,
        });
        target.referralCounted = true;
      }
    }

    // Automatically close campaign & execute 5-winner CSPRNG draw at exactly 100 unique approved participants
    const drawTriggered = executeFiveWinnerDrawIfReady(state);
    state.updatedAt = now;
    writeDb(state);
    broadcastSummary(state);

    res.json({
      approved: true,
      referralCode: newCode,
      drawTriggered,
      drawResult: state.drawResult,
      summary: buildPublicSummary(state),
    });
  });

  // 8. Admin-only reject participant
  app.post('/api/referral/admin/reject', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { participantId, reason } = req.body as {
      participantId?: unknown;
      reason?: unknown;
    };
    if (typeof participantId !== 'string' || !/^PART-[A-Z0-9]{10}$/.test(participantId)) {
      res.status(400).json({ error: 'Invalid participant ID.' });
      return;
    }

    const state = readDb();
    const target = state.participants.find((p) => p.id === participantId);
    if (!target) {
      res.status(404).json({ error: 'Participant not found.' });
      return;
    }
    if (target.status !== 'pending') {
      res.status(400).json({ error: 'Only pending participants can be rejected.' });
      return;
    }

    target.status = 'rejected';
    target.rejectionReason = (
      typeof reason === 'string' && reason.trim()
        ? reason.trim()
        : 'Registration details could not be verified.'
    ).slice(0, 200);
    target.reviewedAtMs = Date.now();
    state.updatedAt = Date.now();
    writeDb(state);
    broadcastSummary(state);

    res.json({
      rejected: true,
      summary: buildPublicSummary(state),
    });
  });
}
