// The example plan at /scripts/example: a filled-in project that lives only in
// the page (no checker call loads, saves or pings it), shown read-only with
// the project tour. The guide's "Take the tour" opens it, so anyone (signed
// out too) can see what a finished plan looks like. Its words are in
// scripts.example.* of every language; picture credits are the real ones.

export const EXAMPLE_ID = 'example';
export const isExample = (id) => id === EXAMPLE_ID;

const OWNER = 'badadib';
const IMG = (k) => `https://images.3speak.tv/images/${k}.webp`;
const THUMBS = [
  IMG('1791127053071-ade859450c76b483'), IMG('1787509839733-d367b1f371ce6c1c'), IMG('1796142567476-fb3cfac793f1175b'),
  IMG('1792275536593-128256ee318cba9f'), IMG('1787403110170-0f4002ccd92eb564'), IMG('1788552821656-1d01eca9b19487d7'),
];
// Commons thumbnail URLs spell ( and ) as %28 and %29.
const COMMONS = (path, w) => {
  const p = path.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${p}/${w}px-${p.split('/').pop()}`;
};
const NO_SOURCE = { provider: 'upload', title: '', credit: '', license: '', licenseUrl: '', page: '' };

// Wikimedia Commons pictures with their real credits and licenses.
const PHOTOS = [
  {
    id: 'mneon', path: '7/78/DFC_0505_Neon-lit_city_street_at_night_reflected_in_a_rain_puddle_colorful_signs_and_lights_mirrored_on_the_wet_pavement.jpg',
    w: 5568, h: 3712, palette: ['#080706', '#302c2b', '#4c110f', '#4b332e', '#4f4e4c'], note: 'neon',
    title: 'DFC 0505 Neon-lit city street at night reflected in a rain puddle colorful signs and lights mirrored on the wet pavement',
    credit: 'PattayaPatrol', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
  },
  {
    id: 'msf', path: '2/21/Rainy_night_in_San_Francisco_(52768468996).jpg',
    w: 6328, h: 9394, palette: ['#0f1315', '#4f2b19', '#f08e12', '#f1ae4f', '#af4f10'],
    title: 'Rainy night in San Francisco (52768468996)',
    credit: 'Sergiy Galyonkin from Raleigh, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
  },
  {
    id: 'mreflect', path: '9/90/(2005)_Neon_Reflections_(5704607800).jpg',
    w: 1680, h: 1260, palette: ['#120d09', '#312615', '#f5f54c', '#af6931', '#cfcb4d'],
    title: '(2005) Neon Reflections (5704607800)',
    credit: 'Diego Torres Silvestre from Sao Paulo, Brazil', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
  },
];

function photo(p, t) {
  const file = p.path.split('/').pop();
  const k = Math.min(1, 20000 / Math.max(p.w, p.h));
  return {
    id: p.id, kind: 'image', image: COMMONS(p.path, 960), thumb: COMMONS(p.path, 500),
    w: Math.round(p.w * k), h: Math.round(p.h * k), color: '', palette: p.palette,
    note: p.note ? t(`scripts.example.mood.${p.note}`) : '',
    source: {
      provider: 'commons', title: p.title, credit: p.credit, license: p.license, licenseUrl: p.licenseUrl,
      page: `https://commons.wikimedia.org/wiki/File:${file}`,
    },
  };
}

const at = (now, minutes) => new Date(now - minutes * 60000).toISOString();

