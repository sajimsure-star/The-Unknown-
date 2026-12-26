import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const AUTHORIZED_ADMIN_EMAIL = 'sajimsure@gmail.com';
const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'admin-signin-state.json');
const FIREBASE_CONFIG_FILE = path.resolve(__dirname, 'firebase-applet-config.json');

interface FirebaseClientConfig {
  apiKey: string;
  projectId: string;
}

interface AdminSignInState {
  admin_signin_visible: boolean;
  updatedAt: number;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const raw = fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8');
  const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
  if (!parsed.apiKey || !parsed.projectId) {
    throw new Error('Missing apiKey or projectId in firebase-applet-config.json');
  }
  return { apiKey: parsed.apiKey, projectId: parsed.projectId };
}

const firebaseConfig = loadFirebaseConfig();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readState(): AdminSignInState {
  ensureDataDir();
  if (!fs.existsSync(STATE_FILE)) {
    const initial: AdminSignInState = {
      admin_signin_visible: false,
      updatedAt: Date.now(),
    };
    writeState(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminSignInState>;
    return {
      admin_signin_visible: Boolean(parsed.admin_signin_visible),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch (error) {
    console.error('Failed to read admin-signin-state.json, failing closed (OFF):', error);
    return {
      admin_signin_visible: false,
      updatedAt: Date.now(),
    };
  }
}

function writeState(state: AdminSignInState): void {
  ensureDataDir();
  const tempPath = `${STATE_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tempPath, STATE_FILE);
}

// Active SSE clients for live synchronization across all visitors
const sseClients = new Set<Response>();
let lastBroadcastKey = '';

function broadcastState(state: AdminSignInState): void {
  const key = `${state.admin_signin_visible}:${state.updatedAt}`;
  if (key === lastBroadcastKey) return;
  lastBroadcastKey = key;

  const payload = `data: ${JSON.stringify({
    admin_signin_visible: state.admin_signin_visible,
    updatedAt: state.updatedAt,
  })}\n\n`;

  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function setAdminSignInVisible(visible: boolean): AdminSignInState {
  const next: AdminSignInState = {
    admin_signin_visible: visible,
    updatedAt: Date.now(),
  };
  writeState(next);
  broadcastState(next);
  return next;
}

function decodeJwtPayload(token: string): { aud?: string; exp?: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    return JSON.parse(json) as { aud?: string; exp?: number };
  } catch {
    return null;
  }
}

/**
 * Verifies a Firebase Auth ID token server-side via Google Identity Toolkit lookup
 * and enforces exact match with verified sajimsure@gmail.com.
 */
async function verifyAuthorizedAdminBearer(req: Request): Promise<boolean> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) return false;

  const claims = decodeJwtPayload(idToken);
  if (!claims) return false;
  if (claims.aud !== firebaseConfig.projectId) return false;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) return false;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!lookupRes.ok) return false;
    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || user.disabled) return false;
    return (
      user.emailVerified === true &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase()
    );
  } catch (error) {
    console.error('Firebase ID token verification failed:', error);
    return false;
  }
}

async function startServer(): Promise<void> {
  const initialState = readState();
  lastBroadcastKey = `${initialState.admin_signin_visible}:${initialState.updatedAt}`;

  // Periodically check the persistent state file so external AI Studio ON/OFF updates
  // automatically push live to all connected visitors without a refresh or restart.
  setInterval(() => {
    const current = readState();
    broadcastState(current);
  }, 1500);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8kb' }));

  // 1. Public status endpoint (ONLY exposes boolean admin_signin_visible + updatedAt)
  app.get('/api/admin-signin/status', (_req: Request, res: Response) => {
    const state = readState();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      admin_signin_visible: state.admin_signin_visible,
      updatedAt: state.updatedAt,
    });
  });

  // 2. Real-time Server-Sent Events stream for instant updates across all visitors
  app.get('/api/admin-signin/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const state = readState();
    res.write(
      `data: ${JSON.stringify({
        admin_signin_visible: state.admin_signin_visible,
        updatedAt: state.updatedAt,
      })}\n\n`,
    );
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

  // 3. Auto-hide when authorized Admin completes Google Sign-In
  app.post('/api/admin-signin/auto-hide', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const next = setAdminSignInVisible(false);
    res.json({
      admin_signin_visible: next.admin_signin_visible,
      updatedAt: next.updatedAt,
    });
  });

  // 4. Protected visibility setter (ON / OFF) restricted strictly to verified sajimsure@gmail.com
  app.post('/api/admin-signin/visibility', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const { admin_signin_visible } = req.body as { admin_signin_visible?: unknown };
    if (typeof admin_signin_visible !== 'boolean') {
      res.status(400).json({ error: 'admin_signin_visible must be a boolean.' });
      return;
    }
    const next = setAdminSignInVisible(admin_signin_visible);
    res.json({
      admin_signin_visible: next.admin_signin_visible,
      updatedAt: next.updatedAt,
    });
  });

  // 5. Secure server-side CSPRNG random draw (selects 1 winning ticket + 1 prize with equal 50/50 probability)
  app.post('/api/lottery/random-draw', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { eligibleTicketNumbers, endAtMs } = req.body as {
      eligibleTicketNumbers?: unknown;
      endAtMs?: unknown;
    };

    if (!Array.isArray(eligibleTicketNumbers) || eligibleTicketNumbers.length === 0) {
      res.status(400).json({ error: 'No eligible approved tickets provided.' });
      return;
    }

    if (typeof endAtMs !== 'number' || !Number.isFinite(endAtMs) || Date.now() < endAtMs) {
      res.status(400).json({ error: 'The official draw cannot run before the campaign end date.' });
      return;
    }

    const uniqueTickets = Array.from(
      new Set(
        eligibleTicketNumbers.filter(
          (t): t is string => typeof t === 'string' && /^[A-Z0-9_-]{8,32}$/.test(t),
        ),
      ),
    );

    if (uniqueTickets.length === 0) {
      res.status(400).json({ error: 'No valid eligible ticket numbers found.' });
      return;
    }

    const PRIZE_POOL = [
      { prizeOption: 'iphone_17' as const, prizeLabel: 'Apple iPhone 17' },
      { prizeOption: 'oneplus' as const, prizeLabel: 'OnePlus Android Phone' },
    ];

    // Unbiased cryptographically strong server-side selection
    const winningTicketIndex = crypto.randomInt(0, uniqueTickets.length);
    const winningTicketNumber = uniqueTickets[winningTicketIndex];
    const prizeIndex = crypto.randomInt(0, PRIZE_POOL.length);
    const selectedPrize = PRIZE_POOL[prizeIndex];

    const drawnAtMs = Date.now();
    const drawNonce = crypto.randomBytes(16).toString('hex');
    const drawId = `DRAW-${drawnAtMs.toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const seedPayload = `${drawId}|${winningTicketNumber}|${selectedPrize.prizeOption}|${uniqueTickets.length}|${drawnAtMs}|${drawNonce}`;
    const randomSeedHash = crypto.createHash('sha256').update(seedPayload, 'utf8').digest('hex');

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      drawId,
      winningTicketNumber,
      prizeOption: selectedPrize.prizeOption,
      prizeLabel: selectedPrize.prizeLabel,
      totalApprovedTickets: uniqueTickets.length,
      drawnAtMs,
      randomSeedHash,
    });
  });

  // Mount Vite middleware in dev or serve static dist/ in production
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`THE UNKNOWN server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Fatal server startup error:', error);
  process.exit(1);
});
