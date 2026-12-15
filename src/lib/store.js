// Remembers which of beri's emojis belong to which person.
// Discord itself has one shared pool of application emojis; this file is what
// makes some of them "personal". Any app emoji not listed here is shared.
//
// It also keeps each person's own list of servers for /emoji (added with /addserver).
//
// data/emojis.json:
//   { "users":   { "<userId>": [{ "id": "<beri emoji id>", "source": "<original emoji id>" }] },
//     "servers": { "<userId>": [{ "id": "<server id>", "name": "<name>", "emojis": [{ "id", "name", "animated" }] }] },
//     "saved":   { "<userId>": [{ "id": "<emoji id>", "name": "<name>", "animated": false }] } }
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = process.env.BERI_DATA_FILE ?? join(dirname(fileURLToPath(import.meta.url)), '../../data/emojis.json');

// Emoji images are kept next to the data file (see images.js).
export const DATA_DIR = dirname(FILE);

let data = null;
// Writes are chained so two quick adds never overwrite each other.
let writing = Promise.resolve();

async function load() {
  if (data) return data;
  try {
    data = JSON.parse(await readFile(FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    data = { users: {}, servers: {}, saved: {} };
  }
  data.users ??= {};
  data.servers ??= {};
  data.saved ??= {};
  return data;
}

function save() {
  const snapshot = JSON.stringify(data, null, 2);
  writing = writing.then(async () => {
    await mkdir(dirname(FILE), { recursive: true });
    // Write to a temp file then rename, so a crash never leaves half a file.
    await writeFile(`${FILE}.tmp`, snapshot);
    await rename(`${FILE}.tmp`, FILE);
  });
  return writing;
}

/** Emoji IDs this person owns. */
export async function personalIds(userId) {
  return new Set(((await load()).users[userId] ?? []).map((e) => e.id));
}

/** Every emoji ID that belongs to someone (i.e. is not shared). */
export async function allPersonalIds() {
  return new Set(Object.values((await load()).users).flat().map((e) => e.id));
}

/** Original (server) emoji IDs this person has already copied. */
export async function copiedSources(userId) {
  return new Set(((await load()).users[userId] ?? []).map((e) => e.source));
}

export async function addPersonal(userId, emojiId, sourceId) {
  const d = await load();
  (d.users[userId] ??= []).push({ id: emojiId, source: sourceId });
  await save();
}

export async function removePersonal(userId, emojiId) {
  const d = await load();
  d.users[userId] = (d.users[userId] ?? []).filter((e) => e.id !== emojiId);
  if (d.users[userId].length === 0) delete d.users[userId];
  await save();
}

/**
 * The servers this person added with /addserver. Nobody else sees them.
 * [{ id, name, emojis: [{ id, name, animated }] }]: `emojis` is the saved copy
 * of the server's emoji list, used when beri isn't in the server.
 */
export async function userServers(userId) {
  return [...((await load()).servers[userId] ?? [])];
}

/** Adds a server (or refreshes its saved emojis). Returns "added" or "updated". */
export async function saveUserServer(userId, server) {
  const d = await load();
  const list = (d.servers[userId] ??= []);
  const entry = {
    id: server.id,
    name: server.name,
    emojis: server.emojis.map((e) => ({ id: e.id, name: e.name, animated: e.animated ?? false })),
  };
  const i = list.findIndex((s) => s.id === server.id);
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  await save();
  return i >= 0 ? 'updated' : 'added';
}

/**
 * Adds emojis to a server's saved copy without dropping what's already there
 * (for servers beri isn't in, where emojis are added a batch at a time).
 * Returns { result: "added" | "updated", added: <new emojis>, total }.
 */
export async function addToUserServer(userId, server) {
  const d = await load();
  const list = (d.servers[userId] ??= []);
  let entry = list.find((s) => s.id === server.id);
  const result = entry ? 'updated' : 'added';
  if (!entry) list.push((entry = { id: server.id, name: server.name, emojis: [] }));
  if (server.name) entry.name = server.name;
  const have = new Set(entry.emojis.map((e) => e.id));
  const added = server.emojis.filter((e) => !have.has(e.id));
  entry.emojis.push(...added.map((e) => ({ id: e.id, name: e.name, animated: e.animated ?? false })));
  await save();
  return { result, added, total: entry.emojis.length, name: entry.name };
}

/** Removes a server from this person's list. Returns the removed entry, or null. */
export async function removeUserServer(userId, serverId) {
  const d = await load();
  const list = d.servers[userId] ?? [];
  const found = list.find((s) => s.id === serverId) ?? null;
  d.servers[userId] = list.filter((s) => s.id !== serverId);
  if (d.servers[userId].length === 0) delete d.servers[userId];
  await save();
  return found;
}

/** Emojis this person saved or pinned: [{ id, name, animated }]. */
export async function savedEmojis(userId) {
  return [...((await load()).saved[userId] ?? [])];
}

/** Every emoji anyone has saved, pinned or added with a server, without repeats. */
export async function everySavedEmoji() {
  const d = await load();
  const all = [
    ...Object.values(d.saved).flat(),
    ...Object.values(d.servers).flat().flatMap((s) => s.emojis ?? []),
  ];
  return [...new Map(all.map((e) => [e.id, e])).values()];
}

/** Saves an emoji for this person. Returns false if it was already saved. */
export async function addSaved(userId, emoji) {
  const d = await load();
  const list = (d.saved[userId] ??= []);
  if (list.some((e) => e.id === emoji.id)) return false;
  list.push({ id: emoji.id, name: emoji.name, animated: emoji.animated });
  await save();
  return true;
}

/** Removes a saved emoji. Returns the removed entry, or null. */
export async function removeSaved(userId, emojiId) {
  const d = await load();
  const list = d.saved[userId] ?? [];
  const found = list.find((e) => e.id === emojiId) ?? null;
  d.saved[userId] = list.filter((e) => e.id !== emojiId);
  if (d.saved[userId].length === 0) delete d.saved[userId];
  await save();
  return found;
}
