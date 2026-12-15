// Discord rounds the corners of images in messages, which clips the edges of
// emojis that fill their square. Adding a transparent border keeps the rounding
// on empty space, so the whole emoji stays visible.
import sharp from 'sharp';
import { emojiImage } from './images.js';

const SIZE = 48; // the emoji itself: the same size as Discord's big (jumbo) emojis
// Discord's ~8px corner rounding only reaches about 2.4px into the image at the
// diagonal (8 x (1 - 1/sqrt 2)), so a 3px border is enough -> 54x54 image.
const PAD = 3;
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

// Recently used emojis, so repeat sends don't re-process.
const cache = new Map();
const CACHE_MAX = 200;

/** A padded copy of the emoji's image, ready to attach: { attachment, name }. */
export async function paddedEmoji({ id, name, animated }) {
  const key = `${id}:${animated ? 1 : 0}`;
  if (!cache.has(key)) {
    const input = await emojiImage({ id, animated });

    // animated: true processes every frame of a GIF, not just the first.
    let image = sharp(input, { animated: !!animated })
      .resize(SIZE, SIZE, { fit: 'contain', background: CLEAR })
      .extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, background: CLEAR });
    image = animated ? image.gif() : image.png();
    cache.set(key, await image.toBuffer());
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value); // drop the oldest
  }
  const safeName = (name || 'emoji').replace(/[^\w-]/g, '_');
  return { attachment: cache.get(key), name: `${safeName}.${animated ? 'gif' : 'png'}` };
}
