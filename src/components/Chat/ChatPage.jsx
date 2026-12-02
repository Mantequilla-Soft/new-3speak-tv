import { useState, useRef, useEffect, useMemo, useId } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../v2/Icon'
import { Button, IconButton, Dialog, ConfirmBar } from '../v2/ui'
import {
  useConversations,
  useChatMessages,
  useTyping,
  useUnreadCount,
} from '@snapie/chat-client/react'
import { extractImageUrls } from '@snapie/chat-client'
import { getChatClient } from '../../lib/snapieChat'
import { toastIn } from '../../utils/toast';
import { useSearchParams } from 'react-router-dom'
import ChatComposerTools from './ChatComposerTools'
import EmojiTextInput from './EmojiTextInput'
import ChatLinkCard from './ChatLinkCard'
import ChatImageLightbox from './ChatImageLightbox'
import PremiumBadge from '../PremiumBadge/PremiumBadge'
import { parseChatLink, timeAgo } from './chatLinks'
import { useChat } from '../../context/ChatContext'
import { useServerUnread } from '../../hooks/useServerUnread'
import { useAppStore } from '../../lib/store'
import { EMBED_API_KEY } from '../../utils/config'
import { getAccounts } from '../../hive-api/hiveApi'
import './chat.scss'
import { useTranslation } from 'react-i18next'

// Every toast from this module is headed "Chat"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Chat');

const avatar = (name) => `/img/u/${name}/avatar/small`

// A warm-up peer is `~<id>` to the chat server; peerDisplayName is their handle.
function convTitle(conv) {
  if (!conv) return ''
  if (conv.type === 'dm') return conv.peerDisplayName || conv.peer || conv.name
  return conv.name
}

// Unsent draft text per conversation (so switching chats keeps each draft).
const draftStore = new Map()

// preview-3speak backend base (same as aioha.js uses).
const THREESPEAK_API = import.meta.env.VITE_THREESPEAK_API || '/api'

// Upload an image via the background @threespeak service; returns its URL.
async function uploadChatImage(file) {
  const res = await fetch(`${THREESPEAK_API}/upload-image`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'image/png', 'X-API-Key': EMBED_API_KEY },
    body: file,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.url) throw new Error(data?.error || 'Upload failed')
  return data.url
}

// Image URLs in a message: SDK detection (by extension) PLUS known image hosts
// — the upload service returns images.hive.blog URLs without a file extension.
const IMG_HOST_RE = /https?:\/\/(?:images\.hive\.blog|files\.peakd\.com|[a-z0-9.-]+\.b-cdn\.net)\/[^\s)]+/gi
function findImageUrls(text) {
  const out = new Set(extractImageUrls(text))
  for (const m of String(text || '').match(IMG_HOST_RE) || []) out.add(m.replace(/[.,]+$/, ''))
  return [...out]
}

// Short preview of a quoted message for the composer banner.
function quoteSnippet(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return t.length > 140 ? t.slice(0, 140) + '…' : t
}

// Turn bare URLs in a text run into clickable links (open in a new tab). Image
// and recognized post links are already stripped/rendered before this runs, so
// what remains here are "other" links.
function linkify(str) {
  const parts = str.split(/(https?:\/\/[^\s]+)/g)
  return parts.map((part, i) => {
    if (/^https?:\/\//i.test(part)) {
      const href = part.replace(/[.,;:!?)]+$/, '')
      return (
        <a key={i} className="chat-msg-link" href={href} target="_blank" rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}>
          {part}
        </a>
      )
    }
    return part
  })
}

// Strip leading ">" markers from a line, returning its quote depth + remainder.
function lineDepth(line) {
  let depth = 0
  let rest = line
  while (/^>\s?/.test(rest)) { rest = rest.replace(/^>\s?/, ''); depth++ }
  return { depth, text: rest }
}

// Build nested quote blocks from depth-annotated lines (recurses one level per
// ">" so "> > x" renders as two stacked bars).
function buildNodes(lines, keyBase = 'n') {
  const nodes = []
  let i = 0
  while (i < lines.length) {
    if (lines[i].depth === 0) {
      const buf = []
      while (i < lines.length && lines[i].depth === 0) { buf.push(lines[i].text); i++ }
      const joined = buf.join('\n')
      if (joined.trim().length) nodes.push(<span className="chat-msg-text" key={`${keyBase}${nodes.length}`}>{linkify(joined)}</span>)
    } else {
      const group = []
      while (i < lines.length && lines[i].depth >= 1) { group.push({ depth: lines[i].depth - 1, text: lines[i].text }); i++ }
      const k = `${keyBase}${nodes.length}`
      nodes.push(<blockquote className="chat-quote" key={k}>{buildNodes(group, `${k}-`)}</blockquote>)
    }
  }
  return nodes
}

// Render message text, turning lines that start with ">" into (nested) quotes.
function renderMessageText(text) {
  return buildNodes(text.split('\n').map(lineDepth))
}

// Spinner glyph for buttons and rows that are waiting on the chat server.
const spinner = (size = 18) => <Icon name="progress_activity" size={size} className="v2-spin" />

// Square-rounded picture for a conversation: the peer's avatar for a DM, a
// cyan tile (community colour) with # or a group icon for channels and rooms.
function ConvAvatar({ conv, title, className }) {
  if (conv.type === 'dm') {
    return (
      <img
        className={className}
        src={avatar(title)}
        alt=""
        onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
      />
    )
  }
  return (
    <span className={`${className} is-room`} aria-hidden="true">
      <Icon name={conv.type === 'group' ? 'forum' : 'tag'} size={20} />
    </span>
  )
}

