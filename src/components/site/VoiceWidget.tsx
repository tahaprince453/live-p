import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, X } from "lucide-react";
import "./voice.css";

/**
 * "Voice AI Assistant" — standalone Vapi voice assistant.
 * Completely independent from WhatsApp (FloatingUI) and from the n8n text chat (ChatWidget):
 * separate component, separate styles (voice.css, all classes prefixed .taha-voice), separate state.
 *
 * The Vapi *public* key is designed to be used in the browser. In the Vapi dashboard, restrict
 * it to your website's domain so nobody else can use it. Never put a private key here.
 */
const VAPI_PUBLIC_KEY = "49bd03d4-fa38-426f-998e-b16aa67682a0";
const VAPI_ASSISTANT_ID = "33ca142d-cc2e-4afe-a4c2-86bba8f362bf";

type Phase = "idle" | "requesting" | "connecting" | "active" | "ending" | "ended" | "error";

/* eslint-disable @typescript-eslint/no-explicit-any */
type VapiLike = {
  start: (assistantId: string) => Promise<unknown>;
  stop: () => void;
  setMuted: (muted: boolean) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
  removeAllListeners?: () => void;
};

const loadVapi = async (): Promise<VapiLike> => {
  const mod: any = await import("@vapi-ai/web");
  const Vapi = mod.default?.default ?? mod.default ?? mod;
  return new Vapi(VAPI_PUBLIC_KEY) as VapiLike;
};

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const BARS = 29;
const CLOSE_MS = 240;

