import {
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { matching, myServers } from '../lib/servers.js';
import { BERI_SOURCE, LEGACY_SOURCE, MINE_SOURCE, buildGrid, loadSource, sendPicker } from '../lib/picker.js';

// Every button's customId starts with this, so index.js knows to send them here.
// Format: emoji:send:<source>:<emojiId> and emoji:page:<source>:<page>,
// where <source> is "mine", "beri" or a server ID.
export const COMPONENT_PREFIX = 'emoji:';

export const data = new SlashCommandBuilder()
  .setName('emoji')
  .setDescription('Pick an emoji to send')
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Empty = your emojis. "beri" = the default emojis. Or one of your /addserver servers')
      .setAutocomplete(true),
  );

function buildPicker(source, { title, note, emojis }, page, linkIcons) {
  const grid = buildGrid(
    emojis,
    page,
    {
      idFor: (e) => `${COMPONENT_PREFIX}send:${source}:${e.id}`,
      pageId: (p) => `${COMPONENT_PREFIX}page:${source}:${p}`,
    },
    linkIcons,
  );
  const header = [
    `Pick one of ${title} to send${grid.pages > 1 ? ` (page ${grid.page + 1} of ${grid.pages}, ${emojis.length} emojis)` : ''}:`,
    note && `-# ${note}`,
  ]
    .filter(Boolean)
    .join('\n');
  // Components V2 messages allow 40 components (vs 25 buttons), so more emojis fit.
  return { components: [new TextDisplayBuilder().setContent(header), ...grid.rows], flags: MessageFlags.IsComponentsV2 };
}

const showPicker = (interaction, method, source, loaded, page, extraFlags = 0) =>
  sendPicker(
    interaction,
    method,
    (linkIcons) => buildPicker(source, loaded, page, linkIcons),
    loaded.emojis.some((e) => e.link),
    extraFlags,
  );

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
        "You don't have any emojis yet. Pin some with `/pin`, or use `/emoji server:beri` for beri's default emojis.",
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
export async function handleComponent(interaction) {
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
