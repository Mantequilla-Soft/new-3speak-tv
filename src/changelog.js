// 3Speak changelog (preview). NEWEST FIRST. One entry per commit to preview.
// Each `version` must line up with the APP_VERSION bumps in version.js.
// Entry `summary` should be 1–5 sentences, simple and user-facing — when a feature
// changes, name the button/page (and route) so people know where to find it.
//
// NOTE: production users start at the 1.0.0 baseline, so every entry sits ABOVE
// 1.0.0 — that way they see all of these when develop is pushed to production.
//
// Every entry has a `category`: the page or part of 3Speak it changes, one of
// CHANGELOG_CATEGORIES (the "what's new" popup groups by it). Labels are in the
// locales under app.changelog.categories.<key>. 'general' is for changes across
// the whole site (speed, navigation, the look of everything).
export const CHANGELOG_CATEGORIES = [
  'home', 'watch', 'comments', 'shorts', 'stories', 'editor', 'upload', 'audio', 'podcasts', 'live',
  'profile', 'groups', 'playlists', 'tips', 'ads', 'chat', 'notifications', 'leaderboard', 'sharing',
  'account', 'settings', 'general',
];

export const CHANGELOG = [
  {
    version: '2.0.372',
    category: 'upload',
    date: '2027-01-01',
    summary: 'New Content plan page: put your Scripts ideas on a calendar next to scheduled posts, premieres and what went out, set how often you want to post per week or per month, and add it to your calendar app.',
  },
  {
    version: '2.0.370',
    category: 'settings',
    date: '2027-01-01',
    summary: 'New experimental eye control: press things on 3Speak just by looking at them. Turn it on in Settings, General.',
  },
  {
    version: '2.0.369',
    category: 'upload',
    date: '2026-12-30',
    summary: 'New Subtitles step when you upload a video: play it, type what is said, and we translate your lines into other languages.',
  },
  {
    version: '2.0.368',
    category: 'account',
    date: '2026-12-30',
    summary: 'Your wallet now shows which points you can spend right away and which are still being confirmed.',
  },
  {
    version: '2.0.366',
    category: 'live',
    date: '2026-12-30',
    summary: 'In a live prediction on your phone, you now see when your points are still being confirmed.',
  },
  {
    version: '2.0.365',
    category: 'live',
    date: '2026-12-30',
    summary: 'Tap the boost goal on a live stream to send a boost, and see your balance before you send.',
  },
  {
    version: '2.0.364',
    category: 'live',
    date: '2026-12-30',
    summary: 'In a live chat, the badge someone wears now sits on their avatar.',
  },
  {
    version: '2.0.363',
    category: 'live',
    date: '2026-12-30',
    summary: 'Sending a message in a live chat on your phone now closes the keyboard, and the stream fills the screen again.',
  },
  {
    version: '2.0.362',
    category: 'live',
    date: '2026-12-30',
    summary: 'In fullscreen on a phone, the live chat is no longer covered by a dark layer, and you can scroll it.',
  },
  {
    version: '2.0.361',
    category: 'live',
    date: '2026-12-30',
    summary: 'The button to turn on a live stream\'s sound is now on the player, where you can see it.',
  },
  {
    version: '2.0.360',
    category: 'live',
    date: '2026-12-30',
    summary: 'Fullscreen on a live stream now turns your phone sideways and stays in fullscreen.',
  },
  {
    version: '2.0.359',
    category: 'general',
    date: '2026-12-30',
    summary: 'Red and cyan are a little deeper across 3Speak, so text and buttons are easier to read.',
  },
  {
    version: '2.0.358',
    category: 'comments',
    date: '2026-12-30',
    summary: 'Adding a picture to a comment? You can now describe it for people who can\'t see it.',
  },
  {
    version: '2.0.357',
    category: 'general',
    date: '2026-12-30',
    summary: '3Speak is now easier to use with just a keyboard, from the video player to the menus.',
  },
  {
    version: '2.0.356',
    category: 'settings',
    date: '2026-12-30',
    summary: 'New Simple layout: fewer things on the page and larger text. Switch any time under Layout in the menu or in Settings.',
  },
  {
    version: '2.0.355',
    category: 'upload',
    date: '2026-12-30',
    summary: 'YouTube imports now keep trying longer when YouTube blocks a download, so fewer of them fail.',
  },
  {
    version: '2.0.349',
    category: 'settings',
    date: '2026-12-29',
    summary: 'Each strip at the top of Home, like Continue watching or Premieres coming up, can now be switched off in Settings, on the Feed tab.',
  },
  {
    version: '2.0.348',
    category: 'playlists',
    date: '2026-12-28',
    summary: 'Idea shorts have a Save button now: keep the ones you like in your playlists, where they show in their own Ideas row.',
  },
  {
    version: '2.0.347',
    category: 'profile',
    date: '2026-12-28',
    summary: 'Typing a username without the @, like 3speak.tv/tibfox, now takes you straight to that profile.',
  },
  {
    version: '2.0.346',
    category: 'shorts',
    date: '2026-12-28',
    summary: '3speak.tv/ideas now opens the Shorts feed right on its Ideas tab, and a shared /ideas link gets its own preview picture.',
  },
  {
    version: '2.0.340',
    category: 'watch',
    date: '2026-12-28',
    summary: 'In fullscreen, Vote, Comment, Share, Save and More now sit in a small row above the timeline at the bottom right; Vote, Share and Save work without leaving fullscreen.',
  },
  {
    version: '2.0.339',
    category: 'general',
    date: '2026-12-28',
    summary: 'The feedback popup now shows its stars clearly in dark mode and tells you when a rating is still missing.',
  },
  {
    version: '2.0.338',
    category: 'shorts',
    date: '2026-12-28',
    summary: 'Idea shorts now show the interest they were made for, like Photography or DIY & Crafts, at the top of the player.',
  },
  {
    version: '2.0.337',
    category: 'general',
    date: '2026-12-28',
    summary: 'Rest the mouse on Shorts, Audio or Groups in the top bar to jump straight to one of their tabs, such as Ideas or New uploads.',
  },
  {
    version: '2.0.336',
    category: 'watch',
    date: '2026-12-27',
    summary: "Save the best part of a video: press Save this part, add one line and collect it in a stash others can follow. New stashes and quote cards show on the home page and on profiles. You'll find it with Clip, React and Share & earn under the new Extras button.",
  },
  {
    version: '2.0.335',
    category: 'shorts',
    date: '2026-12-27',
    summary: 'New in Shorts: quick how-to Ideas with subtitles, in their own tab and between other shorts. Share your take on any of them.',
  },
  {
    version: '2.0.333',
    category: 'watch',
    date: '2026-12-26',
    summary: 'Creators can now turn their own video into a Short: open More on its watch page and pick Post as Short.',
  },
  {
    version: '2.0.332',
    category: 'watch',
    date: '2026-12-24',
    summary: 'You can now rotate a video that lies on its side: open Edit, go to Media and turn it left or right. No new upload needed.',
  },
  {
    version: '2.0.331',
    category: 'audio',
    date: '2026-12-22',
    summary: "The Audio page now opens on this week's audio instead of this month's. Your other filters stay as they are.",
  },
  {
    version: '2.0.330',
    category: 'account',
    date: '2026-12-22',
    summary: 'The Wallet page keeps room for the weekly quests and the helper score while they load, so the helper score no longer fills the whole row for a moment.',
  },
  {
    version: '2.0.329',
    category: 'playlists',
    date: '2026-12-22',
    summary: 'Shorts and snaps in playlists now show their titles, on the playlist page and in the playlist rows on profiles.',
  },
  {
    version: '2.0.328',
    category: 'account',
    date: '2026-12-21',
    summary: 'The account menu keeps a place for your points balance while it loads, so the helper score no longer jumps across.',
  },
  {
    version: '2.0.327',
    category: 'general',
    date: '2026-12-21',
    summary: 'The Create menu groups its tiles under Upload / Streaming, Plan / Edit and Others, and remembers the tab you used last.',
  },
  {
    version: '2.0.326',
    category: 'upload',
    date: '2026-12-21',
    summary: 'When a YouTube import fails, the page shows the YouTube Studio download steps again instead of placeholder text.',
  },
  {
    version: '2.0.325',
    category: 'upload',
    date: '2026-12-21',
    summary: 'Video import says up front that only public, non-age-restricted videos can be imported, and marks age-restricted YouTube videos.',
  },
  {
    version: '2.0.324',
    category: 'upload',
    date: '2026-12-21',
    summary: "Storyboard frames can now be drawn: sketch with a pen, arrows and boxes on blank paper or over the frame's picture.",
  },
  {
    version: '2.0.322',
    category: 'upload',
    date: '2026-12-21',
    summary: 'Scripts now explains itself: a guide on the Scripts page, a tour and an example plan show how to plan, share and film a video.',
  },
  {
    version: '2.0.321',
    category: 'live',
    date: '2026-12-21',
    summary: 'Stream recordings with no Hive post can now be unlisted: in Studio (/draft), press Edit and choose Unlisted.',
  },
  {
    version: '2.0.320',
    category: 'home',
    date: '2026-12-21',
    summary: "For you and Following on Home now have a Watched videos filter: show or hide videos you've already seen in just that feed.",
  },
  {
    version: '2.0.319',
    category: 'upload',
    date: '2026-12-21',
    summary: 'Every upload progress bar now names the server your file is going to, in small under the bar, so a slow upload is easier to report.',
  },
  {
    version: '2.0.318',
    category: 'watch',
    date: '2026-12-20',
    summary: 'Double tap the left or right side of a video to skip 10 seconds back or forward; keep tapping to skip further.',
  },
  {
    version: '2.0.317',
    category: 'upload',
    date: '2026-12-20',
    summary: 'Scripts has a Mood board tab: search free Wikimedia Commons photos, add your own, colours and notes, and copy the credits.',
  },
  {
    version: '2.0.316',
    category: 'sharing',
    date: '2026-12-20',
    summary: 'Shared links to recaps, sounds, text posts, topics, wallets, the Hive galaxy and other pages now show a preview picture of their own.',
  },
  {
    version: '2.0.314',
    category: 'upload',
    date: '2026-12-20',
    summary: 'Video uploads now go to the 3Speak upload server that answers fastest for you, instead of a random one.',
  },
  {
    version: '2.0.312',
    category: 'upload',
    date: '2026-12-20',
    summary: 'New Scripts page: plan videos from idea to script, shot list and storyboard, alone or with others, then record or upload from it.',
  },
  {
    version: '2.0.311',
    category: 'account',
    date: '2026-12-20',
    summary: 'Your wallet now shows your helper score beside the weekly quests: how much helping other creators lifts your own videos.',
  },
  {
    version: '2.0.310',
    category: 'account',
    date: '2026-12-20',
    summary: 'Videos from Pro creators now play without the 3Speak logo, and Up next on them shows their own videos first.',
  },
  {
    version: '2.0.309',
    category: 'profile',
    date: '2026-12-20',
    summary: 'Pro creators can now download their channel and video stats as a CSV file.',
  },
  {
    version: '2.0.308',
    category: 'account',
    date: '2026-12-20',
    summary: 'Pro members can now give a friend a free day of 3Speak Pro once a month, from the wallet.',
  },
  {
    version: '2.0.307',
    category: 'account',
    date: '2026-12-20',
    summary: 'Pro members now pay 20% less for badges and frames in the points shop.',
  },
  {
    version: '2.0.306',
    category: 'account',
    date: '2026-12-20',
    summary: '3Speak Pro members now earn up to 25% more points, and can promote one video free every week.',
  },
  {
    version: '2.0.305',
    category: 'account',
    date: '2026-12-20',
    summary: 'The Free vs Pro table in your wallet now lists every Pro perk, with a new Points tab.',
  },
  {
    version: '2.0.304',
    category: 'account',
    date: '2026-12-20',
    summary: 'Send and Receive now sit on the HIVE, HBD and channel points tiles in your wallet, instead of beside the total.',
  },
  {
    version: '2.0.303',
    category: 'account',
    date: '2026-12-20',
    summary: 'Your wallet now has two tabs, General and Activity; General shows balances, quests, points and 3Speak Pro in one column.',
  },
  {
    version: '2.0.302',
    category: 'account',
    date: '2026-12-20',
    summary: 'The 3Speak Pro panel in your wallet now shows a Free vs Pro table of what each plan gets.',
  },
  {
    version: '2.0.301',
    category: 'account',
    date: '2026-12-20',
    summary: 'Get 3Speak Pro now has its own button in the account menu, under your points; its x hides it on this device.',
  },
  {
    version: '2.0.300',
    category: 'sharing',
    date: '2026-12-20',
    summary: 'You can now put HIVE or 3Speak Points into a Share & earn pool, not just HBD. Sharers are paid in the same currency.',
  },
  {
    version: '2.0.297',
    category: 'profile',
    date: '2026-12-19',
    summary: "Sort a channel's Content tab by date, views, votes, rewards, comments or title with the new Sort by menu.",
  },
  {
    version: '2.0.296',
    category: 'profile',
    date: '2026-12-19',
    summary: 'Channel pages now have a Show more button under every shortened list, so you can see more videos, Shorts and posts right there.',
  },
  {
    version: '2.0.295',
    category: 'account',
    date: '2026-12-19',
    summary: 'The account menu has (i) buttons that explain voting power, resource credits, points and your helper score.',
  },
  {
    version: '2.0.294',
    category: 'account',
    date: '2026-12-19',
    summary: 'Helping other creators (long comments on 3Speak, remixes, boosts, tags) now lifts your own videos up to 33%. See your score in the account menu.',
  },
  {
    version: '2.0.293',
    category: 'tips',
    date: '2026-12-19',
    summary: 'Weekly quests now rotate through 11 goals, including comments, uploads, remixes, audio and hypes.',
  },
  {
    version: '2.0.292',
    category: 'tips',
    date: '2026-12-18',
    summary: 'Sending and spending points works again for everyone; it no longer fails with "Points cannot be spent right now".',
  },
  {
    version: '2.0.291',
    category: 'watch',
    date: '2026-12-16',
    summary: "Captions in fullscreen on phones now sit at the bottom of the screen and only move up while the player controls show.",
  },
  {
    version: '2.0.289',
    category: 'playlists',
    date: '2026-12-15',
    summary: "Audio playlists keep each track's own cover art; the playlist cover now only fills in for tracks without one.",
  },
  {
    version: '2.0.288',
    category: 'home',
    date: '2026-12-14',
    summary: "The New videos and Continue watching strips on Home now have their own Hide button, no need to open them first.",
  },
  {
    version: '2.0.287',
    category: 'home',
    date: '2026-12-14',
    summary: "Upcoming premieres on Home now sit in a compact strip beside the other cards, and Hide keeps them away until a new one is announced.",
  },
  {
    version: '2.0.284',
    category: 'upload',
    date: '2026-12-13',
    summary: "Uploading from a Nostr app? Open blossom.3speak.tv and sign in with your Nostr key once: your videos then go up on 3Speak by themselves.",
  },
  {
    version: '2.0.283',
    category: 'account',
    date: '2026-12-13',
    summary: "Logged in with a Hive wallet before this update? Tap the new \"Finish logging in\" offer once to save your points and progress to your account.",
  },
  {
    version: '2.0.282',
    category: 'account',
    date: '2026-12-13',
    summary: "Logging in with Keychain, HiveAuth or another Hive wallet now signs you in to 3Speak too, and you stay signed in as long as you keep using it.",
  },
  {
    version: '2.0.281',
    category: 'live',
    date: '2026-12-11',
    summary: "Phone studio: a new Rotate button switches your stream between upright and sideways, and the picture now fills the whole screen.",
  },
  {
    version: '2.0.280',
    category: 'account',
    date: '2026-12-11',
    summary: "Uploaded from a Nostr app or a partner forum? A new page helps you get your own Hive account for your videos.",
  },
  {
    version: '2.0.279',
    category: 'comments',
    date: '2026-12-11',
    summary: "Comments with unusual code in them now show as plain text, which keeps pages safe and readable for everyone.",
  },
  {
    version: '2.0.275',
    category: 'upload',
    date: '2026-12-10',
    summary: "\"Make it smaller to upload faster\" now stands out on the upload page, and big phone videos no longer fail when shrinking.",
  },
  {
    version: '2.0.274',
    category: 'upload',
    date: '2026-12-09',
    summary: "Big video? The new \"Make it smaller\" button shrinks it right in your browser, so it uploads much faster.",
  },
  {
    version: '2.0.273',
    category: 'profile',
    date: '2026-12-09',
    summary: "Edit profile is now split into tabs: Profile, Linked profiles, Support links and Lightning.",
  },
  {
    version: '2.0.272',
    category: 'ads',
    date: '2026-12-09',
    summary: "Creating an ad on /advertise is shorter: the pitch is only needed when 3Speak makes the ad, and Book again starts from your last booking.",
  },
  {
    version: '2.0.271',
    category: 'sharing',
    date: '2026-12-09',
    summary: "The new Earn page gathers share pools, your referral and invite links, and the Share & earn switch. Open it from Earn in your account menu or wallet.",
  },
  {
    version: '2.0.270',
    category: 'profile',
    date: '2026-12-09',
    summary: "Your linked profiles, support pages and Lightning address are now edited in one place: Edit profile on your channel.",
  },
  {
    version: '2.0.269',
    category: 'settings',
    date: '2026-12-09',
    summary: "Settings has five clear tabs (General, Feed, Money, Privacy & data, About), and links like /settings/feed open a tab directly.",
  },
  {
    version: '2.0.268',
    category: 'shorts',
    date: '2026-12-09',
    summary: "The Shorts side buttons are tidier: Tip, Remix, Promote, Edit and Report now sit under More, and one info card shows at a time.",
  },
  {
    version: '2.0.267',
    category: 'audio',
    date: '2026-12-09',
    summary: "Uploading audio skips the separate mode and playlist steps; you pick both while filling in the post.",
  },
  {
    version: '2.0.266',
    category: 'general',
    date: '2026-12-09',
    summary: "Wallet actions sit on each coin, and going live asks Solo or Group in one place.",
  },
  {
    version: '2.0.265',
    category: 'home',
    date: '2026-12-09',
    summary: "Home's first tab is now called \"For you\", and the old Trending, New and Following pages open the matching Home tab.",
  },
  {
    version: '2.0.264',
    category: 'watch',
    date: '2026-12-09',
    summary: "Each action on the watch page shows up once, and announced live streams can be voted on from the stream page.",
  },
  {
    version: '2.0.263',
    category: 'profile',
    date: '2026-12-09',
    summary: "Profiles have six tabs instead of up to fourteen. Videos, Shorts, Audio and Streams sit together under Content.",
  },
  {
    version: '2.0.262',
    category: 'upload',
    date: '2026-12-09',
    summary: "Uploading takes three steps instead of five, with the thumbnail preview and chapters right on the details step.",
  },
  {
    version: '2.0.261',
    category: 'upload',
    date: '2026-12-09',
    summary: "The Create menu now has four choices, and uploading starts by picking Video, Short or Story, so each lands in the right place.",
  },
  {
    version: '2.0.259',
    category: 'general',
    date: '2026-12-08',
    summary: 'Updates, the points intro and prompts like installing the app now arrive as small toasts you tap to open, and wait in your notifications.',
  },
  {
    version: '2.0.257',
    category: 'shorts',
    date: '2026-12-08',
    summary: "On your own Shorts, Edit now opens the Shorts editor, and the result replaces the Short's video instead of posting a new one.",
  },
  {
    version: '2.0.256',
    category: 'chat',
    date: '2026-12-08',
    summary: 'Sending a picture in Chat works again: when the main image host is busy, it now goes up to 3Speak\'s own image server instead of failing.',
  },
  {
    version: '2.0.255',
    category: 'watch',
    date: '2026-12-07',
    summary: 'More like this under a video now finds videos on the same subject, based on what the video is actually about.',
  },
  {
    version: '2.0.254',
    category: 'home',
    date: '2026-12-07',
    summary: 'Speaky AI keeps your chat for 24 hours and can hand it to the 3Speak team, who answer you in a private chat group.',
  },
  {
    version: '2.0.253',
    category: 'home',
    date: '2026-12-07',
    summary: 'New Speaky AI chat button on Home: ask short questions about 3Speak, Hive or Magi, or ask it to find videos for you.',
  },
  {
    version: '2.0.252',
    category: 'shorts',
    date: '2026-12-06',
    summary: "Points shop frames now show around creators' avatars in the Shorts row on Home and in the Shorts player.",
  },
  {
    version: '2.0.251',
    category: 'general',
    date: '2026-12-06',
    summary: 'Search results now use the same cards as the home feed, with audio as a compact list.',
  },
  {
    version: '2.0.250',
    category: 'settings',
    date: '2026-12-06',
    summary: 'New Safe search and Kids-safe switches in Settings for search, topic pages and More like this.',
  },
  {
    version: '2.0.249',
    category: 'watch',
    date: '2026-12-06',
    summary: 'Videos without chapters now get automatic ones, so you can jump straight to each part.',
  },
  {
    version: '2.0.248',
    category: 'watch',
    date: '2026-12-06',
    summary: 'Videos now have an About tab next to the transcript, with a summary and key points, plus a More like this row.',
  },
  {
    version: '2.0.247',
    category: 'general',
    date: '2026-12-06',
    summary: 'Browse videos by topic at /topic/music and more, or by country and language at /explore.',
  },
  {
    version: '2.0.246',
    category: 'general',
    date: '2026-12-06',
    summary: "New Smart search on the search page finds videos by what they're about, in any language.",
  },
  {
    version: '2.0.245',
    category: 'account',
    date: '2026-12-06',
    summary: '3Speak Pro now sits at the top of your wallet, beside your balances, and no longer flickers while it loads.',
  },
  {
    version: '2.0.244',
    category: 'leaderboard',
    date: '2026-12-06',
    summary: 'The leaderboard has a new look: pick Video, Streaming, Stories or Points from tiles, and the Streaming boards are back.',
  },
  {
    version: '2.0.243',
    category: 'upload',
    date: '2026-12-05',
    summary: 'After recording a video reaction, a popup lets you set its thumbnail, rewards, beneficiaries and NSFW before posting.',
  },
  {
    version: '2.0.242',
    category: 'comments',
    date: '2026-12-05',
    summary: "A comment's page shows its buttons in a row under it, no longer lists its video reactions twice and has no video timestamp field.",
  },
  {
    version: '2.0.241',
    category: 'shorts',
    date: '2026-12-05',
    summary: 'Video reactions in Shorts now show the comment or Short they reply to; tap it to open the original.',
  },
  {
    version: '2.0.240',
    category: 'comments',
    date: '2026-12-05',
    summary: 'Vertical video reactions in comments now play in a full-height vertical player.',
  },
  {
    version: '2.0.239',
    category: 'audio',
    date: '2026-12-05',
    summary: 'Tap a podcast in search or the charts to see its description and newest episodes before you follow it.',
  },
  {
    version: '2.0.238',
    category: 'audio',
    date: '2026-12-05',
    summary: 'Covers of outside podcasts show again in search results and the charts.',
  },
  {
    version: '2.0.237',
    category: 'comments',
    date: '2026-12-05',
    summary: 'Video reactions to comments are now recorded vertical and posted as Shorts; only reactions to landscape videos can be regular videos.',
  },
  {
    version: '2.0.236',
    category: 'general',
    date: '2026-12-03',
    summary: 'Avatar frames from the points shop now show on creator chips across the site, including Shorts.',
  },
  {
    version: '2.0.235',
    category: 'account',
    date: '2026-12-03',
    summary: 'Your points balance updates when you come back to the tab.',
  },
  {
    version: '2.0.234',
    category: 'account',
    date: '2026-12-03',
    summary: '3SP you buy on the Magi DEX or get from a Magi wallet now show in your points balance and history.',
  },
  {
    version: '2.0.233',
    category: 'shorts',
    date: '2026-12-03',
    summary: 'The emoji and GIF picker in Shorts comments now opens on top of the page, so it is never cut off.',
  },
  {
    version: '2.0.232',
    category: 'upload',
    date: '2026-12-03',
    summary: 'The thumbnail editor now has a Close button, and "Use this thumbnail" lights up once you change something.',
  },
  {
    version: '2.0.231',
    category: 'upload',
    date: '2026-12-03',
    summary: 'When a Short joins the weekly challenge, its challenge tag now stays pinned in the details until you switch the challenge off.',
  },
  {
    version: '2.0.230',
    category: 'general',
    date: '2026-12-03',
    summary: "Accounts on Hive's official blacklist are now hidden everywhere on 3Speak: videos, Shorts, comments, profiles, chat and more.",
  },
  {
    version: '2.0.229',
    category: 'watch',
    date: '2026-12-02',
    summary: 'Hype now has its own button next to Reblog on the watch page, and the More menu opens upwards when there is no room below it.',
  },
  {
    version: '2.0.228',
    category: 'leaderboard',
    date: '2026-12-02',
    summary: 'New Points boards on the Leaderboard: who holds the most points, and who earned the most in the chosen time range.',
  },
  {
    version: '2.0.227',
    category: 'account',
    date: '2026-12-02',
    summary: 'Sending or spending points now tells you when it can take up to a minute to go through.',
  },
  {
    version: '2.0.226',
    category: 'stories',
    date: '2026-12-02',
    summary: 'The Pro mark and worn badges on the Home stories row are no longer cut off at the corner.',
  },
  {
    version: '2.0.225',
    category: 'account',
    date: '2026-12-02',
    summary: 'Accounts with reputation above 60 now get a reminder when their witness votes go unused or to inactive witnesses.',
  },
  {
    version: '2.0.224',
    category: 'account',
    date: '2026-12-02',
    summary: 'New Witness voting page under Community: your votes, active witnesses and inactive votes in tabs, with one-tap removal of inactive votes.',
  },
  {
    version: '2.0.222',
    category: 'profile',
    date: '2026-12-01',
    summary: 'The badge you wear now shows on your avatar everywhere on 3Speak, in place of the Pro mark.',
  },
  {
    version: '2.0.221',
    category: 'upload',
    date: '2026-12-01',
    summary: 'Publishing a video now earns 50 points, a Short 25.',
  },
  {
    version: '2.0.220',
    category: 'profile',
    date: '2026-12-01',
    summary: 'More badges, animated avatar frames and a try-it-on preview in the points shop.',
  },
  {
    version: '2.0.219',
    category: 'account',
    date: '2026-12-01',
    summary: 'Sending points with Keychain no longer fails with a sign-in error; Keychain asks you to sign in once instead.',
  },
  {
    version: '2.0.218',
    category: 'sharing',
    date: '2026-12-01',
    summary: 'Anyone can now put HBD on a video with "Share & earn" in its More menu, so the people who share it bring it more viewers.',
  },
  {
    version: '2.0.217',
    category: 'sharing',
    date: '2026-12-01',
    summary: 'New Share & earn page (/share-earn): share videos that have an HBD pool with your own link and earn HBD for the real views you bring.',
  },
  {
    version: '2.0.216',
    category: 'general',
    date: '2026-12-01',
    summary: "The cookie banner now also asks before saving which ads you saw recently, so if you accepted it before, you'll see it once more.",
  },
  {
    version: '2.0.215',
    category: 'general',
    date: '2026-12-01',
    summary: 'The data page now lists every keyed IP hash we keep and when it goes, and no longer says 3Speak has no ads.',
  },
  {
    version: '2.0.214',
    category: 'profile',
    date: '2026-11-30',
    summary: 'Your own AI-flagged videos and Shorts now always show for you, even with "Hide AI-generated" turned on.',
  },
  {
    version: '2.0.213',
    category: 'general',
    date: '2026-11-29',
    summary: 'More pages now show loading placeholders instead of a spinner, including podcasts, profiles, playlists, live and the watch page.',
  },
  {
    version: '2.0.212',
    category: 'general',
    date: '2026-11-29',
    summary: 'Covers and thumbnails now show the same dither pattern while their image loads.',
  },
  {
    version: '2.0.211',
    category: 'general',
    date: '2026-11-29',
    summary: 'Loading placeholders now fill with a flickering ░▒▓ dither pattern while content loads.',
  },
  {
    version: '2.0.210',
    category: 'shorts',
    date: '2026-11-29',
    summary: 'Tap the 3Speak logo on the Shorts loading screen to go straight to the home screen.',
  },
  {
    version: '2.0.209',
    category: 'shorts',
    date: '2026-11-29',
    summary: 'Reopening the app on Shorts is much faster: the short you were watching now loads with one quick lookup.',
  },
  {
    version: '2.0.207',
    category: 'notifications',
    date: '2026-11-28',
    summary: 'Points you earn now show up in the notification bell, and what you have seen there stays seen on your other devices too.',
  },
  {
    version: '2.0.202',
    category: 'upload',
    date: '2026-11-28',
    summary: 'Paste a chapter list like "0:00 Intro" into your description and it fills in your chapters, even after you go back and change it.',
  },
  {
    version: '2.0.201',
    category: 'settings',
    date: '2026-11-28',
    summary: 'New setting: hide warm-up users, so posts from new members not on Hive yet stay out of your feeds and Shorts.',
  },
  {
    version: '2.0.200',
    category: 'home',
    date: '2026-11-28',
    summary: 'Use points to promote a video, bid for the home spotlight, publish one more today, or ask a creator for a video.',
  },
  {
    version: '2.0.199',
    category: 'live',
    date: '2026-11-28',
    summary: 'In live streams, use points to highlight a message, have it read aloud, suggest a poll, back a challenge or redeem channel rewards.',
  },
  {
    version: '2.0.198',
    category: 'tips',
    date: '2026-11-28',
    summary: 'New points shop: a day of Pro, name colours, badges, frames and themes, streak freezes and more, for you or as a gift.',
  },
  {
    version: '2.0.197',
    category: 'tips',
    date: '2026-11-28',
    summary: '3Speak Points: earn them in many more ways, send them to anyone, and see your balance in the wallet and the account menu.',
  },
  {
    version: '2.0.183',
    category: 'general',
    date: '2026-11-27',
    summary: 'Descriptions and comments with @mentions, #hashtags or links now read in the order they were written.',
  },
  {
    version: '2.0.182',
    category: 'upload',
    date: '2026-11-25',
    summary: 'Free accounts can upload as much as they like; past the daily publish limit the studio suggests the next free time to schedule.',
  },
  {
    version: '2.0.181',
    category: 'home',
    date: '2026-11-25',
    summary: "The Shorts challenge on Home can be hidden until next week's challenge, and is now in the account menu too.",
  },
  {
    version: '2.0.180',
    category: 'shorts',
    date: '2026-11-24',
    summary: 'Shorts open faster after a refresh or from a shared link, and no longer wait on extra Shorts that are slow to load.',
  },
  {
    version: '2.0.179',
    category: 'home',
    date: '2026-11-24',
    summary: 'The Follow Feed has a Sort by menu: Recommended or Newest first, and it remembers your choice.',
  },
  {
    version: '2.0.177',
    category: 'shorts',
    date: '2026-11-23',
    summary: 'The comment box in Shorts comments now uses the full width while you type, with the emoji, GIF and other buttons below it.',
  },
  {
    version: '2.0.176',
    category: 'watch',
    date: '2026-11-23',
    summary: 'Promote this video now says when prices or your balance could not load, with a Retry button, instead of showing … forever.',
  },
  {
    version: '2.0.175',
    category: 'ads',
    date: '2026-11-23',
    summary: 'Saying No thanks to getting paid for watching no longer asks your wallet to sign, and the question now has a close button.',
  },
  {
    version: '2.0.174',
    category: 'settings',
    date: '2026-11-23',
    summary: 'Typing 3speak.tv/settings now opens Settings, and Continue where I left off never opens 3Speak on a page that does not exist.',
  },
  {
    version: '2.0.173',
    category: 'audio',
    date: '2026-11-23',
    summary: 'Free accounts can now upload audio up to 20 minutes long instead of 15, and Pro still has no length limit.',
  },
  {
    version: '2.0.172',
    category: 'watch',
    date: '2026-11-23',
    summary: '"More videos" under a video now keeps loading as you scroll, on phones too, instead of stopping after a few rows.',
  },
  {
    version: '2.0.171',
    category: 'shorts',
    date: '2026-11-22',
    summary: 'Shorts made for the weekly challenge now show the week\'s theme, and the challenge page lets you look back at earlier weeks.',
  },
  {
    version: '2.0.169',
    category: 'shorts',
    date: '2026-11-22',
    summary: 'Weekly Shorts challenge: a new theme every week, on Home and on the challenge page. Join with one switch; the team checks every entry.',
  },
  {
    version: '2.0.168',
    category: 'shorts',
    date: '2026-11-22',
    summary: 'After you post a video of 5 to 30 minutes, turn any moment of it into a Short in the Shorts editor. The Short links back to the full video.',
  },
  {
    version: '2.0.167',
    category: 'upload',
    date: '2026-11-22',
    summary: 'Free plan batch imports now publish one video per day instead of failing, and the batch form explains how that works.',
  },
  {
    version: '2.0.166',
    category: 'shorts',
    date: '2026-11-22',
    summary: "Shorts from this video now offers one Short per chapter, each starting with the chapter's first minute.",
  },
  {
    version: '2.0.165',
    category: 'shorts',
    date: '2026-11-22',
    summary: 'Shorts cut from the same episode or video show "Part 2 of 4" and a Next part button, no playlist needed.',
  },
  {
    version: '2.0.164',
    category: 'stories',
    date: '2026-11-22',
    summary: 'Tease as Story: make a 24h Story that links to your video or counts down to your premiere.',
  },
  {
    version: '2.0.163',
    category: 'watch',
    date: '2026-11-22',
    summary: "Quote cards: tap a line in a video's transcript to post it as a picture snap that links to that moment.",
  },
  {
    version: '2.0.162',
    category: 'audio',
    date: '2026-11-22',
    summary: 'Publish as audio: creators can post their own video again as an audio episode, straight from the watch page.',
  },
  {
    version: '2.0.161',
    category: 'live',
    date: '2026-11-22',
    summary: "Stream hosts can turn their stream's highlights into chapters, and join up to four clips into one recap Short.",
  },
  {
    version: '2.0.160',
    category: 'watch',
    date: '2026-11-22',
    summary: 'Videos, episodes and posts now show a "Made from this" row with the clips, audiograms, remixes and reactions made from them.',
  },
  {
    version: '2.0.159',
    category: 'home',
    date: '2026-11-22',
    summary: 'The Groups tab on Home now shows the busiest groups this week, as many as fit the panel, instead of filling up with quiet groups you joined.',
  },
  {
    version: '2.0.158',
    category: 'upload',
    date: '2026-11-22',
    summary: 'Logging out of HiveSigner now really clears an expired login, so signing back in fixes the "session has expired" upload error.',
  },
  {
    version: '2.0.157',
    category: 'audio',
    date: '2026-11-22',
    summary: 'With the screen off, the audio queue now goes on to the next track by itself instead of stopping.',
  },
  {
    version: '2.0.156',
    category: 'upload',
    date: '2026-11-22',
    summary: 'Uploads that go up in several parts no longer crash the upload page while the progress bar fills.',
  },
  {
    version: '2.0.155',
    category: 'account',
    date: '2026-11-22',
    summary: 'Buying 3Speak Pro with HiveAuth after a Butter Auth login now shows the QR code to scan or tap.',
  },
  {
    version: '2.0.154',
    category: 'account',
    date: '2026-11-22',
    summary: 'The account menu is tidier: your places as tiles, everything else in three folders, and a moon button for the theme.',
  },
  {
    version: '2.0.150',
    category: 'account',
    date: '2026-11-20',
    summary: '3Speak Pro is 30% off for Cyber Week, 22 to 30 November: every plan, the day pass included.',
  },
  {
    version: '2.0.149',
    category: 'home',
    date: '2026-11-20',
    summary: 'Live tab on Home: while nobody is live, it shows the newest stream recording of each creator.',
  },
  {
    version: '2.0.148',
    category: 'live',
    date: '2026-11-20',
    summary: 'In the phone studio, star your favourite cameras and name them yourself. Your phone also remembers whether you stream upright or sideways.',
  },
  {
    version: '2.0.147',
    category: 'live',
    date: '2026-11-20',
    summary: 'Streaming from a phone, the new Camera button lists your lenses (wide, main, zoom) and zoom out goes below 1× where your phone allows.',
  },
  {
    version: '2.0.146',
    category: 'live',
    date: '2026-11-20',
    summary: 'The phone stream studio is tidier: overlays sit with polls, Mirror and Rotate share one button, and the connection button opens quality.',
  },
  {
    version: '2.0.145',
    category: 'live',
    date: '2026-11-20',
    summary: 'On a phone, the stream studio picture now fills the whole screen, upright or sideways, with the controls floating over it.',
  },
  {
    version: '2.0.144',
    category: 'general',
    date: '2026-11-20',
    summary: 'Automations can now narrate every new written post and publish it as an audio post.',
  },
  {
    version: '2.0.143',
    category: 'podcasts',
    date: '2026-11-20',
    summary: 'New: Narrate a post. A synthetic voice reads your written post out, and you publish it as an audio post with a link back to the original.',
  },
  {
    version: '2.0.142',
    category: 'audio',
    date: '2026-11-19',
    summary: 'Writing a comment in the full audio player on a phone, the comment box now stays above the keyboard.',
  },
  {
    version: '2.0.141',
    category: 'live',
    date: '2026-11-19',
    summary: 'On a phone, the stream studio has a Rotate button to go live in landscape, with the controls on the right edge and their panels opening beside them.',
  },
  {
    version: '2.0.140',
    category: 'playlists',
    date: '2026-11-19',
    summary: 'Playlists with outside podcast shows can now be filtered by show, and by season within a show.',
  },
  {
    version: '2.0.139',
    category: 'audio',
    date: '2026-11-19',
    summary: 'With your phone locked, the audio queue moves on to the next episode by itself, and Play starts a track again if it failed to load.',
  },
  {
    version: '2.0.138',
    category: 'live',
    date: '2026-11-19',
    summary: 'Watching a stream on a phone, tap Fullscreen or turn your phone: the stream fills the screen with the chat in a column you can fold away.',
  },
  {
    version: '2.0.137',
    category: 'home',
    date: '2026-11-19',
    summary: 'On phones and tablets, the welcome for new visitors opens as a sheet over the page instead of hiding behind the Spotlight.',
  },
  {
    version: '2.0.136',
    category: 'live',
    date: '2026-11-19',
    summary: 'After a stream, the OBS chat dock leads you to the clips your viewers made, ready to post as Shorts.',
  },
  {
    version: '2.0.135',
    category: 'live',
    date: '2026-11-19',
    summary: 'The OBS chat dock has a 3Speak header, and its dropdowns are readable in the dark panel.',
  },
  {
    version: '2.0.134',
    category: 'live',
    date: '2026-11-19',
    summary: "A stream's boost goal shows in the corner the host chose, and on phones the stream title no longer hides under the chat box.",
  },
  {
    version: '2.0.133',
    category: 'live',
    date: '2026-11-19',
    summary: 'Stream volume sits in the bottom-right corner of the player again, and the slider appears when you hover over it.',
  },
  {
    version: '2.0.132',
    category: 'live',
    date: '2026-11-19',
    summary: 'On phones, polls and predictions float over the stream: drag them anywhere, close them to a chip, and they tuck away once you vote.',
  },
  {
    version: '2.0.131',
    category: 'general',
    date: '2026-11-19',
    summary: 'Pull down at the top of any page on a phone or tablet to reload it.',
  },
  {
    version: '2.0.130',
    category: 'live',
    date: '2026-11-19',
    summary: 'Stream templates can set a boost goal, and the template editor is split into Details, Audience, Boosts and Recording tabs.',
  },
  {
    version: '2.0.129',
    category: 'live',
    date: '2026-11-19',
    summary: 'The OBS chat dock can run polls, predictions, raids and boost settings, with its own link that can be reset.',
  },
  {
    version: '2.0.128',
    category: 'live',
    date: '2026-11-19',
    summary: "A stream page notices when the stream ends: the live badge and clock go away, or it moves to the stream's post.",
  },
  {
    version: '2.0.127',
    category: 'live',
    date: '2026-11-19',
    summary: 'Viewers can set the volume of live streams, or mute them, and the setting is remembered on their device.',
  },
  {
    version: '2.0.126',
    category: 'live',
    date: '2026-11-19',
    summary: 'After a stream ends, Back home goes to the home page, and stream pages are no longer reopened on your next visit.',
  },
  {
    version: '2.0.125',
    category: 'live',
    date: '2026-11-19',
    summary: 'Hosts can place the studio countdown in any corner or the middle of the picture.',
  },
  {
    version: '2.0.124',
    category: 'live',
    date: '2026-11-19',
    summary: 'Poll and prediction results stay in the stream chat and fold to one line after five minutes.',
  },
  {
    version: '2.0.123',
    category: 'live',
    date: '2026-11-19',
    summary: 'Boosting a stream while logged in with ButrAuth now opens the wallet prompt instead of failing with "not logged in".',
  },
  {
    version: '2.0.122',
    category: 'live',
    date: '2026-11-19',
    summary: 'On phones, the live chat under a stream is only as tall as its messages instead of leaving a large empty box.',
  },
  {
    version: '2.0.121',
    category: 'upload',
    date: '2026-11-19',
    summary: "Pick the language spoken in your video when uploading. It's saved with the post so viewers can find videos in their language later.",
  },
  {
    version: '2.0.120',
    category: 'settings',
    date: '2026-11-19',
    summary: 'Data saver in Settings: no video previews and videos start at 360p. It turns on by itself on slow connections or when your phone saves data.',
  },
  {
    version: '2.0.119',
    category: 'live',
    date: '2026-11-19',
    summary: "Channel points movements now show in the wallet's Activity list under a new Points tab, opened from the points card.",
  },
  {
    version: '2.0.118',
    category: 'live',
    date: '2026-11-19',
    summary: 'Recordings of live streams carry a small VOD badge on their thumbnails, so you can tell them apart from regular uploads.',
  },
  {
    version: '2.0.117',
    category: 'live',
    date: '2026-11-19',
    summary: "Smoother OBS streams: your OBS video now goes out as you send it, and viewers whose browser can't play it switch to a compatible player.",
  },
  {
    version: '2.0.116',
    category: 'general',
    date: '2026-11-18',
    summary: 'Simpler Create menu: pick Video, Audio, Streams or Others first, then what to make, with a Back button to go back.',
  },
  {
    version: '2.0.115',
    category: 'live',
    date: '2026-11-18',
    summary: 'Channel points: earn them by watching, chatting, streaming, raids, battles and boosts, spend them on boosts, and see them in your wallet.',
  },
  {
    version: '2.0.114',
    category: 'live',
    date: '2026-11-18',
    summary: 'Tidier stream studio: each panel has sub-tabs with the main tools first, stream health has its own tab, and boost history sits in Boosts.',
  },
  {
    version: '2.0.113',
    category: 'playlists',
    date: '2026-11-18',
    summary: 'Video playlists have an Embed button too: one player for the whole playlist on any website or in a Hive post.',
  },
  {
    version: '2.0.112',
    category: 'playlists',
    date: '2026-11-18',
    summary: 'Playlist embed popup has a For Hive tab with a link that Hive apps like Ecency show as the playlist player in posts and waves.',
  },
  {
    version: '2.0.111',
    category: 'live',
    date: '2026-11-17',
    summary: 'Show your phone or tablet screen in the stream studio: a short guide for your computer and phone shows how to mirror it, then you share the window.',
  },
  {
    version: '2.0.110',
    category: 'live',
    date: '2026-11-17',
    summary: 'Removed the record-and-download option: when the stream is replaced by a video, you can download that video afterwards.',
  },
  {
    version: '2.0.109',
    category: 'live',
    date: '2026-11-17',
    summary: 'Boost goals show as a small card in the top right by default, or anywhere else you pick in the create form or the Boosts tab.',
  },
  {
    version: '2.0.108',
    category: 'live',
    date: '2026-11-17',
    summary: 'Stream studio: the ticker can run along the top or the bottom.',
  },
  {
    version: '2.0.107',
    category: 'live',
    date: '2026-11-17',
    summary: 'Stream studio: the side panel has vertical tabs, Overlays and Boosts among them, and slides away when you go live (pin it to keep it open).',
  },
  {
    version: '2.0.106',
    category: 'audio',
    date: '2026-11-17',
    summary: 'Turn your published audio episodes into a video podcast right from the episode page, no editor export needed.',
  },
  {
    version: '2.0.105',
    category: 'live',
    date: '2026-11-17',
    summary: 'Set your boost goal while setting up your stream, so the goal bar is there from the first minute.',
  },
  {
    version: '2.0.104',
    category: 'live',
    date: '2026-11-17',
    summary: 'Pro streamers can restream to Restream.io, Kick and any platform with a server URL and stream key, not only YouTube and Twitch.',
  },
  {
    version: '2.0.103',
    category: 'live',
    date: '2026-11-17',
    summary: 'Live captions are now a Pro feature, and each caption line finishes as a proper sentence with punctuation.',
  },
  {
    version: '2.0.102',
    category: 'account',
    date: '2026-11-17',
    summary: 'Accounts without linked profiles get a one-time tip to link YouTube and others and import their content.',
  },
  {
    version: '2.0.101',
    category: 'upload',
    date: '2026-11-17',
    summary: 'Share rewards: raise the 3Speak and encoder shares with − and + if you want to give more.',
  },
  {
    version: '2.0.100',
    category: 'settings',
    date: '2026-11-17',
    summary: 'Settings → About now lets you pick the Hive node: automatic, one of the known nodes, or your own.',
  },
  {
    version: '2.0.99',
    category: 'audio',
    date: '2026-11-17',
    summary: 'Transcripts of audio recordings are much better now: proper sentences with punctuation and capitals.',
  },
  {
    version: '2.0.98',
    category: 'profile',
    date: '2026-11-16',
    summary: 'Curation pages now show only votes cast on 3Speak, counted from today.',
  },
  {
    version: '2.0.97',
    category: 'upload',
    date: '2026-11-16',
    summary: 'Remixes, clips and Shorts with a 3Speak sound now give the original creator 15% of their rewards (less further back in a remix chain, at least 5%).',
  },
  {
    version: '2.0.96',
    category: 'watch',
    date: '2026-11-16',
    summary: 'A collab video shows every co-creator on the player, each with a Follow button.',
  },
  {
    version: '2.0.95',
    category: 'profile',
    date: '2026-11-16',
    summary: 'Profiles have a Curation tab showing what the channel voted for.',
  },
  {
    version: '2.0.94',
    category: 'watch',
    date: '2026-11-16',
    summary: "The player's quality menu has a button for the keyboard shortcut list.",
  },
  {
    version: '2.0.93',
    category: 'groups',
    date: '2026-11-16',
    summary: 'Polls work in snap comments and replies too.',
  },
  {
    version: '2.0.92',
    category: 'comments',
    date: '2026-11-16',
    summary: "Focus mode turns a comment box into a typewriter page, with a warm light, the video's picture behind it and optional background music.",
  },
  {
    version: '2.0.91',
    category: 'comments',
    date: '2026-11-16',
    summary: 'Every comment and post box is now one editor: comments open compact, with a button for the full editor with formatting.',
  },
  {
    version: '2.0.90',
    category: 'watch',
    date: '2026-11-16',
    summary: 'The player size button is gone; theater mode gives you the bigger player.',
  },
  {
    version: '2.0.89',
    category: 'shorts',
    date: '2026-11-16',
    summary: 'Tap the series line on a Short to see every part and jump to any of them.',
  },
  {
    version: '2.0.88',
    category: 'general',
    date: '2026-11-16',
    summary: 'The Powered by Hive link at the bottom of the site now shows the Hive logo.',
  },
  {
    version: '2.0.87',
    category: 'settings',
    date: '2026-11-16',
    summary: '3Speak now opens on the page you were last on, with a short loading spinner; returning visitors are asked once.',
  },
  {
    version: '2.0.86',
    category: 'audio',
    date: '2026-11-16',
    summary: 'A new title on an audio post now reaches the cards, search and RSS feeds within seconds, however old the post is.',
  },
  {
    version: '2.0.85',
    category: 'settings',
    date: '2026-11-16',
    summary: 'Settings: "Open Shorts on start" is gone; 3Speak opens on Home, or where you left off if you turn that on.',
  },
  {
    version: '2.0.84',
    category: 'settings',
    date: '2026-11-16',
    summary: 'Settings: "Continue where I left off" now sits with the language on the General card, and "Shorts inside the feeds" moved to Feed.',
  },
  {
    version: '2.0.83',
    category: 'settings',
    date: '2026-11-16',
    summary: 'Settings, General: Continue where I left off opens 3Speak on the page you were last on, saved on this device only.',
  },
  {
    version: '2.0.82',
    category: 'podcasts',
    date: '2026-11-15',
    summary: 'Record an OpenPods show as a podcast episode, with chapters.',
  },
  {
    version: '2.0.81',
    category: 'live',
    date: '2026-11-15',
    summary: 'Streamers can tap the connection pill for stream health; quality adjusts on a weak upload.',
  },
  {
    version: '2.0.80',
    category: 'live',
    date: '2026-11-15',
    summary: 'Phones held upright get a vertical version of landscape streams.',
  },
  {
    version: '2.0.79',
    category: 'live',
    date: '2026-11-15',
    summary: 'The stream studio adds lower thirds, a ticker, a countdown, fades and a be right back screen.',
  },
  {
    version: '2.0.78',
    category: 'live',
    date: '2026-11-15',
    summary: 'Live battles: two streamers side by side, and the boosts decide who wins.',
  },
  {
    version: '2.0.77',
    category: 'live',
    date: '2026-11-15',
    summary: 'Streamers can raid: send their viewers on to another live 3Speak stream.',
  },
  {
    version: '2.0.76',
    category: 'shorts',
    date: '2026-11-15',
    summary: "Post a viewer's clip as a Short and they get 30% of its rewards; post your own clip and the host gets 50%.",
  },
  {
    version: '2.0.75',
    category: 'live',
    date: '2026-11-15',
    summary: 'After your stream, see who clipped what and post the clips as Shorts from the new Your stream clips page.',
  },
  {
    version: '2.0.74',
    category: 'live',
    date: '2026-11-15',
    summary: 'Clip any live stream; without DVR your clip is ready when the stream ends.',
  },
  {
    version: '2.0.73',
    category: 'live',
    date: '2026-11-15',
    summary: 'Streamers can run polls and predictions; viewers vote or stake channel points, not money.',
  },
  {
    version: '2.0.72',
    category: 'live',
    date: '2026-11-15',
    summary: "Live chat keeps its recent messages after a reload, and a stream's replay shows its chat.",
  },
  {
    version: '2.0.71',
    category: 'live',
    date: '2026-11-15',
    summary: 'Show your phone or tablet screen live: in the stream studio, open Add source, then Phone or tablet screen, and use a free app.',
  },
  {
    version: '2.0.70',
    category: 'live',
    date: '2026-11-15',
    summary: 'Live streams now stay smooth for big audiences and weak connections; those viewers see the stream a few seconds later.',
  },
  {
    version: '2.0.69',
    category: 'general',
    date: '2026-11-15',
    summary: 'Feedback: you can now attach a screenshot (pick an image or paste one), and only the 3Speak team sees it.',
  },
  {
    version: '2.0.68',
    category: 'general',
    date: '2026-11-15',
    summary: 'Warm-up like counts, replies and authors now load even when the nearest checker server has a hiccup.',
  },
  {
    version: '2.0.67',
    category: 'general',
    date: '2026-11-15',
    summary: 'A Powered by Hive link to hive.io now sits at the bottom of the site.',
  },
  {
    version: '2.0.66',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Remove your background without a green screen.',
  },
  {
    version: '2.0.65',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Captions on audiograms.',
  },
  {
    version: '2.0.64',
    category: 'editor',
    date: '2026-11-15',
    summary: 'The editor suggests chapters.',
  },
  {
    version: '2.0.63',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Remove filler words and long pauses in one go.',
  },
  {
    version: '2.0.62',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Edit a recording by deleting words from its transcript.',
  },
  {
    version: '2.0.61',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Looks and filters in the Shorts editor.',
  },
  {
    version: '2.0.60',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Text outlines, word-by-word animation and title templates in the Shorts editor.',
  },
  {
    version: '2.0.59',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Transitions between clips in the Shorts editor.',
  },
  {
    version: '2.0.58',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Speed, slow motion, freeze frames, keyframes and auto zoom-ins in the Shorts editor.',
  },
  {
    version: '2.0.57',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Keyboard shortcuts in the editor: press ? to see them.',
  },
  {
    version: '2.0.56',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Busy render servers put your render in line instead of failing.',
  },
  {
    version: '2.0.55',
    category: 'editor',
    date: '2026-11-15',
    summary: 'The editor opens much faster.',
  },
  {
    version: '2.0.54',
    category: 'editor',
    date: '2026-11-15',
    summary: 'Undo in the editor no longer skips an edit and goes back 200 steps.',
  },
  {
    version: '2.0.53',
    category: 'editor',
    date: '2026-11-15',
    summary: 'The editor now speaks your language.',
  },
  {
    version: '2.0.52',
    category: 'podcasts',
    date: '2026-11-15',
    summary: 'Turn a whole podcast episode into a video with captions and speaker names.',
  },
  {
    version: '2.0.51',
    category: 'upload',
    date: '2026-11-15',
    summary: 'The editor makes landscape, square and classic videos up to 10 minutes.',
  },
  {
    version: '2.0.50',
    category: 'profile',
    date: '2026-11-15',
    summary: 'Your video stats suggest Short clips from the parts viewers replay and talk about.',
  },
  {
    version: '2.0.49',
    category: 'comments',
    date: '2026-11-15',
    summary: 'Comments from known bots no longer show up.',
  },
  {
    version: '2.0.48',
    category: 'audio',
    date: '2026-11-15',
    summary: 'Your history now lists what you listened to, podcasts included.',
  },
  {
    version: '2.0.47',
    category: 'general',
    date: '2026-11-15',
    summary: 'On your phone, install 3Speak as an app.',
  },
  {
    version: '2.0.46',
    category: 'audio',
    date: '2026-11-15',
    summary: 'The next track in your queue now plays with the screen locked, and you can vote from the audio player.',
  },
  {
    version: '2.0.45',
    category: 'shorts',
    date: '2026-11-15',
    summary: "Tap a Short's sound to see every Short using it, or use it yourself; its creator gets 5%.",
  },
  {
    version: '2.0.44',
    category: 'watch',
    date: '2026-11-15',
    summary: 'Download videos to watch offline.',
  },
  {
    version: '2.0.43',
    category: 'audio',
    date: '2026-11-15',
    summary: 'Play any video as audio, with queue and lock-screen controls.',
  },
  {
    version: '2.0.42',
    category: 'shorts',
    date: '2026-11-15',
    summary: 'Group your Shorts into a numbered series with a Next part button.',
  },
  {
    version: '2.0.41',
    category: 'upload',
    date: '2026-11-15',
    summary: 'Season and episode numbers, drafts, and scheduled audio posts.',
  },
  {
    version: '2.0.40',
    category: 'podcasts',
    date: '2026-11-15',
    summary: 'Podcast feeds now carry seasons, chapters, transcripts, soundbites and your live streams.',
  },
  {
    version: '2.0.39',
    category: 'audio',
    date: '2026-11-15',
    summary: 'Drag on the audio timeline to move through a track.',
  },
  {
    version: '2.0.38',
    category: 'upload',
    date: '2026-11-15',
    summary: 'List a scheduled video as a premiere, with a countdown and live chat.',
  },
  {
    version: '2.0.37',
    category: 'watch',
    date: '2026-11-15',
    summary: 'Theater mode, a loop button and more keyboard shortcuts on the watch page (press ? to see them).',
  },
  {
    version: '2.0.36',
    category: 'account',
    date: '2026-11-15',
    summary: 'Power up and down, savings, conversions and delegations, all in your Wallet.',
  },
  {
    version: '2.0.35',
    category: 'watch',
    date: '2026-11-15',
    summary: 'After you vote, see what your vote added; your curator page lists your picks and rewards.',
  },
  {
    version: '2.0.34',
    category: 'tips',
    date: '2026-11-15',
    summary: 'Boost videos, Shorts and audio with a message, in HIVE, HBD or Lightning.',
  },
  {
    version: '2.0.33',
    category: 'upload',
    date: '2026-11-15',
    summary: 'Add a collaborator when you publish: the video shows on both channels and the payout is shared.',
  },
  {
    version: '2.0.32',
    category: 'groups',
    date: '2026-11-15',
    summary: 'Add a poll to a video, Short, comment or Community post; votes are on Hive, so PeakD and Ecency show the same poll.',
  },
  {
    version: '2.0.31',
    category: 'notifications',
    date: '2026-11-15',
    summary: 'Pick All, Highlights or Off per creator, and get notified when someone you follow goes live.',
  },
  {
    version: '2.0.30',
    category: 'live',
    date: '2026-11-15',
    summary: 'Streamers can set a Boost goal and get an alert for every boost.',
  },
  {
    version: '2.0.29',
    category: 'profile',
    date: '2026-11-15',
    summary: 'Stats show your earnings per day by source, with CSV downloads.',
  },
  {
    version: '2.0.28',
    category: 'comments',
    date: '2026-11-15',
    summary: 'New Comment inbox: all unanswered comments on your posts in one place, ready to reply.',
  },
  {
    version: '2.0.27',
    category: 'profile',
    date: '2026-11-15',
    summary: 'Your stats now show impressions, click-through rate and where viewers found your videos.',
  },
  {
    version: '2.0.26',
    category: 'home',
    date: '2026-11-15',
    summary: 'Continue watching on Home: the videos you left part way, with how far you got. It shows when you take part in viewer rewards, and the x removes a video from it.',
  },
  {
    version: '2.0.25',
    category: 'upload',
    date: '2026-11-15',
    summary: 'The importer is now "Import your content": click a tile to select it.',
  },
  {
    version: '2.0.24',
    category: 'podcasts',
    date: '2026-11-15',
    summary: 'Automatic podcast import: new episodes of your feed become audio posts on their own.',
  },
  {
    version: '2.0.23',
    category: 'podcasts',
    date: '2026-11-15',
    summary: 'Import your podcast episodes as audio posts or snaps, one by one or up to 5 at once.',
  },
  {
    version: '2.0.22',
    category: 'profile',
    date: '2026-11-15',
    summary: "Link your podcast's RSS feed on your profile.",
  },
  {
    version: '2.0.21',
    category: 'audio',
    date: '2026-11-15',
    summary: 'You can now edit your audio posts: open one and press Edit to change its title, show notes, tags or cover.',
  },
  {
    version: '2.0.20',
    category: 'upload',
    date: '2026-11-14',
    summary: 'Uploading one audio is simpler, and the Review step now shows the rewards and beneficiaries your audio goes out with.',
  },
  {
    version: '2.0.19',
    category: 'audio',
    date: '2026-11-14',
    summary: 'Under Music on the Audio page, you now pick a genre with one tap from the genre chips.',
  },
  {
    version: '2.0.18',
    category: 'audio',
    date: '2026-11-14',
    summary: 'The Audio page (/audio) has a new New uploads tab with the latest audio first, and Trends for outside podcasts now sits under the External chip.',
  },
  {
    version: '2.0.17',
    category: 'upload',
    date: '2026-11-14',
    summary: 'When you upload audio, you now pick its category (music, podcast and more), so it always shows on the right tab of the Audio page.',
  },
  {
    version: '2.0.16',
    category: 'upload',
    date: '2026-11-14',
    summary: 'Fixed audio uploads always being filed as voice notes: the type you pick (music, podcast and so on) is now saved, so your tracks show under the right tab on the Audio page.',
  },
  {
    version: '2.0.15',
    category: 'live',
    date: '2026-11-13',
    summary: 'The Stream Studio has a fresh look that matches the rest of 3Speak, with a short reminder at the top to keep the browser tab in front.',
  },
  {
    version: '2.0.14',
    category: 'live',
    date: '2026-11-13',
    summary: 'Streamers can now switch Boosts on or off and change the minimum during a live stream, with the 🚀 button in the Stream Studio.',
  },
  {
    version: '2.0.13',
    category: 'audio',
    date: '2026-11-13',
    summary: 'The audio player bar has a small x in its top right corner again, so you can close the player on any screen without opening its menu.',
  },
  {
    version: '2.0.12',
    category: 'live',
    date: '2026-11-13',
    summary: "Stream links copied from the studio now open the watch page for viewers, not the streamer's studio.",
  },
  {
    version: '2.0.11',
    category: 'live',
    date: '2026-11-13',
    summary: 'Live chat now opens first on a stream, is easy to read, and sending a message no longer scrolls the page.',
  },
  {
    version: '2.0.10',
    category: 'live',
    date: '2026-11-13',
    summary: 'The Stream Studio setup and its Pro offer now appear in your language.',
  },
  {
    version: '2.0.9',
    category: 'live',
    date: '2026-11-13',
    summary: 'The template picker in the Stream Studio now matches the rest of the site and is easy to read.',
  },
  {
    version: '2.0.8',
    category: 'account',
    date: '2026-11-12',
    summary: 'Your Receive QR code can now ask for an amount in HIVE or HBD and carry a memo.',
  },
  {
    version: '2.0.7',
    category: 'account',
    date: '2026-11-12',
    summary: 'On phones, tap Scan in the Send window to fill in the recipient from their QR code.',
  },
  {
    version: '2.0.6',
    category: 'audio',
    date: '2026-11-12',
    summary: 'The track that is playing now shows in the queue, and the player closes when the queue is empty.',
  },
  {
    version: '2.0.5',
    category: 'audio',
    date: '2026-11-12',
    summary: 'On phones, swipe the audio player left or right to jump 15 seconds, up to open it and down to close it; in the open player, swipe down to make it small again.',
  },
  {
    version: '2.0.4',
    category: 'general',
    date: '2026-11-12',
    summary: "The About page's Voices of Freedom quotes now scroll sideways.",
  },
  {
    version: '2.0.3',
    category: 'home',
    date: '2026-11-12',
    summary: "Not interested and Don't show this creator now keep those videos out of every feed right away, also when you come back to a page.",
  },
  {
    version: '2.0.2',
    category: 'account',
    date: '2026-11-12',
    summary: 'A Powered by Hive link to hive.io now sits in the profile menu, on the About page and in the FAQ.',
  },
  {
    version: '2.0.1',
    category: 'home',
    date: '2026-11-12',
    summary: 'The home page loads much faster, on phones most of all: icons, video players, dialogs and the emoji picker now load only when they are needed, and the Spotlight starts fetching its videos right away.',
  },
  {
    version: '2.0.0',
    category: 'general',
    date: '2026-11-12',
    summary: '3Speak 2.0: a fresh look on every page with wider layouts. Home gets a sliding Spotlight and a side panel with community posts, live streams and groups, and in your Wallet (/wallet) you can claim rewards with one click.',
  },
  {
    version: '1.81.118',
    category: 'podcasts',
    date: '2026-11-10',
    summary: 'The "Add external podcast" button is now called "Add external RSS feed" and uses the plain grey style instead of red.',
  },
  {
    version: '1.81.117',
    category: 'playlists',
    date: '2026-11-10',
    summary: 'Add whole podcast shows from anywhere to your playlists with the new External shows button; their new episodes appear by themselves.',
  },
  {
    version: '1.81.115',
    category: 'upload',
    date: '2026-11-10',
    summary: "Audio upload: Make a transcript writes down what is said in your audio (English for now) and puts it under your post text, ready to edit before you publish.",
  },
  {
    version: '1.81.114',
    category: 'editor',
    date: '2026-11-10',
    summary: "Audio editor: the voice recorder now has a teleprompter. Write your script and it scrolls while you record, at a steady speed or following your voice.",
  },
  {
    version: '1.81.113',
    category: 'upload',
    date: '2026-11-10',
    summary: "Audio upload: recording in your browser now has a teleprompter. Write what you will say and it moves along while you record.",
  },
  {
    version: '1.81.108',
    category: 'editor',
    date: '2026-11-09',
    summary: "In the Shorts editor, new text now appears right at the playhead, and remixes are kept as drafts so you can finish them later.",
  },
  {
    version: '1.81.107',
    category: 'podcasts',
    date: '2026-11-09',
    summary: "Your audiograms go out as Shorts with any audio upload, each with its own title, text and thumbnail. On 3speak.tv they show a card that opens the full episode.",
  },
  {
    version: '1.81.106',
    category: 'editor',
    date: '2026-11-09',
    summary: "The audio editor makes audiograms again: pick a piece on the timeline, choose bars or a circle waveform and the 3S or full 3Speak logo, then move, resize and turn every part.",
  },
  {
    version: '1.81.105',
    category: 'general',
    date: '2026-11-09',
    summary: "Thumbnails hosted on Ecency now load for everyone, including viewers whose network Ecency blocks.",
  },
  {
    version: '1.81.103',
    category: 'editor',
    date: '2026-11-09',
    summary: "The progress box after \"Use this audio\" in the audio editor now matches the 3Speak colours.",
  },
  {
    version: '1.81.102',
    category: 'podcasts',
    date: '2026-11-09',
    summary: "The podcast upload now has the same description editor as video posts, with formatting tools and a preview.",
  },
  {
    version: '1.81.101',
    category: 'podcasts',
    date: '2026-11-08',
    summary: "Outside podcasts now have an Embed button, so you can put the whole show on your website or blog.",
  },
  {
    version: '1.81.100',
    category: 'general',
    date: '2026-11-08',
    summary: "Without a Hive account, rewards on videos, shorts and communities now show in HIVE instead of dollars.",
  },
  {
    version: '1.81.98',
    category: 'audio',
    date: '2026-11-07',
    summary: "The audio player's comment box now opens inside the player, with emojis and GIFs, so you can pause or skip while you write.",
  },
  {
    version: '1.81.97',
    category: 'audio',
    date: '2026-11-07',
    summary: "Audio now starts and skips ahead more reliably, both in the audio player and in audio inside posts.",
  },
  {
    version: '1.81.96',
    category: 'editor',
    date: '2026-11-07',
    summary: "The Audio Editor gives you a short tour of its tools on your first visit. The ? next to its name shows the tour again.",
  },
  {
    version: '1.81.95',
    category: 'upload',
    date: '2026-11-07',
    summary: "The upload menu is sorted into Video and Audio now: audio upload and the Audio Editor sit together under Audio, and the categories sit side by side on every screen.",
  },
  {
    version: '1.81.94',
    category: 'profile',
    date: '2026-11-07',
    summary: "Fixed the channel trailer dropping out of fullscreen on phones when the screen rotates to landscape.",
  },
  {
    version: '1.81.93',
    category: 'editor',
    date: '2026-11-07',
    summary: "Audio editor: Duck lowers the music while someone talks, Studio voice cleans up a whole recording in one click, and Audiogram turns a piece of your episode into a short video.",
  },
  {
    version: '1.81.92',
    category: 'editor',
    date: '2026-11-07',
    summary: "Audio editor: mark chapters with M. They move with your cuts, end up in the MP3 and are listed in the episode's description.",
  },
  {
    version: '1.81.91',
    category: 'audio',
    date: '2026-11-07',
    summary: "Audio covers: your playlist's cover is picked for you, and you can design your own cover with text, stickers and framing, or upload a picture as before.",
  },
  {
    version: '1.81.90',
    category: 'upload',
    date: '2026-11-07',
    summary: "Audio upload: every track now has an Edit audio button that opens it in the audio editor, and the edited version takes its place.",
  },
  {
    version: '1.81.89',
    category: 'editor',
    date: '2026-11-07',
    summary: "New Audio Editor in the share menu: cut, clean up and level podcasts and music in your browser, even with two voices on their own tracks, then send the result straight into your audio upload.",
  },
  {
    version: '1.81.88',
    category: 'upload',
    date: '2026-11-06',
    summary: "Audio you upload into a Music or Podcast playlist is now marked as music or podcast to match.",
  },
  {
    version: '1.81.87',
    category: 'playlists',
    date: '2026-11-06',
    summary: "Playlists now have a type: Video or Audio, and audio ones can be a Podcast, Music, Voice notes or Other sounds. Set it when you create or edit a playlist.",
  },
  {
    version: '1.81.86',
    category: 'audio',
    date: '2026-11-06',
    summary: "Audio cards and pages now show your post's title instead of the recording's file name, and audio covers keep their shape instead of being squeezed into a square.",
  },
  {
    version: '1.81.85',
    category: 'watch',
    date: '2026-11-06',
    summary: "Scheduled posts now show their description, and the player says the post is scheduled instead of no longer available.",
  },
  {
    version: '1.81.84',
    category: 'upload',
    date: '2026-11-06',
    summary: "The edit scheduled post popup now matches the uploader, and both schedule popups show an inline calendar.",
  },
  {
    version: '1.81.82',
    category: 'general',
    date: '2026-11-06',
    summary: "Escape now closes even more windows, like Tip, Transfer, Share and Promote.",
  },
  {
    version: '1.81.81',
    category: 'audio',
    date: '2026-11-06',
    summary: "Lock-screen controls and track info now stay up to date for your whole listening session.",
  },
  {
    version: '1.81.80',
    category: 'audio',
    date: '2026-11-06',
    summary: "Albums and lists in the audio player now keep playing all the way through with Next, Previous and autoplay.",
  },
  {
    version: '1.81.79',
    category: 'upload',
    date: '2026-11-06',
    summary: "Picking a thumbnail frame now works with more .mov video files.",
  },
  {
    version: '1.81.78',
    category: 'podcasts',
    date: '2026-11-06',
    summary: "Your podcast listening spots now stay with the right account when you switch accounts.",
  },
  {
    version: '1.81.77',
    category: 'upload',
    date: '2026-11-06',
    summary: "Uploads now show a more accurate progress count, and swapping your video mid-upload is smoother.",
  },
  {
    version: '1.81.76',
    category: 'notifications',
    date: '2026-11-06',
    summary: "On the Notifications page (/notifications), each person in a grouped notification now opens their own notification.",
  },
  {
    version: '1.81.75',
    category: 'home',
    date: '2026-11-06',
    summary: "\"Add tag\" in a video card's options menu now opens the tag window.",
  },
  {
    version: '1.81.74',
    category: 'tips',
    date: '2026-11-06',
    summary: "Tips now check the amount first, so you get a clear message before your wallet opens.",
  },
  {
    version: '1.81.73',
    category: 'general',
    date: '2026-11-06',
    summary: "The top bar, notifications, comments and the upload picker now work fully with a keyboard and screen readers.",
  },
  {
    version: '1.81.72',
    category: 'general',
    date: '2026-11-06',
    summary: "Press Escape to close windows like Settings, Report, Save to playlist and the update popup.",
  },
  {
    version: '1.81.71',
    category: 'shorts',
    date: '2026-11-05',
    summary: "Shorts and stories now show when they were posted right under the caption, and the caption is cleaner without the extra 3Speak link.",
  },
  {
    version: '1.81.70',
    category: 'notifications',
    date: '2026-11-05',
    summary: "Mark all read now clears everything at once: Hive notifications, stories and new podcast episodes.",
  },
  {
    version: '1.81.69',
    category: 'shorts',
    date: '2026-11-05',
    summary: "Writing comments on shorts is roomier on desktop: the text box now spans the full width.",
  },
  {
    version: '1.81.68',
    category: 'general',
    date: '2026-11-05',
    summary: "Hiding a creator now also hides their shorts, audio and playlists from all your feeds.",
  },
  {
    version: '1.81.67',
    category: 'sharing',
    date: '2026-11-05',
    summary: "Audio and playlists can be embedded on other websites: \"Embed on a website\" in the audio share menu, and an Embed button on audio playlists. A playlist embed plays every track in order, including ones added later.",
  },
  {
    version: '1.81.66',
    category: 'settings',
    date: '2026-11-04',
    summary: "Invite friends from Settings → Connections → Referrals: copy your link and earn 10% of their ad rewards for their first 3 months.",
  },
  {
    version: '1.81.65',
    category: 'notifications',
    date: '2026-11-04',
    summary: "You can now mark all notifications as read right from the bell menu.",
  },
  {
    version: '1.81.64',
    category: 'general',
    date: '2026-11-04',
    summary: "When you reply to a message from the 3Speak team, the button at the bottom of the popup now sends your reply.",
  },
  {
    version: '1.81.63',
    category: 'general',
    date: '2026-11-04',
    summary: "You can now translate messages from the 3Speak team into another language and copy their text with one tap.",
  },
  {
    version: '1.81.62',
    category: 'home',
    date: '2026-11-03',
    summary: "The Discover feed now mixes in new audio from the last few days, next to snaps and playlists.",
  },
  {
    version: '1.81.61',
    category: 'upload',
    date: '2026-11-03',
    summary: "In the Thumbnail editor, Pick frame lets you choose any moment of your video, now on phones and tablets too.",
  },
  {
    version: '1.81.60',
    category: 'upload',
    date: '2026-11-03',
    summary: "When uploading, pick from four frames of your video or open the new Thumbnail editor to zoom in and add text, boxes and stickers.",
  },
  {
    version: '1.81.59',
    category: 'watch',
    date: '2026-11-03',
    summary: "Autoplay and Channel Surfing move on to the next video again when a video ends. The tip banner near the end of a video was stopping them.",
  },
  {
    version: '1.81.58',
    category: 'audio',
    date: '2026-11-03',
    summary: "Remove an episode or track from Continue listening with the corner button, or with a long press on your phone. It only leaves that list; your history stays.",
  },
  {
    version: '1.81.57',
    category: 'audio',
    date: '2026-11-03',
    summary: "Mine on the audio page now starts with Continue listening: podcast episodes and 3Speak audio you stopped partway through, on any device. Tap one to play on from where you left off.",
  },
  {
    version: '1.81.56',
    category: 'upload',
    date: '2026-11-03',
    summary: "Batch imports now show how many minutes are left until each video publishes. Stopping an import asks first, because it also cancels videos that are already scheduled.",
  },
  {
    version: '1.81.55',
    category: 'notifications',
    date: '2026-11-03',
    summary: "Notifications on Android show the 3Speak mark in the status bar instead of a white square.",
  },
  {
    version: '1.81.54',
    category: 'audio',
    date: '2026-11-03',
    summary: "Episodes from 3Speak shows you follow under External now have Vote, Comments, Hype and Tip, and their show notes display tables and links properly.",
  },
  {
    version: '1.81.51',
    category: 'general',
    date: '2026-11-02',
    summary: "Rest your mouse on the bell, Share, chat, settings or your avatar to peek at that menu; click it to keep it open.",
  },
  {
    version: '1.81.50',
    category: 'general',
    date: '2026-11-02',
    summary: "Video previews on cards now fade in and out smoothly when you hover a thumbnail.",
  },
  {
    version: '1.81.49',
    category: 'comments',
    date: '2026-11-02',
    summary: "Type : in any comment box to pick an emoji, or a name like :fire: to get 🔥, just like in Chat.",
  },
  {
    version: '1.81.48',
    category: 'stories',
    date: '2026-11-02',
    summary: "Hover an avatar in the stories row to see when they last posted, plus their bio, reputation and video, short and audio counts.",
  },
  {
    version: '1.81.47',
    category: 'audio',
    date: '2026-11-02',
    summary: "Audio you listen to now shows up in your Watched history, in a new Audio tab.",
  },
  {
    version: '1.81.46',
    category: 'audio',
    date: '2026-11-02',
    summary: "Audio play counts now include every listen, and hyped tracks rise in Popular.",
  },
  {
    version: '1.81.45',
    category: 'audio',
    date: '2026-11-02',
    summary: "The pop-out audio player now fits any window size, from a narrow strip to a wide, short window.",
  },
  {
    version: '1.81.44',
    category: 'sharing',
    date: '2026-11-02',
    summary: "The audio share menu can now reblog a track to your Hive blog.",
  },
  {
    version: '1.81.43',
    category: 'audio',
    date: '2026-11-02',
    summary: "Comment on and Hype any 3Speak audio right from the open player.",
  },
  {
    version: '1.81.42',
    category: 'audio',
    date: '2026-11-02',
    summary: "Playlist covers on /audio now offer Add all or Add new, which skips tracks you've already heard. On phones, a tap asks.",
  },
  {
    version: '1.81.41',
    category: 'audio',
    date: '2026-11-02',
    summary: "Tapping a track, episode or playlist cover while something is playing now adds it to the end of your queue instead of stopping what you're listening to. Playlists go into the queue oldest first.",
  },
  {
    version: '1.81.35',
    category: 'ads',
    date: '2026-11-01',
    summary: "The Advertise page now sorts formats into Video, Audio and Upload tabs, each with the audience it reaches.",
  },
  {
    version: '1.81.34',
    category: 'ads',
    date: '2026-11-01',
    summary: "Advertisers can now activate audio advertisements with the regular ticker ads or book a standalone audio advertisement with their own audio files.",
  },
  {
    version: '1.81.33',
    category: 'audio',
    date: '2026-11-01',
    summary: "Creators can now choose whether ads play on their audio, in Settings or for each track when uploading.",
  },
  {
    version: '1.81.32',
    category: 'profile',
    date: '2026-11-01',
    summary: "On phones, a creator's Audio tab now splits into Playlists and Audio sub-tabs instead of one long list.",
  },
  {
    version: '1.81.31',
    category: 'watch',
    date: '2026-11-01',
    summary: "Video descriptions now slide open and closed smoothly when you tap Show more.",
  },
  {
    version: '1.81.30',
    category: 'audio',
    date: '2026-11-01',
    summary: "The audio player's queue now fits better on screen, and its heading stays visible while you scroll.",
  },
  {
    version: '1.81.29',
    category: 'audio',
    date: '2026-11-01',
    summary: "The opened audio player is tidier: controls on top, the full title below, and it slides open and closed smoothly.",
  },
  {
    version: '1.81.28',
    category: 'profile',
    date: '2026-11-01',
    summary: "The Audio tab on profiles now shows a creator's podcasts (playlists with only audio) above their audio files.",
  },
  {
    version: '1.81.27',
    category: 'playlists',
    date: '2026-11-01',
    summary: 'All-audio playlists now look like podcast shows, with Play, Follow and RSS up top and episode cards with show notes.',
  },
  {
    version: '1.81.26',
    category: 'upload',
    date: '2026-11-01',
    summary: 'Upload audio: on iPhone and iPad, audio files in the Files app can now be picked for upload.',
  },
  {
    version: '1.81.25',
    category: 'profile',
    date: '2026-11-01',
    summary: 'Profiles now show how many audio files a creator has published, next to their video and shorts counts.',
  },
  {
    version: '1.81.24',
    category: 'audio',
    date: '2026-11-01',
    summary: 'Desktop audio player: new pop-out button opens the player in its own small window.',
  },
  {
    version: '1.81.23',
    category: 'upload',
    date: '2026-11-01',
    summary: "Audio uploads from iPad and iPhone now read the whole file before sending, and show a clear message if it can't be read. Files also keep their real type (m4a, wav, ogg).",
  },
  {
    version: '1.81.22',
    category: 'tips',
    date: '2026-11-01',
    summary: 'Creators can add their Ko-fi, Patreon, PayPal and similar pages in Settings > Connections, and viewers find them in the tip window.',
  },
  {
    version: '1.81.21',
    category: 'tips',
    date: '2026-11-01',
    summary: 'No Lightning wallet? The tip window now tells you that apps like Cash App and Strike can pay Lightning tips too.',
  },
  {
    version: '1.81.20',
    category: 'tips',
    date: '2026-11-01',
    summary: 'Monthly tips: pick "Every month" in the tip window and Hive sends your tip by itself every 30 days, until you stop it.',
  },
  {
    version: '1.81.18',
    category: 'settings',
    date: '2026-11-01',
    summary: 'New Connections tab in Settings: your Lightning tip address and your linked YouTube and other channels, in one place.',
  },
  {
    version: '1.81.17',
    category: 'tips',
    date: '2026-11-01',
    summary: 'Tip without signing in: the Tip button on videos, the end-of-video tip prompt and a new Tip button on creator profiles now show for everyone, so visitors without a Hive account can send a Lightning tip.',
  },
  {
    version: '1.81.16',
    category: 'settings',
    date: '2026-11-01',
    summary: 'On phones the Settings tabs disappeared when a page was long. They stay at the bottom of the sheet again.',
  },
  {
    version: '1.81.15',
    category: 'tips',
    date: '2026-11-01',
    summary: 'Tipping someone who uses their own Lightning address? The tip window now says where your sats go.',
  },
  {
    version: '1.81.14',
    category: 'tips',
    date: '2026-11-01',
    summary: 'Get Lightning tips straight into your own wallet: add your Lightning address in Settings.',
  },
  {
    version: '1.81.13',
    category: 'audio',
    date: '2026-10-31',
    summary: 'Listen offline: without a connection the Audio page opens your downloads, and they keep playing.',
  },
  {
    version: '1.81.12',
    category: 'audio',
    date: '2026-10-31',
    summary: 'The Audio page is now split into Mine, Discover and Trends, with the filters under Discover and Trends.',
  },
  {
    version: '1.81.11',
    category: 'audio',
    date: '2026-10-31',
    summary: "Vote right from an audio's page, and follow an all-audio playlist like a podcast.",
  },
  {
    version: '1.81.10',
    category: 'audio',
    date: '2026-10-31',
    summary: 'Every audio now has its own page with its description, like podcast episodes.',
  },
  {
    version: '1.81.9',
    category: 'audio',
    date: '2026-10-31',
    summary: 'Cast audio to a speaker or TV from the player when your browser finds one.',
  },
  {
    version: '1.81.8',
    category: 'podcasts',
    date: '2026-10-31',
    summary: 'Podcast pages now show seasons and episode numbers, trailers, live episodes and video versions. You can also follow private feeds that need a login.',
  },
  {
    version: '1.81.7',
    category: 'podcasts',
    date: '2026-10-31',
    summary: 'New podcast filters: New, Unplayed, In progress and Downloaded. A show can add its new episodes to your queue by itself, and you can search the episodes of a show.',
  },
  {
    version: '1.81.6',
    category: 'podcasts',
    date: '2026-10-31',
    summary: 'Save podcast episodes and 3Speak audio to listen without a connection. Your downloads are listed under Mine and stay in this browser.',
  },
  {
    version: '1.81.5',
    category: 'podcasts',
    date: '2026-10-31',
    summary: 'Podcast episodes show their chapters, with marks on the timeline, and their transcripts when the podcast provides them. Episode pages also list highlights and the hosts and guests.',
  },
  {
    version: '1.81.4',
    category: 'sharing',
    date: '2026-10-31',
    summary: 'Share audio from a moment: copy a link that starts at the current time, or make a clip of 15 to 90 seconds that plays just that part.',
  },
  {
    version: '1.81.3',
    category: 'audio',
    date: '2026-10-31',
    summary: 'Closing the player keeps your queue, and the player comes back with what you were listening to, right where you stopped.',
  },
  {
    version: '1.81.2',
    category: 'audio',
    date: '2026-10-31',
    summary: 'On phones and tablets the Audio page has two tabs: Player for the full player with your queue, and Explore to find something to listen to. Playback keeps going when you switch tabs or pages.',
  },
  {
    version: '1.81.1',
    category: 'audio',
    date: '2026-10-31',
    summary: "Two audio effects in the player: Voice boost makes voices clearer, and Skip silence hurries through pauses and shows the time you saved. They work when the podcast's host allows it.",
  },
  {
    version: '1.81.0',
    category: 'audio',
    date: '2026-10-31',
    summary: 'Playback speed from 0.5x to 2x, buttons to skip back and forward 15 seconds, and a sleep timer that stops after a set time or at the end of the episode.',
  },
  {
    version: '1.80.65',
    category: 'general',
    date: '2026-10-31',
    summary: "The 3Speak app's icon shortcuts now take you to the Audio page as well.",
  },
  {
    version: '1.80.64',
    category: 'upload',
    date: '2026-10-31',
    summary: 'Sharing a vertical video from your phone to 3Speak now opens the Shorts uploader for you.',
  },
  {
    version: '1.80.63',
    category: 'profile',
    date: '2026-10-30',
    summary: "New on desktop: the Hive galaxy, a 3D map of a channel's follows that helps you discover new creators. Open it with the planet button.",
  },
  {
    version: '1.80.62',
    category: 'audio',
    date: '2026-10-30',
    summary: 'On desktop, the audio queue now opens right above the player instead of over the page.',
  },
  {
    version: '1.80.61',
    category: 'audio',
    date: '2026-10-30',
    summary: 'The audio player now remembers where you stopped and reopens paused at that spot.',
  },
  {
    version: '1.80.60',
    category: 'profile',
    date: '2026-10-30',
    summary: 'Profiles no longer lose their Hive badges when a Hive server starts rate-limiting: the site now switches to another server and retries automatically.',
  },
  {
    version: '1.80.58',
    category: 'tips',
    date: '2026-10-30',
    summary: 'Earn while you watch and listen: agree once in Settings and your listening on 3speak.tv counts toward listener rewards, which start once we have checked the numbers.',
  },
  {
    version: '1.80.56',
    category: 'podcasts',
    date: '2026-10-30',
    summary: 'The External podcasts page now has three tabs: Mine for your shows, Discover to find new ones and Trends for the charts.',
  },
  {
    version: '1.80.55',
    category: 'podcasts',
    date: '2026-10-30',
    summary: "Follow a podcast by pasting its Apple Podcasts or Overcast link, or simply the show's website.",
  },
  {
    version: '1.80.54',
    category: 'podcasts',
    date: '2026-10-30',
    summary: 'Podcast search now also looks through Apple Podcasts and fyyd, so you find more shows.',
  },
  {
    version: '1.80.53',
    category: 'podcasts',
    date: '2026-10-30',
    summary: 'Discover the top podcast charts for your country and favourite category on the External podcasts page.',
  },
  {
    version: '1.80.52',
    category: 'audio',
    date: '2026-10-30',
    summary: "Your phone's media controls and lock screen now show the track, artist and cover of what's playing.",
  },
  {
    version: '1.80.51',
    category: 'podcasts',
    date: '2026-10-30',
    summary: 'Discover trending podcasts by language and category on the External podcasts page.',
  },
  {
    version: '1.80.50',
    category: 'podcasts',
    date: '2026-10-30',
    summary: 'Find podcasts by the people in them: switch the podcast search to People to see the shows a host or guest appears in.',
  },
  {
    version: '1.80.48',
    category: 'upload',
    date: '2026-10-30',
    summary: 'Import your own YouTube videos to 3Speak: use Import videos on your profile or in the upload window.',
  },
  {
    version: '1.80.47',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'Support podcasters in sats right from an episode whenever their feed accepts Lightning tips.',
  },
  {
    version: '1.80.46',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'Get notified when a podcast you follow releases a new episode, in the bell and as a push message.',
  },
  {
    version: '1.80.45',
    category: 'podcasts',
    date: '2026-10-29',
    summary: "Click a podcast episode's title to open its own page with the full show notes.",
  },
  {
    version: '1.80.44',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'Podcast episodes remember where you stopped and show how much you heard, with filters for unheard episodes and date ranges.',
  },
  {
    version: '1.80.43',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'Bring your podcasts along: import or export your list as an OPML file under Audio → External.',
  },
  {
    version: '1.80.42',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'See which podcasts are most followed and recently followed on 3Speak, right under Audio → External.',
  },
  {
    version: '1.80.41',
    category: 'podcasts',
    date: '2026-10-29',
    summary: 'New External filter on the Audio page (/audio): follow any podcast by search or RSS feed and play its episodes right here.',
  },
  {
    version: '1.80.40',
    category: 'home',
    date: '2026-10-29',
    summary: 'Older video thumbnails that showed as broken pictures load again.',
  },
  {
    version: '1.80.39',
    category: 'tips',
    date: '2026-10-29',
    summary: 'Lightning tips now show up under Supporters on profiles, in sats.',
  },
  {
    version: '1.80.38',
    category: 'tips',
    date: '2026-10-29',
    summary: 'You can now tip creators right from Shorts and from the audio player bar.',
  },
  {
    version: '1.80.37',
    category: 'tips',
    date: '2026-10-29',
    summary: 'Tip with ⚡ Lightning: the Tip button now takes payments from any Lightning wallet, no Hive account needed.',
  },
  {
    version: '1.80.36',
    category: 'stories',
    date: '2026-10-28',
    summary: 'Everyone can now post a 24-hour Story: tap your own avatar in the stories row or pick Story in the Upload menu.',
  },
  {
    version: '1.80.35',
    category: 'account',
    date: '2026-10-27',
    summary: 'Approving actions with your active key now works smoothly after switching between Butter Auth and your wallet.',
  },
  {
    version: '1.80.34',
    category: 'tips',
    date: '2026-10-27',
    summary: 'Tips now add a link to the video or audio you tipped, so creators see what it was for.',
  },
  {
    version: '1.80.33',
    category: 'profile',
    date: '2026-10-27',
    summary: 'New Customize profile button on your profile: drag, resize and hide sections, and give phones their own layout.',
  },
  {
    version: '1.80.32',
    category: 'sharing',
    date: '2026-10-27',
    summary: 'Wider Share menu with a short description for each option, plus a new Playlist shortcut.',
  },
  {
    version: '1.80.31',
    category: 'leaderboard',
    date: '2026-10-27',
    summary: 'Easier Leaderboard (/leaderboard): pick Videos, Shorts, Stories or Tags, then what to rank by, with the time range at the top right.',
  },
  {
    version: '1.80.30',
    category: 'stories',
    date: '2026-10-27',
    summary: 'Story streaks: post a story every day and a flame with your streak count shows on your avatar in the stories row.',
  },
  {
    version: '1.80.29',
    category: 'stories',
    date: '2026-10-27',
    summary: 'Your live story now shows who has seen it, and Keep as short turns it into a short that stays on your channel.',
  },
  {
    version: '1.80.28',
    category: 'stories',
    date: '2026-10-27',
    summary: 'Stories now post in two taps: pick or record a clip, then post. Start one from the + on your avatar, the shorts uploader or the editor.',
  },
  {
    version: '1.80.26',
    category: 'stories',
    date: '2026-10-27',
    summary:
      'Stories now also play in the Shorts feed with a badge showing how long they stay, and an expired story shows a short note instead.',
  },
  {
    version: '1.80.25',
    category: 'shorts',
    date: '2026-10-27',
    summary:
      "Shorts can now have a title: add or change it when you upload or edit a short, and it shows on the short's card and above its caption.",
  },
  {
    version: '1.80.24',
    category: 'stories',
    date: '2026-10-26',
    summary:
      'New 24-hour Stories, first in the stories row: the ring around each avatar counts down their time, and followers get a notification.',
  },
  {
    version: '1.80.23',
    category: 'home',
    date: '2026-10-26',
    summary:
      'The Spotlight on the Discover tab now loads faster and holds its place while loading, so nothing shifts when it appears.',
  },
  {
    version: '1.80.22',
    category: 'editor',
    date: '2026-10-26',
    summary:
      'Remixing a remix now credits and pays every creator in the chain, and the description links all the earlier videos.',
  },
  {
    version: '1.80.21',
    category: 'home',
    date: '2026-10-26',
    summary:
      'Video thumbnails uploaded through other Hive apps now show up reliably on video cards and playlists.',
  },
  {
    version: '1.80.20',
    category: 'playlists',
    date: '2026-10-25',
    summary:
      'Shared playlist links now open the video with the playlist bar, just like clicking it inside the playlist.',
  },
  {
    version: '1.80.19',
    category: 'general',
    date: '2026-10-25',
    summary:
      'Profiles and videos now have Hive-style addresses: 3speak.tv/@username and 3speak.tv/@username/video. Older links keep working.',
  },
  {
    version: '1.80.18',
    category: 'sharing',
    date: '2026-10-25',
    summary:
      'Links to live streams, playlists, badges, tags and more now show their own picture when you share them.',
  },
  {
    version: '1.80.17',
    category: 'profile',
    date: '2026-10-25',
    summary:
      'Dropbox and Netflix links no longer get the X icon in Spotlight, and NSFW snaps keep their nsfw tag.',
  },
  {
    version: '1.80.15',
    category: 'watch',
    date: '2026-10-23',
    summary:
      'Reshare is now called Hype. New: a Reblog button on videos and posts that shares them to your Hive blog.',
  },
  {
    version: '1.80.14',
    category: 'sharing',
    date: '2026-10-23',
    summary:
      'The share menu on videos and shorts has a new "For Hive post" option. It copies the video\'s 3speak.tv/watch link, ready to paste into a post on Hive.',
  },
  {
    version: '1.80.12',
    category: 'home',
    date: '2026-10-22',
    summary:
      '"New from creators you follow" now clears a creator once you\'ve watched their latest video.',
  },
  {
    version: '1.80.11',
    category: 'tips',
    date: '2026-10-22',
    summary:
      'The new Supporters tab lists every tip received and given, with the video, amount and message. Creators can hide tips they don\'t want shown.',
  },
  {
    version: '1.80.10',
    category: 'tips',
    date: '2026-10-22',
    summary:
      'Every tip on a video now counts as support. Profiles show who supported them and whom they supported.',
  },
  {
    version: '1.80.9',
    category: 'watch',
    date: '2026-10-22',
    summary:
      'Autoplay shows a 3, 2, 1 countdown you can cancel, and waits while you read comments or switch tabs.',
  },
  {
    version: '1.80.8',
    category: 'comments',
    date: '2026-10-22',
    summary:
      'Comments now have a Preview tab, and you can add images by button, paste or drag and drop.',
  },
  {
    version: '1.80.7',
    category: 'comments',
    date: '2026-10-22',
    summary:
      'Creators can pin up to three comments on their videos and Shorts.',
  },
  {
    version: '1.80.6',
    category: 'comments',
    date: '2026-10-22',
    summary:
      'Sort comments by newest, oldest or most popular, on videos and Shorts.',
  },
  {
    version: '1.80.2',
    category: 'home',
    date: '2026-10-20',
    summary:
      'Video previews on cards now keep playing while you move the mouse around the card.',
  },
  {
    version: '1.80.1',
    category: 'home',
    date: '2026-10-20',
    summary:
      'Discover is more varied: videos from the same creator are now spread out instead of bunched together.',
  },
  {
    version: '1.80.0',
    category: 'home',
    date: '2026-10-20',
    summary:
      'Discover now opens with a Spotlight: a top video of the last two days, shown big, with more top picks underneath.',
  },
  {
    version: '1.79.116',
    category: 'editor',
    date: '2026-10-20',
    summary:
      'New in the Shorts Editor: moving stickers, auto cut at pauses or scene changes, beat sync, colour and noise fixes, sound effects and a bigger window on desktop.',
  },
  {
    version: '1.79.115',
    category: 'editor',
    date: '2026-10-20',
    summary:
      'The Shorts Editor now saves your project as a draft while you work: 7 days, or 3 drafts for 30 days with 3Speak Pro.',
  },
  {
    version: '1.79.114',
    category: 'general',
    date: '2026-10-20',
    summary:
      'Videos and feeds now use less memory, which helps older phones and laptops.',
  },
  {
    version: '1.79.111',
    category: 'ads',
    date: '2026-10-20',
    summary:
      'Advertisers on /advertise can now have us make their ad in four kinds, from a 5 HBD static banner to a presenter commercial.',
  },
  {
    version: '1.79.110',
    category: 'shorts',
    date: '2026-10-20',
    summary:
      'Warm-up accounts can now comment and reply on shorts.',
  },
  {
    version: '1.79.109',
    category: 'general',
    date: '2026-10-19',
    summary:
      'More of your choices now stick between visits, like the Shorts comment panel, transcripts, tag filters and notification filters.',
  },
  {
    version: '1.79.108',
    category: 'watch',
    date: '2026-10-19',
    summary:
      'Your playback speed and the home feed tab you were on are now remembered, on the watch page and on audio posts too.',
  },
  {
    version: '1.79.107',
    category: 'ads',
    date: '2026-10-19',
    summary: 'New tickers now start with Slide in, pause, slide out, which is easier to read.',
  },
  {
    version: '1.79.106',
    category: 'ads',
    date: '2026-10-19',
    summary:
      'Book an ad again in one click: the new Book again button under History fills in everything from that booking, ready to tweak.',
  },
  {
    version: '1.79.105',
    category: 'ads',
    date: '2026-10-19',
    summary:
      'Each booking now lists its dates, clicks and plays. Tickers show their style and speed, and video ads show the average watch time.',
  },
  {
    version: '1.79.104',
    category: 'ads',
    date: '2026-10-19',
    summary:
      'Your active and past ad bookings now show the ad itself: the banner image, a live preview of your ticker, or your ad video in a player.',
  },
  {
    version: '1.79.103',
    category: 'upload',
    date: '2026-10-19',
    summary: 'Optimization in the chapter editor.',
  },
  {
    version: '1.79.100',
    category: 'profile',
    date: '2026-10-18',
    summary:
      'Every creator now gets an auto-updating banner at 3speak.tv/banners/yourname.png, also at the end of your long video posts. '
      + 'Put it in a post, signature or bio and it stays current.',
  },
  {
    version: '1.79.99',
    category: 'comments',
    date: '2026-10-18',
    summary:
      'Emoji and GIF pickers on phones: they now sit above the keyboard instead of behind it, and GIFs show three to a row.',
  },
  {
    version: '1.79.97',
    category: 'ads',
    date: '2026-10-18',
    summary:
      'A new chart on /advertise and in the booking form shows the price per second per day for each ad format, '
      + 'so you can pick your length and days.',
  },
  {
    version: '1.79.95',
    category: 'upload',
    date: '2026-10-18',
    summary:
      "Uploading a short? Tap 'Edit this video' to open it straight in the shorts editor, ready to cut.",
  },
  {
    version: '1.79.94',
    category: 'upload',
    date: '2026-10-18',
    summary:
      "The upload page now shows a 'Proceed to Thumbnails' button right next to 'Replace Video' once your file is ready.",
  },
  {
    version: '1.79.93',
    category: 'ads',
    date: '2026-10-17',
    summary:
      'You can now keep banners and tickers on your videos but turn off video ad rolls, in Settings or for a single video.',
  },
  {
    version: '1.79.92',
    category: 'upload',
    date: '2026-10-17',
    summary:
      "Your video's chapters and links now show in the post description, and each chapter links straight to its moment on 3speak.tv.",
  },
  {
    version: '1.79.91',
    category: 'ads',
    date: '2026-10-17',
    summary:
      'Ad bookings show the forecast plays before you book, and red buttons stay readable on hover.',
  },
  {
    version: '1.79.90',
    category: 'profile',
    date: '2026-10-16',
    summary:
      'Hovering a video on a channel\'s Overview no longer breaks the page with "Something went wrong". The preview also lines up with its video again after you scroll a row sideways.',
  },
  {
    version: '1.79.89',
    category: 'playlists',
    date: '2026-10-15',
    summary:
      'Playlist and album covers load faster across the site.',
  },
  {
    version: '1.79.88',
    category: 'sharing',
    date: '2026-10-15',
    summary:
      'Sharing a channel, playlist, album or audio link on Discord, X or WhatsApp now shows a proper preview with its picture and title.',
  },
  {
    version: '1.79.87',
    category: 'ads',
    date: '2026-10-15',
    summary:
      'Ad labels on videos are now lighter and see-through, so more of the ad stays visible.',
  },
  {
    version: '1.79.86',
    category: 'watch',
    date: '2026-10-15',
    summary:
      'Smoother playback when a video moves into or out of a sponsor break.',
  },
  {
    version: '1.79.84',
    category: 'live',
    date: '2026-10-14',
    summary:
      'Preparing the streaming frontend. Not live yet.',
  },
  {
    version: '1.79.83',
    category: 'watch',
    date: '2026-10-13',
    summary:
      'Smoother on phones: the video makes room while you write a comment, and menus and buttons fit small screens.',
  },
  {
    version: '1.79.82',
    category: 'upload',
    date: '2026-10-13',
    summary:
      'A cleaner upload flow: a new step bar, Back buttons, and the Next buttons at the top and at the bottom of every step.',
  },
  {
    version: '1.79.81',
    category: 'upload',
    date: '2026-10-13',
    summary:
      'Editing a video is tidier, with tabs for Details, Media, Chapters and links, and Settings. Add chapters and links to videos you already posted.',
  },
  {
    version: '1.79.80',
    category: 'upload',
    date: '2026-10-13',
    summary:
      'New Timeline step when uploading: add chapters and links that pop up at the top right of your video at the moment you choose.',
  },
  {
    version: '1.79.79',
    category: 'podcasts',
    date: '2026-10-13',
    summary:
      'Podcast feed buttons on profiles and playlists now always open the feed itself, ready to copy into a podcast app.',
  },
  {
    version: '1.79.78',
    category: 'audio',
    date: '2026-10-13',
    summary:
      'Album uploads: each track can now get its own cover, and shared track settings only apply when you tap Apply to all tracks.',
  },
  {
    version: '1.79.77',
    category: 'general',
    date: '2026-10-13',
    summary:
      'If a page ever fails to load, it now explains what happened, offers a reload, and sends us the details so we can fix it.',
  },
  {
    version: '1.79.76',
    category: 'audio',
    date: '2026-10-13',
    summary:
      'New audio now shows up in podcast feeds and with its votes right away, and scheduled videos also go to your blog when Add to my blog is on.',
  },
  {
    version: '1.79.75',
    category: 'audio',
    date: '2026-10-13',
    summary:
      'After publishing audio you get buttons to open your post or playlist, and audio tiles now show their album and track number.',
  },
  {
    version: '1.79.74',
    category: 'audio',
    date: '2026-10-13',
    summary:
      'Easier album uploads: tags turn into pills, each track has its own text, and the album post lists links to all its tracks.',
  },
  {
    version: '1.79.73',
    category: 'upload',
    date: '2026-10-13',
    summary:
      "Uploads get an Add to my blog option (on by default), so your videos and audio posts also reach your blog and your followers' feeds.",
  },
  {
    version: '1.79.72',
    category: 'podcasts',
    date: '2026-10-13',
    summary:
      'Playlists now have their own podcast feed: tap Podcast feed on any public playlist page to follow just that series in your podcast app.',
  },
  {
    version: '1.79.71',
    category: 'editor',
    date: '2026-10-12',
    summary:
      'Shorts from the editor can now be up to 2 minutes long, and so can clips you send to it from a video.',
  },
  {
    version: '1.79.70',
    category: 'editor',
    date: '2026-10-12',
    summary:
      'Green screen in the Shorts editor: remove a green, blue or plain still background from recordings and clips.',
  },
  {
    version: '1.79.69',
    category: 'editor',
    date: '2026-10-12',
    summary:
      'Shorts editor: a teleprompter for camera recordings. It follows your voice in Chrome and Edge, or scrolls at your speed.',
  },
  {
    version: '1.79.68',
    category: 'home',
    date: '2026-10-12',
    summary:
      'Your watch history (/watched) loads faster, opens on Today and uses the home feed cards. "This week" now means the past 7 days.',
  },
  {
    version: '1.79.67',
    category: 'home',
    date: '2026-10-08',
    summary:
      'Tidier cards on phones: shorter upload times and rounded vote counts (like 1k), so everything fits on one line. And with Hide AI-generated on, Shorts rows now fill up with other shorts instead of leaving gaps.',
  },
  {
    version: '1.79.66',
    category: 'home',
    date: '2026-10-08',
    summary:
      'New here? The home page now welcomes first-time visitors with a link to the FAQ, plus a short guided tour: what 3Speak is, how creators and viewers earn, and where everything is.',
  },
  {
    version: '1.79.65',
    category: 'watch',
    date: '2026-10-08',
    summary:
      'Hold to speed up: Press and hold on a video to play it at 2x until you let go. Slide right for up to 10x, or left to slow down to one frame per second.',
  },
  {
    version: '1.79.64',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Edit your captions: Fix the automatic captions of your own videos. Open the Transcript tab under your video, click the pencil, correct the lines and save.',
  },
  {
    version: '1.79.63',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Chapter names on the timeline: Chapter names now show right under the video\'s progress bar. Click one to jump to that chapter.',
  },
  {
    version: '1.79.62',
    category: 'comments',
    date: '2026-10-07',
    summary:
      'Timestamps work everywhere: Times like 4:12 in your comments now also link to that moment when people read them on other Hive apps.',
  },
  {
    version: '1.79.61',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Keyboard shortcuts: Space plays or pauses, the arrow keys skip 10 seconds, and comma and period step one frame. A short icon confirms each action.',
  },
  {
    version: '1.79.59',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Chapters: A list of timestamps in the description now splits the timeline into chapters, like on YouTube. Hover the bar to see each chapter\'s name, and the current chapter shows next to the clock.',
  },
  {
    version: '1.79.58',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Clickable timestamps: Times like 4:12 in a video\'s description or its comments are now links that jump to that moment, as long as the video is that long.',
  },
  {
    version: '1.79.57',
    category: 'watch',
    date: '2026-10-07',
    summary:
      'Search the transcript: A new search button finds any word said in the video. Click a result to jump straight to that moment.',
  },
  {
    version: '1.79.56',
    category: 'general',
    date: '2026-10-06',
    summary:
      'New FAQ page (/faq) answers the questions new users ask most. Find it in the profile menu, on the About page, or in the top bar when logged out.',
  },
  {
    version: '1.79.55',
    category: 'chat',
    date: '2026-10-06',
    summary:
      'The 3Speak team can now message you in the app, and you can reply.',
  },
  {
    version: '1.79.54',
    category: 'groups',
    date: '2026-10-06',
    summary:
      'Badge and community pictures now load faster and more reliably, served from 3Speak\'s own image cache.',
  },
  {
    version: '1.79.52',
    category: 'chat',
    date: '2026-10-04',
    summary:
      'On desktop, chat now opens by itself when a new message is waiting or comes in, straight into that '
      + 'conversation, without interrupting: it waits while you type or watch fullscreen. '
      + 'On phones, the chat icon shows your new messages.',
  },
  {
    version: '1.79.51',
    category: 'settings',
    date: '2026-10-04',
    summary:
      'Languages load more reliably: if your browser holds an older copy of 3Speak, it now updates itself '
      + 'so your language shows in full, and wording improved by the community always comes through.',
  },
  {
    version: '1.79.50',
    category: 'settings',
    date: '2026-10-03',
    summary:
      'AI-generated videos and shorts are now hidden from your feeds by default. Want to see them? '
      + 'Turn off "Hide AI-generated videos" in Settings → Content → Feed.',
  },
  {
    version: '1.79.49',
    category: 'upload',
    date: '2026-10-03',
    summary:
      'Turn ads off for a single video with the new "Ads on this video" switch in the uploader.',
  },
  {
    version: '1.79.48',
    category: 'settings',
    date: '2026-10-03',
    summary:
      '3Speak now speaks your language! Choose from 21 languages in Settings → General.',
  },
  {
    version: '1.79.47',
    category: 'chat',
    date: '2026-10-03',
    summary:
      'Videos shared in chat now play right in the conversation, and sharing into chat no longer adds the link twice.',
  },
  {
    version: '1.79.46',
    category: 'chat',
    date: '2026-10-03',
    summary:
      'Chat now opens as a floating panel on tablet and desktop, so you can keep watching while you message, '
      + 'and the expand button makes it bigger. Phones still get the full chat page.',
  },
  {
    version: '1.79.45',
    category: 'general',
    date: '2026-10-03',
    summary:
      'Video thumbnails and profile pictures load much faster: 3Speak now keeps small copies.',
  },
  {
    version: '1.79.44',
    category: 'ads',
    date: '2026-10-03',
    summary:
      'My products on /advertise now loads right away when you are logged in, without signing anything. '
      + 'The "Open by code" button is gone, and you no longer need to keep a product code.',
  },
  {
    version: '1.79.43',
    category: 'ads',
    date: '2026-10-03',
    summary:
      'Ticker ads on /advertise now show how long your message needs to be readable and preview it '
      + 'at real speed, also when booking. New style: "Slide in, pause, slide out".',
  },
  {
    version: '1.79.42',
    category: 'sharing',
    date: '2026-10-02',
    summary:
      'Sharing a 3Speak video on Discord or Telegram now shows a short teaser right in the chat, '
      + 'with a link to watch the full video on 3Speak.',
  },
  {
    version: '1.79.41',
    category: 'ads',
    date: '2026-10-01',
    summary:
      'When you pay for an ad on the Advertise page (/advertise), HIVE is now picked for you '
      + 'if your wallet holds enough of it. You can still switch to HBD.',
  },
  {
    version: '1.79.40',
    category: 'home',
    date: '2026-10-01',
    summary:
      'Hovering a video card now always previews that card. Before, a promoted video loading in at the top of a list '
      + 'could push the cards over, and the first preview would play on top of the wrong card.',
  },
  {
    version: '1.79.39',
    category: 'ads',
    date: '2026-10-01',
    summary:
      'The Advertise page (/advertise) now groups ad types by how viewers see them, '
      + 'and each price tile opens for details only when you want them.',
  },
  {
    version: '1.79.38',
    category: 'ads',
    date: '2026-10-01',
    summary:
      'New ad type on the Advertise page (/advertise): the ticker. Write a short message and a link, '
      + 'and it scrolls across the top of videos with your avatar and product name. No image or video needed.',
  },
  {
    version: '1.79.37',
    category: 'watch',
    date: '2026-10-01',
    summary:
      'On your own videos, the watch page menu now has an Edit button and skips Tip, Reshare and Vote. Anyone can also Promote a video from there.',
  },
  {
    version: '1.79.36',
    category: 'audio',
    date: '2026-10-01',
    summary:
      'Audio is playing again. Tracks now load from a working storage server and automatically switch to a backup if one goes down.',
  },
  {
    version: '1.79.35',
    category: 'ads',
    date: '2026-10-01',
    summary:
      'The Advertise page (/advertise) now shows the best size and file type for every ad format right on its tile, '
      + 'so your banner or video fits the first time.',
  },
  {
    version: '1.79.34',
    category: 'comments',
    date: '2026-09-29',
    summary:
      'GIFs and emojis now drop straight into your reply at every level of a comment thread, right after your text.',
  },
  {
    version: '1.79.33',
    category: 'watch',
    date: '2026-09-29',
    summary:
      'The transcript on the watch page now holds still while an ad plays and stays in step with the video after it.',
  },
  {
    version: '1.79.32',
    category: 'comments',
    date: '2026-09-29',
    summary:
      'You can now edit your own comments: click Edit under a comment you wrote, change it and save. '
      + 'Edited comments show an "(edited)" label.',
  },
  {
    version: '1.79.31',
    category: 'groups',
    date: '2026-09-28',
    summary:
      "The Communities page (/groups) now shows each community's newest videos and weekly activity, "
      + 'and search finds communities as you type.',
  },
  {
    version: '1.79.30',
    category: 'groups',
    date: '2026-09-28',
    summary:
      'Avatars hosted on busy image services load reliably again, and comments on community posts now show up '
      + 'the moment you post them.',
  },
  {
    version: '1.79.29',
    category: 'groups',
    date: '2026-09-28',
    summary:
      'Community pages now show pinned posts, top creators, the team and rules, plus Top and Discussion tabs. '
      + 'New videos since your last visit are marked.',
  },
  {
    version: '1.79.28',
    category: 'settings',
    date: '2026-09-27',
    summary:
      'Settings now shows whether @threespeak can post on your behalf, with a button to add it or take it back. '
      + 'Both ask for your active key.',
  },
  {
    version: '1.79.27',
    category: 'watch',
    date: '2026-09-27',
    summary:
      "Captions now use your device's language automatically, with English as the fallback. "
      + 'Hovering over a video card also shows its captions in your language.',
  },
  {
    version: '1.79.26',
    category: 'editor',
    date: '2026-09-27',
    summary:
      'New in the shorts editor: a Music Library. Tap + on the timeline, pick a song by mood and add it. '
      + 'The song credit is added to your post, and the shorts player shows the song name instead of "Original Audio".',
  },
  {
    version: '1.79.25',
    category: 'home',
    date: '2026-09-26',
    summary: 'Channel Surfing on your phone: a slimmer remote, icon tabs so the Zapping button always fits, and Zap buttons in fullscreen.',
  },
  {
    version: '1.79.24',
    category: 'home',
    date: '2026-09-26',
    summary: 'Channel Surfing now plays on by itself, video after video. Videos shared to 3Speak from your phone open straight in the uploader.',
  },
  {
    version: '1.79.23',
    category: 'home',
    date: '2026-09-26',
    summary:
      'New: Channel Surfing. Tap Zapping next to the home feed tabs, pick a topic and watch it like TV. '
      + 'Hit Zap for the next video, or try the arrow keys for navigation.',
  },
  {
    version: '1.79.22',
    category: 'home',
    date: '2026-09-26',
    summary:
      'Videos and shorts marked as AI-generated now show a small "AI" label on their thumbnail in every feed. '
      + "If you'd rather not see them, turn on “Hide AI-generated videos” in Settings → Content → Feed.",
  },
  {
    version: '1.79.21',
    category: 'account',
    date: '2026-09-26',
    summary:
      'Giving 3Speak permission to post for you (used for scheduled posts) now works smoothly for every account, '
      + 'including accounts that already use several other Hive apps.',
  },
  {
    version: '1.79.20',
    category: 'editor',
    date: '2026-09-25',
    summary: 'Reactions to snaps now start their chain at the snap itself, showing what it says and linking straight to it.',
  },
  {
    version: '1.79.19',
    category: 'upload',
    date: '2026-09-25',
    summary:
      'Before you publish, the summary now lists all beneficiaries your post will have, '
      + "including 3Speak's share and the original creator's share on remixes.",
  },
  {
    version: '1.79.18',
    category: 'editor',
    date: '2026-09-25',
    summary: 'The Remix button now also shows on shorts you open straight from a link.',
  },
  {
    version: '1.79.17',
    category: 'editor',
    date: '2026-09-25',
    summary: 'The video editor now asks before closing if you click outside it, so your edits stay safe.',
  },
  {
    version: '1.79.16',
    category: 'watch',
    date: '2026-09-25',
    summary:
      'Smoother video playback on iPhone and iPad, with fewer pauses to load, '
      + 'especially on longer videos.',
  },
  {
    version: '1.79.15',
    category: 'editor',
    date: '2026-09-24',
    summary:
      'New remix modes: tap Remix on a short and pick Stitch (your clip after the original), '
      + 'Reaction (record yourself while it plays, in a small box or tiled) or Free edit. '
      + 'The editor now also plays and pauses with the spacebar.',
  },
  {
    version: '1.79.14',
    category: 'live',
    date: '2026-09-24',
    summary:
      'Watching a livestream or its recording no longer asks you to sign anything. '
      + "You're only asked when you want to chat or raise your hand.",
  },
  {
    version: '1.79.13',
    category: 'general',
    date: '2026-09-24',
    summary:
      'Refreshed: the profile menu (your avatar, top right) is now a tidy dropdown showing your '
      + 'badges, VP and RC at a glance, and everything grouped where you\'d expect it. '
      + 'On phones it slides up from the bottom.',
  },
  {
    version: '1.79.12',
    category: 'account',
    date: '2026-09-23',
    summary:
      'Keychain, HiveAuth, PeakVault and Ledger users were asked to sign in again and again '
      + 'while browsing, sometimes several times on one page. You now sign once.',
  },
  {
    version: '1.79.11',
    category: 'shorts',
    date: '2026-09-23',
    summary:
      'Shorts you have just watched no longer come back when you reopen Shorts.',
  },
  {
    version: '1.79.10',
    category: 'shorts',
    date: '2026-09-23',
    summary:
      'Shorts open faster, and you now see the short itself while it starts, '
      + 'instead of a loading screen.',
  },
  {
    version: '1.79.9',
    category: 'home',
    date: '2026-09-23',
    summary:
      'Videos and Shorts that were made with AI now carry a small "AI" label next '
      + 'to the title, so you can see it at a glance.',
  },
  {
    version: '1.79.8',
    category: 'shorts',
    date: '2026-09-23',
    summary:
      "The Shorts comment box now tells you when a short isn't taking comments, "
      + 'instead of just sitting there.',
  },
  {
    version: '1.79.7',
    category: 'shorts',
    date: '2026-09-23',
    summary:
      'In the Shorts comments, tap a commenter\'s avatar or name to open their '
      + 'profile.',
  },
  {
    version: '1.79.6',
    category: 'tips',
    date: '2026-09-23',
    summary:
      'Optimizations in recording watch time if the viewer has opted into the '
      + '3Speak rewards program.',
  },
  {
    version: '1.79.5',
    category: 'home',
    date: '2026-09-22',
    summary:
      'Feeds now stay exactly where you left them as you browse. With "hide '
      + 'watched" on, a video still drops out of the feed as soon as you\'ve '
      + 'watched it.',
  },
  {
    version: '1.79.4',
    category: 'watch',
    date: '2026-09-22',
    summary:
      'When you watch a video that is part of a playlist, the playlist strip now '
      + 'sits on its own row under the video details instead of squeezing in next '
      + 'to the channel name and community. Nothing about the playlist controls '
      + 'themselves has changed.',
  },
  {
    version: '1.79.3',
    category: 'tips',
    date: '2026-09-21',
    summary:
      'Behind-the-scenes improvements to how watch time is tracked for ad rewards. '
      + 'Nothing changes in how you watch, and your rewards opt-in under Settings is '
      + 'unchanged.',
  },
  {
    version: '1.79.2',
    category: 'shorts',
    date: '2026-09-18',
    summary:
      'The comments panel now tucks away while a sponsored spot plays in the Shorts '
      + 'feed (/shorts), so the spot has the screen to itself. It reopens exactly as '
      + 'you left it when the next short starts.',
  },
  {
    version: '1.79.0',
    category: 'ads',
    date: '2026-09-16',
    summary:
      'Advertising on 3Speak is open: creators earn a share of every ad shown on '
      + 'their videos, and anyone can book a spot paid in HIVE or HBD with no '
      + 'third-party tracking. Manage your share under Settings, or book a campaign '
      + 'from the Advertise page.',
  },
  {
    version: '1.78.70',
    category: 'general',
    date: '2026-09-13',
    summary:
      'Groups is now in the mobile bar, so communities and badges are one tap '
      + 'away. Chat moved up to the top bar, unread count included. The '
      + 'Leaderboard is now called Rankings.',
  },
  {
    version: '1.78.69',
    category: 'upload',
    date: '2026-09-13',
    summary:
      'Fixed the uploader opening in video mode when you had asked for a short. '
      + 'If you finished a video and then chose "Post a short", it showed '
      + '"Share a Video" instead.',
  },
  {
    version: '1.78.68',
    category: 'groups',
    date: '2026-09-11',
    summary:
      'Communities and badges now live together under Groups in the top bar, and you '
      + 'can create either one from there. A community is a space people join; a badge '
      + 'is an award you hand out. Once you have made a badge, an Award button on '
      + 'anyone\'s profile gives it to them, with no account switching and no keys to '
      + 'dig out.',
  },
  {
    version: '1.78.67',
    category: 'general',
    date: '2026-09-11',
    summary:
      'General interface fixes across the site. Profile pictures and banners uploaded '
      + 'through 3Speak now show up everywhere instead of a grey placeholder, avatars '
      + 'in the stories bar are no longer cropped, and badge pages list videos newest '
      + 'first.',
  },
  {
    version: '1.78.66',
    category: 'groups',
    date: '2026-09-09',
    summary:
      'The badges on a profile now open here instead of sending you to PeakD. '
      + 'Click any badge someone holds to see everyone else who holds it and what '
      + 'they publish on 3Speak.',
  },
  {
    version: '1.78.64',
    category: 'upload',
    date: '2026-09-08',
    summary:
      'The "Replace video" button in a video\'s Edit window now works on older videos '
      + 'too, including ones from before the current upload system whose file had gone '
      + 'missing. The video keeps its post, its date, its views and its place in your '
      + 'profile.',
  },
  {
    version: '1.78.63',
    category: 'tips',
    date: '2026-09-04',
    summary:
      'The 3Speak Pro panel in your wallet now opens on a General tab, listing the '
      + 'benefits that apply to everyone first.',
  },
  {
    version: '1.78.62',
    category: 'general',
    date: '2026-09-04',
    summary:
      'The page tabs in the top bar now fold away behind the logo. Click it to show or '
      + 'hide them, and your choice is remembered.',
  },
  {
    version: '1.78.61',
    category: 'home',
    date: '2026-09-04',
    summary:
      'The home page now shows smaller video cards by default. You can change this in '
      + 'Settings.',
  },
  {
    version: '1.78.60',
    category: 'general',
    date: '2026-09-04',
    summary:
      'Pop-up messages now show a short heading saying what they are about, and sit below '
      + 'the title bar instead of covering the account menu.',
  },
  {
    version: '1.78.59',
    category: 'sharing',
    date: '2026-09-03',
    summary:
      'The Share menu on a video page now has an “Embed on a website” option. It gives you '
      + 'ready made HTML to paste into a blog or any other site, either a responsive size that '
      + 'fits the page it sits on or a fixed size like 560 x 315, and one click copies it to '
      + 'your clipboard.',
  },
  {
    version: '1.78.58',
    category: 'home',
    date: '2026-09-02',
    summary:
      'Video thumbnails show the video\u2019s length again. The duration was being drawn '
      + 'behind the picture, so it only appeared on cards whose image had not loaded yet.',
  },
  {
    version: '1.78.57',
    category: 'profile',
    date: '2026-08-30',
    summary:
      'You can now set your channel trailer from a video’s Edit screen, not just while '
      + 'uploading. Open Edit on one of your landscape videos and turn on “Channel trailer”. '
      + 'It also shows when a video already is your trailer, so you can turn it off.',
  },
  {
    version: '1.78.56',
    category: 'upload',
    date: '2026-08-27',
    summary:
      'Big uploads on mobile connections now finish instead of getting stuck near the end. '
      + 'Videos are sent in smaller pieces, so a weak signal no longer makes the last part of '
      + 'an upload retry over and over, and uploads now start on one connection and open more '
      + 'only once the first piece arrives. The upload screen also shows the correct confirmed '
      + 'amount instead of about half of it.',
  },
  {
    version: '1.78.55',
    category: 'upload',
    date: '2026-08-27',
    summary:
      'The community picker when you publish now lists the communities you are subscribed to '
      + 'straight away, under Your communities, so you can pick one without searching. 3Speak '
      + 'stays pinned at the top, and if you are not subscribed anywhere yet you get a list of '
      + 'popular communities to choose from.',
  },
  {
    version: '1.78.54',
    category: 'general',
    date: '2026-08-27',
    summary:
      '3Speak now picks the best-connected Hive server when it starts and sticks with the ones responding fastest. Profiles, comment threads and posting all load more steadily.',
  },
  {
    version: '1.78.53',
    category: 'upload',
    date: '2026-08-27',
    summary:
      'Posting a short, an audio snap or a community snap now lands the first time. 3Speak checks several Hive servers automatically instead of relying on just one.',
  },
  {
    version: '1.78.52',
    category: 'watch',
    date: '2026-08-24',
    summary:
      'You can now copy a video\'s transcript with or without timestamps, and we remember which '
      + 'you prefer. Publishing a video and pressing "Go To My Profile" now takes you to your '
      + 'profile instead of back to the uploader.',
  },
  {
    version: '1.78.51',
    category: 'upload',
    date: '2026-08-22',
    summary:
      'Uploads are more reliable on slow and mobile connections. You can now cancel an upload that is not moving, and the upload screen is simpler.',
  },
  {
    version: '1.78.50',
    category: 'upload',
    date: '2026-08-22',
    summary:
      'Publishing right as an upload finishes now waits for the server to catch up instead of asking you to press Post again.',
  },
  {
    version: '1.78.49',
    category: 'upload',
    date: '2026-08-22',
    summary:
      'Uploads are steadier on patchy mobile connections. If an upload switches to the more compatible method partway through, it now carries straight through to publishing, so your video lands the first time.',
  },
  {
    version: '1.78.48',
    category: 'notifications',
    date: '2026-08-22',
    summary:
      'Browser notifications are here. Turn them on from the bell or in Settings → Notifications, and 3Speak can reach you even when it\'s closed: new videos, shorts and audio from creators you follow, plus replies, mentions and new followers. You choose which ones.',
  },
  {
    version: '1.78.47',
    category: 'general',
    date: '2026-08-22',
    summary:
      'Browser tabs and shared links now lead with 3S, so a 3Speak tab is easy to spot. Community pages show the community\'s name instead of its id.',
  },
  {
    version: '1.78.46',
    category: 'podcasts',
    date: '2026-08-20',
    summary:
      'Every channel now has a podcast feed at 3speak.tv/rss/username.xml, covering their videos and audio uploads. Subscribe in any podcast app or RSS reader, or use the new feed button on a profile.',
  },
  {
    version: '1.78.45',
    category: 'watch',
    date: '2026-08-20',
    summary:
      'Videos with subtitles now have a Transcript tab beside the video, next to Reactions. Read along, click any line to jump there, switch language, or copy the whole thing.',
  },
  {
    version: '1.78.44',
    category: 'watch',
    date: '2026-08-20',
    summary:
      'Videos posted outside a community no longer show a community name on the watch page.',
  },
  {
    version: '1.78.43',
    category: 'leaderboard',
    date: '2026-08-20',
    summary:
      'The Leaderboard (/leaderboard) now only shows the note about when watch-time tracking started on the boards it actually applies to, so the 7 and 30 day boards read clean.',
  },
  {
    version: '1.78.42',
    category: 'general',
    date: '2026-08-19',
    summary:
      'Links in video descriptions, comments and community posts now open in a new tab, so clicking one never costs you an upload in progress or your place in a video.',
  },
  {
    version: '1.78.41',
    category: 'profile',
    date: '2026-08-19',
    summary:
      'Profile polish: 3Speak badges now match the Hive badges beside them for a calmer header, and a channel trailer\'s description takes the full width when there is no community post next to it.',
  },
  {
    version: '1.78.40',
    category: 'profile',
    date: '2026-08-19',
    summary:
      'Empty tabs on your own profile now point you straight at what to do next: Videos, Shorts, Audio and Playlists each offer the matching upload or create button.',
  },
  {
    version: '1.78.39',
    category: 'profile',
    date: '2026-08-19',
    summary:
      'The Overview tab on a profile now shows what is inside each playlist: one row of videos per playlist, right above the playlist covers. Hit View all to open the whole playlist.',
  },
  {
    version: '1.78.38',
    category: 'profile',
    date: '2026-08-19',
    summary:
      'Profiles now show a creator\'s links page next to their Overview tab (/p/username), in 3Speak\'s own colours. Fold it away with the arrow in its corner and it stays folded until you bring it back. On phones there\'s a Links button under Message.',
  },
  {
    version: '1.78.37',
    category: 'leaderboard',
    date: '2026-08-17',
    summary:
      'The Leaderboard (/leaderboard) now shows your own position in a tidier card, with your profile picture sized to match the rest of the board.',
  },
  {
    version: '1.78.36',
    category: 'profile',
    date: '2026-08-17',
    summary:
      'On your own profile you can now choose the order your Hive badges appear in: open the badge list, hit Arrange, drag them where you want them and save. The order is stored on your Hive account, so everyone sees your favourites first. 3Speak badges stay pinned at the front.',
  },
  {
    version: '1.78.35',
    category: 'profile',
    date: '2026-08-17',
    summary:
      'Profiles now show the Hive badges a creator has earned, just above their 3Speak badges. The first few sit in the profile header, and "Show more" opens the full list with a short note on what each badge is for. 3Speak badges always come first.',
  },
  {
    version: '1.78.34',
    category: 'general',
    date: '2026-08-17',
    summary:
      'Video descriptions, comments and community posts now use Hive\'s official renderer, so text, mentions, tags and images look the same here as in other Hive apps. 3Speak videos and audio still open as players, and other links you paste stay as tidy clickable links.',
  },
  {
    version: '1.78.33',
    category: 'live',
    date: '2026-08-14',
    summary:
      'Announcing an OpenPod room now brings people straight into the conversation with a "Join the live session" link (/openpods), while solo streams keep their player so followers can watch right from their feed.',
  },
  {
    version: '1.78.32',
    category: 'general',
    date: '2026-08-14',
    summary:
      'Your 3Speak posts now describe themselves in a shared format that other Hive apps can read, so your videos, shorts and audio show up the way you meant them to wherever people follow you. It uses the open Hive standard from openattribute.app.',
  },
  {
    version: '1.78.31',
    category: 'watch',
    date: '2026-08-13',
    summary:
      'Text stays selectable while a video plays, so you can copy from the description, comments and reaction threads without losing your selection.',
  },
  {
    version: '1.78.30',
    category: 'general',
    date: '2026-08-12',
    summary:
      'The same emoji picker now opens everywhere you write, from video descriptions to community posts and stream details, matching the one already used in chat and comments.',
  },
  {
    version: '1.78.29',
    category: 'general',
    date: '2026-08-12',
    summary:
      'Links inside video descriptions, posts and comments are now checked more strictly, so only genuine web links can open.',
  },
  {
    version: '1.78.28',
    category: 'general',
    date: '2026-08-12',
    summary:
      'Housekeeping: 3Speak\'s foundations got a big update, with security improvements throughout and a clear-out of unused code.',
  },
  {
    version: '1.78.27',
    category: 'notifications',
    date: '2026-08-11',
    summary:
      'Notifications read more naturally, with mentions and replies now worded correctly whether one other person is involved or several.',
  },
  {
    version: '1.78.26',
    category: 'settings',
    date: '2026-08-11',
    summary:
      'Interests got easier to set: you can now pick a whole area (like Gaming) as an interest, and find any area just by typing its name. Discover follows your picks more closely, with related topics just behind them.',
  },
  {
    version: '1.78.25',
    category: 'watch',
    date: '2026-08-11',
    summary:
      'Subtitles now load more dependably on the watch page. Turn them on with the CC button in the player and pick your language.',
  },
  {
    version: '1.78.24',
    category: 'profile',
    date: '2026-08-11',
    summary:
      'Creator Analytics are sharper: each video now reports its true length, so the retention graph and the most replayed bar on your Analytics tab reflect how people really watch.',
  },
  {
    version: '1.78.23',
    category: 'upload',
    date: '2026-08-11',
    summary:
      'Uploading is smoother: smaller files take a quicker single-step path, and larger uploads keep moving steadily from start to finish.',
  },
  {
    version: '1.78.22',
    category: 'profile',
    date: '2026-08-11',
    summary:
      'Profile tabs now show counts at a glance: Videos, Shorts and Audio each display how many there are, alongside the Community and Playlists counts.',
  },
  {
    version: '1.78.21',
    category: 'profile',
    date: '2026-08-11',
    summary:
      'Profile Overview links now go where you expect: Read more under the channel trailer opens that video, and Read more on a community post opens it in the Community tab.',
  },
  {
    version: '1.78.20',
    category: 'groups',
    date: '2026-08-04',
    summary:
      'Community pages look tidier on a phone, with the community picture centred above its name.',
  },
  {
    version: '1.78.19',
    category: 'profile',
    date: '2026-08-04',
    summary:
      'No channel trailer yet? Your profile now has an Upload a channel trailer button that takes you straight to the upload with the trailer option already ticked.',
  },
  {
    version: '1.78.18',
    category: 'profile',
    date: '2026-08-04',
    summary:
      'Followers and Following now show who they actually are: each person\'s follower count, plus how many videos and shorts they have on 3Speak. Big lists load in pages as you scroll.',
  },
  {
    version: '1.78.17',
    category: 'live',
    date: '2026-08-04',
    summary:
      'Free live streams can now run for a full hour, and the stream setup screen shows exactly what 3Speak Pro adds.',
  },
  {
    version: '1.78.16',
    category: 'tips',
    date: '2026-08-04',
    summary:
      '3Speak Pro has a fresh look in your wallet: perks grouped into tabs for uploads, live streaming and bonus features, with clear pricing and the free 24-hour trial in one place.',
  },
  {
    version: '1.78.15',
    category: 'tips',
    date: '2026-08-04',
    summary:
      'The Wallet page is tidier: Overview and Transactions are now separate tabs, and your HIVE and HBD sit side by side, including on a phone.',
  },
  {
    version: '1.78.14',
    category: 'profile',
    date: '2026-08-04',
    summary:
      'Profiles have a cover image: set yours when you sign up, or later from your profile. Notification avatars are clearer too.',
  },
  {
    version: '1.78.13',
    category: 'profile',
    date: '2026-08-04',
    summary:
      'Profile tabs now sit on one line you can swipe through, and the Overview rows show many more videos and shorts — scroll them sideways.',
  },
  {
    version: '1.78.12',
    category: 'profile',
    date: '2026-08-04',
    summary:
      'Profiles now open on a new Overview tab: a channel trailer plays at the top, followed by preview rows of your videos, shorts, audio and playlists. Mark any video as your trailer from its details while uploading.',
  },
  {
    version: '1.78.11',
    category: 'home',
    date: '2026-08-03',
    summary:
      'Discover leans a little more on the newest uploads, hovering a short shows its description, and the suggested creators row now scrolls with arrows.',
  },
  {
    version: '1.78.10',
    category: 'chat',
    date: '2026-08-03',
    summary:
      'Chat keeps your unread count in step with your messages, and you can clear them all at once with Mark all as read on the chat page (/chat).',
  },
  {
    version: '1.78.9',
    category: 'general',
    date: '2026-08-03',
    summary:
      'Mobile navigation update: the + button for sharing moved up to the top bar, and Chat now sits in the middle of the bottom bar with your unread count on it.',
  },
  {
    version: '1.78.8',
    category: 'home',
    date: '2026-08-03',
    summary:
      'New on the home page: a row of the creators you follow who posted something you have not watched yet, showing how many new shorts and videos each of them has.',
  },
  {
    version: '1.78.7',
    category: 'profile',
    date: '2026-08-03',
    summary:
      'Profiles now lead with your display name, with your @username and location underneath and a bigger profile picture.',
  },
  {
    version: '1.78.6',
    category: 'general',
    date: '2026-08-03',
    summary:
      'New to 3Speak? A short welcome introduces what you can do here: videos, shorts, live streams and communities, and helps you set up your profile in one step.',
  },
  {
    version: '1.78.5',
    category: 'profile',
    date: '2026-08-03',
    summary:
      'You can now edit your profile on 3Speak: press Edit (or your picture) on your profile page to set your profile picture, display name, bio and location. It saves to your Hive account, so every Hive app shows it.',
  },
  {
    version: '1.78.4',
    category: 'groups',
    date: '2026-07-29',
    summary:
      'Video cards on community pages now show the topic and comment count, matching the cards in the feeds and on profiles.',
  },
  {
    version: '1.78.3',
    category: 'upload',
    date: '2026-07-28',
    summary:
      'When you replace a video, the upload now shows which server it is going to, and the confirmation reminds you the new file needs a few moments to finish encoding.',
  },
  {
    version: '1.78.2',
    category: 'general',
    date: '2026-07-28',
    summary:
      "Small polish: the feedback button no longer sits over the mini player on mobile, the chat icon's unread count lines up properly, and the About page reads correctly in light mode.",
  },
  {
    version: '1.78.1',
    category: 'account',
    date: '2026-07-28',
    summary:
      'Signing in and switching accounts is smoother, with 3Speak offering only the options that match how you logged in.',
  },
  {
    version: '1.78.0',
    category: 'upload',
    date: '2026-07-28',
    summary:
      'You can now swap the video file on a post you already published. Open Edit on your video and use Replace video: your likes, payout, comments, upload date and its place on your profile all stay exactly as they are.',
  },
  {
    version: '1.77.5',
    category: 'watch',
    date: '2026-07-28',
    summary:
      'Videos on the watch page start sooner: playback now begins loading immediately instead of waiting for the rest of the page details.',
  },
  {
    version: '1.77.4',
    category: 'general',
    date: '2026-07-28',
    summary:
      '3Speak now starts noticeably faster. Each page loads only what it actually needs, so the app appears sooner and moves quicker as you browse.',
  },
  {
    version: '1.77.0',
    category: 'profile',
    date: '2026-07-25',
    summary:
      'Spotlight link pages can now feature your videos and shorts, playing right on the page in the 3Speak player, with shorts shown vertically.',
  },
  {
    version: '1.76.0',
    category: 'profile',
    date: '2026-07-24',
    summary:
      'New: your own link page. Every creator gets a Spotlight page at 3speak.tv/links/yourname, built from the new Links tab on your profile. Add link buttons, embed your videos or latest posts and images, then style it with backgrounds, fonts, motion and ready-made templates.',
  },
  {
    version: '1.75.0',
    category: 'home',
    date: '2026-07-24',
    summary:
      'When you pick your interests in the welcome popup, the Home feeds now update right away to match, without reloading the page.',
  },
  {
    version: '1.74.0',
    category: 'settings',
    date: '2026-07-24',
    summary:
      '3Speak now starts in dark mode for new visitors. Your saved choice still applies, and you can switch anytime in Settings.',
  },
  {
    version: '1.73.0',
    category: 'watch',
    date: '2026-07-23',
    summary:
      'You can now add a topic tag to a video even after its rewards window has ended, so it still helps sort content by topic.',
  },
  {
    version: '1.72.0',
    category: 'general',
    date: '2026-07-22',
    summary:
      'New Review button floating on every page: rate 3Speak and send feedback in a few taps.',
  },
  {
    version: '1.71.0',
    category: 'groups',
    date: '2026-07-22',
    summary:
      'Community pages got an upgrade: a Subscribe button that shows whether you are already subscribed, live stats from Hive (subscribers, active posters, posts and more), and New/Trending are now proper tabs — with the community description moved beside the video grid on desktop.',
  },
  {
    version: '1.68.0',
    category: 'home',
    date: '2026-07-19',
    summary:
      'Large video cards now show the topic (for example Entertainment or Food & Outdoors) next to the view count, based on the automatic tagging.',
  },
  {
    version: '1.67.0',
    category: 'home',
    date: '2026-07-19',
    summary:
      'Video cards now show the comment count alongside views and likes — in the feeds and in the More videos list on a watch page.',
  },
  {
    version: '1.66.0',
    category: 'home',
    date: '2026-07-19',
    summary:
      'New Popular creators row on Discover: creators from the trending list you are not following yet, with their follower count and a Follow button.',
  },
  {
    version: '1.65.0',
    category: 'shorts',
    date: '2026-07-19',
    summary:
      'Shorts can now be up to 2 minutes long, instead of 60 seconds. The upload limit and the hints in the Short uploader and the React-video box have been raised to match.',
  },
  {
    version: '1.64.0',
    category: 'playlists',
    date: '2026-07-18',
    summary:
      'Recently updated public playlists now show up as their own card in the home feeds, and the feeds respect a creator’s choice to keep a video out of them.',
  },
  {
    version: '1.62.0',
    category: 'watch',
    date: '2026-07-18',
    summary:
      'New topic picker when you vote: choose a broad category (Entertainment, Tech & Science, …) and then, if you like, a specific topic. The leaderboard groups its topics the same way, and picking a category there now covers all the topics under it. The vote dialog also remembers your last vote weight, kept separately for videos, shorts and comments.',
  },
  {
    version: '1.60.0',
    category: 'upload',
    date: '2026-07-18',
    summary:
      'The Upload menu is now called Share, with a new Community Snap entry (your profile\'s Community tab). Logged-out visitors get an About 3Speak button next to Log in, and the About page now follows the app\'s light and dark theme.',
  },
  {
    version: '1.59.0',
    category: 'comments',
    date: '2026-07-18',
    summary:
      'GIFs and emojis in comments and posts, using the same pickers as chat. Look for the smiley and GIF buttons under the comment box on the watch page, shorts and community posts, and in the video and community post editors.',
  },
  {
    version: '1.58.0',
    category: 'groups',
    date: '2026-07-16',
    summary:
      'Community posts got a round of polish: edit your own posts with the pencil on the post card, and like/comment counts now update instantly after you vote or reply. In the home feeds, comments on a community post open in a popup, and your own posts live on your profile’s Community tab instead of appearing in your own feed.',
  },
  {
    version: '1.57.0',
    category: 'profile',
    date: '2026-07-16',
    summary:
      'New Community tab on creator profiles: post short written updates ("snaps") to your followers, with tags, images and links. Community posts also show up between the videos in your home feeds, where you can like, comment, and follow the creator right there. Discover and New Content show the latest from everyone; your Interests and Follow Feed show posts from the people you follow.',
  },
  {
    version: '1.56.0',
    category: 'watch',
    date: '2026-07-15',
    summary:
      'Playback polish, especially for older videos: a new 3Speak loading animation while a video starts up, plus smoother, steadier playback.',
  },
  {
    version: '1.55.0',
    category: 'watch',
    date: '2026-07-12',
    summary:
      'Shorts now also show up between the recommended videos on a watch page, picked to match the topic of the video you’re watching. Don’t want shorts mixed into your lists? Turn off \u201CShorts inside the feeds\u201D in Settings → Shorts. On the Stories view, the comments panel no longer covers the creators bar and now closes away completely.',
  },
  {
    version: '1.54.0',
    category: 'home',
    date: '2026-07-12',
    summary:
      'Shorts now appear inside the home feeds — a row of them every couple of rows of videos. Discover and Interests show the usual shorts, the Follow Feed shows only shorts from people you follow, and New Content shows the newest first. The Trending tab has been removed.',
  },
  {
    version: '1.53.0',
    category: 'settings',
    date: '2026-07-12',
    summary:
      'Settings is reorganised into tabs — General, Shorts, Content, Interests and Version — so options are easier to find. The browser tab now also shows which page you’re on instead of always saying “3Speak”.',
  },
  {
    version: '1.52.0',
    category: 'shorts',
    date: '2026-07-12',
    summary:
      'Shorts overhaul. Switch between “Discover” and “My interests” with the toggle at the top-left, save a short to Watch Later with the new bookmark button, and swiping no longer skips over videos. The comment bar under a short and “open shorts on start” are now optional in Settings → Shorts.',
  },
  {
    version: '1.51.0',
    category: 'leaderboard',
    date: '2026-07-12',
    summary:
      'New Leaderboard page (/leaderboard) ranking the top creators, with a “Top 10 Video Creator” badge shown on their profiles.',
  },
  {
    version: '1.50.0',
    category: 'general',
    date: '2026-07-12',
    summary:
      'The app is a lot lighter. Thumbnails and avatars are now served at sensible sizes (some thumbnails were several megabytes), feeds send far less data, and a card only loads its video when you actually look at it. Pages should feel noticeably quicker — especially on mobile data.',
  },
  {
    version: '1.49.0',
    category: 'home',
    date: '2026-07-12',
    summary:
      'Feeds are more personal. A new Discover row and an Interests row pick videos from the topics you choose and from what people actually watch — not just from votes. You can also say what you don’t want: “Not interested” and “Don’t show this creator” in a card’s ⋮ menu.',
  },
  {
    version: '1.48.0',
    category: 'home',
    date: '2026-07-12',
    summary:
      'You can now tag videos with a topic. Pick one in the vote dialog when you vote, or use “Add tag” in a video card’s ⋮ menu to tag without voting. Tags are shared by everyone and help the right videos reach the right people.',
  },
  {
    version: '1.47.0',
    category: 'home',
    date: '2026-07-09',
    summary:
      'Home page tidy-up: on desktop the section tabs (Trending, New, Follow…) now scroll you straight to each row, and on mobile promoted videos live in the Follow tab. Post descriptions are cleaner too — auto-embedded links no longer duplicate the video player.',
  },
  {
    version: '1.46.0',
    category: 'home',
    date: '2026-07-08',
    summary:
      'Feeds are smarter now: they rank videos partly by how much people actually watch them and lean toward the interests you’ve picked — across Home, Trending, Follow and tag pages. Also new: a “Private mode” setting that keeps your IP out of watch stats (only an anonymous id is used).',
  },
  {
    version: '1.45.0',
    category: 'upload',
    date: '2026-07-07',
    summary:
      'Videos you publish now embed and play correctly on other Hive apps like PeakD and Ecency — not just on 3Speak — so your posts look right everywhere they’re seen. Uploads are also a bit more reliable now, preferring the faster upload servers.',
  },
  {
    version: '1.44.0',
    category: 'home',
    date: '2026-07-07',
    summary:
      'Your feeds now hide videos you’ve already watched by default, so Home, Trending and the Follow Feed keep surfacing fresh content instead of repeats. You can switch this off any time under Settings → “Hide watched”.',
  },
  {
    version: '1.43.0',
    category: 'profile',
    date: '2026-07-07',
    summary:
      'New “Stats” tab on your profile: watch time and views for a time range you pick, your best-performing videos, per-video insights like where people drop off and the moments they replay most, plus viewer demographics. Your own videos also get a “Stats” button on the watch page.',
  },
  {
    version: '1.42.0',
    category: 'watch',
    date: '2026-07-06',
    summary:
      'Cleaner player controls on phones: the timeline and play buttons now fade away together while you’re just watching (they no longer stay stuck at the bottom), and they show for a few seconds when a video opens so you can see where everything is.',
  },
  {
    version: '1.41.0',
    category: 'watch',
    date: '2026-07-06',
    summary:
      'The watch page timeline now has a “most replayed” graph just above the scrubber — taller sections are the moments people watch and rewatch most, so you can jump straight to the highlights.',
  },
  {
    version: '1.40.0',
    category: 'watch',
    date: '2026-07-06',
    summary:
      'Easier to aim when scrubbing: hover or drag along the video timeline and a small preview of that moment pops up above the bar, so you can find the right spot before you jump there.',
  },
  {
    version: '1.39.0',
    category: 'upload',
    date: '2026-07-05',
    summary:
      'Video uploads are more reliable now. If your network blocks a normal upload (common on some mobile or work connections), it automatically switches to a more compatible method that resumes if the connection drops. You can also turn it on yourself with the new “Reliable upload” checkbox on the upload screen.',
  },
  {
    version: '1.38.0',
    category: 'upload',
    date: '2026-07-04',
    summary:
      'Tags are handled more consistently everywhere. The uploader now shows a live tag count and includes the community tag right in your tag list, so the total can never sneak past 10, and it no longer adds hidden “3speak” or “short” tags. The Edit page uses the same limit, and the community tag is shown but can’t be removed.',
  },
  {
    version: '1.37.0',
    category: 'shorts',
    date: '2026-07-04',
    summary:
      'You can now edit your own shorts. Open a short you posted and tap Edit to change its description, tags, thumbnail and settings (unlist/re-list, mark adult/NSFW). Unlisted shorts now also show on your own profile with an “Unlisted” badge so you can find and re-list them.',
  },
  {
    version: '1.36.0',
    category: 'watch',
    date: '2026-06-26',
    summary:
      'The video watch page has a cleaner desktop layout: the player sits flush at the top, the title shows views, age, rewards and votes beside it, and all the action buttons (Vote, Tip, Reshare, Clip, Share, Promote, Playlist, Report) are now consistent pill buttons in one tidy row, with the description in a rounded card below.',
  },
  {
    version: '1.35.0',
    category: 'watch',
    date: '2026-06-26',
    summary:
      'Watch pages are more reliable: video pages now load their details directly from Hive and 3Speak’s own services instead of a separate API, so they keep working even when that API is down. This also trims an external dependency under the hood.',
  },
  {
    version: '1.34.0',
    category: 'upload',
    date: '2026-06-26',
    summary:
      'The review step before publishing a video now looks just like the finished post: your video player (showing the thumbnail until you press play), then the title and the description exactly as viewers will see them — YouTube links stay as normal links instead of turning into embeds. Community, payout, beneficiaries, tags and the other publish settings are listed below the post.',
  },
  {
    version: '1.33.0',
    category: 'sharing',
    date: '2026-06-25',
    summary:
      'Sharing a video or short now shows a proper preview. When you paste a 3Speak link on Twitter/X, Discord, Telegram, WhatsApp and similar, the post unfurls with the video’s thumbnail, title and description instead of the plain 3Speak logo.',
  },
  {
    version: '1.32.0',
    category: 'watch',
    date: '2026-06-25',
    summary:
      'YouTube links in a video’s description now stay as normal clickable links instead of being turned into an embedded player, so descriptions with two links on one line (e.g. “Source: A & B”) keep their layout.',
  },
  {
    version: '1.31.0',
    category: 'upload',
    date: '2026-06-22',
    summary:
      'The quick Edit on a video (the pencil) now has the same controls as the full Edit page: unlist, mark adult/NSFW, allow or block remix/clip, and promote. The pre-publish review step is cleaner, and on mobile the subtitles menu now opens centred in fullscreen instead of being cut off at the bottom.',
  },
  {
    version: '1.30.0',
    category: 'ads',
    date: '2026-06-22',
    summary:
      'You can now promote any video so it shows first in the Recommended list (with a “Promoted” tag) and in a Promoted row on the home page. Tap Promote on a video (also offered right after uploading and on the Edit page), choose 1–7 days, and pay in HBD or HIVE from your own wallet.',
  },
  {
    version: '1.29.0',
    category: 'upload',
    date: '2026-06-22',
    summary:
      'The final review step before publishing a video is redesigned and now shows everything you picked at a glance — community, payout, beneficiaries, tags and the remix setting.',
  },
  {
    version: '1.28.0',
    category: 'upload',
    date: '2026-06-22',
    summary:
      'You can now mark a video as adult/NSFW — either while uploading (Add details) or later from its Edit page. Adult videos are hidden from feeds and search for viewers who haven’t turned on NSFW.',
  },
  {
    version: '1.27.0',
    category: 'upload',
    date: '2026-06-22',
    summary:
      'You can now unlist a video from its Edit page to hide it from all feeds and search while it stays playable by direct link. Unlisted videos remain on your own profile with an “Unlisted” badge so you can re-list them anytime.',
  },
  {
    version: '1.26.0',
    category: 'watch',
    date: '2026-06-22',
    summary:
      'Fixed: on mobile, you can now open the subtitles and quality menu while a video is playing in fullscreen.',
  },
  {
    version: '1.25.0',
    category: 'watch',
    date: '2026-06-22',
    summary:
      'YouTube links inside a post now stay as normal clickable links instead of being turned into an embedded player.',
  },
  {
    version: '1.24.0',
    category: 'shorts',
    date: '2026-06-22',
    summary:
      'Fixed the comment box at the bottom of mobile Shorts — it was too tall and covered part of the video description.',
  },
  {
    version: '1.23.0',
    category: 'home',
    date: '2026-06-19',
    summary:
      'On mobile, switch on Large cards to get a full-width video feed where the centred video auto-plays a muted preview as you scroll. Turn off Large cards or Video previews in Settings to disable it.',
  },
  {
    version: '1.22.0',
    category: 'home',
    date: '2026-06-19',
    summary:
      'Hover a video card on desktop to play a muted preview — with a draggable timeline and subtitles when available. You can switch previews off under Settings → Video previews.',
  },
  {
    version: '1.21.0',
    category: 'home',
    date: '2026-06-19',
    summary:
      'Video cards are bigger and now a consistent 16:9 on the home, profile and playlist pages. Prefer the old compact look? Switch from Large to Small cards in Settings → Appearance.',
  },
  {
    version: '1.20.0',
    category: 'general',
    date: '2026-06-18',
    summary:
      '3Speak now notices when a newer version is available and shows a “Refresh” prompt, so you get the latest updates without manually reloading the page.',
  },
  {
    version: '1.19.0',
    category: 'shorts',
    date: '2026-06-17',
    summary:
      'Shorts on desktop: scroll with your mouse wheel to move between shorts (like the up/down arrow keys), the action buttons are smaller and sit at the bottom, and the up/down navigation arrows now stay on the far right — with the comments panel opening to their left.',
  },
  {
    version: '1.18.0',
    category: 'upload',
    date: '2026-06-17',
    summary:
      'The community picker when uploading now lists the communities you’re subscribed to (sorted by size) right under the default one, so you don’t have to search for your usual communities.',
  },
  {
    version: '1.17.0',
    category: 'upload',
    date: '2026-06-15',
    summary:
      'The community picker when uploading is redesigned: each community shows a card with its subscriber count and bio, and you can expand it to read the full About and rules. Video and audio cards now gently zoom on hover, and audio cards now match the look of video cards (16:9 cover, author with a follow button).',
  },
  {
    version: '1.16.0',
    category: 'upload',
    date: '2026-06-15',
    summary:
      'Videos posted to Hive now include a “Watch on 3Speak” link at the bottom that opens the right page (the shorts player for shorts, the watch page for videos). A video’s link is now based on its title instead of its description (shorts still use the first words of their text).',
  },
  {
    version: '1.15.0',
    category: 'chat',
    date: '2026-06-15',
    summary:
      'You can now edit or delete your own chat messages from the ⋯ menu on a message (edited ones show an “edited” mark). Starting a new chat now only accepts real Hive usernames.',
  },
  {
    version: '1.14.0',
    category: 'profile',
    date: '2026-06-15',
    summary:
      'Cleaner profile page: the Videos/Shorts/Audio/Playlists tabs now look like proper tabs with a red underline, and opening a short or playlist then pressing the browser back button returns you to the same tab. Shorts thumbnails fit their cards instead of stretching.',
  },
  {
    version: '1.13.0',
    category: 'chat',
    date: '2026-06-14',
    summary:
      'Big chat upgrade: send GIFs and emojis (with inline :shortcode: typing), paste images into a chat, and see rich cards for 3Speak/Hive links. Messages now do multiple lines, quoting, forwarding, timestamps and full-screen image view. Shorts show view counts, and creator profiles have a “Write message” button.',
  },
  {
    version: '1.12.1',
    category: 'chat',
    date: '2026-06-13',
    summary:
      'Chat polish: images shared in a chat now show up inline instead of as a raw link, and your own messages now use an easy-to-read grey bubble.',
  },
  {
    version: '1.12.0',
    category: 'chat',
    date: '2026-06-13',
    summary:
      'New 3Speak Chat: message any Hive user with direct messages, and join channels, from the new chat icon in the top bar (or the /chat page). It connects on its own — no extra signature popup.',
  },
  {
    version: '1.11.1',
    category: 'upload',
    date: '2026-06-12',
    summary:
      'Your video now starts uploading in the background as soon as you reach the “Add details” step — usually ready by the time you press publish — with a progress bar under the steps showing how it’s going. Uploads are also spread across multiple servers now, keeping them fast even when lots of people upload at once.',
  },
  {
    version: '1.11.0',
    category: 'upload',
    date: '2026-06-11',
    summary:
      'Your scheduled videos now appear in your profile’s Videos list with a “Scheduled” date badge, in the spot they’ll publish. You can open one to watch it before it goes live, and use the pen (edit) button on its page to change the details, reschedule, or cancel it. The editor now opens as a popup right on the video, so you stay where you are.',
  },
  {
    version: '1.10.7',
    category: 'upload',
    date: '2026-06-11',
    summary:
      'Before an upload starts, 3Speak now checks you have enough Hive Resource Credits (RC) to publish. If you’re too low it explains why and estimates when your RC will have refilled enough, instead of letting the whole upload run and then fail. This applies to both video and audio uploads.',
  },
  {
    version: '1.10.6',
    category: 'account',
    date: '2026-06-11',
    summary:
      'When you’re logged in with a Hive wallet and tap “Change account”, it now opens the account switcher directly instead of the sign-up / log-in screen.',
  },
  {
    version: '1.10.5',
    category: 'profile',
    date: '2026-06-11',
    summary:
      'Tapping “Edit Video” on your profile now shows a short guide: you can edit any of your videos from its page using the pen button, which the guide highlights for you.',
  },
  {
    version: '1.10.4',
    category: 'upload',
    date: '2026-06-11',
    summary:
      'Fixed the emoji picker in the video description box (the upload “Add details” step) being cut off — the full picker now shows instead of being clipped by the box.',
  },
  {
    version: '1.10.3',
    category: 'shorts',
    date: '2026-06-09',
    summary:
      'On desktop, the Shorts page (/shorts) now opens the comments panel by default so you can read along while watching. On mobile it stays closed (tap the comment icon to open).',
  },
  {
    version: '1.10.2',
    category: 'upload',
    date: '2026-06-09',
    summary:
      'Scheduling a video now works no matter how you’re logged in. Before, scheduling (and editing or cancelling a scheduled post on the Edit scheduled post page) asked you to sign a message, which failed for HiveSigner and ManteAuth logins — that signature step is gone, so it just works.',
  },
  {
    version: '1.10.1',
    category: 'upload',
    date: '2026-06-09',
    summary:
      'Uploading a video your browser can’t read or preview — such as iPhone HEVC/H.265 .MOV files — now works smoothly: it no longer fails on the thumbnail step, and the upload and preview steps show a clear note instead of a broken player. The file still uploads and is converted for playback.',
  },
  {
    version: '1.10.0',
    category: 'general',
    date: '2026-06-09',
    summary:
      'Navigation refresh: a Settings (cog) button in the top bar opens settings directly, and logged-out visitors get a clearer red “Log in” button. On mobile, the profile menu in the bottom bar now matches the desktop menu. You can also drag & drop files into the video uploader, the thumbnail picker, and the audio cover spots.',
  },
  {
    version: '1.9.13',
    category: 'upload',
    date: '2026-06-08',
    summary:
      'Fixed video and short uploads that could fail to publish for some accounts — for example 3Speak Pro members with no beneficiaries set. Publishing now works reliably for everyone.',
  },
  {
    version: '1.9.12',
    category: 'audio',
    date: '2026-06-08',
    summary:
      'The cover you choose now sticks to voice memos and snap audio — it’s saved with the post and shows on the Audio page (/audio). Before, a recording could end up with no cover.',
  },
  {
    version: '1.9.11',
    category: 'audio',
    date: '2026-06-08',
    summary:
      'Audio now shows an icon for each type — song, podcast, voice message and more — on the Audio page (/audio) and its filter chips.',
  },
  {
    version: '1.9.10',
    category: 'watch',
    date: '2026-06-08',
    summary:
      "Fixed view counts on Shorts and videos so plays are counted again. Shorts opened from a shared link now load and play correctly, and on a Short whose original post isn't available the like, comment and reshare buttons are turned off instead of showing an error.",
  },
  {
    version: '1.9.9',
    category: 'notifications',
    date: '2026-06-07',
    summary:
      'Notifications have a new look that matches 3Speak — they stack in a list, have a close (×) button, and you can swipe them away to the right.',
  },
  {
    version: '1.9.8',
    category: 'upload',
    date: '2026-06-07',
    summary:
      'Image uploads for thumbnails and covers are fixed — including the cover picker when you create a playlist in the audio uploader.',
  },
  {
    version: '1.9.7',
    category: 'upload',
    date: '2026-06-07',
    summary:
      'Publishing is more reliable across all logins. The first time you upload you may be asked to authorize @threespeak to post on your behalf — then videos, shorts, audio, and video reactions all publish smoothly.',
  },
  {
    version: '1.9.6',
    category: 'general',
    date: '2026-06-05',
    summary:
      "On mobile, tap your avatar in the bottom bar to see the app version and which Hive node you're connected to. The “what's new” popup is also easier to browse — arrow buttons on desktop and swipe-to-snap on mobile.",
  },
  {
    version: '1.9.5',
    category: 'settings',
    date: '2026-06-05',
    summary:
      "Settings now shows the app version and which Hive node you're connected to. The main page also loads thumbnails a little faster.",
  },
  {
    version: '1.9.4',
    category: 'watch',
    date: '2026-06-05',
    summary:
      'On a video page you can now click the vote count to pin the list of voters — it shows everyone who voted and scrolls. The payout popover also shows an estimated HIVE/HP split.',
  },
  {
    version: '1.9.3',
    category: 'tips',
    date: '2026-06-05',
    summary:
      'The 3Speak Pro section on your Wallet page has a cleaner two-column layout with calmer colours.',
  },
  {
    version: '1.9.2',
    category: 'general',
    date: '2026-06-05',
    summary:
      'A visual refresh for dark mode — calmer colours with less red and outlined buttons. The notifications bell now shows a small dot instead of a number.',
  },
  {
    version: '1.9.1',
    category: 'general',
    date: '2026-06-04',
    summary:
      "3Speak now has a changelog! From now on, whenever we ship an update you'll see a short note like this explaining what's new. It pops up automatically after an update — nothing for you to do.",
  },
  {
    version: '1.9.0',
    category: 'general',
    date: '2026-06-03',
    summary:
      'A big update to make 3Speak faster and more complete. Feeds load quicker, Community pages now show every video posted to that community, and view counts are back on video and audio cards. We also added a screen for scheduled posts and made uploads larger and faster.',
  },
  {
    version: '1.8.0',
    category: 'audio',
    date: '2026-05-20',
    summary:
      'Pay-per-listen arrived for audio and Pro members get a news ticker. 3Speak now also picks a fast, reliable Hive connection automatically — you can choose your own in the connection settings.',
  },
  {
    version: '1.7.0',
    category: 'audio',
    date: '2026-05-06',
    summary:
      'Audio comes to 3Speak. Share a podcast or music track from the upload menu and listen with the new built-in audio player, plus new profile and social links.',
  },
  {
    version: '1.5.0',
    category: 'tips',
    date: '2026-04-10',
    summary:
      '3Speak Pro is here. Subscribe for premium perks and show a Pro badge on your avatar across the site. There is a free trial too — find it on your Wallet page.',
  },
  {
    version: '1.4.0',
    category: 'notifications',
    date: '2026-04-07',
    summary:
      'Notifications! A new bell icon in the top bar shows your comments, follows, mentions and rewards. They are grouped together, big votes get a "whale" alert, and there is a full Notifications page.',
  },
  {
    version: '1.3.0',
    category: 'upload',
    date: '2026-04-06',
    summary:
      'You can now edit your own videos. Open one of your videos and use the Edit button to change the title, tags, description, or thumbnail.',
  },
  {
    version: '1.2.1',
    category: 'account',
    date: '2026-04-04',
    summary: 'The Hive login popup (HiveAuth) is clearer, with improved text and layout.',
  },
  {
    version: '1.2.0',
    category: 'playlists',
    date: '2026-04-01',
    summary:
      'Playlists got better. You can now search your playlists, collapse result groups, and use quick filter chips to find what you want.',
  },
  {
    version: '1.1.0',
    category: 'home',
    date: '2026-03-26',
    summary:
      'Easier browsing. Tag pages now have filters for type and date, tabs show how many videos they contain, and specially curated videos get a badge.',
  },
  {
    version: '1.0.3',
    category: 'general',
    date: '2026-03-20',
    summary:
      'Mobile polish: a smaller tipping popup, a fixed comment box, and better title spacing on phones.',
  },
  {
    version: '1.0.2',
    category: 'upload',
    date: '2026-03-12',
    summary:
      'Cleaner posting. Titles and short descriptions now show a character limit as you type, and new posts use tidier links.',
  },
  {
    version: '1.0.1',
    category: 'general',
    date: '2026-03-08',
    summary:
      "You can now report content. Use the new Report option in the “⋯” menu on any video, comment, or user profile.",
  },
];

// Semver compare of "x.y.z" — returns >0 if a is newer than b.
function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

// All changelog entries strictly newer than `version` (newest first).
export function changelogSince(version) {
  if (!version) return [];
  return CHANGELOG.filter((e) => compareVersions(e.version, version) > 0);
}

/**
 * Entries grouped by category, for the popup: [{ category, entries }]. A group
 * keeps the entries' order (newest first), and the groups come in the order of
 * their newest entry, so what changed last is on top.
 */
export function groupChangelog(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = CHANGELOG_CATEGORIES.includes(e.category) ? e.category : 'general';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups].map(([category, list]) => ({ category, entries: list }));
}