export function VoiceWidget() {
  const [mounted, setMounted] = useState(false); // panel is in the DOM
  const [visible, setVisible] = useState(false); // drives open/close animation
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [caption, setCaption] = useState("");

  const vapiRef = useRef<VapiLike | null>(null);
  const sessionRef = useRef(0); // invalidates callbacks from a call that was cancelled
  const stopTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const levelRef = useRef(0);
  const lastLevelAt = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);

  // Live values for the waveform animation loop (no re-render per frame).
  const live = useRef({ phase: "idle" as Phase, speaking: false, muted: false });
  live.current = { phase, speaking, muted };

  /* ---------- Waveform animation ---------- */
  useEffect(() => {
    if (!mounted) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let smooth = 0;
    const tick = (t: number) => {
      const { phase: ph, speaking: sp, muted: mu } = live.current;
      const time = t / 1000;
      smooth += (levelRef.current - smooth) * 0.25;
      for (let i = 0; i < BARS; i++) {
        const el = barsRef.current[i];
        if (!el) continue;
        const x = i / (BARS - 1);
        const env = Math.sin(Math.PI * x) ** 1.4; // taller in the middle
        let h = 0.07;
        if (ph === "connecting" || ph === "requesting") {
          const pulse = (Math.sin(time * 4 - i * 0.45) + 1) / 2;
          h = 0.1 + env * 0.45 * pulse;
        } else if (ph === "active") {
          if (sp) {
            const wob = 0.55 + 0.45 * Math.sin(time * 9 + i * 0.9) * Math.sin(time * 5.3 + i * 0.37);
            h = 0.12 + env * (0.2 + smooth * 0.95) * Math.abs(wob);
          } else {
            h = 0.08 + env * (mu ? 0.04 : 0.16 + 0.1 * Math.sin(time * 2.2 + i * 0.5));
          }
        } else if (ph === "idle") {
          h = 0.08 + env * 0.1 * (0.5 + 0.5 * Math.sin(time * 1.4 + i * 0.4));
        }
        if (reduce) h = Math.min(h, 0.35);
        el.style.transform = `scaleY(${Math.max(0.06, Math.min(1, h)).toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mounted]);

  /* ---------- Call timer ---------- */
  useEffect(() => {
    if (phase !== "active") return;
    setSeconds(0);
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  /* ---------- Cleanup on unmount: hang up ---------- */
  useEffect(() => {
    return () => {
      window.clearTimeout(stopTimer.current);
      window.clearTimeout(closeTimer.current);
      sessionRef.current++;
      try {
        vapiRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
  }, []);

  /* ---------- Call helpers ---------- */
  const releaseVapi = useCallback(() => {
    window.clearTimeout(stopTimer.current);
    try {
      vapiRef.current?.removeAllListeners?.();
    } catch {
      /* ignore */
    }
    vapiRef.current = null;
    levelRef.current = 0;
    setSpeaking(false);
    setMuted(false);
  }, []);

  const startCall = useCallback(async () => {
    const session = ++sessionRef.current;
    const stale = () => session !== sessionRef.current;

    setError(null);
    setCaption("");
    setSeconds(0);

    // 1) Ask for microphone permission (the browser shows its own prompt).
    setPhase("requesting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      if (stale()) return;
      const name = (e as DOMException)?.name;
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access was blocked. Allow the microphone in your browser's site settings, then try again."
          : name === "NotFoundError"
            ? "No microphone was found on this device."
            : "Your browser can't access the microphone here. Make sure the site is opened over HTTPS.",
      );
      setPhase("error");
      return;
    }
    if (stale()) return;

    // 2) Start the Vapi call (same public key + assistant ID as before).
    setPhase("connecting");
    try {
      const vapi = await loadVapi();
      if (stale()) return;
      vapiRef.current = vapi;

      vapi.on("call-start", () => {
        if (!stale()) setPhase("active");
      });
      vapi.on("call-end", () => {
        if (stale()) return;
        releaseVapi();
        setPhase("ended");
      });
      vapi.on("speech-start", () => !stale() && setSpeaking(true));
      vapi.on("speech-end", () => !stale() && setSpeaking(false));
      vapi.on("volume-level", (v: number) => {
        const now = performance.now();
        if (now - lastLevelAt.current > 40) {
          lastLevelAt.current = now;
          levelRef.current = Math.max(0, Math.min(1, v));
        }
      });
      vapi.on("message", (m: any) => {
        if (stale()) return;
        if (m?.type === "transcript" && m.transcriptType === "final" && m.transcript) {
          setCaption(`${m.role === "assistant" ? "AI" : "You"}: ${m.transcript}`);
        }
      });
      vapi.on("error", (e: any) => {
        console.error("Vapi error", e);
        if (stale()) return;
        releaseVapi();
        setError("The call couldn't be completed. Please try again in a moment.");
        setPhase("error");
      });

      await vapi.start(VAPI_ASSISTANT_ID);
      if (stale()) {
        try {
          vapi.stop();
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      console.error("Vapi start failed", e);
      if (stale()) return;
      releaseVapi();
      setError("Couldn't connect the voice assistant. Please check your connection and try again.");
      setPhase("error");
    }
  }, [releaseVapi]);

  const endCall = useCallback(() => {
    setPhase("ending");
    try {
      vapiRef.current?.stop();
    } catch {
      /* ignore */
    }
    // Safety net in case "call-end" never arrives.
    window.clearTimeout(stopTimer.current);
    stopTimer.current = window.setTimeout(() => {
      releaseVapi();
      setPhase("ended");
    }, 2500);
  }, [releaseVapi]);

  const toggleMute = useCallback(() => {
    const next = !muted;
    try {
      vapiRef.current?.setMuted(next);
      setMuted(next);
    } catch {
      /* ignore */
    }
  }, [muted]);

  /* ---------- Panel open / close ---------- */
  const openPanel = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setPhase("idle");
    setError(null);
    setMounted(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
  }, []);

  const closePanel = useCallback(() => {
    // Closing the panel always hangs up, so a call never keeps running out of sight.
    sessionRef.current++;
    window.clearTimeout(stopTimer.current);
    try {
      vapiRef.current?.stop();
    } catch {
      /* ignore */
    }
    releaseVapi();
    setVisible(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setMounted(false);
      setPhase("idle");
      setError(null);
    }, CLOSE_MS);
  }, [releaseVapi]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePanel();
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [mounted, closePanel]);

  /* ---------- Derived UI ---------- */
  const inCall = phase === "active";
  const statusText =
    phase === "requesting" || phase === "connecting"
      ? "Connecting..."
      : phase === "active"
        ? speaking
          ? "Speaking..."
          : "Listening..."
        : phase === "ending"
          ? "Ending..."
          : phase === "ended"
            ? "Call Ended"
            : phase === "error"
              ? "Connection Error"
              : "Ready";
  const tone =
    phase === "active" ? (speaking ? "speaking" : "listening") : phase === "requesting" ? "connecting" : phase;

  return (
    <div className="taha-voice">
      {/* ---------- Floating launcher (hidden while the panel is open) ---------- */}
      {!mounted && (
        <div className="taha-voice-launcher">
          <span className="taha-voice-launcher-label" aria-hidden>
            Voice AI Assistant
          </span>
          <button
            type="button"
            className="taha-voice-fab"
            onClick={openPanel}
            aria-label="Voice AI Assistant"
            aria-haspopup="dialog"
            title="Voice AI Assistant"
          >
            <span className="taha-voice-fab-ring" aria-hidden />
            <span className="taha-voice-fab-ring taha-voice-fab-ring-2" aria-hidden />
            <Mic className="taha-voice-fab-icon" strokeWidth={2.2} />
          </button>
        </div>
      )}

      {/* ---------- Voice panel ---------- */}
      {mounted && (
        <div className="taha-voice-overlay" data-open={visible ? "true" : "false"}>
          <div className="taha-voice-backdrop" onClick={closePanel} aria-hidden />
          <div
            ref={panelRef}
            tabIndex={-1}
            className="taha-voice-panel"
            data-tone={tone}
            role="dialog"
            aria-modal="true"
            aria-labelledby="taha-voice-title"
          >
            <div className="taha-voice-head">
              <span className="taha-voice-badge" aria-hidden>
                <Mic size={16} strokeWidth={2.4} />
              </span>
              <h2 id="taha-voice-title">Taha&apos;s AI Voice Assistant</h2>
              <button type="button" className="taha-voice-close" onClick={closePanel} aria-label="Close voice assistant">
                <X size={18} />
              </button>
            </div>

            <div className="taha-voice-stage">
              <div className="taha-voice-halo" aria-hidden />
              <div className="taha-voice-mic" aria-hidden>
                {muted && inCall ? <MicOff size={26} /> : <Mic size={26} />}
              </div>
              <div className="taha-voice-wave" aria-hidden>
                {Array.from({ length: BARS }, (_, i) => (
                  <span key={i} ref={(el) => void (barsRef.current[i] = el)} />
                ))}
              </div>
            </div>

            <div className="taha-voice-status" role="status" aria-live="polite">
              <span className="taha-voice-dot" aria-hidden />
              <span className="taha-voice-status-text">{statusText}</span>
              {inCall && <span className="taha-voice-timer">{fmt(seconds)}</span>}
            </div>

            <div className="taha-voice-info">
              {phase === "idle" && (
                <p>Talk live with Taha&apos;s AI about automation, projects and services. Your browser will ask for microphone access.</p>
              )}
              {phase === "requesting" && <p>Allow microphone access if your browser asks.</p>}
              {phase === "active" && muted && <p className="taha-voice-muted-note">Your microphone is muted</p>}
              {phase === "active" && !muted && caption && <p className="taha-voice-caption">{caption}</p>}
              {phase === "ended" && <p>Thanks for chatting! You can start another call anytime.</p>}
              {phase === "error" && (
                <p className="taha-voice-error" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="taha-voice-controls">
              {(phase === "idle" || phase === "ended" || phase === "error") && (
                <button type="button" className="taha-voice-start" onClick={startCall}>
                  <Mic size={18} />
                  {phase === "ended" ? "Call Again" : phase === "error" ? "Try Again" : "Start Call"}
                </button>
              )}

              {(phase === "requesting" || phase === "connecting") && (
                <button type="button" className="taha-voice-end" onClick={closePanel}>
                  <PhoneOff size={18} /> Cancel
                </button>
              )}

              {phase === "active" && (
                <>
                  <button
                    type="button"
                    className="taha-voice-mute"
                    data-muted={muted ? "true" : "false"}
                    onClick={toggleMute}
                    aria-pressed={muted}
                    aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                  >
                    {muted ? <MicOff size={20} /> : <Mic size={20} />}
                    <span>{muted ? "Unmute" : "Mute"}</span>
                  </button>
                  <button type="button" className="taha-voice-end" onClick={endCall}>
                    <PhoneOff size={18} /> End Call
                  </button>
                </>
              )}

              {phase === "ending" && (
                <button type="button" className="taha-voice-end" disabled>
                  <PhoneOff size={18} /> Ending...
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
