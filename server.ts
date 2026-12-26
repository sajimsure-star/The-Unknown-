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
const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_STORED_CONSUMED_HASHES = 500;
const EMAIL_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const EMAIL_RATE_LIMIT_MAX = 5;

const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'admin-switch-db.json');
const SECRET_FILE = path.join(DATA_DIR, 'admin-switch-secret.key');
const FIREBASE_CONFIG_FILE = path.resolve(__dirname, 'firebase-applet-config.json');

interface FirebaseClientConfig {
  apiKey: string;
  projectId: string;
}

interface SwitchDbState {
  enabled: boolean;
  updatedAt: number;
  consumedTokenHashes: { hash: string; exp: number }[];
  autoHiddenOnLogin: boolean;
}

interface ActionTokenPayload {
  jti: string;
  action: 'enable' | 'disable';
  email: string;
  iat: number;
  exp: number;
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

/**
 * Loads signing secret strictly on the server side.
 * Uses process.env.ADMIN_SWITCH_SECRET when provided; otherwise generates and persists
 * a random 256-bit key in gitignored ./data/admin-switch-secret.key so tokens survive restarts.
 */
function loadSigningSecret(): string {
  const envSecret = process.env.ADMIN_SWITCH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  ensureDataDir();
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  }

  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

const SIGNING_SECRET = loadSigningSecret();

function readDb(): SwitchDbState {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const initial: SwitchDbState = {
      enabled: true,
      updatedAt: Date.now(),
      consumedTokenHashes: [],
      autoHiddenOnLogin: false,
    };
    writeDb(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SwitchDbState>;
    const now = Date.now();
    const cleaned = Array.isArray(parsed.consumedTokenHashes)
      ? parsed.consumedTokenHashes
          .filter(
            (entry): entry is { hash: string; exp: number } =>
              Boolean(
                entry &&
                  typeof entry.hash === 'string' &&
                  typeof entry.exp === 'number' &&
                  entry.exp > now,
              ),
          )
          .slice(-MAX_STORED_CONSUMED_HASHES)
      : [];

    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : now,
      consumedTokenHashes: cleaned,
      autoHiddenOnLogin: Boolean(parsed.autoHiddenOnLogin),
    };
  } catch (error) {
    console.error('Failed to read switch DB, failing closed (hidden):', error);
    return {
      enabled: false,
      updatedAt: Date.now(),
      consumedTokenHashes: [],
      autoHiddenOnLogin: true,
    };
  }
}

function writeDb(state: SwitchDbState): void {
  ensureDataDir();
  const tempPath = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tempPath, DB_FILE);
}

// Active SSE clients for real-time public synchronization
const sseClients = new Set<Response>();

