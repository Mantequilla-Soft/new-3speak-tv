#!/usr/bin/env node
// The fixed share images of public/og/ (og-server.cjs PAGE_CARDS): pages whose
// link preview says what the page is, not who or what is on it. 1200x630 JPEG,
// in the style of the site's banner (public/og-image.jpg) and the drawn cards
// (server/og-cards.cjs): navy, the 3S mark, a big headline with one word in the
// logo's red and blue, chips, the page's own words, "3speak.tv", a picture of
// the page on the right.
//
//   node scripts/og-cards/static-cards.mjs            every card
//   node scripts/og-cards/static-cards.mjs recap chat just these
//
// Needs Playwright's Chromium (npx playwright install chromium). Emoji are
// Twemoji pictures (fetched from jsDelivr), as on the drawn cards.
// The cards made before this script (discover, surf, faq, upload, ...) were
// drawn by hand; this one covers the cards added 2026-12-20.

import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = process.env.OG_STATIC_OUT || path.join(ROOT, 'public', 'og')
const FONTS = path.join(ROOT, 'server', 'node_modules', '@fontsource', 'inter-tight', 'files')
const TWEMOJI = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg'

const RED = '#E32933'
const BLUE = '#6DC5D7'
const LOGO_NAVY = '#313886'
const LAVENDER = '#c9c6ee'

// The 3S mark (server/og-cards.cjs LOGO_SVG).
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 130"><path fill="${RED}" d="M80.4,65.3c-5.3-5.4-12.8-8.7-22.4-9.9L83.4,30V7.5H7.2v24.7h43.3L27.6,55.4v17.5h9c1.3,0,2.6,0,3.8,0.1c6.5,0.3,11.3,1.3,14.4,3.1c3.7,2.1,5.6,5.4,5.6,9.8c0,4-1.4,7.2-4.4,9.5s-7.3,3.5-13.1,3.5c-7.4,0-14.6-2.3-21.6-6.8L3.7,109.7c10.9,9.4,24.4,14,40.5,14c13.8,0,24.7-3.3,32.5-9.9S88.4,98.2,88.4,87C88.4,78,85.8,70.7,80.4,65.3z"/><path fill="${BLUE}" d="M70.5,118.1c-8.8-3.8-15.7-8.9-20.8-15.4L64,86.1c4.3,4.8,9.7,8.5,16,11.1s13.1,4,20.1,4c6.2,0,11-1,14.4-3.1c3.4-2.1,5.1-4.9,5.1-8.5c0-2.9-1.2-5.3-3.6-7.2c-2.4-2-6.3-3.6-11.8-4.9l-17.9-4.1C75,70.7,66.8,66.8,61.5,61.6c-5.3-5.2-7.9-11.7-7.9-19.5c0-10.4,4.1-18.7,12.2-25.1C74,10.7,85.1,7.5,99,7.5c9.7,0,18.4,1.5,26.3,4.6s14.2,7.4,18.9,12.9l-14.1,17.1c-9.4-8.1-20-12.1-31.8-12.1c-6.1,0-10.6,1-13.7,3c-3.1,2-4.7,4.8-4.7,8.2c0,2.7,1.2,4.9,3.5,6.6c2.3,1.7,6.3,3.1,11.9,4.4l19,4.5c11.3,2.5,19.3,6.2,24.2,11.4s7.4,11.6,7.4,19.6c0,11.1-4.1,19.9-12.2,26.3c-8.1,6.4-19.4,9.6-33.9,9.6C89.1,123.7,79.3,121.8,70.5,118.1z"/><path fill="${LOGO_NAVY}" d="M80,97.2c-6.3-2.7-11.7-6.4-16-11.1l-5.4,6.3c-0.6,1-1.3,1.8-2.2,2.6l-6.6,7.8c5,6.5,11.9,11.6,20.7,15.3c2.3-1.2,4.4-2.6,6.3-4.3c4.7-4,7.9-8.8,9.8-14.4C84.3,98.8,82.1,98.1,80,97.2z"/><path fill="${LOGO_NAVY}" d="M53.6,42.1c0,7.8,2.6,14.3,7.9,19.5c5.2,5.1,13.3,8.9,24.2,11.5c-1.3-2.9-3-5.5-5.3-7.8c-5.3-5.4-12.8-8.7-22.4-9.9L83.4,30V9.2c-6.9,1.5-12.7,4.1-17.5,7.9C57.7,23.4,53.6,31.8,53.6,42.1z"/></svg>`

// ── Pieces of the pictures on the right ─────────────────────────────────────

