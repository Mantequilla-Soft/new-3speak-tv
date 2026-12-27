import { useQuery } from '@tanstack/react-query';
import { fetchStashes } from '../../lib/moments';

/** { stashes, saved } of an account (lib/moments.js fetchStashes), shared by the profile, the pages and the save window. */
export default function useAccountMoments(user) {
  return useQuery({ queryKey: ['moments', 'stashes', user], queryFn: () => fetchStashes(user), enabled: !!user, staleTime: 60 * 1000 });
}
