// Shared pieces of the emoji grids used by /emoji (send) and /pin (pin/unpin).
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MediaGalleryBuilder } from 'discord.js';
import { emojisFor } from './beriEmojis.js';
import { BERI_SOURCE, myServers } from './servers.js';
import { asPickable, emojiUrl } from './links.js';
import { savedEmojis } from './store.js';

export { BERI_SOURCE };
// Your main list, the /emoji default: personal beri emojis + pinned/saved emojis.
export const MINE_SOURCE = 'mine';
// Only the pinned/saved emojis (what /pin can unpin).
export const PINS_SOURCE = 'pins';
// Buttons from pickers opened before sources existed: beri's shared + personal.
export const LEGACY_SOURCE = 'legacy';

/**
 * A pinned/saved emoji for the picker: the real emoji when beri can use it
 * (one of its own, or from a server it's in), otherwise the saved entry.
 */
function resolvePinned(client, saved) {
  return client.application.emojis.cache.get(saved.id) ?? client.emojis?.cache.get(saved.id) ?? asPickable(saved);
}

/**
 * The emojis this person may use from a source: { title, emojis } or { error }.
 *   mine:  personal beri emojis + pinned ones   beri: the shared default emojis
 *   pins:  pinned ones only                     <server id>: one of their /addserver servers
 */
export async function loadSource(interaction, source, refresh = false) {
  const { client, user } = interaction;
  if (source === MINE_SOURCE || source === PINS_SOURCE) {
    const pinned = (await savedEmojis(user.id)).map((s) => resolvePinned(client, s));
    if (source === PINS_SOURCE) return { title: 'your pinned emojis', emojis: pinned };
    const { mine } = await emojisFor(client, user.id, { refresh });
    return { title: 'your emojis', emojis: [...mine, ...pinned] };
  }
  if (source === BERI_SOURCE) {
    const { shared } = await emojisFor(client, user.id, { refresh });
    return { title: "beri's default emojis", emojis: shared };
  }
  if (source === LEGACY_SOURCE) {
    const { shared, mine } = await emojisFor(client, user.id, { refresh });
    return { title: "beri's emojis", emojis: [...shared, ...mine] };
  }
  const server = (await myServers(client, user.id)).find((s) => s.id === source);
  if (!server) return { error: "That isn't one of your servers. Add it with /addserver." };
  return {
    title: `emojis from **${server.name}**`,
    emojis: server.emojis,
  };
}

const PER_ROW = 5; // Discord's max buttons per row
// Discord allows 40 components per message; every row and every button counts.
// 6 full rows = 36, leaving room for a title (1) and a dropdown row (2).
const ROWS = 6;
const ONE_PAGE = ROWS * PER_ROW; // 30 emojis
const PER_PAGE_PAGED = ONE_PAGE - 2; // 28 + ◀ ▶

// When Discord refuses pictures on buttons: galleries of 10 images (Discord's max per
// gallery), each followed by 2 rows of numbered buttons. 2 of those + ◀ ▶ + title + dropdown = 32.
const GALLERY_SIZE = 10;
const PER_PAGE_GALLERY = GALLERY_SIZE * 2;

// Set once Discord refuses a picture on a button (an emoji beri can't access).
let linkIconsRejected = false;

const inRows = (buttons) => {
  const rows = [];
  for (let i = 0; i < buttons.length; i += PER_ROW) {
    rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + PER_ROW)));
  }
  return rows;
};

/**
 * Picture-only emoji buttons in a 5-wide grid, plus ◀ ▶ when there are more pages.
 * If beri can't put these pictures on buttons, shows images with numbered buttons instead.
 *   idFor(emoji)     -> the button's customId
 *   pageId(page)     -> customId for a page arrow
 *   styleFor(emoji)  -> optional ButtonStyle (default grey)
 * Returns { rows, page, pages }.
 */
export function buildGrid(emojis, page, { idFor, pageId, styleFor = () => ButtonStyle.Secondary }, linkIcons = !linkIconsRejected) {
  const useGallery = !linkIcons && emojis.some((e) => e.link);
  const pagedSize = useGallery ? PER_PAGE_GALLERY : PER_PAGE_PAGED;
  const perPage = !useGallery && emojis.length <= ONE_PAGE ? ONE_PAGE : pagedSize;
  const pages = Math.max(1, Math.ceil(emojis.length / perPage));
  page = Math.min(Math.max(page, 0), pages - 1);

  const shown = emojis.slice(page * perPage, (page + 1) * perPage);
  const buttons = shown.map((e, i) => {
    const button = new ButtonBuilder().setCustomId(idFor(e)).setStyle(styleFor(e));
    return useGallery
      ? button.setLabel(String(i + 1))
      : button.setEmoji({ id: e.id, name: e.name, animated: e.animated ?? false });
  });
  const arrows =
    pages > 1
      ? [
          new ButtonBuilder().setCustomId(pageId(page - 1)).setLabel('◀').setStyle(ButtonStyle.Primary).setDisabled(page === 0),
          new ButtonBuilder().setCustomId(pageId(page + 1)).setLabel('▶').setStyle(ButtonStyle.Primary).setDisabled(page === pages - 1),
        ]
      : [];
  if (!useGallery) return { rows: inRows([...buttons, ...arrows]), page, pages };

  const rows = [];
  for (let i = 0; i < shown.length; i += GALLERY_SIZE) {
    const images = shown.slice(i, i + GALLERY_SIZE).map((e, j) => ({ media: { url: emojiUrl(e) }, description: `${i + j + 1}` }));
    rows.push(new MediaGalleryBuilder().addItems(images), ...inRows(buttons.slice(i, i + GALLERY_SIZE)));
  }
  return { rows: [...rows, ...inRows(arrows)], page, pages };
}

/**
 * Sends a picker built by (async) build(linkIcons). If Discord refuses link pictures on
 * buttons, rebuilds with an image gallery instead and remembers that for next time.
 */
export async function sendPicker(interaction, method, build, hasLinks, extraFlags = 0) {
  const send = (picker) => interaction[method]({ ...picker, flags: picker.flags | extraFlags });
  try {
    await send(await build(!linkIconsRejected));
  } catch (err) {
    const emojiRejected = err.code === 50035 && /emoji/i.test(JSON.stringify(err.rawError ?? err.message));
    if (!emojiRejected || !hasLinks) throw err;
    console.warn('Discord refused saved-emoji pictures on buttons; showing an image gallery instead.');
    linkIconsRejected = true;
    await send(await build(false));
  }
}
