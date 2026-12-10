import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { emojisFor } from '../lib/beriEmojis.js';
import { BERI_SOURCE, matching, myServers } from '../lib/servers.js';
import { asPickable } from '../lib/links.js';
import { savedEmojis } from '../lib/store.js';

// The default source: this person's own emojis (saved links + personal beri emojis).
const MINE_SOURCE = 'mine';
// Buttons from pickers opened before sources existed: beri's shared + personal.
const LEGACY_SOURCE = 'legacy';

const PER_ROW = 5; // Discord's max buttons per row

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
  return {
    title: `emojis from **${server.name}**`,
    note: server.live ? null : "beri isn't in this server, so these send as images.",
    emojis: server.emojis,
  };
}

// Discord allows 40 components per message (each row counts, plus each button):
// 1 title + 6 rows x (1 row + 5 buttons) = 37. So 30 emojis fit on one page, or
// 28 plus ◀ ▶ in the last row when there are more pages.
const ROWS = 6;
const ONE_PAGE = ROWS * PER_ROW; // 30
const PER_PAGE_PAGED = ONE_PAGE - 2; // 28

// Set once Discord refuses emojis beri can't access on a button (see showPicker).
let linkIconsRejected = false;

function buildPicker(source, { title, note, emojis }, page, linkIcons = !linkIconsRejected) {
  const perPage = emojis.length <= ONE_PAGE ? ONE_PAGE : PER_PAGE_PAGED;
  const pages = Math.max(1, Math.ceil(emojis.length / perPage));
  page = Math.min(Math.max(page, 0), pages - 1);
  const shown = emojis.slice(page * perPage, (page + 1) * perPage);

  // Each button shows the emoji's picture and its name.
  const buttons = shown.map((e) => {
    const button = new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}send:${source}:${e.id}`)
      .setStyle(ButtonStyle.Secondary)
      .setLabel(e.name.length > 20 ? `${e.name.slice(0, 19)}…` : e.name);
    // Saved links may be from servers beri isn't in; if Discord refuses those
    // pictures on buttons, they fall back to the name only.
    if (!e.link || linkIcons) button.setEmoji({ id: e.id, name: e.name, animated: e.animated ?? false });
    return button;
  });

  if (pages > 1) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}page:${source}:${page - 1}`)
        .setLabel('◀')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}page:${source}:${page + 1}`)
        .setLabel('▶')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(page === pages - 1),
    );
  }

  const rows = [];
  for (let i = 0; i < buttons.length; i += PER_ROW) {
    rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + PER_ROW)));
  }

  const header = [
    `Pick one of ${title} to send${pages > 1 ? ` (page ${page + 1} of ${pages}, ${emojis.length} emojis)` : ''}:`,
    note && `-# ${note}`,
  ]
    .filter(Boolean)
    .join('\n');

  // Components V2 messages allow 40 components (vs 25 buttons), so more emojis fit.
  return {
    components: [new TextDisplayBuilder().setContent(header), ...rows],
    flags: MessageFlags.IsComponentsV2,
  };
}

/** Sends or updates the picker; retries without link pictures if Discord refuses them. */
async function showPicker(interaction, method, source, loaded, page, extraFlags = 0) {
  const send = (picker) => interaction[method]({ ...picker, flags: picker.flags | extraFlags });
  try {
    await send(buildPicker(source, loaded, page));
  } catch (err) {
    const emojiRejected = err.code === 50035 && /emoji/i.test(JSON.stringify(err.rawError ?? err.message));
    if (!emojiRejected || !loaded.emojis.some((e) => e.link)) throw err;
    console.warn('Discord refused saved-emoji pictures on buttons; showing names only.');
    linkIconsRejected = true;
    await send(buildPicker(source, loaded, page, false));
  }
}

// Suggest beri first (the default), then only this person's own added servers.
export async function autocomplete(interaction) {
  const servers = await myServers(interaction.client, interaction.user.id);
  const choices = [
    { name: 'your emojis (default)', value: MINE_SOURCE },
    { name: "beri (beri's default emojis)", value: BERI_SOURCE },
    ...servers.map((s) => ({ name: s.live ? s.name : `${s.name} (saved copy)`, value: s.id })),
  ];
  await interaction.respond(matching(choices, interaction.options.getFocused()));
}

// /emoji [server] -> a private (ephemeral) picker only the person who ran it can see.
export async function execute(interaction) {
  const typed = interaction.options.getString('server')?.trim().toLowerCase();
  // Empty means your own emojis; "beri" is the shared default set; "saved" kept as an alias of mine.
  const source = !typed || typed === MINE_SOURCE || typed === 'saved' ? MINE_SOURCE : typed;
  const loaded = await loadSource(interaction, source, true);
  const { error, emojis } = loaded;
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
  await showPicker(interaction, 'reply', source, loaded, 0, MessageFlags.Ephemeral);
}

/** Can beri post a normal message in the channel this click came from? */
function canPostDirectly(interaction) {
  // beri's own DMs with the person.
  if (interaction.context === InteractionContextType.BotDM) return true;
  // A server beri is in: check its permissions in this channel.
  if (!interaction.inCachedGuild()) return false;
  const send = interaction.channel?.isThread()
    ? PermissionFlagsBits.SendMessagesInThreads
    : PermissionFlagsBits.SendMessages;
  return interaction.appPermissions?.has([PermissionFlagsBits.ViewChannel, send]) ?? false;
}

/**
 * Sends the emoji as a brand-new channel message (not attached to the picker).
 * Where beri can't post (a server it isn't in, other DMs, or no permission) it
 * falls back to an interaction message, which Discord shows as a reply.
 */
async function postEmoji(interaction, content) {
  const message = { content, allowedMentions: { parse: [] } };
  if (canPostDirectly(interaction)) {
    // Acknowledge the click without touching the picker, then post.
    await interaction.deferUpdate();
    try {
      await interaction.channel.send(message);
      return;
    } catch (err) {
      console.warn(`Couldn't post in #${interaction.channel?.name ?? 'channel'} (${err.code ?? err.message}); sending as a reply.`);
      await interaction.followUp(message);
      return;
    }
  }
  await interaction.reply(message);
}

// A button on the picker was clicked.
export async function handleButton(interaction) {
  const parts = interaction.customId.split(':');
  // Pickers opened before servers existed have no source part: those are beri's.
  const [, action, source, arg] = parts.length === 3 ? [parts[0], parts[1], LEGACY_SOURCE, parts[2]] : parts;

  // Re-check every click: the person must still be allowed to use this source.
  const loaded = await loadSource(interaction, source);
  const { error, emojis } = loaded;
  if (error) {
    await interaction.reply({ content: error, flags: MessageFlags.Ephemeral });
    return;
  }

  if (action === 'page') {
    // Swap the picker to another page; it stays private.
    await showPicker(interaction, 'update', source, loaded, Number(arg));
    return;
  }

  if (action === 'send') {
    const emoji = emojis.find((e) => e.id === arg);
    if (!emoji) {
      await interaction.reply({ content: 'That emoji no longer exists.', flags: MessageFlags.Ephemeral });
      return;
    }
    // Post the emoji as its own message; the private picker stays open for more.
    await postEmoji(interaction, emoji.toString());
  }
}
