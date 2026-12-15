import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { commands as commandList } from './commands/index.js';
import { isAllowed } from './config.js';
import { saveImages } from './lib/images.js';
import { everySavedEmoji } from './lib/store.js';

const commands = new Map(commandList.map((c) => [c.data.name, c]));

// Guilds: which servers beri is in. GuildExpressions: live emoji create/edit/delete
// events, so a server's emojis in /emoji always match the server. Neither is privileged.
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildExpressions] });

client.once(Events.ClientReady, async (c) => {
  const emojis = await c.application.emojis.fetch();
  console.log(`beri is online as ${c.user.tag} with ${emojis.size} emoji(s).`);
  // Keep an image file for everything saved; only the missing ones are downloaded.
  await saveImages(await everySavedEmoji());
});

// discord.js updates guild.emojis.cache itself on these events; logging shows the sync working.
// Connection to Discord. If the computer sleeps, this drops; discord.js reconnects
// on its own once it wakes, and these lines show when that happens.
const time = () => new Date().toLocaleTimeString();
client.on(Events.ShardDisconnect, (e) => console.warn(`${time()} disconnected from Discord (code ${e.code}); reconnecting...`));
client.on(Events.ShardReconnecting, () => console.warn(`${time()} reconnecting to Discord...`));
client.on(Events.ShardResume, () => console.log(`${time()} reconnected to Discord.`));
client.on(Events.ShardError, (err) => console.warn(`${time()} connection error: ${err.message}`));

client.on(Events.GuildEmojiCreate, (e) => console.log(`[${e.guild.name}] emoji added: :${e.name}:`));
client.on(Events.GuildEmojiUpdate, (old, e) => console.log(`[${e.guild.name}] emoji renamed: :${old.name}: -> :${e.name}:`));
client.on(Events.GuildEmojiDelete, (e) => console.log(`[${e.guild.name}] emoji removed: :${e.name}:`));

client.on(Events.InteractionCreate, async (interaction) => {
  // beri is private for now: only the people in config.js can use it.
  if (!isAllowed(interaction.user)) {
    console.log(`Blocked ${interaction.user.username} (not on the allowed list).`);
    if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => {});
    else if (interaction.isRepliable()) {
      await interaction.reply({ content: 'beri is private for now, sorry!', flags: MessageFlags.Ephemeral }).catch(() => {});
    }
    return;
  }
  try {
    if (interaction.isChatInputCommand() || interaction.isMessageContextMenuCommand()) {
      await commands.get(interaction.commandName)?.execute(interaction);
    } else if (interaction.isAutocomplete()) {
      await commands.get(interaction.commandName)?.autocomplete?.(interaction);
    } else if (interaction.isButton() || interaction.isStringSelectMenu()) {
      // Buttons and dropdowns go to the command whose prefix their customId starts with.
      const owner = commandList.find((c) => c.COMPONENT_PREFIX && interaction.customId.startsWith(c.COMPONENT_PREFIX));
      await owner?.handleComponent(interaction);
    }
  } catch (err) {
    console.error('Error handling interaction:', err);
    if (!interaction.isRepliable()) return;
    const msg = { content: 'Something went wrong.', flags: MessageFlags.Ephemeral };
    if (interaction.deferred) await interaction.editReply(msg.content).catch(() => {});
    else if (!interaction.replied) await interaction.reply(msg).catch(() => {});
  }
});

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
