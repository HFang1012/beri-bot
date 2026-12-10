// /removeserver server:<one of yours>: takes a server off your own list.
// Only changes your list: the server and its emojis are untouched.
import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { removeUserServer, userServers } from '../lib/store.js';
import { matching } from '../lib/servers.js';

export const data = new SlashCommandBuilder()
  .setName('removeserver')
  .setDescription('Remove a server from your /emoji list')
  .addStringOption((o) =>
    o.setName('server').setDescription('Which of your servers to remove').setRequired(true).setAutocomplete(true),
  );

// Shows the name beri sees now, or the saved name if beri has left the server.
const label = (client, s) => client.guilds.cache.get(s.id)?.name ?? s.name;

export async function autocomplete(interaction) {
  const mine = await userServers(interaction.user.id);
  const choices = mine.map((s) => ({ name: label(interaction.client, s), value: s.id }));
  await interaction.respond(matching(choices, interaction.options.getFocused()));
}

export async function execute(interaction) {
  const input = interaction.options.getString('server', true).trim();
  const mine = await userServers(interaction.user.id);
  // Accept the autocomplete value (an ID) or a typed name.
  const server =
    mine.find((s) => s.id === input) ??
    mine.find((s) => label(interaction.client, s).toLowerCase() === input.toLowerCase());

  if (!server) {
    await interaction.reply({ content: "That isn't one of your servers.", flags: MessageFlags.Ephemeral });
    return;
  }
  await removeUserServer(interaction.user.id, server.id);
  await interaction.reply({
    content: `Removed **${label(interaction.client, server)}** from your servers.`,
    flags: MessageFlags.Ephemeral,
  });
}
