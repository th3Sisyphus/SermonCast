import { useEffect, useState } from "react";
import { DEFAULT_PROJECTION, fetchProjectionState, onProjectionUpdate } from "../lib/ipc";
import type { ProjectionState, SlideContent } from "../types";

function formatClock(now: Date): string {
  return now.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatCountdown(targetIso: string | null | undefined, now: Date): string | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return null;
  const diffSec = Math.max(0, Math.floor((targetMs - now.getTime()) / 1000));
  const mm = String(Math.floor(diffSec / 60)).padStart(2, "0");
  const ss = String(diffSec % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function slideSummary(slide?: SlideContent | null): string {
  if (!slide) return "—";
  return [slide.title, slide.subtitle, slide.body].filter(Boolean).join("\n") || "—";
}

export function StageView() {
  const [state, setState] = useState<ProjectionState>(DEFAULT_PROJECTION);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    void fetchProjectionState().then((s) => {
      if (active) setState(s);
    });
    void onProjectionUpdate((s) => {
      if (active) setState(s);
    }).then((fn) => {
      unlisten = fn;
    });

    const tick = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      active = false;
      unlisten?.();
      window.clearInterval(tick);
    };
  }, []);

  const countdown = formatCountdown(state.countdownTarget, now);
  const modeLabel =
    state.screenMode === "blank"
      ? "LAYAR HITAM"
      : state.screenMode === "standby"
        ? "STANDBY"
        : `ON AIR · ${state.activeView.toUpperCase()}`;

  return (
    <main className="w-screen h-screen bg-[#050507] text-zinc-100 flex flex-col p-6 gap-5 overflow-hidden select-none">
      <header className="flex items-center justify-between border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold tracking-wider border ${
              state.screenMode === "live"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : state.screenMode === "blank"
                  ? "bg-red-500/15 text-red-300 border-red-500/40"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/40"
            }`}
          >
            {modeLabel}
          </span>
          {state.current?.badge && state.screenMode === "live" && (
            <span className="text-zinc-400 text-sm font-medium">{state.current.badge}</span>
          )}
        </div>

        <div className="flex items-baseline gap-6 tabular-nums">
          {countdown && (
            <div className="text-right">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">
                Countdown
              </div>
              <div className="text-3xl font-bold text-amber-300 leading-none">{countdown}</div>
            </div>
          )}
          <div className="text-4xl font-bold tracking-tight text-zinc-100 leading-none">
            {formatClock(now)}
          </div>
        </div>
      </header>

      <section className="flex-1 min-h-0 flex flex-col gap-2.5">
        <div className="text-[11px] uppercase tracking-[0.2em] text-sky-400 font-bold">
          Sedang Tayang
        </div>
        <div className="flex-1 min-h-0 rounded-2xl border border-zinc-800 bg-[#111114] p-7 flex flex-col justify-center overflow-hidden">
          {state.screenMode === "blank" ? (
            <p className="text-3xl text-zinc-600 font-semibold">Layar proyektor dimatikan</p>
          ) : state.screenMode === "standby" || !state.current ? (
            <div className="space-y-2">
              <p className="text-4xl font-bold text-zinc-200">{state.standbyTitle}</p>
              <p className="text-2xl text-zinc-500">{state.standbySubtitle}</p>
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto">
              {state.current.title && (
                <h1 className="text-4xl font-bold text-white leading-tight">
                  {state.current.title}
                </h1>
              )}
              {state.current.subtitle && (
                <p className="text-2xl text-sky-300 font-medium">{state.current.subtitle}</p>
              )}
              {state.current.body && (
                <p className="text-3xl text-zinc-100 whitespace-pre-line leading-snug">
                  {state.current.body}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="h-[26%] min-h-[120px] flex flex-col gap-2">
        <div className="text-[11px] uppercase tracking-[0.2em] text-amber-400 font-bold">
          Berikutnya
        </div>
        <div className="flex-1 min-h-0 rounded-xl border border-zinc-800 bg-[#111114]/80 px-5 py-3.5 overflow-y-auto">
          <p className="text-xl text-zinc-300 whitespace-pre-line leading-snug">
            {slideSummary(state.next)}
          </p>
        </div>
      </section>
    </main>
  );
}
