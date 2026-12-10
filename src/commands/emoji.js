import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';

// Discord allows 5 rows of 5 buttons. 4 rows hold emojis; the 5th holds
// the page arrows when there are more emojis than fit on one page.
const PER_ROW = 5;
const PER_PAGE = 20;

// Every button's customId starts with this, so index.js knows to send them here.
export const BUTTON_PREFIX = 'emoji:';

export const data = new SlashCommandBuilder()
  .setName('emoji')
  .setDescription("Pick one of beri's emojis to send");

// Upload order (= ID order, since Discord IDs grow over time).
async function getEmojis(client, refresh = false) {
  const manager = client.application.emojis;
  if (refresh || manager.cache.size === 0) await manager.fetch();
  return [...manager.cache.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

function buildPicker(emojis, page) {
  const pages = Math.max(1, Math.ceil(emojis.length / PER_PAGE));
  page = Math.min(Math.max(page, 0), pages - 1);
  const shown = emojis.slice(page * PER_PAGE, (page + 1) * PER_PAGE);

  const rows = [];
  for (let i = 0; i < shown.length; i += PER_ROW) {
    rows.push(
      new ActionRowBuilder().addComponents(
        shown.slice(i, i + PER_ROW).map((e) =>
          new ButtonBuilder()
            .setCustomId(`${BUTTON_PREFIX}send:${e.id}`)
            .setEmoji({ id: e.id, name: e.name, animated: e.animated ?? false })
            .setStyle(ButtonStyle.Secondary),
        ),
      ),
    );
  }

  if (pages > 1) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}page:${page - 1}`)
          .setLabel('◀')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === 0),
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}pageinfo`)
          .setLabel(`${page + 1} / ${pages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}page:${page + 1}`)
          .setLabel('▶')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === pages - 1),
      ),
    );
  }

  return { content: 'Pick an emoji to send:', components: rows };
}

// /emoji -> a private (ephemeral) picker only the person who ran it can see.
export async function execute(interaction) {
  const emojis = await getEmojis(interaction.client, true);
  if (emojis.length === 0) {
    await interaction.reply({ content: "beri doesn't have any emojis yet.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.reply({ ...buildPicker(emojis, 0), flags: MessageFlags.Ephemeral });
}

// A button on the picker was clicked.
export async function handleButton(interaction) {
  const [, action, arg] = interaction.customId.split(':');

  if (action === 'page') {
    // Swap the picker to another page; it stays private.
    const emojis = await getEmojis(interaction.client);
    await interaction.update(buildPicker(emojis, Number(arg)));
    return;
  }

  if (action === 'send') {
    const manager = interaction.client.application.emojis;
    const emoji = manager.cache.get(arg) ?? (await manager.fetch(arg).catch(() => null));
    if (!emoji) {
      await interaction.reply({ content: 'That emoji no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }
    // A non-ephemeral reply posts a new public message with just the emoji.
    // The private picker is left untouched, so it can be clicked again.
    await interaction.reply(emoji.toString());
  }
}
