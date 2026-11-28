import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchMembershipSettings,
  checkMembership,
  fetchMemberLooks,
  fetchMembershipsBy,
  fetchMembersWall,
  fetchPaidPlaylists,
  forgetMemberships,
} from '../lib/memberships';

const MINUTE = 60_000;

/** A channel's membership settings (null when it offers none). */
export function useMembershipSettings(channel) {
  return useQuery({
    queryKey: ['memberships', 'settings', channel],
    queryFn: () => fetchMembershipSettings(channel),
    enabled: !!channel,
    staleTime: MINUTE,
    retry: 1,
  });
}

/** Is `user` a member of `channel`: { member, since, months, paidUntil, color, badgeName }. */
export function useMembershipCheck(channel, user) {
  return useQuery({
    queryKey: ['memberships', 'check', channel, user],
    queryFn: () => checkMembership(channel, user),
    enabled: !!channel && !!user,
    staleTime: MINUTE,
    retry: 1,
  });
}

/** The channels `user` is a member of, as a Set of names. */
export function useMyMemberChannels(user) {
  const q = useQuery({
    queryKey: ['memberships', 'by', user],
    queryFn: () => fetchMembershipsBy(user),
    enabled: !!user,
    staleTime: 5 * MINUTE,
    retry: 1,
  });
  return useMemo(() => new Set((q.data || []).map((m) => String(m?.channel || '').toLowerCase()).filter(Boolean)), [q.data]);
}

/** The members wall of `channel`. */
export function useMembersWall(channel, enabled = true) {
  return useQuery({
    queryKey: ['memberships', 'wall', channel],
    queryFn: () => fetchMembersWall(channel),
    enabled: !!channel && enabled,
    staleTime: MINUTE,
    retry: 1,
  });
}

/** A channel's paid playlists: [{ playlistId, offerId, asset, price }]. */
export function usePaidPlaylists(channel) {
  return useQuery({
    queryKey: ['memberships', 'playlists', channel],
    queryFn: () => fetchPaidPlaylists(channel),
    enabled: !!channel,
    staleTime: MINUTE,
    retry: 1,
  });
}

/**
 * Member looks for the names in a comment thread: one batched request for the
 * whole thread (lib/memberships.js fetchMemberLooks), again only when names are
 * added. Resolves { [user]: { color, badgeName, months } }, members only.
 */
export function useMemberLooks(channel, users) {
  const key = useMemo(() => [...new Set((users || []).map((u) => String(u || '').toLowerCase()).filter(Boolean))].sort().join(','), [users]);
  const [looks, setLooks] = useState({});
  useEffect(() => {
    if (!channel || !key) { setLooks({}); return undefined; }
    let gone = false;
    fetchMemberLooks(channel, key.split(',')).then((l) => { if (!gone) setLooks(l); });
    return () => { gone = true; };
  }, [channel, key]);
  return looks;
}

/** Re-read every membership query (after joining, buying or saving). */
export function useRefreshMemberships() {
  const qc = useQueryClient();
  return () => {
    forgetMemberships();
    qc.invalidateQueries({ queryKey: ['memberships'] });
  };
}