/** The example project in the language of `t`, shaped like a checker answer. */
export function exampleProject(t, now = Date.now()) {
  const x = (k) => t(`scripts.example.${k}`);
  const blocks = [
    { id: 'b1', kind: 'hook', title: '', visual: x('blocks.hookVisual'), text: x('plan.hook') },
    { id: 'b2', kind: 'intro', title: x('blocks.introTitle'), visual: x('blocks.introVisual'), text: x('blocks.introText') },
    { id: 'b3', kind: 'section', title: x('blocks.cupsTitle'), visual: x('blocks.cupsVisual'), text: x('blocks.cupsText') },
    { id: 'b4', kind: 'note', title: '', visual: '', text: x('blocks.noteText') },
    { id: 'b5', kind: 'section', title: x('blocks.vetTitle'), visual: x('blocks.vetVisual'), text: x('blocks.vetText') },
    { id: 'b6', kind: 'section', title: x('blocks.fixTitle'), visual: x('blocks.fixVisual'), text: x('blocks.fixText') },
    { id: 'b7', kind: 'cta', title: '', visual: x('blocks.ctaVisual'), text: x('blocks.ctaText') },
    { id: 'b8', kind: 'outro', title: '', visual: x('blocks.outroVisual'), text: x('blocks.outroText') },
  ];
  // The place and the note come as whole keys (shots.*): a bare quoted word may be an icon name to scripts/icons/scan.mjs.
  const shot = (n, blockId, size, angle, move, lens, place, note, done) => ({
    id: `s${n}`, blockId, size, angle, move, lens, location: x(place),
    desc: x(`shots.s${n}`), notes: note ? x(note) : '', done,
  });
  const shots = [
    shot(1, 'b1', 'cu', 'eye', 'static', '50mm', 'shots.desk', 'shots.light', true),
    shot(2, 'b1', 'insert', 'high', 'static', '35mm', 'shots.desk', 'shots.slow', true),
    shot(3, 'b2', 'ms', 'eye', 'static', '24mm', 'shots.desk', '', true),
    shot(4, 'b3', 'ws', 'high', 'static', '16mm', 'shots.desk', 'shots.focus', true),
    shot(5, 'b3', 'ms', 'low', 'handheld', '35mm', 'shots.hallway', '', false),
    shot(6, 'b5', 'cu', 'overhead', 'static', '50mm', 'shots.kitchen', '', false),
    shot(7, 'b5', 'ws', 'eye', 'pan', '24mm', 'shots.living', '', false),
    shot(8, 'b6', 'ecu', 'eye', 'push', '90mm', 'shots.kitchen', '', false),
    shot(9, 'b7', 'ms', 'eye', 'static', '24mm', 'shots.desk', '', false),
    shot(10, 'b8', 'fs', 'high', 'gimbal', '16mm', 'shots.desk', '', false),
  ];
  const frame = (n, shotId, blockId, dialogue, duration) => ({
    id: `f${n}`, shotId, blockId, image: THUMBS[n - 1], caption: x(`frames.f${n}`), dialogue, duration,
  });
  const frames = [
    frame(1, 's1', 'b1', x('plan.hook'), 3),
    frame(2, 's2', 'b1', '', 2.5),
    frame(3, 's3', 'b2', x('frames.hi'), 4),
    frame(4, 's4', 'b3', '', 3),
    frame(5, 's8', 'b6', '', 3),
    frame(6, 's10', 'b8', x('frames.bye'), 2),
  ];
  const mood = [
    photo(PHOTOS[0], t),
    { id: 'mlamp', kind: 'color', image: '', thumb: '', w: 0, h: 0, color: '#e8a33d', palette: [], note: x('mood.lamp'), source: NO_SOURCE },
    photo(PHOTOS[1], t),
    { id: 'mlook', kind: 'note', image: '', thumb: '', w: 0, h: 0, color: '', palette: [], note: x('mood.look'), source: NO_SOURCE },
    { id: 'mdesk', kind: 'image', image: THUMBS[2], thumb: '', w: 1280, h: 720, color: '', palette: ['#3a3f4a', '#d9c7a8', '#8a6a4b'], note: x('mood.desk'), source: NO_SOURCE },
    photo(PHOTOS[2], t),
  ];
  const part = (rev, minutes, by = OWNER) => ({ rev, updatedAt: at(now, minutes), updatedBy: by });
  return {
    id: EXAMPLE_ID, example: true, owner: OWNER, role: 'view', title: x('plan.title'), stage: 'filming', kind: 'video', color: 'red', metaRev: 1,
    idea: {
      hook: x('plan.hook'),
      note: x('plan.note'),
      titles: [
        { id: 't1', text: x('plan.title'), picked: true },
        { id: 't2', text: x('plan.title2'), picked: false },
        { id: 't3', text: x('plan.title3'), picked: false },
      ],
      tags: ['cats', 'pets', 'vlog', 'catlife'],
      links: [
        { id: 'l1', url: 'https://3speak.tv/watch?v=badadib/the-internet-is-for-cat-vid-801', note: x('plan.link1') },
        { id: 'l2', url: 'https://en.wikipedia.org/wiki/Cat_behavior', note: x('plan.link2') },
      ],
      score: 4,
    },
    script: { format: 'single', wpm: 150, blocks, ...part(14, 12) },
    shots: { items: shots, ...part(9, 40, 'threespeak') },
    frames: { items: frames, ...part(5, 90) },
    mood: { items: mood, ...part(3, 30) },
    collaborators: [
      { user: 'threespeak', role: 'edit', addedAt: at(now, 60 * 24 * 3) },
      { user: 'threespeak-pro', role: 'comment', addedAt: at(now, 60 * 24 * 2) },
    ],
    video: null, createdAt: at(now, 60 * 24 * 6), updatedAt: at(now, 12),
  };
}

/** The example's comments: two open, one resolved. */
export function exampleComments(t, now = Date.now()) {
  const x = (k) => t(`scripts.example.comments.${k}`);
  return [
    { id: 'c1', target: { kind: 'block', id: 'b1' }, author: 'threespeak', text: x('c1'), createdAt: at(now, 180), resolved: false },
    { id: 'c2', target: { kind: 'shot', id: 's8' }, author: 'threespeak-pro', text: x('c2'), createdAt: at(now, 95), resolved: false },
    { id: 'c3', target: { kind: 'project', id: '' }, author: 'threespeak', text: x('c3'), createdAt: at(now, 60 * 26), resolved: true, resolvedBy: OWNER, resolvedAt: at(now, 60 * 20) },
  ];
}
