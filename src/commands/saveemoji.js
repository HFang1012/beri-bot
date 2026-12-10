// /saveemoji emoji:<emoji(s) or image link> [name]: saves emojis as image links
// to your own "saved" list in /emoji. Works for emojis from any server.
import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { addSaved, savedEmojis } from '../lib/store.js';
import { MAX_SAVED, parseEmojis, verify } from '../lib/links.js';

export const data = new SlashCommandBuilder()
  .setName('saveemoji')
  .setDescription('Save any custom emoji (or its image link) to your /emoji list')
  .addStringOption((o) =>
    o.setName('emoji').setDescription('Pick or paste custom emoji(s), or paste a copied emoji link').setRequired(true),
  )
  .addStringOption((o) =>
    o.setName('name').setDescription('Name to show (only when saving one emoji)').setMinLength(2).setMaxLength(32),
  );

export async function execute(interaction) {
  const name = interaction.options.getString('name')?.replace(/[^\w]+/g, '_');
  const found = parseEmojis(interaction.options.getString('emoji', true), name);
  if (found.length === 0) {
    await interaction.reply({
      content:
        "That isn't a custom emoji or emoji link. Pick one from the emoji menu, or right-click an emoji → **Copy Link** and paste it. (Normal emojis like 😀 already work everywhere.)",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Checking each image takes a moment, so answer within Discord's 3 seconds first.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let count = (await savedEmojis(interaction.user.id)).length;
  const lines = [];

  for (let emoji of found) {
    if (name && found.length === 1) emoji = { ...emoji, name };
    if (count >= MAX_SAVED) {
      lines.push(`Skipped \`:${emoji.name}:\`: you've reached ${MAX_SAVED} saved emojis (remove some with /unsaveemoji).`);
      continue;
    }
    const real = await verify(emoji);
    if (!real) {
      lines.push(`Skipped \`:${emoji.name}:\`: Discord has no image for it (it may have been deleted).`);
      continue;
    }
    if (await addSaved(interaction.user.id, real)) {
      count++;
      lines.push(`Saved \`:${real.name}:\``);
    } else {
      lines.push(`\`:${real.name}:\` was already saved.`);
    }
  }

  lines.push('', 'Send them with `/emoji` (your emojis are the default). Only you see them.');
  await interaction.editReply(lines.join('\n'));
}