// The confirm bar (07f) for small confirmations, in place of window.confirm:
// the card variant, an accent icon tile and the question as its title.
// Portalled so a transformed or clipped chat panel can't trap the fixed bar.
function ChatConfirm({ text, icon, confirmLabel, onConfirm, onCancel }) {
  const { t } = useTranslation()
  const cancelRef = useRef(onCancel)
  useEffect(() => { cancelRef.current = onCancel }, [onCancel])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') cancelRef.current?.() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return createPortal(
    <ConfirmBar
      icon={icon}
      title={text}
      actions={(
        <>
          <Button variant="secondary" size={44} onClick={onCancel}>{t('common.actions.cancel')}</Button>
          <Button variant="primary" size={44} icon={icon} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      )}
    />,
    document.body
  )
}

/** Shown when the client isn't authenticated to the Snapie chat backend yet. */
function ConnectGate() {
  const { t } = useTranslation()
  const { connect, connecting, error, canConnect } = useChat()
  return (
    <div className="chat-gate">
      <div className="chat-gate-card">
        <span className="chat-gate-icon"><Icon name="forum" size={28} /></span>
        <h3>{t('chat.gate.connectTitle')}</h3>
        <p>{t('chat.gate.connectBody')}</p>
        {error && <p className="chat-gate-error" role="alert">{error}</p>}
        <Button
          variant="cyan"
          size={48}
          block
          className="is-next chat-gate-btn"
          trailing="key"
          loading={connecting}
          onClick={connect}
          disabled={connecting || !canConnect}
        >
          {connecting ? t('chat.gate.connecting') : t('chat.gate.connectButton')}
        </Button>
        {!canConnect && (
          <p className="chat-gate-hint">
            {t('chat.gate.cannotSign')}
          </p>
        )}
      </div>
    </div>
  )
}

