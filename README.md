# RL Queue Bot

A private Discord bot for running Rocket League **4mans / 6mans** queues, inspired by NeatQueue, with:

- **Captain draft** team selection (captains pick players one by one)
- **Private MMR**: players only see their own rating, and only they can see it
- **Admin controls**: view, set, or adjust anyone's MMR, and resolve disputed matches

**Stack:** Node.js 18+, discord.js v14, PostgreSQL

---

## Features

| Area | What it does |
|---|---|
| Queue | Button-based Join / Leave. Starts a draft when the queue is full |
| Captains | Two captains chosen automatically (`highest_mmr` or `random`) |
| Draft | Captains alternate picks from a dropdown menu. The last player is auto-assigned |
| Result | Players in the match vote for the winning team. A majority confirms the result |
| MMR | Team-average Elo. All winners gain the same amount, all losers lose the same amount |
| Privacy | `/mmr` replies are ephemeral (only visible to the player). No public leaderboard |
| Admin | View / set / adjust MMR, force a result, cancel a queue, ban / unban players |
| History | Every MMR change is logged in the database (who changed it and why) |

---

## Match flow

1. Someone runs `/queue` in a channel. The bot posts a Join / Leave embed.
2. When `QUEUE_SIZE` players have joined, two captains are selected.
3. Captains take turns picking players from a dropdown.
4. When the draft ends, the bot posts the two teams and a **Team 1 Won / Team 2 Won** vote.
5. When a majority of the match's players agree, MMR updates and a result is posted.
   The public result shows only the point swing, never anyone's total.
6. If there is a dispute, an admin runs `/admin forcewin`.

---

## Commands

### Players

| Command | Description |
|---|---|
| `/queue` | Start the queue in this channel, or view it if one is already running |
| `/mmr` | Show your own MMR, wins, losses and games played (only you can see it) |

### Admins (requires the **Manage Server** permission)

| Command | Description |
|---|---|
| `/admin viewmmr player` | See a player's MMR and stats |
| `/admin setmmr player value` | Set a player's MMR to an exact value |
| `/admin adjustmmr player delta` | Add or subtract MMR (negative values subtract) |
| `/admin forcewin match_id winner` | Resolve a match manually (`team1` or `team2`) |
| `/admin cancelqueue` | Cancel the queue, draft or match in this channel |
| `/admin ban player` / `unban player` | Block or allow a player from joining queues |

---

## Project structure

```
rl-queue-bot/
├── .env.example            # Configuration template
├── package.json
└── src/
    ├── index.js            # Bot entry point
    ├── deploy-commands.js  # Registers slash commands with Discord
    ├── config.js           # Reads .env values
    ├── database.js         # PostgreSQL schema + player/MMR helpers
    ├── elo.js              # Team Elo calculation
    ├── queueManager.js     # In-memory queue + draft state
    ├── commands/
    │   ├── queue.js        # /queue
    │   ├── mmr.js          # /mmr (private)
    │   └── admin.js        # /admin ...
    └── handlers/
        ├── interactions.js   # Buttons, draft dropdown, win votes
        └── matchResolver.js  # Applies MMR changes when a match ends
```

---

## Setup

### 1. Create the Discord application

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and create a **New Application**.
2. In the **Bot** tab, reset and copy the token (`DISCORD_TOKEN`).
3. Enable the **Server Members Intent** (needed to show player names in the draft).
4. Copy the **Application ID** (`CLIENT_ID`).
5. In **OAuth2 > URL Generator**, select the scopes `bot` and `applications.commands`, with the permissions *Send Messages* and *Embed Links*. Open the generated URL to invite the bot.

### 2. Start PostgreSQL

Quick option with Docker:

```bash
docker run --name rl-queue-db -e POSTGRES_PASSWORD=password -e POSTGRES_DB=rl_queue_bot -p 5432:5432 -d postgres:16
```

The tables are created automatically the first time the bot starts.

### 3. Configure

```bash
cp .env.example .env
npm install
```

Edit `.env`:

| Variable | Description | Default |
|---|---|---|
| `DISCORD_TOKEN` | Bot token | required |
| `CLIENT_ID` | Application ID | required |
| `GUILD_ID` | Your test server ID (commands appear instantly). Leave empty for global commands | empty |
| `DATABASE_URL` | PostgreSQL connection string | required |
| `DEFAULT_MMR` | Starting MMR for new players | `1000` |
| `K_FACTOR` | Elo K-factor. Higher means bigger MMR swings | `32` |
| `QUEUE_SIZE` | `4` for 4mans, `6` for 6mans | `6` |
| `CAPTAIN_MODE` | `highest_mmr` or `random` | `highest_mmr` |

### 4. Run

```bash
npm run deploy-commands   # register the slash commands (run again after changing commands)
npm start
```

---

## How MMR works

- Each team's rating is the **average MMR** of its players.
- Expected win chance: `1 / (1 + 10^((opponentAvg - teamAvg) / 400))`
- Change per player: `K * (result - expected)`, rounded. The result is 1 for a win and 0 for a loss.
- MMR never goes below 0.
- Admin edits (`setmmr`, `adjustmmr`) are saved in `mmr_history` with the admin's ID.

---

## Database tables

| Table | Purpose |
|---|---|
| `players` | MMR, wins, losses, games played, banned flag (per server) |
| `matches` | Teams, captains, status, winner |
| `match_votes` | One vote per player per match |
| `mmr_history` | Audit log of every MMR change |

---

## Limitations and ideas

- One active queue per channel. To run 4s and 6s at the same time, use separate channels. Note that `QUEUE_SIZE` is currently global, so per-channel sizes would need a small change.
- Queue and draft state is kept in memory, so a bot restart clears any unfinished queue or draft. Matches already created are stored in the database.
- A player can join more than one channel's queue at once. A "one queue at a time" check could be added.
- Possible additions: substitutes, a rank-tier leaderboard that hides exact MMR, a draft timeout, and match history commands.

## Hosting

The bot keeps a permanent connection to Discord, so it needs a machine that stays online (small VPS, Railway, Fly.io, etc.). Never commit your `.env` file; it is already in `.gitignore`.
