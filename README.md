# beri

A Discord bot with one command, `/emoji`. It posts one of beri's own emojis
(the application emojis uploaded in the Developer Portal).

## Setup

1. `npm install`
2. Put the bot token in `.env` as `DISCORD_TOKEN=` (Developer Portal → beri bot → Bot → Reset Token).
   `CLIENT_ID` is already filled in.
3. Upload emojis from a folder: `npm run upload-emojis -- ~/Desktop/stickers`
   (`07-chicks.png` becomes `:chicks:`; names that already exist are skipped; max 256 KB each).
   Or upload by hand: Developer Portal → beri bot → Emojis → Upload Emoji.
4. Invite beri to a server:
   https://discord.com/oauth2/authorize?client_id=1580349291363311730&scope=bot+applications.commands&permissions=0
5. Register the command once: `npm run deploy`
6. Start the bot: `npm start`

Then type `/emoji` in Discord. A private picker (only you can see it) shows a
button per emoji; clicking one posts that emoji publicly, and the picker stays
open so you can send more. More than 20 emojis get ◀ ▶ page buttons.
New emojis show up without redeploying. Run `npm run deploy` again only when the command itself changes.
