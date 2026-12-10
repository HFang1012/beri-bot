// /addserver [server]: adds a server to your own list, so /emoji can pick from
// its emojis. Only you see the servers you add.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { addUserServer, userServers } from '../lib/store.js';
import { getMember, inviteUrl, matching, serverEmojis, sharedServers } from '../lib/servers.js';

export const data = new SlashCommandBuilder()
  .setName('addserver')
  .setDescription("Add a server's emojis to your /emoji (only you see your servers)")
  .addStringOption((o) =>
    o
      .setName('server')
      .setDescription('Server, its ID, or an invite link (default: the server you are in)')
      .setAutocomplete(true),
  );

const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i;

// Suggest servers beri and this person share that they haven't added yet.
export async function autocomplete(interaction) {
  const [shared, mine] = await Promise.all([
    sharedServers(interaction.client, interaction.user.id),
    userServers(interaction.user.id),
  ]);
  const added = new Set(mine.map((s) => s.id));
  const choices = shared.filter((g) => !added.has(g.id)).map((g) => ({ name: g.name, value: g.id }));
  await interaction.respond(matching(choices, interaction.options.getFocused()));
}

/** Works out which server was meant: { id, name } (name may be unknown), or null. */
async function resolveTarget(interaction) {
  const input = interaction.options.getString('server')?.trim();
  if (!input) {
    // No option: the server the command was used in (works even if beri isn't in it,
    // because beri can also be installed to a person's account).
    return interaction.guildId ? { id: interaction.guildId, name: interaction.guild?.name } : null;
  }
  const invite = input.match(INVITE);
  if (invite) {
    const info = await interaction.client.fetchInvite(invite[1]).catch(() => null);
    return info?.guild ? { id: info.guild.id, name: info.guild.name } : { invalid: 'That invite link is invalid or expired.' };
  }
  if (/^\d{17,21}$/.test(input)) {
    const guild = interaction.client.guilds.cache.get(input);
    return { id: input, name: guild?.name };
  }
  // A typed name: match it against servers beri can see.
  const guild = interaction.client.guilds.cache.find((g) => g.name.toLowerCase() === input.toLowerCase());
  return guild
    ? { id: guild.id, name: guild.name }
    : { invalid: `beri can't find a server called "${input}". It may not be in it yet: use the server's ID or an invite link instead.` };
}

export async function execute(interaction) {
  const reply = (content, components = []) =>
    interaction.reply({ content, components, flags: MessageFlags.Ephemeral });

  const target = await resolveTarget(interaction);
  if (!target) {
    await reply('Run `/addserver` inside the server you want, or give its ID or an invite link.');
    return;
  }
  if (target.invalid) {
    await reply(target.invalid);
    return;
  }

  const guild = interaction.client.guilds.cache.get(target.id);
  if (!guild) {
    // beri has to be a member of the server to read and send its emojis.
    const where = target.name ? `**${target.name}**` : 'that server';
    const button = new ButtonBuilder()
      .setLabel('Invite beri')
      .setStyle(ButtonStyle.Link)
      .setURL(inviteUrl(interaction.client, target.id));
    await reply(
      `beri isn't in ${where} yet, and it has to be in a server before you can add it. ` +
        'Invite beri with the button below (you need **Manage Server** there, or ask someone who has it), ' +
        'then run `/addserver` again.',
      [new ActionRowBuilder().addComponents(button)],
    );
    return;
  }

  if (!(await getMember(guild, interaction.user.id))) {
    await reply(`You need to be a member of **${guild.name}** to add it.`);
    return;
  }

  const added = await addUserServer(interaction.user.id, guild);
  const count = serverEmojis(guild).length;
  await reply(
    added
      ? `Added **${guild.name}** (${count} emoji${count === 1 ? '' : 's'}). Use it with \`/emoji server:${guild.name}\`. Only you see it.`
      : `**${guild.name}** is already in your servers.`,
  );
}
