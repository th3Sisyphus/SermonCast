import { type CSSProperties, useEffect, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import type { ProjectionState, ProjectorTheme, SlideContent } from "../types";

interface Props {
  state: ProjectionState;
  className?: string;
}

const FALLBACK_THEME: ProjectorTheme = {
  bgKind: "gradient",
  bgValue: "linear-gradient(145deg, #0b192c 0%, #102a43 55%, #0f172a 100%)",
  textColor: "#f8fafc",
  accentColor: "#7dd3fc",
  fontFamily: "sans",
  fontScale: 1.0,
  autoFit: true,
  fadeTransition: true,
};

function fontStack(family: ProjectorTheme["fontFamily"]): string {
  if (family === "serif") return 'Georgia, "Times New Roman", serif';
  if (family === "mono") return 'ui-monospace, SFMono-Regular, Menlo, monospace';
  return 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
}

function backgroundStyle(slide: SlideContent | null | undefined, theme: ProjectorTheme): CSSProperties {
  const fontFamily = fontStack(theme.fontFamily);
  const bg = slide?.background;
  if (bg) {
    const color = bg.textColor || theme.textColor;
    if (bg.kind === "solid") return { backgroundColor: bg.value, color, fontFamily };
    if (bg.kind === "image") {
      return {
        backgroundImage: `linear-gradient(rgba(2, 6, 23, 0.45), rgba(2, 6, 23, 0.55)), url("${bg.value}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        color,
        fontFamily,
      };
    }
    return { background: bg.value, color, fontFamily };
  }

  if (theme.bgKind === "solid") {
    return { backgroundColor: theme.bgValue, color: theme.textColor, fontFamily };
  }
  if (theme.bgKind === "image" && theme.bgValue) {
    return {
      backgroundImage: `linear-gradient(rgba(2, 6, 23, 0.48), rgba(2, 6, 23, 0.58)), url("${theme.bgValue}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      color: theme.textColor,
      fontFamily,
    };
  }
  return { background: theme.bgValue, color: theme.textColor, fontFamily };
}

function computeBodyCqw(text: string, autoFit: boolean, scale: number): number {
  if (!autoFit) return Math.max(1.8, Math.min(7.0, 3.6 * scale));
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const lineCount = Math.max(1, lines.length);
  const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 1);
  const byLines = 44 / (lineCount * 1.42);
  const byWidth = 148 / maxLen;
  const base = Math.max(2.1, Math.min(5.2, Math.min(byLines, byWidth)));
  return Math.max(1.8, Math.min(7.0, base * scale));
}

function computeTitleCqw(text: string, autoFit: boolean, scale: number): number {
  if (!autoFit) return Math.max(3.0, Math.min(9.5, 5.8 * scale));
  const len = Math.max(1, text.trim().length);
  const base = len <= 18 ? 7.4 : len <= 32 ? 6.0 : len <= 52 ? 4.9 : 4.0;
  return Math.max(2.8, Math.min(9.5, base * scale));
}

function formatRemaining(targetIso: string | null | undefined, nowMs: number): string {
  if (!targetIso) return "00:00";
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return "00:00";
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${String(hrs).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function ProjectionCanvas({ state, className = "" }: Props) {
  const theme = state.theme ?? FALLBACK_THEME;
  const fadeClass = theme.fadeTransition ? "slide-fade" : "";
  const scale = Math.max(0.75, Math.min(1.4, theme.fontScale || 1.0));
  const isCountdown = state.screenMode === "live" && state.current?.mediaKind === "countdown";
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isCountdown) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isCountdown, state.countdownTarget]);

  if (state.screenMode === "blank") {
    return <div className={`proj-container bg-black w-full h-full ${className}`} />;
  }

  if (state.screenMode === "standby" || !state.current) {
    return (
      <div
        className={`proj-container w-full h-full flex flex-col items-center justify-center text-center select-none overflow-hidden ${className}`}
        style={backgroundStyle(null, theme)}
      >
        <div
          key={`standby-${state.revision}`}
          className={`${fadeClass} px-[8cqw] flex flex-col items-center gap-[2cqh]`}
        >
          <BrandLogo className="w-[12cqw] h-[12cqw] max-w-[112px] max-h-[112px] min-w-[28px] min-h-[28px] drop-shadow-lg" />
          <div
            className="font-bold tracking-tight"
            style={{ fontSize: `clamp(12px, ${(6.2 * scale).toFixed(2)}cqw, 108px)`, lineHeight: 1.1 }}
          >
            {state.standbyTitle || "SermonCast"}
          </div>
          {state.standbySubtitle && (
            <div
              className="font-normal tracking-wide"
              style={{
                color: theme.accentColor,
                fontSize: `clamp(8px, ${(2.8 * scale).toFixed(2)}cqw, 46px)`,
              }}
            >
              {state.standbySubtitle}
            </div>
          )}
        </div>
      </div>
    );
  }

  const slide = state.current;

  if (slide.mediaKind === "image" && slide.mediaSrc) {
    return (
      <div className={`proj-container w-full h-full bg-black flex items-center justify-center overflow-hidden ${className}`}>
        <img
          key={`img-${state.revision}`}
          src={slide.mediaSrc}
          alt={slide.title ?? "Slide"}
          className={`${fadeClass} w-full h-full object-contain`}
        />
      </div>
    );
  }

  if (slide.mediaKind === "iframe" && slide.mediaSrc) {
    return (
      <div className={`proj-container w-full h-full bg-black overflow-hidden ${className}`}>
        <iframe
          key={`iframe-${state.revision}`}
          src={slide.mediaSrc}
          title={slide.title ?? "Google Slides"}
          className="w-full h-full border-0 bg-black"
          allowFullScreen
        />
      </div>
    );
  }

  if (slide.mediaKind === "countdown") {
    const remaining = formatRemaining(state.countdownTarget, nowMs);
    return (
      <div
        className={`proj-container w-full h-full flex flex-col items-center justify-center text-center select-none overflow-hidden ${className}`}
        style={backgroundStyle(slide, theme)}
      >
        <div
          key={`cd-${state.revision}`}
          className={`${fadeClass} px-[7cqw] flex flex-col items-center gap-[3cqh]`}
        >
          {slide.title && (
            <div
              className="font-semibold tracking-wide"
              style={{ color: theme.accentColor, fontSize: "clamp(10px, 4.2cqw, 56px)" }}
            >
              {slide.title}
            </div>
          )}
          <div
            className="font-bold tracking-wider tabular-nums leading-none"
            style={{ fontSize: "clamp(20px, 14cqw, 168px)" }}
          >
            {remaining}
          </div>
          {slide.subtitle && (
            <div
              className="font-medium opacity-80"
              style={{ fontSize: "clamp(8px, 2.4cqw, 32px)" }}
            >
              {slide.subtitle}
            </div>
          )}
        </div>
      </div>
    );
  }

  const alignClass = slide.align === "left" ? "items-start text-left" : "items-center text-center";
  const bodySize = slide.body ? computeBodyCqw(slide.body, theme.autoFit, scale) : 3.6 * scale;
  const titleSize = slide.title ? computeTitleCqw(slide.title, theme.autoFit, scale) : 5.5 * scale;

  return (
    <div
      className={`proj-container w-full h-full flex flex-col justify-between select-none overflow-hidden relative ${className}`}
      style={backgroundStyle(slide, theme)}
    >
      <div
        key={`live-${state.revision}`}
        className={`${fadeClass} w-full h-full flex flex-col justify-between px-[6.5cqw] py-[5.5cqh] ${alignClass}`}
      >
        <div className="min-h-[4cqh] flex items-center">
          {slide.badge && (
            <span
              className="uppercase font-semibold tracking-[0.18em] px-[1.6cqw] py-[0.5cqh] rounded-full border"
              style={{
                fontSize: "clamp(6px, 1.55cqw, 20px)",
                color: theme.accentColor,
                borderColor: `${theme.accentColor}55`,
                backgroundColor: `${theme.accentColor}1a`,
              }}
            >
              {slide.badge}
            </span>
          )}
        </div>

        <div className={`flex-1 w-full flex flex-col justify-center gap-[2.2cqh] ${alignClass}`}>
          {slide.title && (
            <h1
              className="font-bold tracking-tight whitespace-pre-line"
              style={{ fontSize: `clamp(10px, ${titleSize.toFixed(2)}cqw, 108px)`, lineHeight: 1.15 }}
            >
              {slide.title}
            </h1>
          )}
          {slide.subtitle && (
            <p
              className="font-medium whitespace-pre-line"
              style={{
                color: theme.accentColor,
                fontSize: `clamp(8px, ${(2.9 * scale).toFixed(2)}cqw, 48px)`,
                lineHeight: 1.25,
              }}
            >
              {slide.subtitle}
            </p>
          )}
          {slide.body && (
            <p
              className="font-medium whitespace-pre-line"
              style={{ fontSize: `clamp(8px, ${bodySize.toFixed(2)}cqw, 72px)`, lineHeight: 1.38 }}
            >
              {slide.body}
            </p>
          )}
          {slide.secondaryBody && (
            <p
              className="whitespace-pre-line pt-[1cqh] opacity-80 border-t"
              style={{
                borderColor: `${theme.textColor}28`,
                fontSize: `clamp(7px, ${Math.max(1.8, bodySize * 0.72).toFixed(2)}cqw, 44px)`,
                lineHeight: 1.35,
              }}
            >
              {slide.secondaryBody}
            </p>
          )}
        </div>

        <div className="min-h-[4cqh] flex items-center">
          {slide.footer && (
            <span
              className="font-medium tracking-wide opacity-75"
              style={{ fontSize: "clamp(6px, 1.75cqw, 24px)" }}
            >
              {slide.footer}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
