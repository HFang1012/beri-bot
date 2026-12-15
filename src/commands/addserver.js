// /addserver [server]: saves ALL of a server's emojis to your own list, so
// /emoji server:<it> can send them. Only you see the servers you add.
//
// How beri gets the emoji list:
//   - beri is in the server -> reads it directly (and keeps it live afterwards)
//   - the server is public (Discovery) -> Discord's server preview lists its emojis
//   - otherwise Discord won't show beri the list, so the person picks/pastes the
//     emojis into `emojis:` and beri copies their images (any number of batches),
//     or invites beri once to copy them all.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { addToUserServer, saveUserServer, userServers } from '../lib/store.js';
import { saveImages } from '../lib/images.js';
import { parseEmojis } from '../lib/links.js';
import { getMember, inviteUrl, matching, serverEmojis, sharedServers } from '../lib/servers.js';

export const data = new SlashCommandBuilder()
  .setName('addserver')
  .setDescription("Save all of a server's emojis to your /emoji (only you see your servers)")
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Server, its ID, or an invite link (default: the server you are in)')
      .setAutocomplete(true),
  )
  .addStringOption((o) =>
    o
      .setName('emojis')
      .setDescription("For servers beri isn't in: pick or paste the emojis to copy (as many as you like)")
      .setMaxLength(6000),
  )
  .addStringOption((o) =>
    o.setName('name').setDescription('What to call this server in /emoji').setMinLength(2).setMaxLength(60),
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
    // Discord doesn't let a bot list the emojis of a private server it isn't in,
    // but every emoji's image is public, so copy the ones the person picks.
    const picked = parseEmojis(interaction.options.getString('emojis') ?? '');
    if (picked.length > 0) {
      const saved = (await userServers(interaction.user.id)).find((s) => s.id === target.id);
      const name = interaction.options.getString('name') ?? saved?.name ?? target.name ?? `Server …${target.id.slice(-4)}`;
      const { result, added, total } = await addToUserServer(interaction.user.id, { id: target.id, name, emojis: picked });
      saveImages(added); // in the background: there can be hundreds
      const skipped = picked.length - added.length;
      await reply(
        `${result === 'added' ? 'Saved' : 'Updated'} **${name}**: copied ${added.length} emoji${added.length === 1 ? '' : 's'}` +
          `${skipped ? ` (${skipped} already saved)` : ''}, ${total} in total. Send them with \`/emoji server:${name}\`.\n` +
          '-# Run `/addserver emojis:` again to copy more. Only you see this server.',
      );
      return;
    }

    const button = new ButtonBuilder()
      .setLabel('Invite beri (copies all)')
      .setStyle(ButtonStyle.Link)
      .setURL(inviteUrl(interaction.client, target.id));
    await reply(
      [
        `${target.name ? `**${target.name}**` : 'This server'} is private, so Discord doesn't let beri see its emoji list ` +
          "(public servers from Server Discovery work without beri; private ones don't). Two ways:",
        '**1. Pick them:** run `/addserver emojis:` and choose emojis from this server in the emoji menu ' +
          '(hold **Shift** while clicking to pick many at once). Add `name:` to name the server. beri copies their images; repeat to add more.',
        '**2. Copy all at once:** invite beri with the button (needs **Manage Server**). You can remove it afterwards and the emojis keep working.',
      ].join('\n'),
      [new ActionRowBuilder().addComponents(button)],
    );
    return;
  }

  if (found.emojis.length === 0) {
    await reply(`**${found.name}** has no custom emojis to save.`);
    return;
  }

  const result = await saveUserServer(interaction.user.id, { id: target.id, ...found });
  saveImages(found.emojis); // in the background: there can be hundreds
  const n = found.emojis.length;
  await reply(
    `${result === 'added' ? 'Saved' : 'Updated'} **${found.name}**: all ${n} emoji${n === 1 ? '' : 's'}. ` +
      `Send them with \`/emoji server:${found.name}\`. Only you see it.`,
  );
}
