/**
 * Speaky AI (was Ask 3Speak): the chat bot button (bottom right) and its window. The window is a
 * docked panel on the desktop (or, with the expand button, a full-height dock
 * over the right third of the window, remembered on this device) and a bottom
 * sheet on phones; the chat itself
 * (deep-chat, ~100 kB) only loads when someone opens it. Only for a signed-in
 * Hive account (owner 2026-12-07): signed out or in warm-up (no Hive name yet)
 * there is no button at all. Shown only while the checker says the bot is on,
 * and the button only on the home page (owner 2026-12-06).
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAppStore } from "../../lib/store";
import { CHAT_TTL_HOURS, OPEN_ASK_BOT_EVENT, useAskBotStatus } from "../../lib/askBot";
import { useSimpleLayout } from "../../lib/simpleLayout";
import ModalHeader from "../ModalHeader/ModalHeader";
import { FaCommentNodes } from "react-icons/fa6";
import { Icon } from "../v2/Icon";
import "./AskBot.scss";

const AskBotChat = lazy(() => import("./AskBotChat"));

// A layout choice like the theme: kept on this device.
const DOCK_KEY = "3speak_askbot_docked";
const readDocked = () => { try { return localStorage.getItem(DOCK_KEY) === "1"; } catch { return false; } };
const saveDocked = (on) => { try { if (on) localStorage.setItem(DOCK_KEY, "1"); else localStorage.removeItem(DOCK_KEY); } catch { /* private mode */ } };

// Phones: the sheet lives on the part of the screen you can see. When the
// keyboard opens, the browser either shrinks that part or slides the page up;
// both moved the whole sheet before, its header off the top and a strip of page
// under it. Following the visual viewport (--ask-top / --ask-vh), the sheet
// fills the space above the keys instead, header to input. Not while zoomed.
function useVisibleBox(ref, active) {
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const el = ref.current;
    if (!active || !vv || !el) return undefined;
    // The tallest visible area seen at this width: where the browser shrinks
    // the whole page for the keyboard, innerHeight shrinks with it.
    let tall = { w: 0, h: 0 };
    const fit = () => {
      if (vv.width !== tall.w) tall = { w: vv.width, h: 0 };
      tall.h = Math.max(tall.h, vv.height, window.innerHeight);
      if (vv.scale > 1.01) { el.style.removeProperty("--ask-top"); el.style.removeProperty("--ask-vh"); delete el.dataset.keys; return; }
      el.style.setProperty("--ask-top", `${Math.round(vv.offsetTop)}px`);
      el.style.setProperty("--ask-vh", `${Math.round(vv.height)}px`);
      // Keyboard up (more than an address bar's worth hidden): the input goes
      // straight onto the keys (no safe-area gap, no AI note under it).
      if (tall.h - vv.height > 80) el.dataset.keys = "1"; else delete el.dataset.keys;
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, [ref, active]);
}

export default function AskBot() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const user = useAppStore((s) => s.user);
  const miniPlayerOn = useAppStore((s) => Boolean(s.miniPlayer));
  const { data: status } = useAskBotStatus();
  const [open, setOpen] = useState(false);
  const simple = useSimpleLayout();
  const [docked, setDocked] = useState(readDocked);
  const toggleDocked = () => setDocked((on) => { saveDocked(!on); return !on; });
  const scrimRef = useRef(null);
  useVisibleBox(scrimRef, open && Boolean(status?.enabled) && Boolean(user));

  useEffect(() => {
    const openIt = () => setOpen(true);
    window.addEventListener(OPEN_ASK_BOT_EVENT, openIt);
    return () => window.removeEventListener(OPEN_ASK_BOT_EVENT, openIt);
  }, []);

  // Signing out closes it, so signing in again never finds it already open.
  useEffect(() => { if (!user) setOpen(false); }, [user]);

  if (!status?.enabled || !user) return null;

  if (!open) {
    // The button: home page only, and not while the mini player has the corner.
    // The simple layout has it in its menu instead.
    if (simple || pathname !== "/" || miniPlayerOn) return null;
    return (
      <button type="button" className="ask-bot-fab" onClick={() => setOpen(true)} aria-label={t("askBot.open")} title={t("askBot.open")}>
        <FaCommentNodes size={22} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div ref={scrimRef} className={`ask-bot-scrim${docked ? " is-docked" : ""}`} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="ask-bot-sheet" role="dialog" aria-modal="false" aria-labelledby="ask-bot-title">
        <ModalHeader title={t("askBot.title")} titleId="ask-bot-title" onClose={() => setOpen(false)}>
          <button type="button" className="app-modal-header-close ask-bot-dock-toggle" onClick={toggleDocked}
            aria-pressed={docked} aria-label={t(docked ? "askBot.undock" : "askBot.dock")} title={t(docked ? "askBot.undock" : "askBot.dock")}>
            <Icon name={docked ? "close_fullscreen" : "open_in_full"} size={18} />
          </button>
        </ModalHeader>
        <Suspense fallback={<div className="ask-bot-loading" aria-busy="true" />}>
          <AskBotChat user={user} maxChars={status.maxChars} dailyLimit={status.dailyLimit} onClose={() => setOpen(false)} />
        </Suspense>
        <p className="ask-bot-note">{t("askBot.note")} {t("askBot.expiry", { count: CHAT_TTL_HOURS })}</p>
      </div>
    </div>
  );
}
