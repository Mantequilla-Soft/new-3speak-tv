/**
 * The Ask 3Speak conversation, on deep-chat (deep-chat-react): message list,
 * streaming, markdown and the input come from the library; the requests go
 * through makeAskBotHandler (lib/askBot.js). The conversation is kept per account
 * while the tab is open, so closing and reopening the window does not lose it.
 * Links to 3speak.tv open inside the app instead of a new tab.
 */
import { memo, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DeepChat } from "deep-chat-react";
import { makeAskBotHandler } from "../../lib/askBot";

const conversations = new Map(); // user -> [{ role, text }]

const OWN_HOSTS = /^(www\.)?3speak\.tv$/;

// deep-chat draws in a shadow root; CSS variables still reach it, so the
// theme colours follow light and dark mode.
const AUX_STYLE = `
  a { color: var(--accent-primary); text-decoration: underline; text-underline-offset: 2px; }
  p { margin: 0 0 6px; } p:last-child { margin-bottom: 0; }
  ul, ol { margin: 4px 0; padding-left: 18px; }
  #messages { scrollbar-width: thin; }
`;

// deep-chat rebuilds itself (and drops the shown messages) whenever a prop
// changes identity, so every prop below is a module constant or memoised, and
// the chat sits in a memo() box that the "questions left" line never re-renders.
const STYLE = { width: "100%", height: "100%", border: "none", backgroundColor: "transparent", fontFamily: "inherit" };
const BODY_LIMITS = { maxMessages: 7 };
const REMARKABLE = { html: false, linkTarget: "_blank", typographer: false };
const ERROR_MESSAGES = { displayServiceErrorMessages: true };
const BUBBLE = { borderRadius: "14px", padding: "8px 12px", fontSize: "14px", lineHeight: "1.45", maxWidth: "85%" };
const MESSAGE_STYLES = {
  default: {
    shared: { bubble: BUBBLE },
    user: { bubble: { backgroundColor: "var(--accent-primary)", color: "var(--on-accent, #fff)" } },
    ai: { bubble: { backgroundColor: "var(--surface-2, var(--bg-secondary))", color: "var(--text-primary)" } },
  },
  error: { bubble: { ...BUBBLE, backgroundColor: "transparent", color: "var(--accent-primary)", border: "1px solid var(--accent-primary)" } },
};

// Send: a brand-cyan round button (owner 2026-12-06) with the paper plane in the
// page ground colour, as on the site's other cyan fills. Waiting / stop keep
// the cyan; nothing typed yet shows it faded.
const SEND_ICON = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path style="fill: var(--bg)" d="M3.4 20.4l17.45-7.48a1 1 0 0 0 0-1.84L3.4 3.6a.99.99 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z"/></svg>';
// deep-chat lays a state's styles over the previous state's, so every state
// sets opacity and cursor itself (else the faded "nothing typed" look stays).
const SEND_BOX = { backgroundColor: "var(--cyan)", borderRadius: "50%", width: "30px", height: "30px", padding: "0", display: "flex", alignItems: "center", justifyContent: "center", opacity: "1", cursor: "pointer" };
const SEND_SVG = { content: SEND_ICON, styles: { default: { filter: "none", width: "16px", height: "16px" } } };
const SUBMIT_BUTTON = {
  submit: { container: { default: SEND_BOX, hover: { ...SEND_BOX, filter: "brightness(1.08)" }, click: { ...SEND_BOX, filter: "brightness(.92)" } }, svg: SEND_SVG },
  disabled: { container: { default: { ...SEND_BOX, opacity: "0.45", cursor: "default" } }, svg: SEND_SVG },
  loading: { container: { default: SEND_BOX } },
  stop: { container: { default: SEND_BOX }, svg: { styles: { default: { filter: "brightness(0)" } } } },
};

const ChatBox = memo(function ChatBox(props) {
  return <DeepChat {...props} />;
});

export default function AskBotChat({ user, maxChars = 300, dailyLimit = 10 }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [left, setLeft] = useState(null);

  const chat = useMemo(() => ({
    style: STYLE,
    connect: { handler: makeAskBotHandler({ user, t, maxChars, dailyLimit, onLeft: setLeft }), stream: true },
    requestBodyLimits: BODY_LIMITS,
    // Read once per mount: deep-chat takes `history` as its starting list.
    history: [...(conversations.get(user) || [])],
    onMessage: ({ message, isHistory }) => {
      if (isHistory || !message?.text) return;
      const list = conversations.get(user) || [];
      list.push({ role: message.role === "user" ? "user" : "ai", text: message.text });
      conversations.set(user, list.slice(-30));
    },
    introMessage: { text: t("askBot.intro") },
    remarkable: REMARKABLE,
    textInput: {
      characterLimit: maxChars,
      placeholder: { text: t("askBot.placeholder"), style: { color: "var(--text-secondary)" } },
      styles: {
        container: { backgroundColor: "var(--surface-2, var(--bg-secondary))", border: "1px solid var(--border-color)", borderRadius: "12px", boxShadow: "none", width: "calc(100% - 60px)" },
        text: { color: "var(--text-primary)", fontSize: "14px", padding: "10px 12px" },
      },
    },
    messageStyles: MESSAGE_STYLES,
    submitButtonStyles: SUBMIT_BUTTON,
    errorMessages: ERROR_MESSAGES,
    auxiliaryStyle: AUX_STYLE,
  }), [user, t, maxChars, dailyLimit]);

  const onClick = (e) => {
    const a = e.nativeEvent.composedPath?.().find((el) => el.tagName === "A" && el.href);
    if (!a) return;
    let url;
    try { url = new URL(a.href, window.location.href); } catch { return; }
    if (!OWN_HOSTS.test(url.hostname) && url.origin !== window.location.origin) return;
    e.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  };

  return (
    <div className="ask-bot-chat" onClick={onClick}>
      <ChatBox {...chat} />
      {left !== null && <p className="ask-bot-left">{t("askBot.left", { count: left })}</p>}
    </div>
  );
}
