# Moonlit Village

**A moderator-led Werewolf party game for your phones and one shared screen.**

One person runs the night from the **Nightwatch Console**, a calm, high-contrast game-master dashboard. Everyone else scans a room code or QR link, gets a secret role card on their phone, and the village wakes, argues and votes together. No card decks to shuffle, no app install.

Built with React, Vite, Express, Socket.IO and Node's built-in SQLite.

## What makes it different

- **44 roles, one engine.** Village, Werewolves, Vampires and Solo roles from classic Werewolf, with rules enforced on the server.
- **Moderator console built for the table.** Night phase timer, wake order, secret role handoff, live vote ledger, dawn review and one-tap undo.
- **Phones stay in players' hands.** Cards stay face down until tapped, roles flip with a 3D reveal, and night prompts walk every player through their action.
- **Nobody gets left behind.** Dead players still see the dawn summary, silenced and sent-away players are marked, spectators follow the whole game at `/watch/:code`, and dropped players can ask to reconnect for the moderator to approve. Anyone who arrives mid-game watches, and the moderator can add them, with an extra role, to the next one. Someone who came back under a new name gets their old seat instead, without another role.
- **A table that talks.** Voice chat on every phone, and one chat for the whole room: everyone writes by day, the pack writes to itself in red day and night, and the dead read it all and talk among themselves.
- **Fair rooms and safe seats.** 6-digit room codes, per-player session tokens, and every moderator action checked on the server.
- **An icon on the phone.** Add the game to the home screen and it opens full screen, without an app store. There is no service worker, so a phone never keeps an old version.
- **Accounts that remember.** Players register with a Gmail address, a username and a password, and still choose a nickname for each game. The game names everyone as `NickName (username)`, also in the chat, the log and the story. Wins count for the account, and the same account gets its seat back on any phone. Accounts are off until the server can send mail, see [Accounts](#accounts).
- **Bilingual from the first tap.** English and Thai across the landing page, role cards, phones and console.
- **Picks up where it left off.** Rooms, seats and game state live in SQLite (`data/moonlit-village.sqlite`), so a refresh does not end the game.

## How a round plays

```
LOBBY -> DEALING -> NIGHT -> DAWN_REVIEW -> DAY -> VOTING -> (next NIGHT | ENDED)
```

| Phase | What happens |
| --- | --- |
| Lobby | Moderator creates a room, players join by code or QR link, roles are set from quick lineups with balance checks |
| Dealing | Every phone first shows which roles are in the game and how many of each. Then each player taps their face-down card to reveal their role in secret |
| Night | Roles wake one at a time in fixed order and submit actions from their phone. The pack sees whom each of its members wants, agrees with one tap, and can think again until the moderator goes on. Without an agreement most votes count |
| Dawn review | Moderator confirms overnight deaths and effects; the dawn summary goes to every screen |
| Day | 10 minutes of discussion, nominations (45 seconds, and 10 seconds of waiting before the same player may nominate again) and a 60-second public vote with a live tally. More than half of the living players can vote to end the day early |
| Voting | Nominated players are voted out; ties and special roles resolve in the engine |
| Ended | Winners, every player's card turned over, and the story of the game: each night and day once more, with who attacked, saved and checked whom. Play again at once, or go back to the lobby to change players, roles and settings |

On a laptop, the moderator can press **N** to move the night on and **P** to pause or resume the day. On a phone, the console splits into tabs for the running phase, the players and the log. Tap the room code at any time to show a QR code the table can scan.

A game seats 5 to 20 players. Room options include **Reveal role on death** and the **Amulet of Protection**, a one-time night-kill shield that a villager can pass on at night.

Anyone who dies during the day, by vote, by the Hunter's shot or in any other way, is announced on every screen with their role card. If **Reveal role on death** is off, players see only the name. Players who are out then see everyone's role, like an approved spectator. Two wait: a Hunter until the shot is taken, and the Ghost until the game ends, because they still write to the living.

## Three screens, one story

| Screen | Path | Who uses it |
| --- | --- | --- |
| Landing and Join | `/`, `/join`, `/join/:code` | Players enter a room code and their name |
| Moderator Console | `/host`, `/host/:code` | The game master runs phases, roles, votes and overrides |
| Player phone | `/join/:code` | Each player's private role card, night prompt, day view and vote |
| Spectator | `/watch/:code` | Friends on the couch following the game live. They see every role once the moderator approves them |

## Quick start

Requires **Node 22.5 or newer** (the server uses the built-in `node:sqlite` module; tested on Node 24).

```bash
npm install
npm run dev
```

Before the first start, copy `.env.example` to `.env` and choose a `MODERATOR_PASSWORD`. Git leaves `.env` alone.

Open http://localhost:3000, click **Moderator access** and enter that password, then **Create room**. Players join from the room's join link or QR code. The dev server runs Vite in middleware mode, so client edits hot-reload.

For a production-style run:

```bash
npm run build
npm start
```

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `MODERATOR_PASSWORD` | unset | What the moderator types to open the console. **Required**: without it nobody gets in |
| `PORT` | `3000` | HTTP and Socket.IO port |
| `DATA_DIR` | `./data` | Folder for the local SQLite database, used when `TURSO_DATABASE_URL` is unset |
| `TURSO_DATABASE_URL` | unset | URL of a shared Turso (libSQL) database. **Required on Vercel** |
| `TURSO_AUTH_TOKEN` | unset | Auth token for that database |
| `CORS_ORIGIN` | unset | Comma-separated origins allowed to connect from another host |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | unset | [LiveKit](https://livekit.io) project for voice chat. Voice stays hidden unless all three are set |
| `MAIL_USER`, `MAIL_PASSWORD` | unset | The Gmail address that sends codes, and its app password. Turns [accounts](#accounts) on |
| `MAIL_HOST`, `MAIL_PORT` | `smtp.gmail.com`, `465` | Another mail server |
| `MODERATOR_GRACE_MS` | `15000` | How long after the moderator's last check-in players see "The host is away". The room stays open |

### Deploying to Vercel

Vercel runs the API on several short-lived instances that do not share a disk, so the app needs a shared database there:

1. Create a [Turso](https://turso.tech) database and an auth token for it.
2. Add `MODERATOR_PASSWORD`, `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` under **Settings > Environment Variables** in the Vercel project, for every environment you deploy (Production, and Preview if you use it).
3. Set `regions` in `vercel.json` to the [Vercel region](https://vercel.com/docs/regions) closest to the database. It is `hnd1` (Tokyo) for a database in `aws-ap-northeast-1`. Each action makes several database calls, so a distant region makes the whole game slow.
4. Redeploy, then open `/api/health`. `{"ok":true}` means the database is reachable.

If you connect Turso from the project's **Storage** tab, Vercel adds both variables for you. A custom prefix (`STORAGE_TURSO_DATABASE_URL` and `STORAGE_TURSO_AUTH_TOKEN`) also works, as long as only one prefixed database is connected.

Without a database URL, API calls that need the database return `503 storage_not_configured`.

A room ends when the moderator chooses **Leave room** or deletes it, or when it expires. Creating a room clears any that are more than 12 hours old.

### Accounts

With `MAIL_USER` and `MAIL_PASSWORD` set, everyone who plays or watches needs an account. Without them everyone joins with a nickname only and the leaderboard goes by nickname. The moderator uses the moderator password either way.

1. Make a Gmail address for the game. It only sends: every code goes to the address of the person who registers. An app password opens the whole mailbox, so do not use your own.
2. Turn on 2-Step Verification for it, then create an [app password](https://myaccount.google.com/apppasswords).
3. Add `MAIL_USER` (the address) and `MAIL_PASSWORD` (the 16 letters) under **Settings > Environment Variables** in the Vercel project, and redeploy.

Gmail takes about 500 letters a day; the app stops at 450. What is kept about a person: the Gmail address, the username, a scrypt hash of the password, and which games they played. Nobody else is shown the address. **Account > Delete my account** on the join page removes all of it, and past games keep only the nickname.

Turning accounts on starts the leaderboard fresh. Games from before stay under **Past games**.

### Voice chat

Optional, for players in different places. Set the three `LIVEKIT_` variables (in Vercel, then redeploy), and the moderator can turn voice on per room. Each player chooses to join. People sitting together should use one device per room, or headphones.

LiveKit enforces the talking rules, so a player cannot unmute themselves:

| Phase | Who can talk |
| --- | --- |
| Lobby, and after the game | Everyone |
| Dealing and day | Living players, except those silenced or sent away |
| Night and dawn | Only the moderator |

A green border flashes around whoever is talking. Dead players and spectators can listen. The rules live in `voiceSilence` in `server/voice.ts`.

## Roles

All 44 roles (33 Village, 7 Werewolves, 1 Vampire, 3 Solo) are defined in `shared/roles.ts` and how the engine runs them.

| Role | Team | When it wakes | Rule |
| --- | --- | --- | --- |
| Villager | Village | No night action | You have no power. Watch, talk and vote. |
| Seer | Village | Later nights | Each night, learn whether one player is a Werewolf. |
| Apprentice Seer | Village | Special | You become the Seer when the Seer dies. |
| Aura Seer | Village | Later nights | Learn whether a player is something other than a plain Villager or Werewolf. |
| Bodyguard | Village | Later nights | Block one night death. You may protect yourself, but never the same player twice in a row. |
| Witch | Village | Later nights | One heal and one kill for the whole game. You see the pack's target. |
| Magician | Village | Later nights | Your own one-use heal and one-use kill. |
| Hunter | Village | On death | When you die, you may shoot one player. |
| Mayor | Village | Day vote | Your vote counts twice. |
| Prince | Village | Special | You survive your first vote-out. |
| Lycan | Village | No night action | The Seer reads you as a Werewolf. |
| Cupid | Village | Night 1 | Link two lovers. If one dies, both die. |
| Mason | Village | Night 1 | Masons see each other on the first night. |
| Priest | Village | Once | Bless one player. The next attack on them at night fails. You may choose yourself. |
| P.I. | Village | Once | Learn whether a player or either living neighbour is a Werewolf or Vampire. |
| Tough Guy | Village | No night action | A pack attack kills you one night later. |
| Diseased | Village | On death | If the pack kills you, they cannot kill the next night. |
| Spellcaster | Village | Later nights | Silence one player for the next day. They cannot talk, write or nominate, but they can second and vote. You may choose yourself, but never the same player twice. |
| Old Hag | Village | Later nights | Send one player away for a day. You may choose yourself. |
| Troublemaker | Village | Once | Cause two eliminations the next day. |
| Martyr | Village | Special | Once, at a vote-out, you may die in place of the chosen player. |
| Old Man | Village | Special | You die on the night after the number of living Werewolves plus one. |
| Pacifist | Village | Day vote | You may only vote live. |
| Village Idiot | Village | Day vote | You may only vote die. |
| Ghost | Village | Special | You die on night one, then send one letter each night without names or initials. |
| Drunk | Village | Night 3 | You believe you are a Villager until night three, then gain a hidden role. |
| Doppelganger | Village | Night 1 | Pick a player. When they die, you take their role. |
| Werewolf | Werewolves | Later nights | With the pack, choose one non-pack victim each night. |
| Wolf Cub | Werewolves | Later nights | If you die, the pack attacks twice the next night. |
| Lone Wolf | Werewolves | Later nights | You win only as the last living Werewolf. |
| Teenage Werewolf | Werewolves | Later nights | You must say "werewolf" each day. The moderator judges you. |
| Minion | Werewolves | Night 1 | You see the pack. The pack does not see you. |
| Sorcerer | Werewolves | Later nights | Learn whether a player is the Seer or Mystic Seer. |
| Cursed | Village | Special | You stay with the village until attacked, then join the attackers instead of dying. |
| Tanner | Solo | No night action | You win only if the village votes you out, which ends the game at once. Die in any other way and you lose. |
| Hoodlum | Solo | Night 1 | Pick two players. You win if both are dead and you are alive at the end. |
| Cult Leader | Solo | Later nights | Add one player to the cult each night. Win when every living player is in it. |
| Vampire | Vampires | Later nights | With other Vampires, mark a victim. Pack attacks cannot kill Vampires. |
| Huntress | Village | Once | Kill one player at night. |
| Mad Bomber | Village | On death | The nearest living player on each side also dies. |
| Revealer | Village | Later nights | Point at one player. A Werewolf dies; otherwise you die. |
| Mystic Seer | Village | Later nights | Learn a player's exact current role. |
| Mentalist | Village | Later nights | Pick two players and learn whether they are on the same team. |
| Alpha Wolf | Werewolves | Later nights | Once, on the night after a Werewolf dies by day, turn the pack's target into a Werewolf. |

House rules where groups differ: the Teenage Werewolf dies when the moderator marks they did not say the word (`judgeTeenageWerewolf` in `server/game/engine.ts`). Day timers last 10 minutes (`DAY_DURATION_MS`).


## Under the hood

```
shared/          Role definitions, constants and view types shared by both sides
server/          Express + Socket.IO server
  game/          Pure game engine: phases, night steps, day, nominations, voting, win checks
  handlers/      What a player or the moderator can do, split by area (lobby, night, day, game, voice, chat)
  http/          Routes: playing, rooms, the moderator's password
  store/         SQLite persistence for rooms, games and reconnect requests
  views/         Role-safe state per viewer (player, moderator, spectator)
  auth.ts        Room codes, player session tokens, the moderator's password
  app.ts         Express app with its routes; index.ts starts it, sockets.ts adds Socket.IO
src/             React + Vite client
  host/          Moderator Console: home, lobby, night packs, day, voting, end screen
  player/        Player phone: join, role sheet, night prompts, day view, voting, results
  room/          The connection to a room, shared by every screen in it
  api/           Requests to the server and the room connection underneath
  voice/         Voice chat
  components/    Shared UI, preload veil, motion helpers, village decor
  css/           One stylesheet for each part of the app; index.css lists them in order
public/          Role card art (cards/ + manifest.json), generated and stock imagery
tests/           Vitest unit and integration suites
tests/e2e/       Playwright end-to-end flows
playtest/        Scripted multi-agent playtest runner and captured flow report
```

Game logic lives in plain functions under `server/game/`, separate from sockets and rendering, so every rule can be tested without a server. Each socket receives only what its role is allowed to see, computed in `server/views/`.

## Keeping it fast

- Every phone asks for an update about once a second. One update is one trip to the database (`server/store/snapshot.ts`), and a phone that already has the current view gets a short "unchanged" answer. `tests/updateCost.test.ts` fails if either stops being true.
- Clocks redraw themselves (`src/components/clock.tsx`). Do not keep the time in the state of a whole screen: that rebuilds all of it on every tick.
- The moderator's and spectator's screens are separate files (`src/routes.ts`), so players do not download them.
- Each role card needs two WebP files next to its JPG, one in full and one for lists:

```bash
convert public/cards/role-NAME.jpg -quality 80 public/cards/role-NAME.webp
```

```bash
convert public/cards/role-NAME.jpg -resize 168x228! -quality 78 public/cards/small/role-NAME.webp
```

## Design

The interface follows the **Nightwatch Console** direction: a calm, high-contrast game-master control room in warm ink and lantern gold. Four 21st.dev components are adapted inside those tokens: Dusk CRT Auth (the join gate's painted backdrop, staged join card and numbered steps), Poll Results (animated Live/Die vote bars with a leading tick), Moderato FlipCountdown (the host's split-flap day timer) and GooseUI Confetti (the dependency-free winner burst). On phones every window is a bottom sheet that a finger can pull away, after Adaptive Sheet by @adit-firdaus. More are built here after components from there: Leaderboard Podium and Achievement badge by @trophyso, Reorder List, New Items Pill, Hold to Confirm and Password Strength by @ddoemonn, Progress Ring Check by @henriquegpb, Scroll Spy by @ddoemonn, Toolbar by @cnippet-dev, Expandable Card by @kuratlielia, Suggestions by @serafimcloud, and Segmented Progress Pill Stepper by @shadcnspace.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#0E1216` | Page background |
| `--surface` | `#121A21` | Cards and panels |
| `--text` | `#F4EFE4` | Body text |
| `--heading` | `#E8D9B8` | Headings |
| `--accent` | `#D7A84B` | Primary actions, active states, timers |
| `--danger` | `#EE7F73` | Eliminations and destructive actions |

Headings use Alegreya with Trirong for Thai, body copy uses IBM Plex Sans with IBM Plex Sans Thai Looped, and numeric displays use Barlow Condensed. Cards use 12px radii (10px for inner rows), a 4/8px spacing rhythm, and motion that respects `prefers-reduced-motion`. The tokens live in `src/css/tokens.css` (the confetti canvas reads the same ones). The other stylesheets go from general to particular: `base`, `layout`, `controls`, `surfaces` and `dialogs` hold what every screen shares, and each screen has its own file after them. Where two rules weigh the same, the later file wins, so a screen can adjust a shared part without `!important`. Solid gold is the action to take, soft gold is the choice made, and a border means a tile can be tapped.

The wolves are real, and both recordings are in the public domain. At nightfall it is a pack at Soda Butte in Yellowstone, from the park's [sound library](https://www.nps.gov/yell/learn/photosmultimedia/sounds-wolves.htm) (National Park Service & MSU Acoustic Atlas, Jennifer Jerrett). When the village loses it is [a pack recorded by the U.S. Fish and Wildlife Service](https://commons.wikimedia.org/wiki/File:Wolf_howls.ogg).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the server with Vite middleware and hot reload |
| `npm run build` | Build the client into `dist/client` and compile the server into `dist-server` |
| `npm start` | Serve the production build |
| `npm test` | Run the Vitest suite |
| `npm run typecheck` | Type-check client and server, rejecting unused locals and parameters |
| `npm run lint` | Run ESLint over the project |
| `npx playwright test` | Run the Playwright end-to-end flows |

## Testing

- **Unit and integration:** `npm test` runs Vitest across the engine core, dawn summary, store, room access, lineups, socket flow and acceptance suites.
- **Whole games at random:** `tests/playthrough.test.ts` plays four games for every role and checks after each move that the game can go on, nobody reads a role they should not, and the right players win. After changing a rule, play more: `GAMES=50 npx vitest run tests/playthrough.test.ts`.
- **Browser flows:** `npx playwright test` walks the moderator and player journey in a real browser.
- **Voice chat:** `LIVEKIT_SERVER=/path/to/livekit-server npx playwright test voice` lets two browsers talk through LiveKit's own [server](https://docs.livekit.io/home/self-hosting/local/). It is skipped without that program, so run it after changing anything in `src/voice` or `server/voice.ts`, or updating LiveKit.
- **Playtest runner:** `node playtest/run.mjs` drives a scripted moderator and players against a running server with the same `MODERATOR_PASSWORD`, saving screenshots and a JSON timeline.