function broadcastSwitchState(state: SwitchDbState): void {
  const payload = `data: ${JSON.stringify({ enabled: state.enabled, updatedAt: state.updatedAt })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function updateSwitchState(enabled: boolean, markAutoHidden = false): SwitchDbState {
  const current = readDb();
  const next: SwitchDbState = {
    ...current,
    enabled,
    updatedAt: Date.now(),
    autoHiddenOnLogin: markAutoHidden ? true : current.autoHiddenOnLogin,
  };
  writeDb(next);
  broadcastSwitchState(next);
  return next;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encodedPayload, 'utf8')
    .digest('base64url');
}

function createActionToken(action: 'enable' | 'disable'): { token: string; exp: number } {
  const now = Date.now();
  const exp = now + TOKEN_TTL_MS;
  const payload: ActionTokenPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    action,
    email: AUTHORIZED_ADMIN_EMAIL,
    iat: now,
    exp,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encoded);
  return { token: `${encoded}.${signature}`, exp };
}

function verifyActionToken(
  rawToken: string,
): { ok: true; payload: ActionTokenPayload; jtiHash: string } | { ok: false; reason: string } {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length > 1024) {
    return { ok: false, reason: 'Invalid action link format.' };
  }

  const parts = rawToken.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'Malformed action token.' };
  }

  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) {
    return { ok: false, reason: 'Malformed action token.' };
  }

  const expectedSig = signPayload(encodedPayload);
  const sigBufA = Buffer.from(receivedSig, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return { ok: false, reason: 'Action token signature verification failed.' };
  }

  let parsed: Partial<ActionTokenPayload>;
  try {
    parsed = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<ActionTokenPayload>;
  } catch {
    return { ok: false, reason: 'Action token payload could not be parsed.' };
  }

  if (
    typeof parsed.jti !== 'string' ||
    parsed.jti.length < 16 ||
    (parsed.action !== 'enable' && parsed.action !== 'disable') ||
    typeof parsed.email !== 'string' ||
    parsed.email.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase() ||
    typeof parsed.exp !== 'number' ||
    typeof parsed.iat !== 'number'
  ) {
    return { ok: false, reason: 'Action token claims are invalid.' };
  }

  if (Date.now() > parsed.exp) {
    return { ok: false, reason: 'This action link has expired. Please request a new control email.' };
  }

  const jtiHash = sha256Hex(parsed.jti);
  const state = readDb();
  if (state.consumedTokenHashes.some((entry) => entry.hash === jtiHash)) {
    return {
      ok: false,
      reason: 'This single-use action link has already been used. Please request a new control email.',
    };
  }

  return { ok: true, payload: parsed as ActionTokenPayload, jtiHash };
}

function consumeTokenAndApplyAction(
  rawToken: string,
): { ok: true; action: 'enable' | 'disable'; state: SwitchDbState } | { ok: false; reason: string } {
  const verified = verifyActionToken(rawToken);
  if (!verified.ok) return verified;

  const state = readDb();
  const nextEnabled = verified.payload.action === 'enable';
  const next: SwitchDbState = {
    enabled: nextEnabled,
    updatedAt: Date.now(),
    autoHiddenOnLogin: nextEnabled ? state.autoHiddenOnLogin : true,
    consumedTokenHashes: [
      ...state.consumedTokenHashes.filter((e) => e.exp > Date.now()),
      { hash: verified.jtiHash, exp: verified.payload.exp },
    ].slice(-MAX_STORED_CONSUMED_HASHES),
  };
  writeDb(next);
  broadcastSwitchState(next);
  return { ok: true, action: verified.payload.action, state: next };
}

function decodeJwtPayload(token: string): { aud?: string; exp?: number; email?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    return JSON.parse(base64UrlDecode(parts[1])) as { aud?: string; exp?: number; email?: string };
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
    console.error('Server-side Firebase ID token verification failed:', error);
    return false;
  }
}

function getEmailProviderConfig(): { configured: boolean; apiKey: string; from: string } {
  const apiKey = process.env.RESEND_API_KEY?.trim() || '';
  const from = process.env.EMAIL_FROM?.trim() || '';
  const configured =
    apiKey.length > 10 &&
    !apiKey.includes('YOUR_RESEND_API_KEY') &&
    from.includes('@') &&
    !from.includes('example.com');
  return { configured, apiKey, from };
}

function resolveAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/+$/, '');
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host');
  return `${proto}://${host}`.replace(/\/+$/, '');
}

const emailSendTimestamps: number[] = [];

