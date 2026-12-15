// /saveemoji emoji:<emoji(s) or image link> [name]: saves emojis as images
// to your own "saved" list in /emoji. Works for emojis from any server.
import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { paddedEmoji } from '../lib/padded.js';
import { addSaved, savedEmojis } from '../lib/store.js';
import { MAX_SAVED, parseEmojis, verify } from '../lib/links.js';

// Discord allows at most 10 files per message.
const FILES_PER_MESSAGE = 10;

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
  const saved = [];
  const already = [];
  let full = 0;
  let missing = 0;

  for (let emoji of found) {
    if (name && found.length === 1) emoji = { ...emoji, name };
    if (count >= MAX_SAVED) {
      full++;
      continue;
    }
    const real = await verify(emoji);
    if (!real) {
      missing++;
      continue;
    }
    if (await addSaved(interaction.user.id, real)) {
      count++;
      saved.push(real);
    } else {
      already.push(real);
    }
  }

  const n = (k) => `${k} emoji${k === 1 ? '' : 's'}`;
  const lines = [
    saved.length && `Saved ${n(saved.length)}. Send with \`/emoji\` (your emojis are the default). Only you see them.`,
    already.length && `Already saved: ${n(already.length)}.`,
    missing && `Skipped ${n(missing)}: Discord has no image (it may have been deleted).`,
    full && `Skipped ${n(full)}: you've reached ${MAX_SAVED} saved emojis (remove some with /unsaveemoji).`,
  ].filter(Boolean);

  // Show the emojis themselves. Making an image also saves it to disk (see images.js).
  const made = await Promise.allSettled([...saved, ...already].map(paddedEmoji));
  for (const r of made) if (r.status === 'rejected') console.warn(`Couldn't make a saved emoji's image: ${r.reason.message}`);
  const files = made.filter((r) => r.status === 'fulfilled').map((r) => r.value);

  await interaction.editReply({ content: lines.join('\n'), files: files.slice(0, FILES_PER_MESSAGE) });
  for (let i = FILES_PER_MESSAGE; i < files.length; i += FILES_PER_MESSAGE) {
    await interaction.followUp({ files: files.slice(i, i + FILES_PER_MESSAGE), flags: MessageFlags.Ephemeral });
  }
}
