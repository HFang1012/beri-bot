import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';
import { emojisFor } from '../lib/beriEmojis.js';
import { BERI_SOURCE, matching, myServers, serverEmojis } from '../lib/servers.js';
import { asPickable } from '../lib/links.js';
import { savedEmojis } from '../lib/store.js';

// The default source: this person's own emojis (saved links + personal beri emojis).
const MINE_SOURCE = 'mine';
// Buttons from pickers opened before sources existed: beri's shared + personal.
const LEGACY_SOURCE = 'legacy';

// Discord allows 5 rows of 5 buttons. 4 rows hold emojis; the 5th holds
// the page arrows when there are more emojis than fit on one page.
const PER_ROW = 5;
const PER_PAGE = 20;

// Every button's customId starts with this, so index.js knows to send them here.
// Format: emoji:send:<source>:<emojiId> and emoji:page:<source>:<page>,
// where <source> is "mine", "beri" or a server ID.
export const BUTTON_PREFIX = 'emoji:';

export const data = new SlashCommandBuilder()
  .setName('emoji')
  .setDescription('Pick an emoji to send')
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Empty = your emojis. "beri" = the default emojis. Or one of your /addserver servers')
      .setAutocomplete(true),
  );

/**
 * The emojis this person may pick from a source, or an error message.
 * mine (default): their personal beri emojis + their /saveemoji links.
 * beri: the shared default emojis everyone has.
 * A server: only one they added with /addserver, that beri is still in and
 * they're still a member of.
 */
async function loadSource(interaction, source, refresh = false) {
  const userId = interaction.user.id;
  if (source === MINE_SOURCE) {
    const { mine } = await emojisFor(interaction.client, userId, { refresh });
    const saved = (await savedEmojis(userId)).map(asPickable);
    return { title: 'your emojis', emojis: [...mine, ...saved] };
  }
  if (source === BERI_SOURCE) {
    const { shared } = await emojisFor(interaction.client, userId, { refresh });
    return { title: "beri's default emojis", emojis: shared };
  }
  if (source === LEGACY_SOURCE) {
    const { shared, mine } = await emojisFor(interaction.client, userId, { refresh });
    return { title: "beri's emojis", emojis: [...shared, ...mine] };
  }
  const server = (await myServers(interaction.client, interaction.user.id)).find((s) => s.id === source);
  if (!server) return { error: "That isn't one of your servers. Add it with /addserver." };
  if (server.problem) return { error: `Can't use **${server.name}**: ${server.problem}.` };
  return { title: `emojis from **${server.guild.name}**`, emojis: serverEmojis(server.guild) };
}

function buildPicker(source, title, emojis, page) {
  const pages = Math.max(1, Math.ceil(emojis.length / PER_PAGE));
  page = Math.min(Math.max(page, 0), pages - 1);
  const shown = emojis.slice(page * PER_PAGE, (page + 1) * PER_PAGE);

  const rows = [];
  for (let i = 0; i < shown.length; i += PER_ROW) {
    rows.push(
      new ActionRowBuilder().addComponents(
        shown.slice(i, i + PER_ROW).map((e) => {
          const button = new ButtonBuilder()
            .setCustomId(`${BUTTON_PREFIX}send:${source}:${e.id}`)
            .setStyle(ButtonStyle.Secondary);
          // A bot can only put emojis it has access to on a button. Saved links may be
          // from servers beri isn't in, so those buttons show the name instead.
          return e.link
            ? button.setLabel(e.name)
            : button.setEmoji({ id: e.id, name: e.name, animated: e.animated ?? false });
        }),
      ),
    );
  }

  if (pages > 1) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}page:${source}:${page - 1}`)
          .setLabel('◀')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === 0),
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}pageinfo`)
          .setLabel(`${page + 1} / ${pages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`${BUTTON_PREFIX}page:${source}:${page + 1}`)
          .setLabel('▶')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(page === pages - 1),
      ),
    );
  }

  return { content: `Pick one of ${title} to send:`, components: rows };
}

// Suggest beri first (the default), then only this person's own added servers.
export async function autocomplete(interaction) {
  const servers = await myServers(interaction.client, interaction.user.id);
  const choices = [
    { name: 'your emojis (default)', value: MINE_SOURCE },
    { name: "beri (beri's default emojis)", value: BERI_SOURCE },
    ...servers.map((s) => ({ name: s.problem ? `${s.name} (${s.problem})` : s.name, value: s.id })),
  ];
  await interaction.respond(matching(choices, interaction.options.getFocused()));
}

// /emoji [server] -> a private (ephemeral) picker only the person who ran it can see.
export async function execute(interaction) {
  const typed = interaction.options.getString('server')?.trim().toLowerCase();
  // Empty means your own emojis; "beri" is the shared default set; "saved" kept as an alias of mine.
  const source = !typed || typed === MINE_SOURCE || typed === 'saved' ? MINE_SOURCE : typed;
  const { error, title, emojis } = await loadSource(interaction, source, true);
  if (error || emojis.length === 0) {
    const empty = {
      [MINE_SOURCE]:
        "You don't have any emojis yet. Save some with `/saveemoji`, or use `/emoji server:beri` for beri's default emojis.",
      [BERI_SOURCE]: "beri doesn't have any default emojis yet.",
    };
    const content = error ?? empty[source] ?? 'That server has no emojis.';
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.reply({ ...buildPicker(source, title, emojis, 0), flags: MessageFlags.Ephemeral });
}

// A button on the picker was clicked.
export async function handleButton(interaction) {
  const parts = interaction.customId.split(':');
  // Pickers opened before servers existed have no source part: those are beri's.
  const [, action, source, arg] = parts.length === 3 ? [parts[0], parts[1], LEGACY_SOURCE, parts[2]] : parts;

  // Re-check every click: the person must still be allowed to use this source.
  const { error, title, emojis } = await loadSource(interaction, source);
  if (error) {
    await interaction.reply({ content: error, flags: MessageFlags.Ephemeral });
    return;
  }

  if (action === 'page') {
    // Swap the picker to another page; it stays private.
    await interaction.update(buildPicker(source, title, emojis, Number(arg)));
    return;
  }

  if (action === 'send') {
    const emoji = emojis.find((e) => e.id === arg);
    if (!emoji) {
      await interaction.reply({ content: 'That emoji no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }
    // A non-ephemeral reply posts a new public message with just the emoji.
    // The private picker is left untouched, so it can be clicked again.
    await interaction.reply(emoji.toString());
  }
}
