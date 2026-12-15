// Emojis kept as image links: works for any custom emoji, even from servers
// beri isn't in, because Discord serves every emoji's image publicly by ID.

const CDN = 'https://cdn.discordapp.com/emojis';
export const MAX_SAVED = 100;

// <:name:id> / <a:name:id> as Discord writes them in text.
const EMOJI_TAG = /<(a?):(\w{2,32}):(\d{17,21})>/g;
// https://cdn.discordapp.com/emojis/<id>.<ext>?size=..&name=..&animated=true (from "Copy Link")
const EMOJI_LINK = /https?:\/\/(?:cdn|media)\.discordapp\.(?:com|net)\/emojis\/(\d{17,21})\.(png|gif|webp|jpe?g)(\?[^\s>]*)?/gi;

/** Link to an emoji's image. size=48 keeps it close to emoji size. */
export function emojiUrl({ id, animated }) {
  return `${CDN}/${id}.${animated ? 'gif' : 'png'}?size=48&quality=lossless`;
}

/** Every emoji in some text, from tags or copied links: [{ id, name, animated }]. */
export function parseEmojis(text, fallbackName) {
  const found = new Map();
  for (const [, a, name, id] of text.matchAll(EMOJI_TAG)) {
    if (!found.has(id)) found.set(id, { id, name, animated: a === 'a' });
  }
  for (const [, id, ext, query] of text.matchAll(EMOJI_LINK)) {
    if (found.has(id)) continue;
    const params = new URLSearchParams(query?.slice(1) ?? '');
    const name = params.get('name') || fallbackName || `emoji_${id.slice(-4)}`;
    found.set(id, { id, name, animated: ext.toLowerCase() === 'gif' || params.get('animated') === 'true' });
  }
  return [...found.values()];
}

/** Checks the image really exists; also catches animated emojis pasted as tags without the "a". */
export async function verify(emoji) {
  const res = await fetch(emojiUrl(emoji), { method: 'HEAD' }).catch(() => null);
  if (res?.ok) return emoji;
  if (!emoji.animated) {
    // Some links don't say whether they're animated: try the GIF too.
    const gif = { ...emoji, animated: true };
    const res2 = await fetch(emojiUrl(gif), { method: 'HEAD' }).catch(() => null);
    if (res2?.ok) return gif;
  }
  return null;
}

/**
 * A saved entry in the same shape the picker uses for real emojis. `link` means
 * beri may not be able to show it on a button.
 */
export function asPickable(saved) {
  return { ...saved, link: true };
}
