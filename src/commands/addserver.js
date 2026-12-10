// /addserver [server]: saves ALL of a server's emojis to your own list, so
// /emoji server:<it> can send them. Only you see the servers you add.
//
// How beri gets the emoji list:
//   - beri is in the server -> reads it directly (and keeps it live afterwards)
//   - the server is public (Discovery) -> Discord's server preview lists its emojis
//   - otherwise beri has to be invited once; after saving, it can be removed and
//     the emojis keep working as images.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { saveUserServer, userServers } from '../lib/store.js';
import { getMember, inviteUrl, matching, serverEmojis, sharedServers } from '../lib/servers.js';

export const data = new SlashCommandBuilder()
  .setName('addserver')
  .setDescription("Save all of a server's emojis to your /emoji (only you see your servers)")
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Server, its ID, or an invite link (default: the server you are in)')
      .setAutocomplete(true),
  );

const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i;

// Suggests the server you're in right now (even if beri isn't in it), then every
// other server beri can see you in. Discord never tells a bot the full list of
// servers someone is in, so other servers need an ID or invite link.
export async function autocomplete(interaction) {
  const [shared, mine] = await Promise.all([
    sharedServers(interaction.client, interaction.user.id),
    userServers(interaction.user.id),
  ]);
  const added = new Set(mine.map((s) => s.id));
  const choices = [];

  if (interaction.guildId) {
    const known = interaction.client.guilds.cache.get(interaction.guildId)?.name ?? mine.find((s) => s.id === interaction.guildId)?.name;
    const status = added.has(interaction.guildId) ? 'update' : 'add';
    choices.push({ name: `This server${known ? `: ${known}` : ''} (${status})`, value: interaction.guildId });
  }
  for (const g of shared) {
    if (g.id === interaction.guildId) continue;
    choices.push({ name: added.has(g.id) ? `${g.name} (update)` : g.name, value: g.id });
  }
  await interaction.respond(matching(choices, interaction.options.getFocused()));
}

/** Works out which server was meant: { id, name?, here? } or { invalid } or null. */
async function resolveTarget(interaction) {
  const input = interaction.options.getString('server')?.trim();
  if (!input) {
    // The server the command was used in. This works even where beri isn't a member,
    // because beri can also be installed to a person's account.
    return interaction.guildId ? { id: interaction.guildId, name: interaction.guild?.name, here: true } : null;
  }
  const invite = input.match(INVITE);
  if (invite) {
    const info = await interaction.client.fetchInvite(invite[1]).catch(() => null);
    return info?.guild ? { id: info.guild.id, name: info.guild.name } : { invalid: 'That invite link is invalid or expired.' };
  }
  if (/^\d{17,21}$/.test(input)) return { id: input, name: interaction.client.guilds.cache.get(input)?.name };
  const guild = interaction.client.guilds.cache.find((g) => g.name.toLowerCase() === input.toLowerCase());
  return guild
    ? { id: guild.id, name: guild.name }
    : { invalid: `beri can't find a server called "${input}". Run /addserver inside it, or use its ID or an invite link.` };
}

/** The server's emojis as { name, emojis }, or null if beri can't see them. */
async function readEmojis(interaction, target) {
  const guild = interaction.client.guilds.cache.get(target.id);
  if (guild) {
    if (!(await getMember(guild, interaction.user.id))) return { notMember: guild.name };
    return { name: guild.name, emojis: serverEmojis(guild) };
  }
  // Public (Discovery) servers have a preview that lists their emojis.
  const preview = await interaction.client.fetchGuildPreview(target.id).catch(() => null);
  if (preview) return { name: preview.name, emojis: [...preview.emojis.values()] };
  return null;
}

export async function execute(interaction) {
  const reply = (content, components = []) => interaction.editReply({ content, components });

  const target = await resolveTarget(interaction);
  if (!target || target.invalid) {
    await interaction.reply({
      content: target?.invalid ?? 'Run `/addserver` inside the server you want, or give its ID or an invite link.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const found = await readEmojis(interaction, target);

  if (found?.notMember) {
    await reply(`You need to be a member of **${found.notMember}** to add it.`);
    return;
  }

  if (!found) {
    // A private server beri isn't in: nothing to read the emoji list from.
    const where = target.name ? `**${target.name}**` : 'this server';
    const button = new ButtonBuilder()
      .setLabel('Invite beri')
      .setStyle(ButtonStyle.Link)
      .setURL(inviteUrl(interaction.client, target.id));
    await reply(
      `beri isn't in ${where}, so it can't see its emoji list. ` +
        'Invite beri with the button below (needs **Manage Server**, or ask someone who has it), then run `/addserver` again.\n' +
        "-# beri only has to be there once: after the emojis are saved you can remove it, and they'll keep working (sent as images).",
      [new ActionRowBuilder().addComponents(button)],
    );
    return;
  }

  if (found.emojis.length === 0) {
    await reply(`**${found.name}** has no custom emojis to save.`);
    return;
  }

  const result = await saveUserServer(interaction.user.id, { id: target.id, ...found });
  const n = found.emojis.length;
  await reply(
    `${result === 'added' ? 'Saved' : 'Updated'} **${found.name}**: all ${n} emoji${n === 1 ? '' : 's'}. ` +
      `Send them with \`/emoji server:${found.name}\`. Only you see it.`,
  );
}