function checkEmailRateLimit(): boolean {
  const now = Date.now();
  while (emailSendTimestamps.length > 0 && emailSendTimestamps[0] <= now - EMAIL_RATE_LIMIT_WINDOW_MS) {
    emailSendTimestamps.shift();
  }
  if (emailSendTimestamps.length >= EMAIL_RATE_LIMIT_MAX) {
    return false;
  }
  emailSendTimestamps.push(now);
  return true;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderActionPage(params: {
  title: string;
  heading: string;
  message: string;
  isError?: boolean;
  confirmForm?: { token: string; action: 'enable' | 'disable' };
}): string {
  const accent = params.isError ? '#ff5d67' : '#e04850';
  const btnBg =
    params.confirmForm?.action === 'enable'
      ? '#14532d'
      : '#7f1119';
  const btnBorder =
    params.confirmForm?.action === 'enable'
      ? '#4ade80'
      : '#e01b24';
  const btnLabel =
    params.confirmForm?.action === 'enable'
      ? 'Confirm: Turn ON Admin Sign-In'
      : 'Confirm: Turn OFF Admin Sign-In';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="referrer" content="no-referrer" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #050203; color: #ece2dd; font-family: Georgia, serif; padding: 24px; }
    .card { width: 100%; max-width: 520px; border: 1px solid #59181f; background: #0d0507; padding: 36px 28px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.9); }
    h1 { margin: 0 0 12px; font-size: 20px; letter-spacing: 0.14em; text-transform: uppercase; color: ${accent}; }
    p { margin: 0 0 24px; font-size: 15px; line-height: 1.6; color: #cbbeb8; }
    button { display: inline-block; width: 100%; min-height: 48px; border: 1px solid ${btnBorder}; background: ${btnBg}; color: #fff; font-size: 13px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; padding: 12px 20px; }
    a.home { display: inline-block; margin-top: 18px; color: #d8c8c2; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; text-decoration: none; border-bottom: 1px solid #59181f; padding-bottom: 2px; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${escapeHtml(params.heading)}</h1>
    <p>${escapeHtml(params.message)}</p>
    ${
      params.confirmForm
        ? `<form method="POST" action="/api/admin-switch/action">
            <input type="hidden" name="token" value="${escapeHtml(params.confirmForm.token)}" />
            <button type="submit">${escapeHtml(btnLabel)}</button>
          </form>`
        : ''
    }
    <a class="home" href="/">Return to THE UNKNOWN</a>
  </main>
</body>
</html>`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '8kb' }));

  // 1. Public status endpoint (ONLY exposes boolean enabled + timestamp; zero admin details)
  app.get('/api/admin-switch/status', (_req: Request, res: Response) => {
    const state = readDb();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ enabled: state.enabled, updatedAt: state.updatedAt });
  });

  // 2. Public real-time Server-Sent Events stream for instant updates without refresh
  app.get('/api/admin-switch/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const state = readDb();
    res.write(`data: ${JSON.stringify({ enabled: state.enabled, updatedAt: state.updatedAt })}\n\n`);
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

  // 3. Authenticated admin status (reports email provider configuration honestly)
  app.get('/api/admin-switch/admin-status', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const state = readDb();
    const provider = getEmailProviderConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      enabled: state.enabled,
      updatedAt: state.updatedAt,
      emailConfigured: provider.configured,
      emailProvider: 'Resend',
    });
  });

  // 4. Automatic hide on successful authorized Google Admin sign-in
  app.post('/api/admin-switch/auto-hide', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const next = updateSwitchState(false, true);
    res.json({ enabled: next.enabled, updatedAt: next.updatedAt });
  });

  // 5. Authenticated direct toggle from inside the Admin Dashboard
  app.post('/api/admin-switch/set-status', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const { enabled } = req.body as { enabled?: unknown };
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'Invalid enabled boolean value.' });
      return;
    }
    const next = updateSwitchState(enabled, !enabled);
    res.json({ enabled: next.enabled, updatedAt: next.updatedAt });
  });

  // 6. Send private control email with two signed, single-use, expiring links (Resend)
  app.post('/api/admin-switch/send-email', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const provider = getEmailProviderConfig();
    if (!provider.configured) {
      res.status(503).json({
        error:
          'Email provider is not configured. Add valid RESEND_API_KEY and EMAIL_FROM values in your environment secrets to deliver private control emails.',
        emailConfigured: false,
      });
      return;
    }

    if (!checkEmailRateLimit()) {
      res.status(429).json({
        error: 'Too many control emails requested. Please wait a few minutes and try again.',
      });
      return;
    }

    const baseUrl = resolveAppBaseUrl(req);
    const enable = createActionToken('enable');
    const disable = createActionToken('disable');

    const enableUrl = `${baseUrl}/api/admin-switch/action?token=${encodeURIComponent(enable.token)}`;
    const disableUrl = `${baseUrl}/api/admin-switch/action?token=${encodeURIComponent(disable.token)}`;
    const expiresMinutes = Math.round(TOKEN_TTL_MS / 60000);

    const htmlBody = `
      <div style="background:#070304;color:#eee4df;padding:28px;font-family:Georgia,serif;border:1px solid #5a1820;max-width:560px;margin:0 auto;">
        <h2 style="color:#ff5862;letter-spacing:0.12em;text-transform:uppercase;margin:0 0 12px;">THE UNKNOWN — Admin Sign-In Control</h2>
        <p style="color:#cbbeb8;font-size:15px;line-height:1.6;">Use one of the private single-use links below to control public visibility of the Admin Sign-In button. Each link expires in ${expiresMinutes} minutes and can only be used once.</p>
        <p style="margin:24px 0;">
          <a href="${escapeHtml(enableUrl)}" style="display:inline-block;background:#14532d;border:1px solid #4ade80;color:#ffffff;padding:12px 22px;text-decoration:none;font-weight:bold;letter-spacing:0.1em;text-transform:uppercase;font-size:13px;">TURN ON ADMIN SIGN-IN</a>
        </p>
        <p style="margin:16px 0 24px;">
          <a href="${escapeHtml(disableUrl)}" style="display:inline-block;background:#7f1119;border:1px solid #e01b24;color:#ffffff;padding:12px 22px;text-decoration:none;font-weight:bold;letter-spacing:0.1em;text-transform:uppercase;font-size:13px;">TURN OFF ADMIN SIGN-IN</a>
        </p>
        <p style="color:#9e918c;font-size:12px;line-height:1.5;">If you did not request this email, you can safely ignore it. No status changes happen until you open a link and confirm the action.</p>
      </div>
    `;

    const textBody = [
      'THE UNKNOWN — Admin Sign-In Control',
      '',
      `Each link is single-use and expires in ${expiresMinutes} minutes.`,
      '',
      `TURN ON ADMIN SIGN-IN: ${enableUrl}`,
      '',
      `TURN OFF ADMIN SIGN-IN: ${disableUrl}`,
    ].join('\n');

    try {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: provider.from,
          to: [AUTHORIZED_ADMIN_EMAIL],
          subject: 'THE UNKNOWN — Private Admin Sign-In Control Links',
          html: htmlBody,
          text: textBody,
        }),
      });

      if (!emailRes.ok) {
        const errText = await emailRes.text().catch(() => '');
        console.error('Resend API rejected email:', emailRes.status, errText);
        res.status(502).json({
          error: 'Email provider rejected the delivery request. Check your RESEND_API_KEY and verified EMAIL_FROM sender address.',
        });
        return;
      }

      res.json({ sent: true, expiresInMinutes: expiresMinutes });
    } catch (error) {
      console.error('Email delivery error:', error);
      res.status(502).json({
        error: 'Could not reach the email provider. Please verify network access and credentials.',
      });
    }
  });

  // 7. Two-step email action verification (GET shows confirmation page so mail scanners never consume single-use tokens!)
  app.get('/api/admin-switch/action', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const check = verifyActionToken(token);
    if (!check.ok) {
      res.status(400).send(
        renderActionPage({
          title: 'Invalid Action Link — THE UNKNOWN',
          heading: 'Action Link Unavailable',
          message: check.reason,
          isError: true,
        }),
      );
      return;
    }

    const actionText =
      check.payload.action === 'enable'
        ? 'turn ON (show) the Admin Sign-In button on the public website'
        : 'turn OFF (hide) the Admin Sign-In button from all public visitors';

    res.status(200).send(
      renderActionPage({
        title: 'Confirm Admin Action — THE UNKNOWN',
        heading: 'Confirm Visibility Change',
        message: `Please confirm below to ${actionText}. This single-use link will be permanently invalidated after confirmation.`,
        confirmForm: { token, action: check.payload.action },
      }),
    );
  });

  app.post('/api/admin-switch/action', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const token =
      typeof req.body?.token === 'string' ? req.body.token : '';
    const result = consumeTokenAndApplyAction(token);
    if (!result.ok) {
      res.status(400).send(
        renderActionPage({
          title: 'Action Failed — THE UNKNOWN',
          heading: 'Action Could Not Be Completed',
          message: result.reason,
          isError: true,
        }),
      );
      return;
    }

    const isOn = result.action === 'enable';
    res.status(200).send(
      renderActionPage({
        title: 'Switch Updated — THE UNKNOWN',
        heading: isOn ? 'Admin Sign-In Turned ON' : 'Admin Sign-In Turned OFF',
        message: isOn
          ? 'The Admin Sign-In button is now visible on the public website in real time. It will automatically turn OFF again once you sign in with Google.'
          : 'The Admin Sign-In button is now hidden from all public visitors in real time.',
      }),
    );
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
