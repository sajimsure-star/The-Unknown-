import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import {
  createInitialDrawSessions,
  formatCountdownParts,
  formatSessionDateTime,
  getDrawSessionStatus,
  subscribeAnnualDrawSessions,
  type AnnualDrawSession,
} from '../services/drawSessionsService';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function AnnualDrawSessionsPanel() {
  const [sessions, setSessions] = useState<AnnualDrawSession[]>(() => createInitialDrawSessions());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const unsub = subscribeAnnualDrawSessions((payload) => {
      setSessions(payload.sessions);
      if (typeof payload.serverNowMs === 'number') {
        const offset = payload.serverNowMs - Date.now();
        setServerOffsetMs(offset);
        setNowMs(Date.now() + offset);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [serverOffsetMs]);

  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#3a161a] pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
          <h3 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.16em] text-[#f4ebe7]">
            Annual Draw Schedule — 5 Official Sessions
          </h3>
        </div>
        <span className="text-xs uppercase tracking-[0.12em] text-[#b9ada7]">
          Only 5 fixed draws per year
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        {sessions.map((session) => {
          const status = getDrawSessionStatus(session.drawAtMs, nowMs);
          const countdown =
            status === 'upcoming' && session.drawAtMs !== null
              ? formatCountdownParts(session.drawAtMs - nowMs)
              : null;

          const cardTone =
            status === 'live_now'
              ? 'border-[#4ade80] bg-[#07150d]/95 shadow-[0_0_24px_rgba(74,222,128,0.16)]'
              : status === 'upcoming'
                ? 'border-[#6b2027] bg-[#100607]/95'
                : 'border-[#331417] bg-[#0c0506]/90';

          return (
            <article
              key={session.id}
              className={`flex flex-col justify-between border p-4 transition-colors ${cardTone}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-[family-name:var(--font-display)] text-[10px] font-bold uppercase tracking-[0.14em] text-[#b9ada7]">
                    Session #{session.order}
                  </span>

                  {status === 'live_now' && (
                    <span className="inline-flex items-center gap-1 border border-[#4ade80]/70 bg-[#0b2a17] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#bbf7d0]">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Active
                    </span>
                  )}
                  {status === 'upcoming' && (
                    <span className="inline-flex items-center gap-1 border border-[#c81e28]/60 bg-[#260b0f] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#ff9da3]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Scheduled
                    </span>
                  )}
                  {status === 'ended' && (
                    <span className="inline-flex items-center gap-1 border border-[#4a3f3c] bg-[#14100f] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#c7bbb6]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Completed
                    </span>
                  )}
                  {status === 'not_set' && (
                    <span className="border border-[#3f2023] bg-[#13080a] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#a89b96]">
                      Date Not Set
                    </span>
                  )}
                </div>

                <h4 className="mt-2.5 font-[family-name:var(--font-display)] text-sm font-bold leading-snug tracking-[0.06em] text-[#f5ece8]">
                  {session.name}
                </h4>

                <p className="mt-2 text-xs text-[#c7bbb6]">
                  {session.drawAtMs !== null
                    ? formatSessionDateTime(session.drawAtMs)
                    : 'Date Not Set'}
                </p>
              </div>

              <div className="mt-4 border-t border-[#2d1316] pt-3">
                {status === 'upcoming' && countdown ? (
                  <div
                    aria-label={`Countdown to ${session.name}`}
                    className="grid grid-cols-4 gap-1 text-center tabular-nums"
                  >
                    {[
                      { label: 'D', value: String(countdown.days) },
                      { label: 'H', value: pad2(countdown.hours) },
                      { label: 'M', value: pad2(countdown.minutes) },
                      { label: 'S', value: pad2(countdown.seconds) },
                    ].map((unit) => (
                      <div key={unit.label} className="border border-[#43181d] bg-[#160709] py-1.5">
                        <span className="block font-[family-name:var(--font-display)] text-sm font-black text-[#ff6c75]">
                          {unit.value}
                        </span>
                        <span className="block text-[9px] uppercase tracking-[0.12em] text-[#a89b96]">
                          {unit.label}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : status === 'live_now' ? (
                  <p className="text-center font-[family-name:var(--font-display)] text-[11px] font-bold uppercase tracking-[0.14em] text-[#4ade80]">
                    This session is active now
                  </p>
                ) : status === 'ended' ? (
                  <p className="text-center text-[11px] uppercase tracking-[0.12em] text-[#9e918c]">
                    Draw date has passed
                  </p>
                ) : (
                  <p className="text-center text-[11px] uppercase tracking-[0.12em] text-[#9e918c]">
                    Date Not Set
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
