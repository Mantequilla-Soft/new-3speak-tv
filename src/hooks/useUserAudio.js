import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { CHECKER_URL } from '../utils/config';

/**
 * A creator's audio, newest first, up to 100 (the checker's page). One query
 * key for the Audio tab (UserAudioList) and the Overview, which reads how many
 * there are for its "Show more". `user` null: nothing is fetched.
 */
export function useUserAudio(user) {
  return useQuery({
    queryKey: ['user-audio', user],
    queryFn: async () => {
      const { data } = await axios.get(`${CHECKER_URL}/audio?owner=${encodeURIComponent(user)}&limit=100&sort=newest`);
      return data?.audio || [];
    },
    enabled: !!user,
  });
}
