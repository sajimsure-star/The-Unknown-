import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';

export type DrawSessionId =
  | 'eid_ul_fitr'
  | 'eid_ul_adha'
  | 'pohela_boishakh'
  | 'victory_day'
  | 'year_end_mega';

export interface AnnualDrawSession {
  id: DrawSessionId;
  order: number;
  name: string;
  drawAtMs: number | null;
  updatedAt: number | null;
}

export interface AnnualDrawSessionsPayload {
  maxSessions: 5;
  sessions: AnnualDrawSession[];
  serverNowMs: number;
  updatedAt: number;
}

interface StoredSessionsFile {
  dates: Partial<Record<DrawSessionId, { drawAtMs: number | null; updatedAt: number | null }>>;
  updatedAt: number;
}

// Exactly 5 fixed annual draw sessions — no 6th session can ever be created.
const FIXED_SESSIONS: ReadonlyArray<{ id: DrawSessionId; order: number; name: string }> = [
  { id: 'eid_ul_fitr', order: 1, name: 'Eid-ul-Fitr Special Draw' },
  { id: 'eid_ul_adha', order: 2, name: 'Eid-ul-Adha Special Draw' },
  { id: 'pohela_boishakh', order: 3, name: 'Pohela Boishakh Special Draw' },
  { id: 'victory_day', order: 4, name: 'Victory Day Special Draw' },
  { id: 'year_end_mega', order: 5, name: 'Year-End Mega Draw' },
];

const ALLOWED_SESSION_IDS = new Set<string>(FIXED_SESSIONS.map((s) => s.id));

// Reasonable calendar bounds: year 2020 to year 2100
const MIN_VALID_MS = Date.UTC(2020, 0, 1);
const MAX_VALID_MS = Date.UTC(2100, 11, 31, 23, 59, 59);

function buildDefaultStore(): StoredSessionsFile {
  return {
    dates: {
      eid_ul_fitr: { drawAtMs: null, updatedAt: null },
      eid_ul_adha: { drawAtMs: null, updatedAt: null },
      pohela_boishakh: { drawAtMs: null, updatedAt: null },
      victory_day: { drawAtMs: null, updatedAt: null },
      year_end_mega: { drawAtMs: null, updatedAt: null },
    },
    updatedAt: Date.now(),
  };
}

export function registerDrawSessionRoutes(
  app: Express,
  dataDir: string,
  verifyAuthorizedAdminBearer: (req: Request) => Promise<boolean>,
): void {
  const storeFile = path.join(dataDir, 'annual-draw-sessions.json');
  const sseClients = new Set<Response>();

  const ensureDir = (): void => {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    }
  };

  const writeStore = (store: StoredSessionsFile): void => {
    ensureDir();
    const tmp = `${storeFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmp, storeFile);
  };

  const readStore = (): StoredSessionsFile => {
    ensureDir();
    if (!fs.existsSync(storeFile)) {
      const initial = buildDefaultStore();
      writeStore(initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(storeFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredSessionsFile>;
      const safe = buildDefaultStore();
      if (parsed.dates && typeof parsed.dates === 'object') {
        for (const s of FIXED_SESSIONS) {
          const entry = parsed.dates[s.id];
          if (entry && typeof entry === 'object') {
            const ms =
              typeof entry.drawAtMs === 'number' &&
              Number.isFinite(entry.drawAtMs) &&
              entry.drawAtMs >= MIN_VALID_MS &&
              entry.drawAtMs <= MAX_VALID_MS
                ? entry.drawAtMs
                : null;
            safe.dates[s.id] = {
              drawAtMs: ms,
              updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : null,
            };
          }
        }
      }
      safe.updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now();
      return safe;
    } catch (error) {
      console.error('Failed to read annual-draw-sessions.json, returning defaults:', error);
      return buildDefaultStore();
    }
  };

  const toPublicPayload = (store: StoredSessionsFile): AnnualDrawSessionsPayload => ({
    maxSessions: 5,
    sessions: FIXED_SESSIONS.map((s) => ({
      id: s.id,
      order: s.order,
      name: s.name,
      drawAtMs: store.dates[s.id]?.drawAtMs ?? null,
      updatedAt: store.dates[s.id]?.updatedAt ?? null,
    })),
    serverNowMs: Date.now(),
    updatedAt: store.updatedAt,
  });

  const broadcast = (payload: AnnualDrawSessionsPayload): void => {
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(msg);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  // Ensure file exists on boot
  readStore();

  // Public: list the exact 5 annual draw sessions and server time
  app.get('/api/draw-sessions', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(toPublicPayload(readStore()));
  });

  // Public: real-time Server-Sent Events stream for instant date updates
  app.get('/api/draw-sessions/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(toPublicPayload(readStore()))}\n\n`);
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

  // Admin-only: set or clear the draw date for one of the 5 fixed sessions
  app.put('/api/draw-sessions/:sessionId', async (req: Request, res: Response) => {
    const isAdmin = await verifyAuthorizedAdminBearer(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'Unauthorized. Only the administrator may change draw dates.' });
      return;
    }

    const sessionId = String(req.params.sessionId || '').trim();
    if (!ALLOWED_SESSION_IDS.has(sessionId)) {
      res.status(400).json({
        error: 'Invalid draw session. Only the 5 official annual draw sessions are permitted.',
      });
      return;
    }

    const { drawAtMs } = req.body as { drawAtMs?: unknown };
    let nextDrawAtMs: number | null;
    if (drawAtMs === null) {
      nextDrawAtMs = null;
    } else if (
      typeof drawAtMs === 'number' &&
      Number.isFinite(drawAtMs) &&
      drawAtMs >= MIN_VALID_MS &&
      drawAtMs <= MAX_VALID_MS
    ) {
      nextDrawAtMs = Math.floor(drawAtMs);
    } else {
      res.status(400).json({ error: 'Provide a valid calendar date timestamp or null to clear.' });
      return;
    }

    const store = readStore();
    const now = Date.now();
    store.dates[sessionId as DrawSessionId] = {
      drawAtMs: nextDrawAtMs,
      updatedAt: now,
    };
    store.updatedAt = now;
    writeStore(store);

    const payload = toPublicPayload(store);
    broadcast(payload);
    res.json(payload);
  });

  // Explicitly block creating any 6th or extra draw session
  app.post('/api/draw-sessions', (_req: Request, res: Response) => {
    res.status(405).json({
      error: 'Creating additional draw sessions is disabled. Only 5 annual sessions are allowed.',
    });
  });
}
