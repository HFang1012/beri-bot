import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { commands as commandList } from './commands/index.js';

const commands = new Map(commandList.map((c) => [c.data.name, c]));

// Guilds: which servers beri is in. GuildExpressions: live emoji create/edit/delete
// events, so a server's emojis in /emoji always match the server. Neither is privileged.
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildExpressions] });

client.once(Events.ClientReady, async (c) => {
  const emojis = await c.application.emojis.fetch();
  console.log(`beri is online as ${c.user.tag} with ${emojis.size} emoji(s).`);
});

// discord.js updates guild.emojis.cache itself on these events; logging shows the sync working.
client.on(Events.GuildEmojiCreate, (e) => console.log(`[${e.guild.name}] emoji added: :${e.name}:`));
client.on(Events.GuildEmojiUpdate, (old, e) => console.log(`[${e.guild.name}] emoji renamed: :${old.name}: -> :${e.name}:`));
client.on(Events.GuildEmojiDelete, (e) => console.log(`[${e.guild.name}] emoji removed: :${e.name}:`));

client.on(Events.InteractionCreate, async (interaction) => {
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