const panel = (style, inner) => `<div class="panel" style="${style}">${inner}</div>`
const pill = (text, style = '') => `<span class="tag" style="${style}">${text}</span>`
const dot = (c) => `<span class="dot" style="background:${c}"></span>`
const line = (w, o = 0.35) => `<div class="ln" style="width:${w}px;opacity:${o}"></div>`
const avatar = (c, size = 44, letter = '') => `<div class="av" style="width:${size}px;height:${size}px;background:${c};font-size:${Math.round(size * 0.45)}px">${letter}</div>`
const AV = ['#e2614e', '#4c9be8', '#e0a43b', '#3fae7a', '#9b6be0', '#e05c9b', '#4cc3c9', '#7b8be8']

// ── The cards ───────────────────────────────────────────────────────────────
// head: [plain words, coloured word (red part, blue part), end]. The coloured
// word is split like the logo: its first part red, the rest blue.

const CARDS = {
  recap: {
    head: ['Your year on', ['3', 'Speak'], '.'],
    chips: ['🎬 Uploads', '💰 Earnings', '🤝 Supporters'],
    sub: 'The last 12 months of your channel, <b>in numbers.</b>',
    art: panel('left:760px;top:70px;width:380px;height:490px;padding:34px', `
      <div class="eyebrow">YOUR YEAR ON 3SPEAK</div>
      <div style="display:flex;align-items:center;gap:14px;margin:18px 0 26px">${avatar(AV[1], 58, 'Y')}<div><div class="t1">@you</div><div class="t2">12 months, in numbers</div></div></div>
      <div class="bars">${[38, 52, 44, 70, 58, 84, 66, 92, 74, 110, 96, 128].map((h, i) => `<div style="height:${h}px;background:${i % 3 === 2 ? RED : BLUE};opacity:${0.55 + (i / 30)}"></div>`).join('')}</div>
      <div style="display:flex;gap:16px;margin-top:26px">
        <div class="stat"><div class="n">48</div><div class="l">uploads</div></div>
        <div class="stat"><div class="n">320</div><div class="l">HBD earned</div></div>
        <div class="stat"><div class="n">31</div><div class="l">supporters</div></div>
      </div>`),
  },
  galaxy: {
    head: ['Your Hive', ['gal', 'axy'], '.'],
    chips: ['⭐ Who you follow', '🔭 Who to follow next'],
    sub: 'Your follows on Hive, <b>drawn as a galaxy of stars.</b>',
    art: (() => {
      const cx = 945
      const cy = 315
      const stars = [[-150, -160, 46], [130, -150, 40], [-190, 20, 38], [175, 40, 50], [-110, 170, 42], [115, 180, 36], [10, -215, 30], [-40, 230, 28], [205, -60, 26], [-205, -95, 24]]
      const lines = stars.map(([x, y]) => `<line x1="${cx}" y1="${cy}" x2="${cx + x}" y2="${cy + y}" stroke="rgba(201,198,238,0.35)" stroke-width="2"/>`).join('')
      const sparks = Array.from({ length: 60 }, (_, i) => {
        const a = (i * 137.5) % 360
        const r = 60 + ((i * 53) % 200)
        return `<circle cx="${cx + Math.cos(a) * r}" cy="${cy + Math.sin(a) * r * 0.9}" r="${1 + (i % 3)}" fill="#fff" opacity="${0.25 + (i % 4) * 0.15}"/>`
      }).join('')
      return `<svg class="abs" width="1200" height="630" style="left:0;top:0">${sparks}${lines}</svg>
        <div class="abs" style="left:${cx - 60}px;top:${cy - 60}px">${avatar(BLUE, 120, '@')}</div>
        ${stars.map(([x, y, s], i) => `<div class="abs" style="left:${cx + x - s / 2}px;top:${cy + y - s / 2}px">${avatar(AV[i % AV.length], s, '')}</div>`).join('')}`
    })(),
  },
  clips: {
    head: ['Clip the best', ['mom', 'ents'], '.'],
    chips: ['✂️ Clips', '▶️ Post as Shorts'],
    sub: 'Clips of live streams, <b>posted as Shorts.</b>',
    art: `${panel('left:700px;top:90px;width:420px;height:300px;padding:0;overflow:hidden', `
        <div style="position:absolute;inset:0;background:linear-gradient(135deg,#2c3a8c,#1b2259)"></div>
        <div style="position:absolute;left:20px;top:20px">${pill('<span class="dot" style="background:#fff"></span>LIVE', `background:${RED};color:#fff;border:none`)}</div>
        <div style="position:absolute;left:20px;right:20px;bottom:26px;height:10px;border-radius:5px;background:rgba(255,255,255,0.18)">
          <div style="position:absolute;left:28%;width:14%;top:0;bottom:0;border-radius:5px;background:${BLUE}"></div>
          <div style="position:absolute;left:63%;width:11%;top:0;bottom:0;border-radius:5px;background:${RED}"></div>
        </div>
        <div style="position:absolute;left:50%;top:44%;transform:translate(-50%,-50%)" class="play"></div>`)}
      ${panel('left:940px;top:250px;width:190px;height:330px;padding:0;overflow:hidden;border-color:rgba(109,197,215,0.8)', `
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,#2a8fa8,#23396f)"></div>
        <div style="position:absolute;left:14px;top:14px">${pill('✂️ Clip', 'font-size:18px;padding:6px 12px')}</div>
        <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(0.8)" class="play"></div>
        <div style="position:absolute;left:16px;right:16px;bottom:22px">${line(120, 0.6)}${line(80, 0.4)}</div>`)}`,
  },
  live: {
    head: ['Live on', ['3', 'Speak'], '.'],
    chips: ['🔴 Streams', '🎙️ OpenPods'],
    sub: 'Streams and OpenPods show up here <b>the moment they start.</b>',
    art: (() => {
      const tile = (x, y, c, live, label) => panel(`left:${x}px;top:${y}px;width:200px;height:150px;padding:0;overflow:hidden`, `
        <div style="position:absolute;inset:0;background:${c}"></div>
        <div style="position:absolute;left:12px;top:12px">${live ? pill('<span class="dot" style="background:#fff"></span>LIVE', `background:${RED};color:#fff;border:none;font-size:16px;padding:5px 11px`) : pill('🎙️ OpenPod', 'font-size:16px;padding:5px 11px')}</div>
        <div style="position:absolute;left:12px;bottom:12px;display:flex;align-items:center;gap:8px">${avatar(AV[(x + y) % AV.length], 30)}<span class="t2" style="color:#fff">${label}</span></div>`)
      return [
        tile(735, 70, 'linear-gradient(135deg,#34408f,#1d2563)', true, '1.2k watching'),
        tile(955, 40, 'linear-gradient(135deg,#7a2f55,#2b2560)', false, '8 in the room'),
        tile(735, 240, 'linear-gradient(135deg,#1f6f86,#1d2563)', false, '3 speakers'),
        tile(955, 210, 'linear-gradient(135deg,#3a46a8,#262d71)', true, '420 watching'),
        tile(735, 410, 'linear-gradient(135deg,#2f3a85,#1a2054)', true, '95 watching'),
        tile(955, 380, 'linear-gradient(135deg,#6b3a8c,#262d71)', false, '12 in the room'),
      ].join('')
    })(),
  },
  explore: {
    head: ['Explore', ['3', 'Speak'], '.'],
    chips: ['🏷️ Topics', '🌍 Languages', '📍 Countries'],
    sub: 'Videos from all over 3Speak, <b>each with a short summary.</b>',
    art: (() => {
      const topics = [['🎮', 'Gaming'], ['🎵', 'Music'], ['🌲', 'Nature'], ['✈️', 'Travel'], ['🎨', 'Art'], ['🍽️', 'Food'], ['💻', 'Technology'], ['🎓', 'Education'], ['📷', 'Photography'], ['🐾', 'Pets'], ['🪙', 'Crypto'], ['🔬', 'Science']]
      return `<div class="abs" style="left:700px;top:40px;width:470px;display:flex;flex-wrap:wrap;gap:16px;transform:rotate(-6deg)">${topics.map(([e, n], i) => `<div class="topic" style="${i % 4 === 1 ? `border-color:${BLUE}` : ''}"><span class="te">${e}</span><span>${n}</span></div>`).join('')}</div>`
    })(),
  },
  witnesses: {
    head: ['Vote for', ['wit', 'nesses'], '.'],
    chips: ['🗳️ Up to 30 votes', '🔗 Hive'],
    sub: 'Witnesses run Hive. <b>Your vote picks who.</b>',
    art: panel('left:740px;top:60px;width:400px;height:510px;padding:28px', `
      <div class="eyebrow">WITNESS VOTING</div>
      ${[['#1', true], ['#2', true], ['#3', false], ['#4', true], ['#5', false]].map(([r, voted], i) => `
        <div class="row">${avatar(AV[i], 40)}<div style="flex:1"><div class="t1" style="font-size:20px">${r} witness</div>${line(120 - i * 8, 0.3)}</div>
        <div class="vote" style="${voted ? `background:${BLUE};border-color:${BLUE};color:#141a4a` : ''}">${voted ? '✓' : ''}</div></div>`).join('')}
      `),
  },
  downloads: {
    head: ['Watch', ['off', 'line'], '.'],
    chips: ['⬇️ Videos', '🎧 Audio'],
    sub: 'Saved in this browser, <b>to watch without a connection.</b>',
    art: panel('left:740px;top:70px;width:400px;height:490px;padding:28px', `
      <div style="display:flex;justify-content:space-between;align-items:center"><div class="eyebrow">DOWNLOADS</div>${pill('📴 Offline', 'font-size:16px;padding:5px 12px')}</div>
      ${[['#34408f', 'Video', 1], ['#7a2f55', 'Audio', 1], ['#1f6f86', 'Video', 0.62]].map(([c, kind, done]) => `
        <div class="row"><div style="width:96px;height:56px;border-radius:10px;background:${c};flex:none;position:relative"><div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(0.45)" class="play"></div></div>
        <div style="flex:1"><div class="t1" style="font-size:19px">${kind}</div><div style="height:6px;border-radius:3px;background:rgba(255,255,255,0.15);margin-top:8px"><div style="height:6px;border-radius:3px;width:${done * 100}%;background:${done === 1 ? BLUE : RED}"></div></div></div>
        <div class="vote" style="${done === 1 ? `background:${BLUE};border-color:${BLUE};color:#141a4a` : ''}">${done === 1 ? '✓' : '⬇'}</div></div>`).join('')}
      <div class="t2" style="margin-top:12px">Kept in this browser</div>`),
  },
  translate: {
    head: ['3Speak in your', ['lang', 'uage'], '.'],
    chips: ['🌍 21 languages', '✍️ Live when saved'],
    sub: 'Translators edit the text, and it <b>goes live for everyone.</b>',
    art: (() => {
      const bubbles = [['Hello', 720, 60, BLUE], ['Hola', 930, 110, null], ['Hallo', 760, 190, null], ['Bonjour', 960, 240, RED], ['Olá', 720, 330, null], ['Ciao', 920, 370, null], ['Привет', 760, 470, BLUE], ['Merhaba', 980, 490, null]]
      return bubbles.map(([t, x, y, c]) => `<div class="bubble abs" style="left:${x}px;top:${y}px;${c ? `border-color:${c}` : ''}">${t}</div>`).join('')
    })(),
  },
  'share-earn': {
    head: ['Share and', ['ea', 'rn'], '.'],
    chips: ['🔗 Your link', '💰 HBD'],
    sub: 'Share videos, invite people and <b>see what it earned you.</b>',
    art: [['1', '🎬', 'Pick a video', 70], ['2', '🔗', 'Share your link', 240], ['3', '💰', 'Earn HBD', 410]].map(([n, e, t, y], i) => panel(`left:${740 + i * 40}px;top:${y}px;width:340px;height:140px;padding:26px;display:flex;align-items:center;gap:22px;${i === 2 ? `border-color:${BLUE}` : ''}`, `
      <div class="step">${n}</div><div><div class="te" style="font-size:34px">${e}</div><div class="t1" style="font-size:26px;margin-top:6px">${t}</div></div>`)).join(''),
  },
  scripts: {
    head: ['Plan your', ['vid', 'eos'], '.'],
    chips: ['💡 Ideas', '📝 Scripts', '🎬 Shots'],
    sub: 'Keep every idea, write the script, <b>plan the shots.</b>',
    art: `${panel('left:710px;top:60px;width:250px;height:250px;padding:24px', `<div class="eyebrow">💡 IDEA</div><div class="t1" style="margin:14px 0 12px;font-size:22px">My next video</div>${line(180)}${line(150)}${line(170)}<div style="margin-top:16px">${pill('hook', 'font-size:15px;padding:4px 10px')} ${pill('title ideas', 'font-size:15px;padding:4px 10px')}</div>`)}
      ${panel('left:900px;top:140px;width:250px;height:280px;padding:24px;border-color:rgba(109,197,215,0.8)', `<div class="eyebrow">📝 SCRIPT</div>${['Hook', 'Intro', 'Part 1', 'Call to action'].map((h) => `<div class="t1" style="font-size:17px;margin-top:12px">${h}</div>${line(170, 0.28)}`).join('')}`)}
      ${panel('left:740px;top:370px;width:330px;height:200px;padding:22px', `<div class="eyebrow">🎬 SHOTS</div><div style="display:flex;gap:12px;margin-top:16px">${['#34408f', '#7a2f55', '#1f6f86'].map((c) => `<div style="width:88px;height:62px;border-radius:10px;background:${c}"></div>`).join('')}</div><div style="margin-top:14px">${line(240, 0.3)}</div>`)}`,
  },
  memberships: {
    head: ['Channel', ['member', 'ships'], '.'],
    chips: ['📅 Monthly', '🗓️ Yearly', '🎁 Perks'],
    sub: 'Your price, your perks. <b>Payments go straight to you.</b>',
    art: panel('left:750px;top:70px;width:380px;height:490px;padding:30px', `
      <div style="display:flex;align-items:center;gap:16px">${avatar(AV[2], 64)}<div><div class="t1">Your channel</div><div class="t2">Members only perks</div></div></div>
      <div class="join">Join</div>
      ${['Monthly', 'Yearly'].map((p, i) => `<div class="row" style="${i === 1 ? `border-color:${BLUE}` : ''}"><div class="t1" style="font-size:21px;flex:1">${p}</div><div class="t1" style="font-size:21px;color:${i ? BLUE : '#fff'}">${i ? '50' : '5'} HBD</div></div>`).join('')}
      ${['🏷️ Member look', '🎞️ Paid playlists'].map((p) => `<div class="t2" style="margin-top:14px;font-size:20px">${p}</div>`).join('')}`),
  },
  narrate: {
    head: ['Narrate', ['your ', 'post'], '.'],
    chips: ['📝 Your text', '🎧 Audio post'],
    sub: 'A synthetic voice reads your post out, <b>as an audio post.</b>',
    art: `${panel('left:710px;top:80px;width:260px;height:320px;padding:26px', `<div class="eyebrow">📝 YOUR POST</div><div class="t1" style="margin:14px 0;font-size:22px">My trip</div>${[200, 180, 205, 160, 190, 140, 196, 120].map((w) => line(w, 0.3)).join('')}`)}
      ${panel(`left:860px;top:300px;width:290px;height:230px;padding:26px;border-color:rgba(109,197,215,0.8)`, `<div class="eyebrow">🎧 AUDIO POST</div>
        <div style="display:flex;align-items:center;gap:4px;height:90px;margin-top:16px">${[18, 34, 52, 30, 64, 44, 76, 40, 58, 26, 48, 70, 36, 54, 22, 42, 60, 28].map((h, i) => `<div style="width:8px;border-radius:4px;height:${h}px;background:${i < 7 ? BLUE : 'rgba(255,255,255,0.4)'}"></div>`).join('')}</div>
        <div style="display:flex;align-items:center;gap:12px;margin-top:10px"><div class="play" style="transform:scale(0.55);margin:-14px"></div><span class="t2">2:14</span></div>`)}`,
  },
  'ad-wizard': {
    head: ['Make your', ['video ', 'ad'], '.'],
    chips: ['🎬 Editor', '📣 Your campaign'],
    sub: 'A short video ad for your campaign, <b>right in the browser.</b>',
    art: panel('left:710px;top:80px;width:440px;height:470px;padding:0;overflow:hidden', `
      <div style="height:250px;background:linear-gradient(135deg,#3a46a8,#262d71);position:relative">
        <div style="position:absolute;left:20px;top:18px">${pill('📣 Ad', `background:${RED};color:#fff;border:none;font-size:17px;padding:5px 12px`)}</div>
        <div style="position:absolute;left:24px;bottom:24px;display:flex;align-items:center;gap:12px">${avatar(AV[0], 44)}<div><div class="t1" style="font-size:20px">Your brand</div><div class="t2">Your slogan</div></div></div>
      </div>
      <div style="padding:22px">
        <div class="eyebrow">TIMELINE</div>
        ${[[0, 60, BLUE], [70, 110, RED], [30, 150, '#9b6be0']].map(([x, w, c]) => `<div style="position:relative;height:26px;margin-top:12px;border-radius:6px;background:rgba(255,255,255,0.08)"><div style="position:absolute;left:${x * 2}px;width:${w * 1.6}px;top:0;bottom:0;border-radius:6px;background:${c};opacity:0.85"></div></div>`).join('')}
        <div style="position:absolute;right:22px;bottom:22px">${pill('Use for my campaign', `background:${BLUE};color:#141a4a;border:none;font-size:17px;padding:7px 14px`)}</div>
      </div>`),
  },
  onboard: {
    head: ['Nostr videos', ['on ', '3Speak'], '.'],
    chips: ['🔑 Your Nostr key', '⚡ Automatic'],
    sub: 'Connect your key once. <b>New uploads come over by themselves.</b>',
    art: `${panel('left:720px;top:150px;width:170px;height:170px;padding:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px', '<div class="te" style="font-size:64px">🔑</div><div class="t2">Nostr key</div>')}
      <div class="abs t1" style="left:905px;top:205px;font-size:44px;color:${BLUE}">→</div>
      <div class="abs logo-big" style="left:970px;top:150px">${LOGO}</div>
      ${panel('left:760px;top:380px;width:360px;height:150px;padding:22px', `<div class="row" style="margin:0;border:none;padding:0">${avatar(AV[4], 44)}<div style="flex:1"><div class="t1" style="font-size:20px">New video</div><div class="t2">from your Nostr app</div></div><div class="vote" style="background:${BLUE};border-color:${BLUE};color:#141a4a">✓</div></div><div class="t2" style="margin-top:16px">Published on 3Speak</div>`)}`,
  },
  chat: {
    head: ['Chat on', ['3', 'Speak'], '.'],
    chips: ['💬 Messages', '#️⃣ Channels'],
    sub: 'Talk with people on Hive. <b>Sign in with your Hive account.</b>',
    art: panel('left:710px;top:60px;width:440px;height:510px;padding:0;overflow:hidden;display:flex', `
      <div style="width:130px;background:rgba(10,14,50,0.45);padding:18px 14px">${['# general', '# music', '# gaming', '# help'].map((c, i) => `<div class="t2" style="margin:10px 0;${i === 0 ? 'color:#fff;font-weight:700' : ''}">${c}</div>`).join('')}</div>
      <div style="flex:1;padding:20px;display:flex;flex-direction:column;gap:14px">
        ${[[0, 'Who is streaming tonight?'], [1, 'Me, at 8 UTC!'], [0, 'Nice, I will be there 🎉'], [1, 'Bring snacks']].map(([me, t], i) => `<div style="display:flex;gap:10px;align-items:flex-end;${me ? 'flex-direction:row-reverse' : ''}">${avatar(AV[i + 2], 34)}<div class="msg" style="${me ? `background:${BLUE};color:#141a4a` : ''}">${t}</div></div>`).join('')}
      </div>`),
  },
  about: {
    head: ['What is', ['3', 'Speak'], '?'],
    chips: ['🎬 Creators earn', '👀 Viewers earn too'],
    sub: 'The decentralized YouTube alternative <b>where creators and viewers earn.</b>',
    art: `${panel('left:700px;top:90px;width:450px;height:300px;padding:0;overflow:hidden', `
        <div style="position:absolute;inset:0;background:linear-gradient(135deg,#34408f,#1b2259)"></div>
        <div style="position:absolute;left:50%;top:45%;transform:translate(-50%,-50%)" class="play"></div>
        <div style="position:absolute;left:20px;right:20px;bottom:22px;height:8px;border-radius:4px;background:rgba(255,255,255,0.2)"><div style="width:58%;height:8px;border-radius:4px;background:${RED}"></div></div>`)}
      ${panel(`left:760px;top:420px;width:180px;height:120px;padding:20px;border-color:rgba(109,197,215,0.8)`, `<div class="te" style="font-size:34px">🎬</div><div class="t1" style="font-size:19px;margin-top:8px">Creators earn</div>`)}
      ${panel('left:960px;top:420px;width:180px;height:120px;padding:20px', `<div class="te" style="font-size:34px">👀</div><div class="t1" style="font-size:19px;margin-top:8px">Viewers earn</div>`)}`,
  },
  stories: {
    head: ['Stories on', ['3', 'Speak'], '.'],
    chips: ['⏱️ 24 hours', '👆 Swipe to the next'],
    sub: 'Shorts and stories, <b>one creator after another.</b>',
    art: `<div class="abs" style="left:720px;top:40px;display:flex;gap:16px">${AV.slice(0, 5).map((c, i) => `<div class="ring" style="${i === 0 ? `border-color:${RED}` : ''}">${avatar(c, 62)}</div>`).join('')}</div>
      ${panel('left:820px;top:150px;width:250px;height:440px;padding:0;overflow:hidden', `
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,#2a8fa8,#23396f)"></div>
        <div style="position:absolute;left:14px;right:14px;top:14px;display:flex;gap:6px">${[1, 1, 0.4, 0].map((f) => `<div style="flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,0.3)"><div style="height:5px;border-radius:3px;width:${f * 100}%;background:#fff"></div></div>`).join('')}</div>
        <div style="position:absolute;left:16px;top:34px;display:flex;align-items:center;gap:8px">${avatar(AV[0], 32)}<span class="t1" style="font-size:16px">@creator</span><span class="t2" style="font-size:15px">5h</span></div>
        <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)" class="play"></div>`)}`,
  },
  // /ideas (2026-12-28): one idea short, as the feed shows it, with the topics beside it.
  ideas: {
    head: ['Ideas on', ['3', 'Speak'], '.'],
    chips: ['💡 One idea each', '🎯 Your topics'],
    sub: 'Short how-to videos <b>you can try today.</b>',
    art: `<div class="abs" style="left:705px;top:120px;display:flex;flex-direction:column;gap:14px">${['🌱 Gardening', '🍳 Food', '🎵 Music'].map((t, i) => pill(t, i === 0 ? `border-color:${BLUE};background:rgba(109,197,215,0.22)` : '')).join('')}</div>
      ${panel('left:880px;top:40px;width:290px;height:550px;padding:0;overflow:hidden;background:#0e0f14', `
        <div style="position:absolute;left:18px;right:18px;top:18px;display:flex;gap:6px">${[1, 1, 0.5, 0, 0].map((f) => `<div style="flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,0.25)"><div style="height:5px;border-radius:3px;width:${f * 100}%;background:#fff"></div></div>`).join('')}</div>
        <div style="position:absolute;left:18px;top:38px;display:flex;align-items:center;gap:8px"><span style="background:${RED};color:#fff;font-size:13px;font-weight:800;letter-spacing:0.08em;padding:3px 8px;border-radius:4px">IDEA</span><span style="font-size:13px;font-weight:800;letter-spacing:0.1em">HOW TO</span></div>
        <div style="position:absolute;left:18px;right:18px;top:120px;border-radius:16px;background:#f4f1ec;padding:22px 20px">
          <div style="width:40px;height:40px;border-radius:20px;background:${RED};color:#fff;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800">2</div>
          <div style="margin-top:14px;font-size:34px;line-height:1.02;font-weight:800;color:#0e0f14;letter-spacing:-0.02em">RINSE, THEN SOAK</div>
          <div style="margin-top:12px;font-size:17px;font-weight:600;color:#3a3d48">A spoonful of seeds, overnight</div>
        </div>
        <div style="position:absolute;left:18px;right:18px;top:375px;border-radius:16px;background:${RED};padding:18px 20px">
          <div style="font-size:12px;font-weight:800;letter-spacing:0.1em">TRY IT TODAY</div>
          <div style="margin-top:6px;font-size:24px;line-height:1.05;font-weight:800">SOAK A SPOONFUL TONIGHT</div>
        </div>`)}`,
  },
  watched: {
    head: ['Your watch', ['hist', 'ory'], '.'],
    chips: ['🔒 Only you', '▶️ Videos and Shorts'],
    sub: 'Everything you watched on 3Speak. <b>Only you can see it.</b>',
    art: panel('left:740px;top:70px;width:400px;height:490px;padding:28px', `
      <div style="display:flex;justify-content:space-between;align-items:center"><div class="eyebrow">WATCHED</div><div class="te" style="font-size:26px">🔒</div></div>
      ${[['#34408f', 'Today'], ['#7a2f55', 'Today'], ['#1f6f86', 'Yesterday']].map(([c, when], i) => `
        <div class="row"><div style="width:110px;height:62px;border-radius:10px;background:${c};flex:none;position:relative"><div style="position:absolute;left:0;bottom:0;height:5px;width:${[100, 64, 100, 40][i]}%;background:${RED};border-radius:0 0 0 10px"></div></div>
        <div style="flex:1">${line(150, 0.5)}${line(100, 0.3)}<div class="t2" style="font-size:16px;margin-top:6px">${when}</div></div></div>`).join('')}`),
  },
}

// ── The page ────────────────────────────────────────────────────────────────

function headline([plain, [red, blue], end]) {
  return `${plain}<br><span style="color:${RED}">${red}</span><span style="color:${BLUE}">${blue}</span>${end}`
}

function page(card) {
  const font = (w) => `@font-face{font-family:'Inter Tight';font-weight:${w};src:url('file://${FONTS}/inter-tight-latin-${w}-normal.woff2') format('woff2')}`
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${[500, 600, 700, 800].map(font).join('\n')}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;height:630px;overflow:hidden;font-family:'Inter Tight',sans-serif;color:#fff;position:relative;
  background-color:#141a4a;
  background-image:radial-gradient(circle at 87% 12%, rgba(86,124,194,0.55) 0%, rgba(86,124,194,0) 40%),
    radial-gradient(circle at 4% 105%, rgba(150,52,112,0.55) 0%, rgba(150,52,112,0) 30%),
    linear-gradient(100deg, #131947 0%, #1b2259 35%, #29317c 70%, #2e397d 100%)}
.abs{position:absolute}
.badge{position:absolute;left:80px;top:62px;width:84px;height:84px;border-radius:42px;background:${LOGO_NAVY};border:2px solid rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(5,8,30,0.4)}
.badge svg{width:56px;height:49px}
.left{position:absolute;left:80px;top:150px;width:600px;height:400px;display:flex;flex-direction:column;justify-content:center}
h1{font-size:82px;font-weight:800;line-height:1.02;letter-spacing:-0.025em}
.chips{display:flex;gap:14px;margin-top:30px;flex-wrap:wrap}
.chip{display:flex;align-items:center;gap:10px;height:52px;padding:0 22px;border-radius:26px;border:2px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.07);font-size:23px;font-weight:700}
.sub{margin-top:30px;font-size:28px;font-weight:500;color:${LAVENDER};line-height:1.3}
.sub b{color:#fff;font-weight:700}
.site{position:absolute;left:80px;top:552px;font-size:30px;font-weight:700;color:${LAVENDER}}
.panel{position:absolute;border-radius:28px;background:rgba(20,26,74,0.78);border:2px solid rgba(255,255,255,0.18);box-shadow:0 30px 70px rgba(5,8,30,0.45)}
.eyebrow{font-size:15px;font-weight:700;letter-spacing:0.12em;color:${LAVENDER};opacity:0.85}
.t1{font-size:24px;font-weight:700;color:#fff}
.t2{font-size:18px;font-weight:500;color:${LAVENDER}}
.ln{height:10px;border-radius:5px;background:#fff;margin-top:10px}
.av{border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;border:3px solid rgba(255,255,255,0.85)}
.tag{display:inline-flex;align-items:center;gap:8px;border-radius:999px;border:2px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.1);font-size:18px;font-weight:700;padding:6px 14px;color:#fff}
.dot{width:12px;height:12px;border-radius:6px;display:inline-block}
.play{width:84px;height:84px;border-radius:42px;background:${RED};display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(5,8,30,0.4)}
.play::after{content:'';margin-left:8px;border-left:30px solid #fff;border-top:19px solid transparent;border-bottom:19px solid transparent}
.bars{display:flex;align-items:flex-end;gap:9px;height:140px}
.bars div{flex:1;border-radius:6px 6px 2px 2px}
.stat{flex:1;border-radius:16px;background:rgba(255,255,255,0.07);padding:14px}
.stat .n{font-size:32px;font-weight:800}
.stat .l{font-size:16px;color:${LAVENDER};margin-top:2px}
.row{display:flex;align-items:center;gap:14px;margin-top:18px;padding:12px 14px;border-radius:16px;border:2px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04)}
.vote{width:36px;height:36px;border-radius:18px;border:2px solid rgba(255,255,255,0.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;flex:none}
.topic{display:flex;align-items:center;gap:12px;height:76px;padding:0 24px;border-radius:20px;background:rgba(20,26,74,0.8);border:2px solid rgba(255,255,255,0.18);font-size:24px;font-weight:700;box-shadow:0 16px 40px rgba(5,8,30,0.35)}
.te img{height:1em;width:1em}
.topic .te{font-size:32px;display:flex}
.bubble{padding:16px 28px;border-radius:26px 26px 26px 8px;background:rgba(20,26,74,0.82);border:2px solid rgba(255,255,255,0.22);font-size:34px;font-weight:800;box-shadow:0 16px 40px rgba(5,8,30,0.35)}
.step{width:64px;height:64px;border-radius:32px;background:${LOGO_NAVY};border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800;flex:none}
.join{margin:26px 0 8px;height:54px;border-radius:12px;border:2px solid ${RED};color:#fff;font-size:22px;font-weight:800;display:flex;align-items:center;justify-content:center}
.msg{max-width:220px;padding:12px 16px;border-radius:18px;background:rgba(255,255,255,0.1);font-size:17px;font-weight:600}
.ring{padding:4px;border-radius:50%;border:4px solid ${BLUE}}
.logo-big{width:170px;height:170px;border-radius:85px;background:${LOGO_NAVY};border:3px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 30px 70px rgba(5,8,30,0.45)}
.logo-big svg{width:110px;height:95px}
img.emoji{height:1em;width:1em;vertical-align:-0.12em}
</style></head><body>
<div class="badge">${LOGO}</div>
<div class="left">
  <h1>${headline(card.head)}</h1>
  <div class="chips">${card.chips.map((c) => `<div class="chip">${c}</div>`).join('')}</div>
  <div class="sub">${card.sub}</div>
</div>
<div class="site">3speak.tv</div>
${card.art}
</body></html>`
}

// Every emoji as a Twemoji picture (the drawn cards use the same set).
const TWEMOJI_SCRIPT = `(${async (base) => {
  const re = /(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*)/gu
  const code = (s) => {
    const t = s.includes('\u200d') ? s : s.replace(/\ufe0f/g, '')
    return Array.from(t, (c) => c.codePointAt(0).toString(16)).join('-')
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  const waits = []
  for (const node of nodes) {
    if (!re.test(node.nodeValue)) continue
    re.lastIndex = 0
    const frag = document.createDocumentFragment()
    let last = 0
    for (const m of node.nodeValue.matchAll(re)) {
      frag.append(node.nodeValue.slice(last, m.index))
      const img = document.createElement('img')
      img.className = 'emoji'
      img.src = `${base}/${code(m[0])}.svg`
      waits.push(new Promise((ok) => { img.onload = ok; img.onerror = ok }))
      frag.append(img)
      last = m.index + m[0].length
    }
    frag.append(node.nodeValue.slice(last))
    node.replaceWith(frag)
  }
  await Promise.all(waits)
}})(${JSON.stringify(TWEMOJI)})`

async function main() {
  const names = process.argv.slice(2)
  const todo = names.length ? names : Object.keys(CARDS)
  for (const n of todo) if (!CARDS[n]) throw new Error(`no card "${n}" (have: ${Object.keys(CARDS).join(', ')})`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-static-'))
  const browser = await chromium.launch()
  try {
    const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } })
    for (const name of todo) {
      const file = path.join(tmp, `${name}.html`)
      fs.writeFileSync(file, page(CARDS[name]))
      await pg.goto(`file://${file}`)
      await pg.evaluate(TWEMOJI_SCRIPT)
      await pg.evaluate(() => document.fonts.ready)
      const out = path.join(OUT, `${name}.jpg`)
      await pg.screenshot({ path: out, type: 'jpeg', quality: 88 })
      console.log(`${name}.jpg ${Math.round(fs.statSync(out).size / 1024)} KB`)
    }
  } finally {
    await browser.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

main().catch((err) => { console.error(err); process.exit(1) })
