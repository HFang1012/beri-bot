// Emoji images kept on disk (data/images/<id>.png or .gif), so a saved emoji
// keeps working even if the original is deleted from Discord.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA_DIR } from './store.js';

const CDN = 'https://cdn.discordapp.com/emojis';
const DIR = join(DATA_DIR, 'images');
const AT_ONCE = 4; // downloads at the same time when saving many

/** The emoji's image as a Buffer: the saved file, or downloaded (and saved) the first time. */
export async function emojiImage({ id, animated }) {
  const name = `${id}.${animated ? 'gif' : 'png'}`;
  const file = join(DIR, name);
  try {
    return await readFile(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const res = await fetch(`${CDN}/${name}?size=128&quality=lossless`);
  if (!res.ok) throw new Error(`couldn't download the emoji image (HTTP ${res.status})`);
  const image = Buffer.from(await res.arrayBuffer());

  await mkdir(DIR, { recursive: true });
  // Write to a temp file then rename, so a crash never leaves half an image.
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, image);
  await rename(tmp, file);
  return image;
}

/** Saves the images of many emojis. Never throws, so it can run in the background. */
export async function saveImages(emojis) {
  const queue = [...emojis];
  let failed = 0;
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      await emojiImage(e).catch(() => failed++);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (failed) console.warn(`Couldn't save ${failed} of ${emojis.length} emoji image(s).`);
}
