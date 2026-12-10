// Helpers for using servers as emoji sources in /emoji.
import { userServers } from './store.js';

// beri's own emojis (shared + personal) use this source value; servers use their ID.
export const BERI_SOURCE = 'beri';

/**
 * Link to invite beri to a server. No permissions needed: beri only reads the
 * server's emoji list. With a guildId, Discord preselects that server.
 */
export function inviteUrl(client, guildId) {
  const params = new URLSearchParams({
    client_id: client.application.id,
    scope: 'bot applications.commands',
    permissions: '0',
  });
  if (guildId) {
    params.set('guild_id', guildId);
    params.set('disable_guild_select', 'true');
  }
  return `https://discord.com/oauth2/authorize?${params}`;
}

// "Is this person in that server?" needs a request per server, so remember
// answers briefly; autocomplete has to reply within 3 seconds.
const CACHE_MS = 60_000;
const memberCache = new Map(); // `${guildId}:${userId}` -> { member, at }

/** The person's member object in a server, or null if they aren't in it. */
export async function getMember(guild, userId) {
  const key = `${guild.id}:${userId}`;
  const hit = memberCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.member;
  // A single-member fetch works without the privileged Server Members intent.
  const member = await guild.members.fetch(userId).catch(() => null);
  memberCache.set(key, { member, at: Date.now() });
  return member;
}

/** Servers that both beri and this person are in. */
export async function sharedServers(client, userId) {
  const guilds = [...client.guilds.cache.values()];
  const members = await Promise.all(guilds.map((g) => getMember(g, userId)));
  return guilds.filter((_, i) => members[i]).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * This person's own servers (from /addserver), each with its live guild if
 * beri is still in it and they're still a member, else a reason it's unusable.
 */
export async function myServers(client, userId) {
  const saved = await userServers(userId);
  return Promise.all(
    saved.map(async (s) => {
      const guild = client.guilds.cache.get(s.id);
      if (!guild) return { ...s, problem: "beri isn't in it anymore" };
      if (!(await getMember(guild, userId))) return { ...s, name: guild.name, problem: "you aren't in it anymore" };
      return { ...s, name: guild.name, guild };
    }),
  );
}

/** Usable emojis in a server, in upload order. */
export function serverEmojis(guild) {
  // beri gets live emoji create/update/delete events (GuildExpressions intent),
  // so this cache always matches the server.
  return [...guild.emojis.cache.values()]
    .filter((e) => e.available !== false) // e.g. extra slots lost when boosts ended
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

/** Autocomplete choices from { name, value } items matching what was typed, at most 25. */
export function matching(choices, typed) {
  const t = typed.toLowerCase();
  return choices.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 25).map((c) => ({ ...c, name: c.name.slice(0, 100) }));
}
