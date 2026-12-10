// beri's own emojis (application emojis): shared ones everyone sees, plus
// personal ones recorded in data/emojis.json that only their owner sees.
import { allPersonalIds, personalIds } from './store.js';

/** Sort by ID = upload order (Discord IDs grow over time). */
const byId = (a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1);

/**
 * What one person can use: shared emojis first, then their own.
 * Other people's personal emojis are left out.
 */
export async function emojisFor(client, userId, { refresh = false } = {}) {
  const manager = client.application.emojis;
  if (refresh || manager.cache.size === 0) await manager.fetch();
  const [mine, personal] = await Promise.all([personalIds(userId), allPersonalIds()]);
  const all = [...manager.cache.values()];
  return {
    shared: all.filter((e) => !personal.has(e.id)).sort(byId),
    mine: all.filter((e) => mine.has(e.id)).sort(byId),
  };
}
