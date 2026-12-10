import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import * as emojiCommand from './commands/emoji.js';

const commands = new Map([[emojiCommand.data.name, emojiCommand]]);

// Slash commands arrive as interactions, so only the Guilds intent is needed.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  await c.application.fetch();
  const emojis = await c.application.emojis.fetch();
  console.log(`beri is online as ${c.user.tag} with ${emojis.size} emoji(s).`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await commands.get(interaction.commandName)?.execute(interaction);
    } else if (interaction.isButton() && interaction.customId.startsWith(emojiCommand.BUTTON_PREFIX)) {
      await emojiCommand.handleButton(interaction);
    }
  } catch (err) {
    console.error('Error handling interaction:', err);
    if (interaction.isRepliable() && !interaction.replied) {
      await interaction
        .reply({ content: 'Something went wrong.', flags: MessageFlags.Ephemeral })
        .catch(() => {});
    }
  }
});

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
