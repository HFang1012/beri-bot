// /copy: a private gallery of emoji images. Bots can't touch your clipboard, so you
// copy with Discord itself (right-click → Copy Image, or long-press on mobile) and
// paste anywhere. The pasted image is sent by YOU, so it works in DMs too.
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MediaGalleryBuilder,
  MessageFlags,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { BERI_SOURCE, MINE_SOURCE, loadSource } from '../lib/picker.js';
import { emojiUrl } from '../lib/links.js';
import { paddedEmoji } from '../lib/padded.js';
import { autocomplete as emojiAutocomplete } from './emoji.js';

// Buttons: copy:page:<source>:<page>
export const COMPONENT_PREFIX = 'copy:';
// Discord allows at most 10 files per message, so 10 images per page.
const PER_PAGE = 10;

export const data = new SlashCommandBuilder()
  .setName('copy')
  .setDescription('Show emoji images you can copy and paste anywhere')
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Empty = your emojis. "beri" = the default emojis. Or one of your /addserver servers')
      .setAutocomplete(true),
  );

// Same suggestions as /emoji: your emojis, beri, then your servers.
export const autocomplete = emojiAutocomplete;

/**
 * One page: the padded images (so Discord's rounded corners don't cut them off)
 * as attachments in a gallery, plus ◀ ▶ when there's more than one page.
 */
async function buildPage(source, { title, emojis }, page) {
  const pages = Math.max(1, Math.ceil(emojis.length / PER_PAGE));
  page = Math.min(Math.max(page, 0), pages - 1);
  const slice = emojis.slice(page * PER_PAGE, (page + 1) * PER_PAGE);

  // Make the images in parallel; if one fails, show Discord's own image instead.
  const items = await Promise.all(
    slice.map(async (e, i) => {
      try {
        const file = await paddedEmoji(e);
        file.name = `${page * PER_PAGE + i + 1}_${file.name}`; // unique within the message
        return { file, url: `attachment://${file.name}`, name: e.name };
      } catch (err) {
        console.warn(`Couldn't pad :${e.name}: for /copy (${err.message}); using its link.`);
        return { url: emojiUrl({ id: e.id, animated: e.animated }), name: e.name };
      }
    }),
  );

  const header = [
    `**Copy** ${title}${pages > 1 ? ` · page ${page + 1} of ${pages} (${emojis.length} emojis)` : ''}`,
    '-# Right-click an image → **Copy Image** (on mobile: long-press → Copy), then paste anywhere. It sends as you.',
  ].join('\n');

  const gallery = new MediaGalleryBuilder().addItems(
    items.map((it) => (item) => item.setURL(it.url).setDescription(it.name)),
  );
  const components = [new TextDisplayBuilder().setContent(header), gallery];
  if (pages > 1) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${COMPONENT_PREFIX}page:${source}:${page - 1}`)
          .setLabel('◀')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === 0),
        new ButtonBuilder()
          .setCustomId(`${COMPONENT_PREFIX}page:${source}:${page + 1}`)
          .setLabel('▶')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === pages - 1),
      ),
    );
  }
  return {
    components,
    files: items.filter((it) => it.file).map((it) => it.file),
    attachments: [], // drop the previous page's images when switching pages
    flags: MessageFlags.IsComponentsV2,
  };
}

// /copy [server] -> a private gallery only the person who ran it can see.
export async function execute(interaction) {
  const typed = interaction.options.getString('server')?.trim().toLowerCase();
  const source = !typed || typed === MINE_SOURCE || typed === 'saved' ? MINE_SOURCE : typed;
  // Making the images can take a moment; Discord needs an answer within 3 seconds.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const loaded = await loadSource(interaction, source, true);
  if (loaded.error || loaded.emojis.length === 0) {
    const empty = {
      [MINE_SOURCE]: "You don't have any emojis yet. Pin some with `/pin`, or use `/copy server:beri`.",
      [BERI_SOURCE]: "beri doesn't have any default emojis yet.",
    };
    await interaction.editReply(loaded.error ?? empty[source] ?? 'That server has no emojis.');
    return;
  }
  await interaction.editReply(await buildPage(source, loaded, 0));
}

// ◀ ▶ on the gallery.
export async function handleComponent(interaction) {
  const [, action, source, page] = interaction.customId.split(':');
  if (action !== 'page') return;
  await interaction.deferUpdate();
  const loaded = await loadSource(interaction, source);
  if (loaded.error) {
    await interaction.followUp({ content: loaded.error, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.editReply(await buildPage(source, loaded, Number(page)));
}
