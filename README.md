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

## Your servers

Each person keeps their own list of servers. Nobody else sees the servers you add.

- `/addserver` run inside a server adds that server. You can also pass `server:` with a server
  name, its ID, or an invite link. You must be a member, and **beri must be in the server**.
  If it isn't, beri says so and gives an "Invite beri" button for that server.
- `/emoji server:<one of yours>` picks from that server's emojis.
- `/removeserver server:<one of yours>` takes it off your list (the server itself is untouched).

Emojis added, renamed or deleted in a server show up in `/emoji` right away: beri listens for
emoji changes (the non-privileged Guild Expressions intent).
In a channel where @everyone can't **Use External Emojis**, a server emoji shows up as `:name:` text.

## /emoji sources

- `/emoji` (no `server`): **your emojis**, meaning your saved emojis plus any personal beri emojis. Only you see them.
- `/emoji server:beri`: beri's default emojis (the stickers), the same for everyone.
- `/emoji server:<one of your servers>`: that server's emojis (see `/addserver`).

## Saved emojis (image links)

- `/saveemoji emoji:<emoji(s) or copied emoji link> [name:]` saves any custom emoji, even from servers
  beri isn't in. Right-click an emoji → **Copy Link** gives a link you can paste.
- Saved emojis are sent as a small image link (`cdn.discordapp.com/emojis/<id>.png?size=48`), which Discord
  shows as a picture in its own message, not inline. If the original emoji is deleted, the image stops working.
- In the picker their buttons show the name, because Discord only lets a bot put emojis it can access on buttons.
- `/unsaveemoji emoji:<name>` removes one. Up to 100 saved per person.

## beri's own emojis

Shared emojis (the stickers) are added with `npm run upload-emojis -- <folder>`.
Personal emojis added earlier are listed in `data/emojis.json` and only shown to their owner; keep that file.
