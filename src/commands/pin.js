// /pin: a private picker for choosing your main emojis (the /emoji default).
// A dropdown picks where to browse (beri's defaults, your pins, or one of your
// /addserver servers). Clicking an emoji pins it; clicking a pinned (green) one unpins it.
import {
  ActionRowBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { BERI_SOURCE, PINS_SOURCE, buildGrid, loadSource, sendPicker } from '../lib/picker.js';
import { myServers } from '../lib/servers.js';
import { MAX_SAVED } from '../lib/links.js';
import { saveImages } from '../lib/images.js';
import { addSaved, removeSaved, savedEmojis } from '../lib/store.js';

// customIds: pin:source (dropdown), pin:toggle:<source>:<emojiId>:<page>, pin:page:<source>:<page>
export const COMPONENT_PREFIX = 'pin:';

export const data = new SlashCommandBuilder()
  .setName('pin')
  .setDescription('Choose the emojis that show by default in /emoji');

/** Dropdown of places to browse, with the current one selected. Max 25 options. */
async function sourceMenu(interaction, current) {
  const servers = await myServers(interaction.client, interaction.user.id);
  const options = [
    { label: "beri's default emojis", value: BERI_SOURCE, description: 'The emojis everyone has' },
    { label: 'Your pinned emojis', value: PINS_SOURCE, description: 'Click one to unpin it' },
    ...servers.slice(0, 23).map((s) => ({
      label: s.name.slice(0, 100),
      value: s.id,
      description: `${s.emojis.length} emojis${s.live ? '' : ' · saved copy'}`,
    })),
  ].map((o) => ({ ...o, default: o.value === current }));
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`${COMPONENT_PREFIX}source`).setPlaceholder('Choose a server').addOptions(options),
  );
}

async function buildPinPicker(interaction, source, page, linkIcons) {
  const loaded = await loadSource(interaction, source);
  const pinned = new Set((await savedEmojis(interaction.user.id)).map((e) => e.id));
  const emojis = loaded.emojis ?? [];

  const grid = buildGrid(
    emojis,
    page,
    {
      idFor: (e) => `${COMPONENT_PREFIX}toggle:${source}:${e.id}:${page}`,
      pageId: (p) => `${COMPONENT_PREFIX}page:${source}:${p}`,
      // Green = pinned (in your /emoji default list).
      styleFor: (e) => (pinned.has(e.id) ? ButtonStyle.Success : ButtonStyle.Secondary),
    },
    linkIcons,
  );

  const status = loaded.error
    ? loaded.error
    : emojis.length === 0
      ? source === PINS_SOURCE
        ? "You haven't pinned anything yet. Choose a server above and click emojis to pin them."
        : 'No emojis here.'
      : `Click to pin or unpin. **Green** = pinned (${pinned.size}/${MAX_SAVED}).` +
        (grid.pages > 1 ? ` Page ${grid.page + 1} of ${grid.pages}.` : '');

  return {
    picker: {
      components: [
        new TextDisplayBuilder().setContent(`**Pin emojis** · ${loaded.title ?? 'choose a server'}\n${status}`),
        await sourceMenu(interaction, source),
        ...grid.rows,
      ],
      flags: MessageFlags.IsComponentsV2,
    },
  };
}

const showPin = (interaction, method, source, page, extraFlags = 0) =>
  sendPicker(
    interaction,
    method,
    async (linkIcons) => (await buildPinPicker(interaction, source, page, linkIcons)).picker,
    true, // may contain link emojis: allow the image gallery fallback
    extraFlags,
  );

export async function execute(interaction) {
  await showPin(interaction, 'reply', BERI_SOURCE, 0, MessageFlags.Ephemeral);
}

export async function handleComponent(interaction) {
  if (interaction.isStringSelectMenu()) {
    // Switched place in the dropdown: show it from the first page.
    await showPin(interaction, 'update', interaction.values[0], 0);
    return;
  }

  const [, action, source, id, page] = interaction.customId.split(':');
  if (action === 'page') {
    await showPin(interaction, 'update', source, Number(id));
    return;
  }
  if (action !== 'toggle') return;

  const userId = interaction.user.id;
  const pins = await savedEmojis(userId);
  if (pins.some((e) => e.id === id)) {
    await removeSaved(userId, id);
  } else {
    // Only emojis visible in the source the person is browsing can be pinned.
    const emoji = (await loadSource(interaction, source)).emojis?.find((e) => e.id === id);
    if (!emoji) {
      await interaction.reply({ content: 'That emoji no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }
    if (pins.length >= MAX_SAVED) {
      await interaction.reply({
        content: `You've pinned the maximum of ${MAX_SAVED}. Unpin some first.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const entry = { id: emoji.id, name: emoji.name, animated: emoji.animated ?? false };
    await addSaved(userId, entry);
    saveImages([entry]); // in the background: Discord needs an answer within 3 seconds
  }
  // Redraw the same page so the button turns green / grey.
  await showPin(interaction, 'update', source, Number(page));
}
