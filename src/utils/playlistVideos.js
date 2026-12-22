import axios from 'axios';
import { getHiveUrl } from './hiveNode';
import { CHECKER_URL } from './config';
import { shortHeading, SHORT_TITLE_MAX } from './shortTitle';

// A reply's caption as one line of title: links keep their text, bare URLs
// (the player embed a snap carries) and images go, a `#tag` stays a tag.
function captionTitle(body) {
  const text = String(body || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<img[^>]*>/gi, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*(?:#{1,6}\s+|>\s*)/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > SHORT_TITLE_MAX ? `${text.slice(0, SHORT_TITLE_MAX - 1).trimEnd()}…` : text;
}

/**
 * A playlist item's title. A video post carries its own Hive title. A short or a
 * snap is a Hive REPLY, whose title is empty: the uploader and the edit dialog
 * write the creator's title as a `## Title` first line instead
 * (utils/shortTitle.js), so read that, and a reply without one gets its caption,
 * the same as on the watch page and in the feeds. Reading only `post.title` left
 * every short in a playlist without a name.
 */
export function playlistItemTitle(post) {
  const own = String(post?.title || '').trim();
  if (own) return own;
  return shortHeading(post?.body) || captionTitle(post?.body);
}

/**
 * A post body as one line of plain show notes for an episode tile: no images,
 * no player link, no markup. Same rules as the checker's playlist feed
 * (routes/rss.js showNotesFromBody); the audio uploader only writes the notes
 * into the Hive post.
 */
export function postSummary(body, max = 400) {
  const text = String(body || '')
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/^\s*https?:\/\/audio\.3speak\.tv\/play\S*\s*$/gim, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*(?:#{1,6}|>)\s*/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

/**
 * Fetch video data from Hive for a list of playlist items
 */
export async function fetchVideosForPlaylist(items) {
  if (!items?.length) return [];

  // Sort items by position
  const sortedItems = [...items].sort((a, b) => a.position - b.position);

  // Fetch all video data in parallel
  const videoPromises = sortedItems.map(async (item) => {
    try {
      const response = await axios.post(getHiveUrl(), {
        jsonrpc: '2.0',
        method: 'condenser_api.get_content',
        params: [item.author, item.permlink],
        id: 1,
      });

      const post = response.data?.result;
      if (!post || !post.author) return null;

      // Parse json_metadata for video info
      let metadata = {};
      try {
        metadata = typeof post.json_metadata === 'string'
          ? JSON.parse(post.json_metadata)
          : post.json_metadata || {};
      } catch (e) {
        console.error('Error parsing metadata:', e);
      }

      // Extract thumbnail
      let thumbnail = null;
      if (metadata.image?.[0]) {
        thumbnail = metadata.image[0];
      }

      // Extract duration from video metadata
      const duration = metadata.video?.info?.duration || 0;

      // Detect audio: the body contains an audio.3speak.tv/play?a=<permlink> link
      // (the marker the checker's audioHiveSync also uses)
      const audioMatch = typeof post.body === 'string'
        ? post.body.match(/audio\.3speak\.tv\/play\?a=([^\s)]+)/)
        : null;
      const audioPermlink = audioMatch?.[1] || null;

      // For audio items, eagerly resolve the embed-audio doc so we can render
      // the same AudioTile used elsewhere and trigger playback via the global player.
      let audioDoc = null;
      if (audioPermlink) {
        try {
          const { data: ad } = await axios.get(
            `${CHECKER_URL}/audio?owner=${encodeURIComponent(post.author)}&permlink=${encodeURIComponent(audioPermlink)}&limit=1`
          );
          audioDoc = ad?.audio?.[0] || null;
        } catch { /* no audio doc: the item still lists as a plain post */ }
      }

      return {
        author: post.author,
        permlink: post.permlink,
        title: playlistItemTitle(post),
        summary: audioDoc ? postSummary(post.body) : '',
        created_at: post.created,
        images: { thumbnail },
        duration,
        position: item.position,
        added_at: item.added_at,
        parentAuthor: post.parent_author || '',
        parentPermlink: post.parent_permlink || '',
        isAudio: !!audioDoc,
        audioPermlink,
        audioDoc,
      };
    } catch (error) {
      console.error(`Error fetching video ${item.author}/${item.permlink}:`, error);
      return null;
    }
  });

  const videos = await Promise.all(videoPromises);
  return videos.filter(Boolean);
}
