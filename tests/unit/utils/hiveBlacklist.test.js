import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SEED, isBlacklisted, isBlacklistedItem, stripBlacklisted, stripBlacklistedText,
  mentionsBlacklisted, blacklistedUserInLocation, loadHiveBlacklist, blacklistedNames,
  installBlacklistTransport, patchDhiveClient, blacklistCss, subscribeBlacklist, _test,
} from '../../../src/utils/hiveBlacklist';
import { isCreatorHidden } from '../../../src/utils/hiddenCreators';

const BAD = 'airdrop-notice';

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

beforeEach(() => {
  _test.reset();
  vi.stubGlobal('localStorage', memoryStorage());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('hiveBlacklist: the list', () => {
  it('starts from the seed and matches names loosely', () => {
    expect(SEED).toContain(BAD);
    expect(isBlacklisted(BAD)).toBe(true);
    expect(isBlacklisted('@Airdrop-Notice')).toBe(true);
    expect(isBlacklisted('alice')).toBe(false);
    expect(isBlacklisted('')).toBe(false);
  });

  it('never hides the signed-in viewer from themselves', () => {
    localStorage.setItem('user_id', BAD);
    expect(isBlacklisted(BAD)).toBe(false);
    expect(stripBlacklisted([{ author: BAD }])).toEqual([{ author: BAD }]);
  });
});

describe('hiveBlacklist: stripBlacklisted', () => {
  it('drops list items by author, owner, voter, sender ... and keeps the rest', () => {
    const data = { result: [{ author: 'alice' }, { author: BAD }, { owner: BAD }, { voter: BAD }, { sender: BAD }, { owner: 'bob' }] };
    expect(stripBlacklisted(data)).toEqual({ result: [{ author: 'alice' }, { owner: 'bob' }] });
  });

  it('returns the very same value when nothing is listed, and never changes the input', () => {
    const data = { items: [{ author: 'alice', votes: [{ voter: 'bob' }] }] };
    expect(stripBlacklisted(data)).toBe(data);
    const dirty = { items: [{ author: BAD }] };
    const copy = JSON.parse(JSON.stringify(dirty));
    stripBlacklisted(dirty);
    expect(dirty).toEqual(copy);
  });

  it('filters nested lists (votes, replies) inside items it keeps', () => {
    const post = [{ author: 'alice', active_votes: [{ voter: BAD }, { voter: 'bob' }], replies: [{ author: BAD }] }];
    expect(stripBlacklisted(post)).toEqual([{ author: 'alice', active_votes: [{ voter: 'bob' }], replies: [] }]);
  });

  it('knows author objects, wrappers and Hive notification text', () => {
    expect(stripBlacklisted([{ author: { username: BAD } }, { author: { username: 'a' } }])).toHaveLength(1);
    expect(stripBlacklisted([{ video: { author: BAD } }, { video: { author: 'a' } }])).toHaveLength(1);
    expect(stripBlacklisted([{ type: 'reply', msg: `@${BAD} replied to you` }, { type: 'vote', msg: '@bob voted on your post' }]))
      .toEqual([{ type: 'vote', msg: '@bob voted on your post' }]);
  });

  it('drops whole account-history tuples and subscriber tuples, never shrinks a tuple', () => {
    const history = [[1, { op: ['transfer', { from: BAD, to: 'me', memo: 'claim' }] }], [2, { op: ['transfer', { from: 'bob', to: 'me' }] }]];
    expect(stripBlacklisted(history)).toEqual([history[1]]);
    const subs = [[BAD, 'guest', null], ['alice', 'member', null]];
    expect(stripBlacklisted(subs)).toEqual([subs[1]]);
    const tuple = ['transfer', { from: BAD }];
    expect(stripBlacklisted(tuple)).toBe(tuple);
  });

  it('drops listed names from plain string lists', () => {
    expect(stripBlacklisted({ reblogged_by: ['alice', BAD] })).toEqual({ reblogged_by: ['alice'] });
  });

  it('isBlacklistedItem checks one item', () => {
    expect(isBlacklistedItem({ _id: 'x', owner: BAD })).toBe(true);
    expect(isBlacklistedItem({ _id: 'x', owner: 'alice' })).toBe(false);
    expect(isBlacklistedItem(null)).toBe(false);
  });
});

describe('hiveBlacklist: JSON text', () => {
  it('leaves text without a listed name untouched', () => {
    const text = '{"items":[{"author":"alice"}]}';
    expect(mentionsBlacklisted(text)).toBe(false);
    expect(stripBlacklistedText(text)).toBe(text);
  });

  it('rewrites text that holds a listed item, keeps text that only mentions one', () => {
    expect(JSON.parse(stripBlacklistedText(`[{"author":"${BAD}"},{"author":"a"}]`))).toEqual([{ author: 'a' }]);
    const mention = `{"body":"beware of ${BAD}"}`;
    expect(stripBlacklistedText(mention)).toBe(mention);
    expect(stripBlacklistedText(`not json ${BAD}`)).toBe(`not json ${BAD}`);
  });
});

describe('hiveBlacklist: page addresses', () => {
  it.each([
    [`/@${BAD}`, ''], [`/@${BAD}/some-video`, ''], ['/watch', `?v=${BAD}/x`], [`/audio/${BAD}/p`, ''],
    [`/post/${BAD}/p`, ''], [`/embed/${BAD}/p`, ''], [`/tip/@${BAD}/p`, ''], [`/links/${BAD}`, ''],
    [`/@${BAD}/links`, ''], [`/wallet/${BAD}`, ''], [`/recap/${BAD}`, ''], ['/shorts', `?user=${BAD}`],
    ['/shorts', `?v=${BAD}/s`], ['/post/x', `?a=${BAD}/p`],
  ])('gates %s%s', (path, search) => {
    expect(blacklistedUserInLocation(path, search)).toBe(BAD);
  });

  it('lets everything else through', () => {
    expect(blacklistedUserInLocation('/@alice', '')).toBeNull();
    expect(blacklistedUserInLocation('/watch', '?v=alice/x')).toBeNull();
    expect(blacklistedUserInLocation('/discover', '')).toBeNull();
    expect(blacklistedUserInLocation('/shorts', '?user=alice')).toBeNull();
  });
});

describe('hiveBlacklist: loading the list from the checker', () => {
  const CHECKER = 'https://checker.example';
  const checkerAnswer = (body) => ({ json: async () => body });
  const fromHive = (names) => checkerAnswer({ observer: 'hiveio', names, source: 'hive', updatedAt: '2026-12-09T12:00:00.000Z' });

  it('replaces the list with the checker’s, stores it and tells listeners; one request, no Hive node', async () => {
    const seen = vi.fn();
    subscribeBlacklist(seen);
    const fetchImpl = vi.fn(async () => fromHive(['new.scam']));
    await loadHiveBlacklist({ checkerUrl: `${CHECKER}/`, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(`${CHECKER}/hive-blacklist`);
    expect(fetchImpl.mock.calls[0][1]?.method).toBeUndefined(); // a plain GET, no JSON-RPC body
    expect(blacklistedNames()).toEqual(['new.scam']);
    expect(isBlacklisted(BAD)).toBe(false);
    expect(seen).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(_test.STORE_KEY)).names).toEqual(['new.scam']);
  });

  it('keeps the list when the checker is down, has only its seed, is switched off or answers no JSON', async () => {
    _test.setNames([BAD, 'other']);
    for (const answer of [
      () => Promise.reject(new Error('down')),
      async () => checkerAnswer({ names: ['seed.name'], source: 'seed' }),
      async () => checkerAnswer({ observer: null, names: [], source: 'off' }),
      async () => fromHive([]),
      async () => ({ json: async () => { throw new SyntaxError('an HTML error page'); } }),
    ]) {
      const fetchImpl = vi.fn(answer);
      await loadHiveBlacklist({ checkerUrl: CHECKER, fetchImpl });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(blacklistedNames().sort()).toEqual([BAD, 'other']);
    }
  });

  it('no checker known: nothing is asked', async () => {
    const fetchImpl = vi.fn();
    await loadHiveBlacklist({ checkerUrl: '', fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('hiveBlacklist: transport', () => {
  it('filters JSON answers from fetch and passes everything else through', async () => {
    const bodies = {
      '/feed': [`[{"author":"${BAD}"},{"author":"alice"}]`, 'application/json; charset=utf-8'],
      '/clean': ['[{"author":"alice"}]', 'application/json'],
      '/page': [`<p>${BAD}</p>`, 'text/html'],
    };
    const responses = {};
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const [body, type] = bodies[url];
      responses[url] = new Response(body, { status: 200, headers: { 'content-type': type } });
      return responses[url];
    }));
    installBlacklistTransport();
    expect(await (await fetch('/feed')).json()).toEqual([{ author: 'alice' }]);
    const clean = await fetch('/clean');
    expect(clean).toBe(responses['/clean']);
    expect(await (await fetch('/page')).text()).toBe(`<p>${BAD}</p>`);
  });

  it('filters what a dhive Client.call returns', async () => {
    class Client { async call() { return [{ author: BAD }, { author: 'alice' }]; } }
    patchDhiveClient(Client);
    patchDhiveClient(Client); // once only
    expect(await new Client().call('bridge', 'get_ranked_posts', {})).toEqual([{ author: 'alice' }]);
  });
});

describe('hiveBlacklist: stream chat style and the hidden-creator check', () => {
  it('hides stream chat lines by avatar URL', () => {
    const css = blacklistCss([BAD, 'x.y']);
    expect(css).toContain(`.hh-chat__msg:has(> img[src*="/u/${BAD}/avatar"])`);
    expect(css).toContain('/u/x.y/avatar');
  });

  it('isCreatorHidden says yes for a listed account without asking the checker', async () => {
    const f = vi.fn(async () => { throw new Error('no network expected'); });
    vi.stubGlobal('fetch', f);
    expect(await isCreatorHidden(BAD)).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
});
