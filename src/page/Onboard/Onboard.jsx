import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { redirectToButrauth } from "../../utils/butrauthPopup";
import "./Onboard.scss";

// 3Speak's Blossom (Nostr media) server. People add it in their Nostr app;
// opening it in a browser lands here.
const SERVER = "https://blossom.3speak.tv";

/**
 * /onboard — connects a Nostr key (or a partner forum account) to a 3Speak / Hive
 * account, so the videos uploaded from there are published on 3Speak.
 *
 *   /onboard          "Connect your Nostr key": where blossom.3speak.tv sends a
 *                     browser, and where its refusals send unlinked keys. The
 *                     Nostr sign-in itself proves the key.
 *   /onboard?t=<tok>  a held upload's link from the ingest service (Nostr or a
 *                     partner forum), naming the identity to link.
 *
 * One button runs Butter Auth as a full-page redirect (no popup to be blocked or
 * lost on a phone). The text under the button is the consent: Hive posts are
 * public and stay. The server links the identity during the code exchange, and
 * ManteAuthCallback brings the visitor back here with the result in
 * sessionStorage.
 */
function errorKey(code) {
  switch (code) {
    case "nostr_key_mismatch": return "errors.keyMismatch";
    case "not_nostr": return "errors.notNostr";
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

function CopyServer({ t }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(SERVER);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard refused: the address is on screen to copy by hand */ }
  }
  return (
    <div className="onboard__server">
      <code>{SERVER}</code>
      <button type="button" className="onboard__copy" onClick={copy}>{copied ? t("connect.copied") : t("connect.copy")}</button>
    </div>
  );
}

export default function Onboard() {
  // One translation namespace in this app; texts live under "onboard.*".
  const { t, i18n } = useTranslation(undefined, { keyPrefix: "onboard" });
  const [params] = useSearchParams();
  const token = params.get("t") || "";
  const connect = !token;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // The result ManteAuthCallback left behind after the sign-in.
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
    if (connect) return undefined;
    let cancelled = false;
    fetch(`/api/onboard/info?t=${encodeURIComponent(token)}`, { credentials: "include" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) setError(t(errorKey(j.code)));
        else setInfo(j);
      })
      .catch(() => { if (!cancelled) setError(t("errors.unavailable")); });
    return () => { cancelled = true; };
  }, [connect, token, t]);

  async function start() {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      // Back to the same address: a token link can be retried after an error.
      const returnTo = connect ? "/onboard" : `/onboard?t=${encodeURIComponent(token)}`;
      await redirectToButrauth(connect
        ? { returnTo, signup: true, connect: "nostr" }
        : { returnTo, signup: !!info?.can_create_account, onboard: token, nostr: !!info?.requires_nostr_pubkey });
    } catch {
      setBusy(false);
      setError(t("errors.generic"));
    }
  }

  const nostr = connect || !!info?.requires_nostr_pubkey;
  const source = info?.partner?.name || "Nostr";
  const heldUntil = info?.upload?.held_until
    ? new Date(info.upload.held_until * 1000).toLocaleDateString(i18n.resolvedLanguage || undefined, { dateStyle: "medium" })
    : null;

  const button = (label) => (
    <>
      <button type="button" className="onboard__button" disabled={busy} onClick={start}>
        {busy ? t("connect.opening") : label}
      </button>
      <p className="onboard__note">{t("consent", { source })}</p>
    </>
  );

  let title = connect ? t("connect.title") : t("title");
  let body;
  if (result?.ok) {
    title = t("connect.doneTitle");
    body = (
      <>
        <p className="onboard__done" role="status">
          {connect
            ? t("connect.done", { account: result.hive_account })
            : t(info?.upload || result.released ? "done" : "doneNoUpload", { account: result.hive_account })}
        </p>
        {connect && result.released > 0 && <p className="onboard__done">{t("connect.released")}</p>}
        {nostr && (
          <>
            <p>{t("connect.step3")}</p>
            <CopyServer t={t} />
          </>
        )}
        <Link className="onboard__button onboard__button--link" to="/profile">{t("connect.openChannel")}</Link>
      </>
    );
  } else if (result) {
    body = (
      <>
        <p className="onboard__error" role="alert">{t(errorKey(result.code))}</p>
        {button(t("connect.tryAgain"))}
      </>
    );
  } else if (connect) {
    body = (
      <>
        <p>{t("connect.intro")}</p>
        <ol className="onboard__steps">
          <li>{t("connect.step1")}</li>
          <li>{t("connect.step2")}</li>
          <li>{t("connect.step3")}</li>
        </ol>
        <CopyServer t={t} />
        {error && <p className="onboard__error" role="alert">{error}</p>}
        {button(t("connect.button"))}
        <p className="onboard__muted">{t("connect.signerHint")}</p>
      </>
    );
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
        {button(nostr ? t("connect.button") : t("continue"))}
        {nostr && <p className="onboard__muted">{t("connect.signerHint")}</p>}
      </>
    );
  }

  return (
    <main className="onboard">
      <div className="onboard__card">
        <h1>{title}</h1>
        {body}
      </div>
    </main>
  );
}
