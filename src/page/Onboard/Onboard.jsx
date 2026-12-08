import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { openButrauthPopup } from "../../utils/butrauthPopup";
import "./Onboard.scss";

/**
 * /onboard?t=<token> — where the ingest service sends someone whose upload is
 * held until they have a Hive account (a Nostr app's first upload, or a forum
 * member's through a partner site).
 *
 * The page explains what happens, asks for consent (Hive posts are public and
 * stay), then runs the normal Butter Auth popup with the token attached. The
 * server links the identity during the code exchange and reports the result
 * back here (via the popup's storage message, or sessionStorage after a
 * full-page redirect).
 */
function errorKey(code) {
  switch (code) {
    case "nostr_key_mismatch": return "errors.keyMismatch";
    case "no_hive_account": return "errors.noAccount";
    case "identity_already_linked": return "errors.identityLinked";
    case "bad_token":
    case "token_used":
    case "onboard_invalid": return "errors.linkInvalid";
    case "onboard_unavailable":
    case "not_configured":
    case "unreachable": return "errors.unavailable";
    default: return "errors.generic";
  }
}

export default function Onboard() {
  // One translation namespace in this app; texts live under "onboard.*".
  const { t, i18n } = useTranslation(undefined, { keyPrefix: "onboard" });
  const [params] = useSearchParams();
  const token = params.get("t") || "";
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // Result left behind by a full-page (popup-blocked) login.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("onboard_result");
      if (raw) {
        sessionStorage.removeItem("onboard_result");
        setResult(JSON.parse(raw));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!token) { setError(t("errors.linkInvalid")); return undefined; }
    fetch(`/api/onboard/info?t=${encodeURIComponent(token)}`, { credentials: "include" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) setError(t(errorKey(j.code)));
        else setInfo(j);
      })
      .catch(() => { if (!cancelled) setError(t("errors.unavailable")); });
    return () => { cancelled = true; };
  }, [token, t]);

  // The popup reports back through a storage event (see ManteAuthCallback).
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== "butrauth_login_result" || !e.newValue) return;
      try {
        const payload = JSON.parse(e.newValue);
        setBusy(false);
        if (payload?.onboarding) setResult(payload.onboarding);
        else if (payload?.error) setError(t("errors.generic"));
      } catch { /* ignore */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [t]);

  async function start() {
    setError("");
    setBusy(true);
    try {
      await openButrauthPopup({
        signup: !!info?.can_create_account,
        onboard: token,
        nostr: !!info?.requires_nostr_pubkey,
      });
    } catch {
      setBusy(false);
      setError(t("errors.generic"));
    }
  }

  const source = info?.partner?.name || "Nostr";
  const heldUntil = info?.upload?.held_until
    ? new Date(info.upload.held_until).toLocaleString(i18n.resolvedLanguage || undefined, { dateStyle: "medium", timeStyle: "short" })
    : null;

  let body;
  if (result) {
    body = result.ok
      ? <p className="onboard__done" role="status">{t(info?.upload || result.released ? "done" : "doneNoUpload", { account: result.hive_account })}</p>
      : <p className="onboard__error" role="alert">{t(errorKey(result.code))}</p>;
  } else if (error) {
    body = <p className="onboard__error" role="alert">{error}</p>;
  } else if (!info) {
    body = <p className="onboard__muted">{t("loading")}</p>;
  } else if (info.already_linked) {
    body = <p className="onboard__done" role="status">{t("alreadyLinked")}</p>;
  } else {
    body = (
      <>
        <p>{info.partner ? t("introPartner", { partner: info.partner.name }) : t("introNostr")}</p>
        {info.upload?.title && <p className="onboard__upload">{t("upload", { title: info.upload.title })}</p>}
        {heldUntil && <p className="onboard__muted">{t("heldUntil", { date: heldUntil })}</p>}
        {info.requires_nostr_pubkey && <p className="onboard__muted">{t("nostrHint")}</p>}
        {!info.can_create_account && <p className="onboard__muted">{t("linkOnly")}</p>}
        <label className="onboard__consent">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>{t("consent", { source })}</span>
        </label>
        <button type="button" className="onboard__button" disabled={!agreed || busy} onClick={start}>
          {busy ? t("working") : t("continue")}
        </button>
      </>
    );
  }

  return (
    <main className="onboard">
      <div className="onboard__card">
        <h1>{t("title")}</h1>
        {body}
      </div>
    </main>
  );
}
