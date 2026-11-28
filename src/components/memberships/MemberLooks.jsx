import { createContext, useContext, useMemo } from 'react';
import { useMemberLooks } from '../../hooks/useMemberships';

/**
 * Member colour + badge for the names under one channel's video: the comment
 * section asks the checker once for the whole thread (/memberships/looks) and
 * every comment reads its author's look from here.
 */
const MemberLooksContext = createContext({ channel: null, looks: {} });

/** Every author in a comment tree (comment.author.username, children nested). */
export function collectAuthors(comments, out = new Set()) {
  for (const c of comments || []) {
    const name = c?.author?.username;
    if (name) out.add(String(name).toLowerCase());
    if (c?.children?.length) collectAuthors(c.children, out);
  }
  return out;
}

export function MemberLooksProvider({ channel, comments, children }) {
  const names = useMemo(() => [...collectAuthors(comments)], [comments]);
  const looks = useMemberLooks(channel, names);
  const value = useMemo(() => ({ channel, looks }), [channel, looks]);
  return <MemberLooksContext.Provider value={value}>{children}</MemberLooksContext.Provider>;
}

/** `username`'s member look in the surrounding channel, or null. */
export function useMemberLook(username) {
  const { channel, looks } = useContext(MemberLooksContext);
  const look = username ? looks[String(username).toLowerCase()] : null;
  return look ? { ...look, channel } : null;
}
