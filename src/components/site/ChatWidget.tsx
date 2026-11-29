import { useCallback, useEffect, useState } from "react";

/**
 * "Taha AI Assistant" — floating AI-agent launcher + chat window powered by the official
 * @n8n/chat package. It talks to a public n8n Chat Trigger webhook, so no API keys live in
 * the frontend. The package loads on the client only, after the page is idle.
 */
const N8N_CHAT_URL =
  "https://smith86.app.n8n.cloud/webhook/2c8bf8f3-5e4e-4c22-b596-55afd074c83d/chat";

const WELCOME =
  "Hey! 👋 I'm Taha's AI Assistant. Ask me about AI automation, my projects or services.";

export function ChatWidget() {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    let app: { unmount: () => void } | undefined;
    let observer: MutationObserver | undefined;
    let cancelled = false;

    const init = async () => {
      try {
        const [{ createChat }] = await Promise.all([
          import("@n8n/chat"),
          import("@n8n/chat/style.css"),
          import("./chatbot.css"),
        ]);
        if (cancelled) return;
        app = createChat({
          webhookUrl: N8N_CHAT_URL,
          target: "#taha-ai-chat",
          mode: "window",
          showWelcomeScreen: false,
          loadPreviousSession: false,
          chatInputKey: "chatInput",
          chatSessionKey: "sessionId",
          initialMessages: [WELCOME],
          i18n: {
            en: {
              title: "Taha AI Assistant",
              subtitle: "Online · AI automation, projects & services",
              footer: "",
              getStarted: "New conversation",
              inputPlaceholder: "Type your message…",
              closeButtonTooltip: "Close chat",
            },
          },
        });

        // Keep our launcher in sync with the n8n window (open/closed).
        const root = document.getElementById("taha-ai-chat");
        if (root) {
          const sync = () => {
            const chatWindow = root.querySelector(".chat-window");
            setOpen(Boolean(chatWindow && window.getComputedStyle(chatWindow).display !== "none"));
          };
          observer = new MutationObserver(sync);
          observer.observe(root, { attributes: true, childList: true, subtree: true });
          sync();
        }
        setReady(true);
      } catch (err) {
        console.error("Chat widget failed to load", err);
      }
    };

    const handle = window.setTimeout(init, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
      observer?.disconnect();
      app?.unmount();
    };
  }, []);

  // Friendly nudge a few seconds after the launcher appears.
  useEffect(() => {
    if (!ready) return;
    const show = window.setTimeout(() => setHint(true), 4000);
    const hide = window.setTimeout(() => setHint(false), 13000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [ready]);

  const toggle = useCallback(() => {
    setHint(false);
    document.querySelector<HTMLButtonElement>("#taha-ai-chat .chat-window-toggle")?.click();
  }, []);

  return (
    <>
      <div id="taha-ai-chat" />

      {ready && (
        <div className="taha-agent" data-open={open ? "true" : "false"}>
          {hint && !open && (
            <button type="button" className="taha-agent-hint" onClick={toggle}>
              <span className="taha-agent-hint-dot" />
              Ask my AI assistant ✨
            </button>
          )}

          <button
            type="button"
            onClick={toggle}
            aria-label={open ? "Close AI assistant" : "Open Taha AI Assistant"}
            aria-expanded={open}
            className="taha-agent-btn"
          >
            <span className="taha-agent-ring" aria-hidden />
            <span className="taha-agent-ring taha-agent-ring-2" aria-hidden />

            {/* Agent face */}
            <svg viewBox="0 0 64 64" className="taha-agent-face" aria-hidden>
              <defs>
                <linearGradient id="taha-g" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#22D3EE" />
                  <stop offset="1" stopColor="#8B5CF6" />
                </linearGradient>
              </defs>
              {/* antenna */}
              <line x1="32" y1="8" x2="32" y2="15" stroke="url(#taha-g)" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="32" cy="6.5" r="3.2" fill="#22D3EE" className="taha-agent-antenna" />
              {/* ears */}
              <rect x="4" y="30" width="6" height="12" rx="3" fill="url(#taha-g)" />
              <rect x="54" y="30" width="6" height="12" rx="3" fill="url(#taha-g)" />
              {/* head */}
              <rect x="9" y="15" width="46" height="38" rx="14" fill="#05050A" stroke="url(#taha-g)" strokeWidth="2.5" />
              {/* visor */}
              <rect x="15" y="25" width="34" height="16" rx="8" fill="#0E0E1C" />
              {/* eyes */}
              <g className="taha-agent-eyes">
                <ellipse cx="25" cy="33" rx="3.6" ry="4.2" fill="#22D3EE" />
                <ellipse cx="39" cy="33" rx="3.6" ry="4.2" fill="#22D3EE" />
              </g>
              {/* smile */}
              <path d="M27 47 Q32 50.5 37 47" stroke="url(#taha-g)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            </svg>

            {/* Close icon (shown while open) */}
            <svg viewBox="0 0 24 24" className="taha-agent-x" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
            </svg>

            <span className="taha-agent-online" aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
