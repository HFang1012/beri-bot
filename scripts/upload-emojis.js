// Uploads every image in a folder as one of beri's application emojis.
// Usage: npm run upload-emojis -- <folder>
// "07-chicks.png" becomes the emoji "chicks": numbers are dropped and dashes become underscores.
// Emojis whose name already exists are skipped, so it is safe to run again.
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { REST, Routes } from 'discord.js';

const MIME = { '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_BYTES = 256 * 1024;

const folder = process.argv[2];
const { DISCORD_TOKEN, CLIENT_ID } = process.env;
if (!folder) {
  console.error('Usage: npm run upload-emojis -- <folder>');
  process.exit(1);
}
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('DISCORD_TOKEN and CLIENT_ID must be set in .env');
  process.exit(1);
}

export function toEmojiName(filename) {
  return filename
    .slice(0, -extname(filename).length)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_') // dashes, spaces, etc. -> underscore
    .replace(/(^|_)\d+(?=_|$)/g, '') // drop number-only parts like "07"
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

const rest = new REST().setToken(DISCORD_TOKEN);
const existing = await rest.get(Routes.applicationEmojis(CLIENT_ID));
const taken = new Set(existing.items.map((e) => e.name));

const files = (await readdir(folder)).filter((f) => MIME[extname(f).toLowerCase()]).sort();
let added = 0;

for (const file of files) {
  const name = toEmojiName(file);
  if (name.length < 2) {
    console.warn(`skip ${file}: name "${name}" is shorter than 2 characters`);
    continue;
  }
  if (taken.has(name)) {
    console.log(`skip ${file}: "${name}" already exists`);
    continue;
  }
  const bytes = await readFile(join(folder, file));
  if (bytes.length > MAX_BYTES) {
    console.warn(`skip ${file}: ${bytes.length} bytes is over the 256 KB limit`);
    continue;
  }
  const image = `data:${MIME[extname(file).toLowerCase()]};base64,${bytes.toString('base64')}`;
  const emoji = await rest.post(Routes.applicationEmojis(CLIENT_ID), { body: { name, image } });
  taken.add(name);
  added++;
  console.log(`added ${file} -> :${emoji.name}: (${emoji.id})`);
}

console.log(`Done: ${added} added, ${taken.size} total.`);
