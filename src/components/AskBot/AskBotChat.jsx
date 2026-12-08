/**
 * The Speaky AI conversation, on deep-chat (deep-chat-react): message list,
 * streaming, markdown and the input come from the library; the requests go
 * through makeAskBotHandler (lib/askBot.js). The conversation is kept on the
 * device per account (loadChat / saveChatMessage) and cleared CHAT_TTL_HOURS
 * after its last message.
 * Links to 3speak.tv open inside the app instead of a new tab; the Discord and
 * Telegram help links show as buttons, and so does "Ask the team" after them,
 * which (once confirmed) hands the whole chat to the team's SnapieChat group
 * (lib/askBotTeam.js) and opens it.
 */
import { memo, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DeepChat } from "deep-chat-react";
import { TEAM_HREF, loadChat, makeAskBotHandler, saveChatMessage } from "../../lib/askBot";
import { TEAM, handToTeam } from "../../lib/askBotTeam";
import { useChat } from "../../context/ChatContext";
import { useOpenChat } from "../../hooks/useOpenChat";

const OWN_HOSTS = /^(www\.)?3speak\.tv$/;

// deep-chat draws in a shadow root; CSS variables still reach it, so the
// theme colours follow light and dark mode.
const AUX_STYLE = `
  a { color: var(--accent-primary); text-decoration: underline; text-underline-offset: 2px; }
  /* The help links (Discord, Telegram, Ask the team) as buttons: a flat cyan pill, as the send button. */
  a[href*="discord.com/invite"], a[href*="discord.gg/"], a[href*="t.me/"], a[href="#speaky-team"] {
    display: inline-flex; align-items: center; margin: 6px 6px 0 0; padding: 6px 14px;
    border-radius: 999px; background: var(--cyan); color: var(--bg);
    font-weight: 700; text-decoration: none; white-space: nowrap;
  }
  a[href*="discord.com/invite"]:hover, a[href*="discord.gg/"]:hover, a[href*="t.me/"]:hover, a[href="#speaky-team"]:hover { filter: brightness(1.08); }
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

export default function AskBotChat({ user, maxChars = 300, dailyLimit = 10, onClose }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [left, setLeft] = useState(null);
  const { client, ready, createPrivateRoom, openConversation } = useChat();
  const openChat = useOpenChat();
  // "Ask the team": null, then confirm → sending → (done: the chat opens) or failed.
  const [team, setTeam] = useState(null);

  const sendToTeam = async () => {
    setTeam("sending");
    try {
      if (!client || !ready) throw new Error("chat not connected");
      const group = await handToTeam({
        client, createPrivateRoom, user, messages: loadChat(user),
        texts: { header: t("askBot.teamHeader"), me: t("askBot.teamMe"), bot: t("askBot.title"), description: t("askBot.teamDescription") },
      });
      openConversation(group);
      setTeam(null);
      onClose?.();
      openChat();
    } catch {
      setTeam("failed");
    }
  };

  const chat = useMemo(() => ({
    style: STYLE,
    connect: {
      handler: makeAskBotHandler({
        user, t, maxChars, dailyLimit, onLeft: setLeft,
        onAnswer: (text) => saveChatMessage(user, { role: "ai", text }),
      }),
      stream: true,
    },
    requestBodyLimits: BODY_LIMITS,
    // Read once per mount: deep-chat takes `history` as its starting list.
    history: loadChat(user),
    // The questions; the answers are kept by the handler (onAnswer above).
    onMessage: ({ message, isHistory }) => {
      if (isHistory || message?.role !== "user" || !message.text) return;
      saveChatMessage(user, { role: "user", text: message.text });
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
    if (a.getAttribute("href") === TEAM_HREF) {
      e.preventDefault();
      setTeam("confirm");
      return;
    }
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
      {team && (
        <div className="ask-bot-team" role="alertdialog" aria-live="polite">
          <p>{team === "failed" ? t("askBot.teamFailed") : t("askBot.teamConfirm", { names: TEAM.map((n) => `@${n}`).join(", ") })}</p>
          <div className="ask-bot-team-actions">
            <button type="button" className="ask-bot-team-cancel" onClick={() => setTeam(null)} disabled={team === "sending"}>{t("askBot.teamCancel")}</button>
            <button type="button" className="ask-bot-team-send" onClick={sendToTeam} disabled={team === "sending"}>{t(team === "sending" ? "askBot.teamSending" : "askBot.teamSend")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
