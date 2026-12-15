// /unsaveemoji emoji:<one of your saved>: removes a saved emoji.
import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { paddedEmoji } from '../lib/padded.js';
import { removeSaved, savedEmojis } from '../lib/store.js';
import { matching } from '../lib/servers.js';

export const data = new SlashCommandBuilder()
  .setName('unsaveemoji')
  .setDescription('Remove one of your saved emojis')
  .addStringOption((o) =>
    o.setName('emoji').setDescription('Which saved emoji to remove').setRequired(true).setAutocomplete(true),
  );

export async function autocomplete(interaction) {
  const saved = await savedEmojis(interaction.user.id);
  await interaction.respond(matching(saved.map((e) => ({ name: e.name, value: e.id })), interaction.options.getFocused()));
}

export async function execute(interaction) {
  const input = interaction.options.getString('emoji', true).trim().replace(/^:|:$/g, '');
  const saved = await savedEmojis(interaction.user.id);
  const emoji = saved.find((e) => e.id === input) ?? saved.find((e) => e.name.toLowerCase() === input.toLowerCase());
  if (!emoji) {
    await interaction.reply({ content: "That isn't one of your saved emojis.", flags: MessageFlags.Ephemeral });
    return;
  }
  // Making the image can take a moment; Discord needs an answer within 3 seconds.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await removeSaved(interaction.user.id, emoji.id);
  const image = await paddedEmoji(emoji).catch(() => null);
  await interaction.editReply({ content: 'Removed from your saved emojis:', files: image ? [image] : [] });
}