function NewDmForm() {
  const { t } = useTranslation()
  const { openDmWith } = useChat()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const handle = value.trim().replace(/^@/, '').toLowerCase()
    if (!handle || busy) return
    setBusy(true)
    try {
      // Only let users start a DM with a real Hive account.
      const accounts = await getAccounts([handle])
      if (!accounts || accounts.length === 0) {
        toast.error(t('chat.errors.notHiveAccount', { user: handle }))
        return
      }
      await openDmWith(handle)
      setValue('')
    } catch (err) {
      toast.error(err?.message || t('chat.errors.openConversation'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="chat-newdm" onSubmit={submit}>
      <Icon name="alternate_email" size={18} className="chat-newdm-at" />
      <input
        type="text"
        placeholder={t('chat.newDm.placeholder')}
        aria-label={t('chat.newDm.placeholder')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        spellCheck={false}
        autoCapitalize="none"
      />
      <IconButton
        type="submit"
        size={32}
        variant={value.trim() ? 'primary' : 'ghost'}
        icon={busy ? spinner(16) : 'arrow_forward'}
        disabled={!value.trim() || busy}
        label={t('chat.newDm.start')}
      />
    </form>
  )
}

// Verify a single handle exists on Hive.
async function hiveAccountExists(handle) {
  const accounts = await getAccounts([handle])
  return (accounts || []).some((a) => a.name === handle)
}

// Create a private room (group). Mode is forced private for now — no
// public/private choice is surfaced. Collapsed to a button until opened.
// Members are entered as chips: type a handle, press space/enter/comma to
// verify it against Hive and add it; the × removes it.
function NewRoomForm() {
  const { t } = useTranslation()
  const { createPrivateRoom } = useChat()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [memberInput, setMemberInput] = useState('')
  const [members, setMembers] = useState([]) // validated Hive handles
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const formId = useId()

  const close = () => {
    setOpen(false)
    setName('')
    setMemberInput('')
    setMembers([])
  }

  // Validate a token against Hive and, if it exists, add it as a chip.
  const addMember = async (raw) => {
    const handle = String(raw || '').trim().replace(/^@/, '').toLowerCase()
    if (!handle) return
    if (members.includes(handle)) { setMemberInput(''); return }
    setChecking(true)
    try {
      if (!(await hiveAccountExists(handle))) {
        toast.error(t('chat.errors.notHiveAccount', { user: handle }))
        return
      }
      setMembers((prev) => (prev.includes(handle) ? prev : [...prev, handle]))
      setMemberInput('')
    } catch (err) {
      toast.error(err?.message || t('chat.errors.verifyAccount'))
    } finally {
      setChecking(false)
    }
  }

  const removeMember = (handle) =>
    setMembers((prev) => prev.filter((m) => m !== handle))

  const onMemberKeyDown = (e) => {
    if (e.key === ' ' || e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      if (memberInput.trim()) addMember(memberInput)
    } else if (e.key === 'Backspace' && !memberInput && members.length) {
      removeMember(members[members.length - 1])
    }
  }

  // Commit completed tokens on a typed/pasted separator; keep the trailing
  // fragment in the box.
  const onMemberChange = (e) => {
    const v = e.target.value
    if (/[\s,]/.test(v)) {
      const parts = v.split(/[\s,]+/)
      const tail = parts.pop()
      parts.filter(Boolean).forEach((p) => addMember(p))
      setMemberInput(tail)
    } else {
      setMemberInput(v)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    const roomName = name.trim()
    if (!roomName || busy) return
    setBusy(true)
    try {
      // Fold in any half-typed handle still in the box.
      const finalMembers = [...members]
      const tail = memberInput.trim().replace(/^@/, '').toLowerCase()
      if (tail && !finalMembers.includes(tail)) {
        if (!(await hiveAccountExists(tail))) {
          toast.error(t('chat.errors.notHiveAccount', { user: tail }))
          return
        }
        finalMembers.push(tail)
      }
      await createPrivateRoom({ name: roomName, members: finalMembers })
      close()
    } catch (err) {
      toast.error(err?.message || t('chat.errors.createRoom'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button size={36} icon="group_add" className="chat-newroom-toggle" onClick={() => setOpen(true)}>
        {t('chat.newRoom.toggle')}
      </Button>
      {/* A dialog (a bottom sheet on phones), so the list under the button
          keeps its size while a room is being set up. */}
      <Dialog
        open={open}
        onClose={busy ? undefined : close}
        tone="cyan" // 32: the "New room" sheet's cyan bar
        title={t('chat.newRoom.toggle')}
        closeLabel={t('common.actions.close')}
        footer={(
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>
              {t('common.actions.cancel')}
            </Button>
            <Button
              variant="cyan"
              type="submit"
              form={formId}
              trailing="add"
              loading={busy}
              disabled={!name.trim() || busy}
            >
              {t('chat.newRoom.create')}
            </Button>
          </>
        )}
      >
        <form id={formId} className="chat-newroom" onSubmit={submit}>
          <input
            type="text"
            className="v2-input"
            placeholder={t('chat.newRoom.namePlaceholder')}
            aria-label={t('chat.newRoom.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          <div className="chat-newroom-members">
            {members.map((m) => (
              <span key={m} className="chat-member-chip">
                @{m}
                <button type="button" onClick={() => removeMember(m)} aria-label={t('chat.newRoom.removeMember', { user: m })}>
                  <Icon name="close" size={14} />
                </button>
              </span>
            ))}
            <input
              type="text"
              placeholder={members.length ? t('chat.newRoom.addMore') : t('chat.newRoom.invitePlaceholder')}
              aria-label={t('chat.newRoom.invitePlaceholder')}
              value={memberInput}
              onChange={onMemberChange}
              onKeyDown={onMemberKeyDown}
              spellCheck={false}
              autoCapitalize="none"
            />
            {checking && spinner(16)}
          </div>
        </form>
      </Dialog>
    </>
  )
}

// Groups live in a separate /groups collection that the /conversations feed
// doesn't include, so poll them ourselves and merge into the list — otherwise
// a room you were added to never shows up.
function useGroups() {
  const { client, ready } = useChat()
  const [groups, setGroups] = useState([])
  useEffect(() => {
    if (!ready) {
      setGroups([])
      return
    }
    let alive = true
    const load = async () => {
      try {
        const g = await client.getGroups()
        if (alive) setGroups(Array.isArray(g) ? g : [])
      } catch {
        /* ignore transient poll errors */
      }
    }
    load()
    const id = setInterval(load, 5000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [client, ready])
  return groups
}

// Browse & join public channels. Collapsed to a button until opened.
function BrowseChannels() {
  const { t } = useTranslation()
  const { client, joinChannel } = useChat()
  const [open, setOpen] = useState(false)
  const [channels, setChannels] = useState([])
  const [loading, setLoading] = useState(false)
  const [joining, setJoining] = useState(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setLoading(true)
    client
      .getChannels()
      .then((c) => { if (alive) setChannels(Array.isArray(c) ? c : []) })
      .catch(() => { if (alive) setChannels([]) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [open, client])

  const join = async (ch) => {
    setJoining(ch._id)
    try {
      await joinChannel(ch) // joins, then opens the channel thread
      // The browser is a dialog now: get it out of the way of that thread.
      setOpen(false)
    } catch (err) {
      toast.error(err?.message || t('chat.errors.joinChannel'))
    } finally {
      setJoining(null)
    }
  }

  return (
    <>
      <Button size={36} icon="tag" className="chat-newroom-toggle" onClick={() => setOpen(true)}>
        {t('chat.channels.browse')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('chat.channels.publicTitle')}
        closeLabel={t('chat.channels.closeBrowser')}
        bodyClassName="chat-browse"
      >
        {loading && <div className="chat-empty">{spinner(20)}<span>{t('chat.channels.loading')}</span></div>}
        {!loading && channels.length === 0 && (
          <div className="chat-empty">{t('chat.channels.empty')}</div>
        )}
        {!loading && channels.length > 0 && (
          <ul className="chat-browse-ul">
            {channels.map((ch) => (
              <li key={ch._id} className="chat-browse-row">
                <span className="chat-browse-icon" aria-hidden="true"><Icon name="tag" size={18} /></span>
                <span className="chat-browse-name">{ch.name}</span>
                <Button
                  size={32}
                  variant="ghost"
                  className="chat-browse-join"
                  loading={joining === ch._id}
                  disabled={joining === ch._id}
                  onClick={() => join(ch)}
                >
                  {t('chat.channels.join')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  )
}

function ConversationList() {
  const { t } = useTranslation()
  const { conversations, loading } = useConversations()
  const { openConversation, activeConversation, shareDraft } = useChat()
  // Per-conversation unread from the same snapshot that drives the nav badge.
  // The row dot used the server's conv.unread while the badge used a separate
  // count, so the two could disagree.
  // Counts come from the server on every check, never from a locally kept
  // tally that can drift (see useServerUnread). markRead still comes from the
  // SDK hook; we resync straight after using it.
  // Mounted for the SDK's unread subscription; markRead itself is used per
  // thread (see Thread) and through the raw client below.
  useUnreadCount()
  const { unreadCount, byConversation, refresh: refreshUnread } = useServerUnread()
  const [clearing, setClearing] = useState(false)
  const groups = useGroups()

  // Merge polled groups in, deduped by id (a real /conversations entry — which
  // carries lastMessage/unread — wins over the bare group record).
  const merged = useMemo(() => {
    const byId = new Map()
    for (const c of conversations) byId.set(c._id, c)
    for (const g of groups) {
      if (!byId.has(g._id)) byId.set(g._id, { ...g, type: 'group' })
    }
    return Array.from(byId.values())
  }, [conversations, groups])

  // Show the button on ANY unread signal, not just the aggregate. The aggregate
  // can read 0 while rows still show unread (they fall back to the server's
  // per-conversation flag — see the list below), and gating on it alone made the
  // button disappear in exactly the stuck-count case it exists to fix.
  const hasUnread = useMemo(() => {
    if (unreadCount > 0) return true
    return merged.some((c) => (byConversation ? (byConversation[c._id] ?? 0) > 0 : !!c.unread))
  }, [unreadCount, merged, byConversation])

  // Mark every conversation the SERVER says is unread, not just the ones shown
  // in the list. That distinction is the point: marking on open only reaches
  // chats the user can see and click, so a count stuck on a conversation that
  // never appears in their list can never be cleared that way — which is why
  // it survived the earlier fix.
  //
  // byConversation is the server's own breakdown, so it includes those. There
  // is no bulk endpoint, so this is one POST /read per id, in small batches.
  async function markAllRead() {
    if (clearing) return
    setClearing(true)
    try {
      // Go through the raw client, NOT the hook. The hook's markRead returns
      // undefined either way, and client.markRead swallows its own errors and
      // returns null — so via the hook there is no way to tell a successful
      // clear from a failed one, and Promise.allSettled would report every
      // call as fulfilled regardless.
      const client = getChatClient()

      // Prefer the server's own breakdown: it can name conversations that are
      // NOT in the visible list, which is exactly where a stuck count hides.
      // But the server may return a total with no breakdown at all — in that
      // case fall back to every conversation we can see, otherwise there is
      // nothing to iterate and the button silently does nothing.
      let ids = Object.entries(byConversation || {})
        .filter(([, n]) => Number(n) > 0)
        .map(([id]) => id)
      const usedFallback = ids.length === 0
      if (usedFallback) ids = merged.map((c) => c._id).filter(Boolean)

      if (!ids.length) {
        toast.error(t('chat.markRead.nothingToClear'))
        return
      }

      // client.markRead swallows its own errors and returns null, so a null
      // tells us nothing about WHY. Probe auth state around the calls to
      // separate "we are logged out" from "the server refused" — otherwise the
      // user just sees a generic failure and we are guessing.
      const authedBefore = client.isAuthenticated()
      let last = null
      let serverError = ''
      for (let i = 0; i < ids.length; i += 4) {
        const res = await Promise.all(
          ids.slice(i, i + 4).map((id) => client.markRead(id).catch(() => null))
        )
        for (const r of res) if (r) last = r
      }
      const authedAfter = client.isAuthenticated()

      // markRead swallows the server's error, so on total failure repeat ONE
      // call by hand purely to read the status and body back. Without this the
      // only signal is `null`, which is why this took several rounds to pin
      // down. TS `private` is compile-time only, so the token is reachable.
      if (!last && authedAfter) {
        try {
          const svc = client.service || {}
          const r = await fetch(`${svc.base}/read`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Snapie-Chat-Read-Mode': 'explicit',
              ...(svc.token ? { Authorization: `Bearer ${svc.token}` } : {})
            },
            body: JSON.stringify({ conversationId: ids[0] })
          })
          const body = await r.text()
          serverError = ` (HTTP ${r.status}: ${body.slice(0, 120)})`
        } catch (e) {
          serverError = ` (${e?.message || t('chat.markRead.requestFailed')})`
        }
      }

      if (last && (last.total || 0) === 0) {
        toast.success(t('chat.markRead.allCaughtUp'))
      } else if (last) {
        toast.error(
          usedFallback
            ? t('chat.markRead.stillUnreadNoMatch', { count: ids.length, total: last.total })
            : t('chat.markRead.stillUnread', { count: ids.length, total: last.total })
        )
      } else if (!authedBefore) {
        toast.error(t('chat.markRead.notSignedIn'))
      } else if (!authedAfter) {
        // request() nulls the token on any 401 and rethrows, so one rejected
        // call silently disarms every call after it.
        toast.error(t('chat.markRead.sessionExpired'))
      } else {
        toast.error(
          (usedFallback
            ? t('chat.markRead.serverRejectedVisible', { count: ids.length })
            : t('chat.markRead.serverRejectedServerMap', { count: ids.length })) +
          `${serverError}`
        )
      }
    } catch {
      toast.error(t('chat.markRead.failed'))
    } finally {
      setClearing(false)
      refreshUnread()
    }
  }

  return (
    <div className="chat-list">
      {shareDraft && (
        <div className="chat-share-banner" role="status">
          <Icon name="forward_to_inbox" size={18} />
          <span>{t('chat.list.chooseTarget')}</span>
        </div>
      )}
      <div className="chat-list-top">
        <NewDmForm />
        <div className="chat-list-actions">
          <NewRoomForm />
          <BrowseChannels />
        </div>
      </div>
      {/* The only part that scrolls: the list never pushes the panel taller. */}
      <div className="chat-conv-scroll">
        {loading && merged.length === 0 && (
          <div className="chat-empty">{spinner(20)}<span>{t('chat.list.loading')}</span></div>
        )}
        {!loading && merged.length === 0 && (
          <div className="chat-empty">
            {t('chat.list.empty')}
          </div>
        )}
        <ul className="chat-conv-ul">
          {merged.map((conv) => {
            const title = convTitle(conv)
            const isDm = conv.type === 'dm'
            const active = activeConversation?._id === conv._id
            // Fall back to the server flag until the first snapshot lands, so dots
            // do not blink off on load.
            const count = byConversation ? Number(byConversation[conv._id] ?? 0) : 0
            const unread = byConversation ? count > 0 : !!conv.unread
            const when = conv.lastMessage?.createdAt ? timeAgo(conv.lastMessage.createdAt) : ''
            return (
              <li
                key={conv._id}
                className={`chat-conv-row${unread ? ' unread' : ''}${active ? ' active' : ''}`}
                onClick={() => openConversation(conv)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openConversation(conv) } }}
                role="button"
                tabIndex={0}
                aria-current={active || undefined}
              >
                <ConvAvatar conv={conv} title={title} className="chat-conv-avatar" />
                <div className="chat-conv-meta">
                  <div className="chat-conv-top">
                    {/* `peer` is the account name (a warm-up peer is `~<id>`, which has no mark). */}
                    <span className="chat-conv-name">{isDm ? <>@{title}<PremiumBadge username={conv.peer} size={12} /></> : title}</span>
                    {when && <span className="chat-conv-age">{when}</span>}
                  </div>
                  {conv.lastMessage && (
                    <div className="chat-conv-last">
                      {conv.lastMessage.sender
                        ? `${conv.lastMessage.sender}: `
                        : ''}
                      {conv.lastMessage.content}
                    </div>
                  )}
                </div>
                {unread && (
                  <span className={`chat-conv-dot${count > 0 ? ' has-count' : ''}`}>
                    {count > 0 ? (count > 99 ? '99+' : count) : null}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      {hasUnread && (
        <div className="chat-list-foot">
          <Button
            block
            size={44}
            className="is-next chat-mark-all-read"
            trailing={clearing ? null : 'done_all'}
            loading={clearing}
            onClick={markAllRead}
            disabled={clearing}
          >
            {clearing
              ? t('chat.markRead.marking')
              : (unreadCount > 0 ? t('chat.markRead.buttonCount', { count: unreadCount }) : t('chat.markRead.button'))}
          </Button>
        </div>
      )}
    </div>
  )
}

// Leave the current room/channel from the thread header (DMs can't be left).
function LeaveButton({ conv }) {
  const { t } = useTranslation()
  const { leaveConversation, backToList } = useChat()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const kind = conv.type === 'group' ? 'room' : 'channel'
  const leave = async () => {
    setAsking(false)
    setBusy(true)
    try {
      await leaveConversation(conv)
      backToList()
    } catch (err) {
      toast.error(err?.message || (kind === 'room' ? t('chat.leave.errorRoom') : t('chat.leave.errorChannel')))
    } finally {
      setBusy(false)
    }
  }
  const label = kind === 'room' ? t('chat.leave.titleRoom') : t('chat.leave.titleChannel')
  return (
    <>
      <IconButton
        className="chat-thread-leave"
        icon={busy ? spinner(18) : 'logout'}
        size={36}
        onClick={() => setAsking(true)}
        disabled={busy}
        label={label}
      />
      {asking && (
        <ChatConfirm
          icon="logout"
          text={kind === 'room' ? t('chat.leave.confirmRoom') : t('chat.leave.confirmChannel')}
          confirmLabel={t('chat.leave.button')}
          onConfirm={leave}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  )
}

function Thread({ conv, headerActions = null }) {
  const { t } = useTranslation()
  const storeUser = useAppStore((s) => s.user)
  const { backToList, shareDraft, setShareDraft, chatUser } = useChat()
  // The chat id, not the store's Hive name: a warm-up user has none and
  // chats as `~<id>`, so their own messages would otherwise look like a peer's.
  const me = chatUser || storeUser
  const { messages, loading, error, sendMessage, editMessage } = useChatMessages(
    conv._id,
    conv.type
  )
  const { typingUsers, setTyping } = useTyping(conv._id)
  const { markRead } = useUnreadCount()

  // Tell the server this conversation has been seen. Nothing did this before,
  // so the count only ever went UP — including for chats where YOU sent the
  // last message, which is how you could sit on a badge of 1 with no unread
  // chat anywhere. Re-runs as messages arrive so a chat you are already
  // looking at does not start counting again.
  useEffect(() => {
    if (!conv?._id) return
    markRead(conv._id).catch(() => { /* non-fatal: badge clears on next open */ })
  }, [conv?._id, messages.length, markRead])
  // Draft is seeded from (and saved to) a per-conversation store, so switching
  // chats shows that chat's own unsent text and restores it on return.
  // A queued share/forward is folded in HERE, at mount, not in an effect: an
  // effect that prepends runs twice under StrictMode (dev, i.e. preview) and
  // put the shared link in the composer twice. An initializer is pure, so a
  // second call gives the same result.
  const [draft, setDraft] = useState(() => {
    const cur = draftStore.get(conv._id) || ''
    const next = shareDraft ? (cur ? `${shareDraft}\n${cur}` : shareDraft) : cur
    if (next) draftStore.set(conv._id, next)
    return next
  })
  const [menuFor, setMenuFor] = useState(null)
  const [menuDir, setMenuDir] = useState('up')
  const [quoteTarget, setQuoteTarget] = useState(null)
  const [editTarget, setEditTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  // { url, sender, createdAt } of the image open in the lightbox.
  const [lightbox, setLightbox] = useState(null)
  const [attachments, setAttachments] = useState([]) // {id, status, url, previewUrl}

  // Pasted images → upload via the background service; show as removable thumbs.
  const handlePasteFiles = (files) => {
    files.forEach((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const previewUrl = URL.createObjectURL(file)
      setAttachments((a) => [...a, { id, status: 'uploading', previewUrl }])
      uploadChatImage(file)
        .then((url) => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, status: 'done', url } : x))))
        .catch(() => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, status: 'error' } : x))))
    })
  }
  const removeAttachment = (id) => setAttachments((a) => {
    const x = a.find((i) => i.id === id)
    if (x?.previewUrl) URL.revokeObjectURL(x.previewUrl)
    return a.filter((i) => i.id !== id)
  })
  const scrollRef = useRef(null)
  const inputRef = useRef(null)

  // setDraft + persist (accepts a value or an updater fn).
  const updateDraft = (arg) => {
    setDraft((prev) => {
      const next = typeof arg === 'function' ? arg(prev) : arg
      if (next) draftStore.set(conv._id, next)
      else draftStore.delete(conv._id)
      return next
    })
  }

  // The queued share/forward text is already in the draft (see useState above);
  // clearing it is idempotent, so this is safe to run twice.
  useEffect(() => {
    if (shareDraft) setShareDraft(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv._id])

  // Auto-scroll to the newest message.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, typingUsers.length])

  const send = async () => {
    // Edit mode: save the new content over the existing message instead of
    // sending a new one. The SDK has no real delete — "Delete" is a soft edit.
    if (editTarget) {
      const body = draft.trim()
      if (!body) return
      const target = editTarget
      updateDraft('')
      setEditTarget(null)
      setTyping(false)
      try {
        await editMessage(target._id, body)
      } catch (err) {
        toast.error(err?.message || t('chat.thread.editError'))
      }
      return
    }
    const parts = []
    if (quoteTarget) {
      parts.push(String(quoteTarget.content || '').split('\n').map((l) => '> ' + l).join('\n'))
    }
    const body = draft.trim()
    if (body) parts.push(body)
    const imageUrls = attachments.filter((a) => a.status === 'done').map((a) => a.url)
    parts.push(...imageUrls)
    const content = parts.join('\n')
    if (!content) return
    updateDraft('')
    setQuoteTarget(null)
    attachments.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl))
    setAttachments([])
    setTyping(false)
    await sendMessage(content)
  }
  const submit = (e) => { e.preventDefault(); send() }

  // Quote a message — shown as a preview above the composer; prepended on send.
  const startQuote = (m) => {
    setEditTarget(null)
    setQuoteTarget(m)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  // Edit one of your own messages — load its raw content into the composer and
  // switch the composer into "edit" mode (send saves over the original).
  const startEdit = (m) => {
    setQuoteTarget(null)
    setEditTarget(m)
    updateDraft(m.content || '')
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  // Soft delete — the SDK has no real delete, so replace the body with a marker.
  // Asked first in the confirm bar (deleteTarget), then run from there.
  const deleteMessage = async (m) => {
    setDeleteTarget(null)
    if (editTarget?._id === m._id) { setEditTarget(null); updateDraft('') }
    try {
      await editMessage(m._id, '[deleted]')
    } catch (err) {
      toast.error(err?.message || t('chat.thread.deleteError'))
    }
  }

  // Forward a message: queue it (quoted, with original sender + time) and go to
  // the chat list to pick a target — the composer there gets prefilled.
  const forwardMessage = (m) => {
    const ago = m.createdAt ? ` · ${timeAgo(m.createdAt)}` : ''
    const header = `> Forwarded from @${m.sender}${ago}`
    const body = String(m.content || '').split('\n').map((l) => '> ' + l).join('\n')
    setShareDraft(`${header}\n${body}`)
    backToList()
  }

  // Toggle the per-message action menu, opening it toward whichever side has
  // more room inside the (clipping) messages scroll area so it isn't cropped.
  const toggleMenu = (e, id) => {
    if (menuFor === id) { setMenuFor(null); return }
    const btn = e.currentTarget.getBoundingClientRect()
    const cont = scrollRef.current?.getBoundingClientRect()
    const above = cont ? btn.top - cont.top : btn.top
    const below = cont ? cont.bottom - btn.bottom : window.innerHeight - btn.bottom
    setMenuDir(below >= above ? 'down' : 'up')
    setMenuFor(id)
  }

  // Close the per-message action menu on any outside click.
  useEffect(() => {
    if (!menuFor) return
    const close = () => setMenuFor(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menuFor])

  const others = typingUsers.filter((u) => u !== me)
  const isDm = conv.type === 'dm'
  // Rooms and channels read as a list of posts with names and avatars (32a);
  // a DM is a bubble conversation (26a).
  const room = !isDm
  const title = convTitle(conv)

  return (
    <div className="chat-thread">
      <header className="chat-thread-header">
        <div className={`chat-thread-card${room ? ' is-room' : ''}`}>
          <IconButton
            className="chat-thread-back"
            icon="arrow_back"
            variant="ghost"
            size={36}
            onClick={backToList}
            label={t('chat.thread.back')}
          />
          <ConvAvatar conv={conv} title={title} className="chat-thread-avatar" />
          <span className="chat-thread-title">{isDm ? <>@{title}<PremiumBadge username={conv.peer} size={12} /></> : title}</span>
          {!isDm && <LeaveButton conv={conv} />}
          {headerActions}
        </div>
      </header>

      <div className="chat-messages" ref={scrollRef}>
        {loading && <div className="chat-empty">{spinner(20)}<span>{t('chat.thread.loading')}</span></div>}
        {error && <div className="chat-gate-error" role="alert">{error}</div>}
        {!loading && messages.length === 0 && (
          <div className="chat-empty">{t('chat.thread.empty')}</div>
        )}
        {messages.map((m) => {
          const mine = m.sender === me
          // Snapie embeds images as plain-text URLs in the content — pull them
          // out to render inline, and drop them from the displayed text.
          const images = findImageUrls(m.content)
          let text = m.content || ''
          for (const url of images) text = text.split(url).join('')
          // A 3Speak/Hive link (post/comment/profile/community) → rich card;
          // drop its URL from the text.
          const postLink = parseChatLink(text)
          if (postLink) text = text.split(postLink.url).join('')
          text = text.trim()
          const isDeleted = text === '[deleted]'
          const hasBubble = !!text || images.length > 0
          const imageOnly = !text && images.length > 0
          const time = m.createdAt && (
            <span className="chat-msg-time" title={new Date(m.createdAt).toLocaleString()}>
              {timeAgo(m.createdAt)}{m.editedAt ? t('chat.thread.editedSuffix') : ''}
            </span>
          )
          return (
            <div key={m._id} className={`chat-msg${mine ? ' mine' : ''}${room ? ' chat-msg--room' : ''}`}>
              {room && (
                <img
                  className="chat-msg-avatar"
                  src={avatar(m.sender)}
                  alt=""
                  loading="lazy"
                  onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
                />
              )}
              <div className="chat-msg-main">
                {room && (
                  <div className="chat-msg-head">
                    <b className="chat-msg-sender">@{m.sender}<PremiumBadge username={m.sender} size={11} /></b>
                    {time}
                  </div>
                )}
                <div className="chat-msg-row">
                  <div className="chat-msg-content">
                    {hasBubble && (
                      <div className={`chat-msg-bubble${imageOnly ? ' image-only' : ''}${isDeleted ? ' chat-msg-deleted' : ''}`}>
                        {text && renderMessageText(text)}
                        {images.map((url) => (
                          <button
                            key={url}
                            type="button"
                            className="chat-image-btn"
                            onClick={(e) => { e.stopPropagation(); setLightbox({ url, sender: m.sender, createdAt: m.createdAt }) }}
                          >
                            <img className="chat-msg-image" src={url} alt="" loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                    {postLink && <ChatLinkCard link={postLink} />}
                    {!room && time}
                  </div>
                  <div className="chat-msg-actions">
                    <button
                      type="button"
                      className="chat-msg-menu-btn"
                      aria-label={t('chat.thread.messageActions')}
                      aria-expanded={menuFor === m._id}
                      onClick={(e) => { e.stopPropagation(); toggleMenu(e, m._id) }}
                    >
                      <Icon name="more_horiz" size={18} />
                    </button>
                  </div>
                  {/* Hangs off the row, not the button, so it lines up with
                      the bubble's edge and stays inside the scroll area. */}
                  {menuFor === m._id && (
                    <div className={`chat-msg-menu chat-msg-menu--${menuDir}`} role="menu">
                      {mine && (
                        <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); setMenuFor(null); startEdit(m) }}>
                          <Icon name="edit" size={16} />{t('common.actions.edit')}
                        </button>
                      )}
                      <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); setMenuFor(null); startQuote(m) }}>
                        <Icon name="format_quote" size={16} />{t('chat.thread.quote')}
                      </button>
                      <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); setMenuFor(null); forwardMessage(m) }}>
                        <Icon name="forward" size={16} />{t('chat.thread.forward')}
                      </button>
                      {mine && (
                        <button type="button" role="menuitem" className="chat-msg-menu-danger" onClick={(e) => { e.stopPropagation(); setMenuFor(null); setDeleteTarget(m) }}>
                          <Icon name="delete" size={16} />{t('common.actions.delete')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
        {others.length > 0 && (
          <div className="chat-typing" aria-live="polite">
            {t('chat.thread.typing', { count: others.length, users: others.join(', ') })}
          </div>
        )}
      </div>

      <form className="chat-composer" onSubmit={submit}>
        {editTarget && (
          <div className="chat-quote-preview chat-edit-preview">
            <Icon name="edit" size={18} className="chat-quote-preview-icon" />
            <div className="chat-quote-preview-main">
              <span className="chat-quote-preview-label">{t('chat.thread.editing')}</span>
              <blockquote className="chat-quote chat-quote-preview-text">{quoteSnippet(editTarget.content)}</blockquote>
            </div>
            <IconButton
              className="chat-quote-preview-close"
              icon="close"
              size={28}
              variant="ghost"
              label={t('chat.thread.cancelEdit')}
              onClick={() => { setEditTarget(null); updateDraft('') }}
            />
          </div>
        )}
        {quoteTarget && (
          <div className="chat-quote-preview">
            <Icon name="format_quote" size={18} className="chat-quote-preview-icon" />
            <div className="chat-quote-preview-main">
              <span className="chat-quote-preview-label">{t('chat.thread.quoting', { user: quoteTarget.sender })}</span>
              <blockquote className="chat-quote chat-quote-preview-text">{quoteSnippet(quoteTarget.content)}</blockquote>
            </div>
            <IconButton
              className="chat-quote-preview-close"
              icon="close"
              size={28}
              variant="ghost"
              label={t('chat.thread.cancelQuote')}
              onClick={() => setQuoteTarget(null)}
            />
          </div>
        )}
        {attachments.length > 0 && (
          <div className="chat-attachments">
            {attachments.map((a) => (
              <div key={a.id} className={`chat-attachment chat-attachment-${a.status}`}>
                <img src={a.url || a.previewUrl} alt="" />
                {a.status === 'uploading' && (
                  <span className="chat-attachment-overlay">{spinner(20)}</span>
                )}
                {a.status === 'error' && (
                  <span className="chat-attachment-overlay chat-attachment-err"><Icon name="error" size={20} fill /></span>
                )}
                <button type="button" className="chat-attachment-x" aria-label={t('chat.thread.removeImage')} onClick={() => removeAttachment(a.id)}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="chat-composer-row">
          <ChatComposerTools
            onPickEmoji={(e) => updateDraft((d) => d + e)}
            onPickGif={(url) => { sendMessage(url) }}
            onPickImages={handlePasteFiles}
          />
          <EmojiTextInput
            className="chat-msg-input"
            // 26a / 32a: "Message pancasona", "Message #sightings".
            placeholder={title ? t('chat.thread.placeholderTo', { name: conv.type === 'channel' ? `#${title}` : title }) : t('chat.thread.placeholder')}
            value={draft}
            onChange={(v) => { updateDraft(v); setTyping(v.length > 0) }}
            onSubmit={send}
            onPasteFiles={handlePasteFiles}
            inputRef={inputRef}
          />
          <button
            type="submit"
            className="chat-send"
            disabled={
              attachments.some((a) => a.status === 'uploading') ||
              (!draft.trim() && !quoteTarget && !attachments.some((a) => a.status === 'done'))
            }
            aria-label={t('common.actions.send')}
            title={t('common.actions.send')}
          >
            <Icon name={editTarget ? 'check' : 'send'} size={20} />
          </button>
        </div>
      </form>

      {deleteTarget && (
        <ChatConfirm
          icon="delete"
          text={t('chat.thread.deleteConfirm')}
          confirmLabel={t('common.actions.delete')}
          onConfirm={() => deleteMessage(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      <ChatImageLightbox
        url={lightbox?.url}
        sender={lightbox?.sender}
        createdAt={lightbox?.createdAt}
        // 19e: every image in this conversation, as the strip under the photo.
        items={lightbox ? messages.flatMap((m) => findImageUrls(m.content).map((u) => ({ url: u, sender: m.sender, createdAt: m.createdAt }))) : []}
        onPick={setLightbox}
        onClose={() => setLightbox(null)}
      />
    </div>
  )
}

// Fullscreen toggle + close for the overlay. Sits in the thread header when a
// chat is open in the small panel, so it spends no extra row on its own chrome.
function OverlayActions({ expanded, onToggleExpand }) {
  const { t } = useTranslation()
  const { closeOverlay, overlayOpen, peek } = useChat()
  // A plain hover peek (ChatOverlay) closes by itself when the mouse leaves, so
  // it shows no X; it gets one once kept (typing in it, or the chat button).
  const hoverOnly = !overlayOpen && peek?.shown && !peek.open
  return (
    <div className="chat-overlay-actions">
      <IconButton
        icon={expanded ? 'close_fullscreen' : 'open_in_full'}
        size={36}
        variant="ghost"
        round
        onClick={onToggleExpand}
        label={expanded ? t('chat.overlay.exitFullscreen') : t('chat.overlay.fullscreen')}
      />
      {!hoverOnly && (
        <IconButton
          icon="close"
          size={36}
          variant="ghost"
          round
          onClick={closeOverlay}
          label={t('chat.overlay.close')}
        />
      )}
    </div>
  )
}

function Gate({ title, icon = 'forum', children }) {
  return (
    <div className="chat-gate">
      <div className="chat-gate-card">
        <span className="chat-gate-icon"><Icon name={icon} size={28} /></span>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  )
}

// Everything chat shows, page or overlay. `overlay` = the floating panel: one
// pane at a time (list, or the open thread with its back button), which is
// what the page already does on phones. `expanded` = that panel fullscreen,
// back to the page's side-by-side list + thread.
export function ChatPanel({ overlay = false, expanded = false, onToggleExpand }) {
  const { t } = useTranslation()
  const { ready, connecting, activeConversation, shareDraft, warmup } = useChat()
  const authenticated = useAppStore((s) => s.authenticated)
  const single = overlay && !expanded
  const actions = overlay ? <OverlayActions expanded={expanded} onToggleExpand={onToggleExpand} /> : null

  const shell = (body, { showHead = true, className = '' } = {}) => (
    <div className={`chat-page${overlay ? ' chat-page--overlay' : ''}${single ? ' chat-page--single' : ''}${className}`}>
      {overlay && showHead && (
        <header className="chat-overlay-head">
          <span className="chat-overlay-title">{shareDraft ? t('chat.overlay.sendInChat') : t('chat.button.label')}</span>
          {actions}
        </header>
      )}
      {body}
    </div>
  )

  // Warm-up users sign in through their ButrAuth session. Only when that is not
  // available (the chat server has not switched it on) do they land here, from
  // a typed URL or an old link: the entry points are hidden for them then.
  if (warmup && !ready && !connecting) {
    return shell(
      <Gate title={t('chat.gate.needsAccountTitle')} icon="key">
        <p>
          {t('chat.gate.needsAccountBody')}
        </p>
      </Gate>
    )
  }

  if (!authenticated) {
    return shell(
      <Gate title={t('chat.gate.loginTitle')} icon="login">
        <p>{t('chat.gate.loginBody')}</p>
      </Gate>
    )
  }

  if (!ready) {
    // While the silent background connect runs, show a spinner rather than the
    // gate — the gate only appears if auto-connect couldn't establish a session.
    return shell(
      connecting ? (
        <div className="chat-gate">
          <div className="chat-gate-card is-busy" role="status">
            <span className="chat-gate-icon">{spinner(28)}</span>
            <p>{t('chat.gate.connectingToChat')}</p>
          </div>
        </div>
      ) : (
        <ConnectGate />
      )
    )
  }

  if (single) {
    return activeConversation
      ? shell(
          <Thread key={activeConversation._id} conv={activeConversation} headerActions={actions} />,
          { showHead: false }
        )
      : shell(<ConversationList />)
  }

  // `has-active` drives the mobile single-pane swap (list vs thread).
  const panes = (
    <>
      <div className="chat-page-sidebar">
        {!overlay && (
          <div className="chat-page-head">
            <h1 className="chat-page-title">{t('chat.button.label')}</h1>
            {/* 26a: the accent "new chat" square; it takes you to the
                "Message a Hive user" field below. */}
            <IconButton
              icon="edit_square"
              size={40}
              variant="primary"
              label={t('chat.newDm.start')}
              className="chat-page-new"
              onClick={(e) => e.currentTarget.closest('.chat-page-sidebar')?.querySelector('.chat-newdm input')?.focus()}
            />
          </div>
        )}
        <ConversationList />
      </div>
      <div className="chat-page-main">
        {activeConversation ? (
          <Thread key={activeConversation._id} conv={activeConversation} />
        ) : (
          <div className="chat-page-placeholder">
            <span className="chat-gate-icon"><Icon name={shareDraft ? 'forward_to_inbox' : 'forum'} size={28} /></span>
            <p>{shareDraft ? t('chat.page.chooseTarget') : t('chat.page.selectConversation')}</p>
          </div>
        )}
      </div>
    </>
  )
  const paneClass = ` two-pane${activeConversation ? ' has-active' : ''}`
  if (overlay) return shell(<div className="chat-page-panes">{panes}</div>, { className: paneClass })
  return <div className={`chat-page${paneClass}`}>{panes}</div>
}

export default function ChatPage() {
  const { ready, openDmWith } = useChat()
  const [searchParams, setSearchParams] = useSearchParams()

  // Deep link: /chat?dm=<username> (e.g. the "Write message" profile button)
  // opens that DM once chat is connected, then drops the param.
  useEffect(() => {
    const dm = searchParams.get('dm')
    if (!ready || !dm) return
    openDmWith(dm).catch(() => {})
    const next = new URLSearchParams(searchParams)
    next.delete('dm')
    setSearchParams(next, { replace: true })
  }, [ready, searchParams, openDmWith, setSearchParams])

  return <ChatPanel />
}
