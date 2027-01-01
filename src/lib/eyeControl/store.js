import { create } from 'zustand';
import { pack, unpack } from './training';

/**
 * Eye control (experimental, switched on in Settings, General): look at things
 * to press them. This file only holds the switch, its options and the saved
 * training, so the start of the app stays small; the camera and the models load
 * with components/EyeControl when it is turned on.
 *
 * 🔒 Everything here stays in this browser. The training is a list of numbers
 * that says which eye position belongs to which place on the screen, no
 * picture. Nothing of it may ever be sent, synced or logged (the promise in
 * Settings, watched by tests/unit/eyeControl.test.js).
 */
export const OPTIONS_KEY = '3speak_eye_control';
export const TRAINING_KEY = '3speak_eye_training';
const TAB_KEY = '3speak_eye_on'; // sessionStorage: a reload of this tab goes on

export const LOOK_TIMES = [1000, 1500, 2500];
const DEFAULTS = { press: 'look', ms: 1500, autoStart: false };

const get = (box, key) => { try { return box().getItem(key); } catch { return null; } };
const put = (box, key, value) => {
  try {
    if (value == null) box().removeItem(key); else box().setItem(key, value);
    return true;
  } catch { return false; }
};
const local = () => window.localStorage;
const tab = () => window.sessionStorage;

function readOptions() {
  try {
    const o = JSON.parse(get(local, OPTIONS_KEY)) || {};
    return {
      press: o.press === 'brow' ? 'brow' : 'look',
      ms: LOOK_TIMES.includes(o.ms) ? o.ms : DEFAULTS.ms,
      autoStart: o.autoStart === true,
    };
  } catch { return DEFAULTS; }
}
export const readTraining = () => unpack(get(local, TRAINING_KEY) || '');
const about = (t) => (t ? { at: t.at, error: t.error } : null);

/** Can this browser do it at all? */
export const eyeControlPossible = () => typeof window !== 'undefined'
  && !!navigator.mediaDevices?.getUserMedia && typeof WebAssembly === 'object';

export const useEyeControl = create((set, state) => {
  const options = typeof window === 'undefined' ? DEFAULTS : readOptions();
  const saved = typeof window === 'undefined' ? null : readTraining();
  return {
    options,
    training: about(saved), // when, and about how many pixels off
    // The camera is on only while this is true. By itself only after a reload of
    // the same tab, or when "Start by itself" is on; never without a training.
    on: !!saved && eyeControlPossible() && (options.autoStart || get(tab, TAB_KEY) === '1'),
    wish: 'go', // 'go' = use the saved training (or make one), 'teach' = train again
    run: 0, // counts starts, so "Teach again" works while it is on
    start: (wish = 'go') => { put(tab, TAB_KEY, '1'); set((s) => ({ on: true, wish, run: s.run + 1 })); },
    stop: () => { put(tab, TAB_KEY, null); set({ on: false }); },
    setOptions: (part) => {
      const next = { ...state().options, ...part };
      put(local, OPTIONS_KEY, JSON.stringify(next));
      set({ options: next });
    },
    saveTraining: (net, view) => {
      const kept = put(local, TRAINING_KEY, pack(net, view));
      set({ training: kept ? about(readTraining()) : null });
      return kept;
    },
    // Without a training there is nothing to go by, so this also turns it off.
    deleteTraining: () => {
      put(local, TRAINING_KEY, null);
      put(tab, TAB_KEY, null);
      set({ training: null, on: false });
    },
  };
});
