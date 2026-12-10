// Registers beri's slash commands with Discord. Run once, and again whenever
// a command's definition (name, options, description) changes.
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import * as emojiCommand from './commands/emoji.js';

const { DISCORD_TOKEN, CLIENT_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('DISCORD_TOKEN and CLIENT_ID must be set in .env');
  process.exit(1);
}

// integration_types 0/1 + contexts 0/1/2: usable in servers and in DMs with beri.
const body = [
  { ...emojiCommand.data.toJSON(), integration_types: [0, 1], contexts: [0, 1, 2] },
];

const rest = new REST().setToken(DISCORD_TOKEN);
const result = await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
console.log(`Registered ${result.length} global command(s): ${result.map((c) => '/' + c.name).join(', ')}`);
