import { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, Clock, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import {
  createInitialDrawSessions,
  fetchAnnualDrawSessions,
  formatSessionDateTime,
  getDrawSessionStatus,
  msToDateTimeLocalInput,
  updateDrawSessionDate,
  type AnnualDrawSession,
  type DrawSessionId,
} from '../services/drawSessionsService';

interface AdminDrawSessionsTabProps {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function AdminDrawSessionsTab({ onSuccess, onError }: AdminDrawSessionsTabProps) {
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const [sessions, setSessions] = useState<AnnualDrawSession[]>(() => createInitialDrawSessions());
  const [drafts, setDrafts] = useState<Record<DrawSessionId, string>>({
    eid_ul_fitr: '',
    eid_ul_adha: '',
    pohela_boishakh: '',
    victory_day: '',
    year_end_mega: '',
  });
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<DrawSessionId | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const syncDraftsFromSessions = (list: AnnualDrawSession[]) => {
    const next: Record<DrawSessionId, string> = {
      eid_ul_fitr: '',
      eid_ul_adha: '',
      pohela_boishakh: '',
      victory_day: '',
      year_end_mega: '',
    };
    for (const s of list) {
      next[s.id] = msToDateTimeLocalInput(s.drawAtMs);
    }
    setDrafts(next);
  };

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await fetchAnnualDrawSessions();
      setSessions(payload.sessions);
      syncDraftsFromSessions(payload.sessions);
      setNowMs(payload.serverNowMs);
    } catch (error) {
      onErrorRef.current(error instanceof Error ? error.message : 'Unable to load draw sessions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleSaveDate = async (session: AnnualDrawSession) => {
    const raw = drafts[session.id]?.trim();
    if (!raw) {
      onError(`Please select a calendar date and time for ${session.name}.`);
      return;
    }
    const parsedMs = Date.parse(raw);
    if (!Number.isFinite(parsedMs)) {
      onError(`Invalid date selected for ${session.name}.`);
      return;
    }
    setSavingId(session.id);
    onError('');
    onSuccess('');
    try {
      const updated = await updateDrawSessionDate(session.id, parsedMs);
      setSessions(updated.sessions);
      syncDraftsFromSessions(updated.sessions);
      setNowMs(updated.serverNowMs);
      onSuccess(`Updated draw date for ${session.name}. Live countdown synced to all visitors.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to save draw session date.');
    } finally {
      setSavingId(null);
    }
  };

  const handleClearDate = async (session: AnnualDrawSession) => {
    setSavingId(session.id);
    onError('');
    onSuccess('');
    try {
      const updated = await updateDrawSessionDate(session.id, null);
      setSessions(updated.sessions);
      syncDraftsFromSessions(updated.sessions);
      setNowMs(updated.serverNowMs);
      onSuccess(`Cleared date for ${session.name}. Website now shows "Date Not Set".`);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to clear draw session date.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#4a1e23] bg-[#130709] p-4">
        <div>
          <h3 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.14em] text-white">
            Annual Draw Sessions — Strictly 5 Fixed Sessions
          </h3>
          <p className="mt-1 text-xs text-[#b5a9a4]">
            Choose a calendar date and time for each session below. Changes push immediately to all website visitors and their live countdown timers. No 6th session can be added.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSessions()}
          disabled={loading}
          className="inline-flex min-h-[34px] items-center gap-1.5 border border-[#441c21] bg-[#14080a] px-3 text-xs uppercase tracking-[0.12em] text-[#d6c9c4] hover:border-[#c81e28] hover:text-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Reload</span>
        </button>
      </div>

      <div className="space-y-3">
        {sessions.map((session) => {
          const status = getDrawSessionStatus(session.drawAtMs, nowMs);
          const isSaving = savingId === session.id;
          return (
            <div
              key={session.id}
              className="flex flex-col gap-4 border border-[#3d191e] bg-[#100607] p-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xs text-[#a89b96]">#{session.order}</span>
                  <span className="font-[family-name:var(--font-display)] text-sm font-bold text-white">
                    {session.name}
                  </span>

                  {status === 'live_now' && (
                    <span className="inline-flex items-center gap-1 border border-[#4ade80] bg-[#0b2a17] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#bbf7d0]">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Active Now
                    </span>
                  )}
                  {status === 'upcoming' && (
                    <span className="inline-flex items-center gap-1 border border-[#c81e28] bg-[#260b0f] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#ff9da3]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Scheduled
                    </span>
                  )}
                  {status === 'ended' && (
                    <span className="inline-flex items-center gap-1 border border-[#4a3f3c] bg-[#14100f] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#d6c9c4]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Date Passed
                    </span>
                  )}
                  {status === 'not_set' && (
                    <span className="border border-[#4a2024] bg-[#14080a] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#a89b96]">
                      Date Not Set
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#c7bbb6]">
                  Current Saved Date:{' '}
                  <strong className="text-[#f4ece8]">
                    {formatSessionDateTime(session.drawAtMs)}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="sr-only" htmlFor={`session-date-${session.id}`}>
                  Draw date and time for {session.name}
                </label>
                <div className="relative flex items-center">
                  <Calendar
                    className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#a89b96]"
                    aria-hidden="true"
                  />
                  <input
                    id={`session-date-${session.id}`}
                    type="datetime-local"
                    value={drafts[session.id] ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [session.id]: e.target.value,
                      }))
                    }
                    className="min-h-[38px] border border-[#4a1e23] bg-[#060304] pl-8 pr-2.5 text-xs text-white focus:border-[#c81e28] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveDate(session)}
                  className="inline-flex min-h-[38px] items-center justify-center border border-[#2d7a4a] bg-[#0c2e19] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#bbf7d0] hover:bg-[#14532d] cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Date'}
                </button>

                {session.drawAtMs !== null && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleClearDate(session)}
                    title="Clear date back to Date Not Set"
                    className="inline-flex min-h-[38px] items-center gap-1 border border-[#731820] bg-[#21090c] px-3 text-xs font-bold uppercase tracking-[0.1em] text-[#ff9da3] hover:bg-[#3d1015] cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
