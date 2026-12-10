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

- `/addserver` saves **all** of a server's emojis. Run it inside the server, or pass `server:` with a
  name, ID, or invite link.
  - beri is in the server: it reads the list (you must be a member) and keeps it live.
  - Public (Discovery) server: read from Discord's server preview, no invite needed.
  - Otherwise Discord won't show beri the list. Use `/addserver emojis:<pick emojis> [name:]` to copy
    the ones you pick (Shift-click in the emoji menu to pick many; repeat to add more), or invite beri
    **once** to copy them all. Either way the copies keep working without beri (sent as images).
- `/emoji server:<one of yours>` picks from that server. While beri is in it, the list is live
  (emoji changes appear right away) and emojis are sent as real emojis. If beri isn't in it,
  the saved copy is used and emojis are sent as images.
- `/removeserver server:<one of yours>` takes it off your list.

## /pin: choosing your main emojis

`/pin` opens a private picker. Use the dropdown to choose **beri's default emojis**, **your pinned emojis**,
or one of your `/addserver` servers. Click an emoji to pin it; pinned ones turn **green**, and clicking a
green one unpins it. Pinned emojis are what plain `/emoji` shows (up to 100).
Pinned emojis are sent as real emojis when beri can use them (its own, or from a server it's in), otherwise as images.
Images are sent with the emoji at 48×48 (the size of big emojis) in a 54×54 file with a transparent border, so Discord's rounded image corners don't cut off the emoji
(animated emojis stay animated). This needs `sharp` (installed with `npm install`).

## /emoji sources

Clicking an emoji makes beri post it as a new message in the channel (not a reply), when beri is in the
server and allowed to send messages there; otherwise (servers beri isn't in, DMs) Discord shows it as a reply
to your command.

The picker shows up to 30 emojis per page (28 + ◀ ▶ when there are more), as a compact grid of picture buttons (5 per row).


- `/emoji` (no `server`): **your emojis**: everything you pinned with `/pin` (or saved with `/saveemoji`), plus any personal beri emojis. Only you see them.
- `/emoji server:beri`: beri's default emojis (the stickers), the same for everyone.
- `/emoji server:<one of your servers>`: that server's emojis (see `/addserver`).

## Saved emojis (image links)

- `/saveemoji emoji:<emoji(s) or copied emoji link> [name:]` saves any custom emoji, even from servers
  beri isn't in. Right-click an emoji → **Copy Link** gives a link you can paste.
- Saved emojis are sent as a small image link (`cdn.discordapp.com/emojis/<id>.png?size=48`), which Discord
  shows as a picture in its own message, not inline. If the original emoji is deleted, the image stops working.
- `/unsaveemoji emoji:<name>` removes one. Up to 100 saved per person.

## beri's own emojis

Shared emojis (the stickers) are added with `npm run upload-emojis -- <folder>`.
Personal emojis added earlier are listed in `data/emojis.json` and only shown to their owner; keep that file.
