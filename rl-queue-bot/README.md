# RL Queue Bot — Private 4s/6s with Captain Drafts

A self-hosted Discord bot for running 4mans/6mans, styled after NeatQueue's flow, but:
- **Teams are formed by captain draft** (two captains chosen by highest MMR or randomly, then they alternate picks).
- **MMR is private by default.** `/mmr` always replies ephemerally (visible only to the player). There is no public leaderboard exposing exact numbers.
- **Admins can view and directly edit anyone's MMR**, and force-resolve disputed matches.

## How it works

1. `/queue` posts a Join/Leave embed in a channel.
2. Once `QUEUE_SIZE` players have joined, two captains are auto-selected and a draft starts (dropdown menu, one pick at a time, alternating).
3. When the draft finishes, a match is created and teams are posted.
4. After playing, either team clicks **Team 1 Won** / **Team 2 Won**. Once a majority of the players in that match agree, MMR updates automatically using a standard Elo formula (team average vs team average).
5. If players can't agree (or someone's missing), an admin runs `/admin forcewin` with the match ID to resolve it manually.

## Commands

| Command | Who | What |
|---|---|---|
| `/queue` | Anyone | Start/view the queue in this channel |
| `/mmr` | Anyone | Check your own MMR/stats — **ephemeral, only you see it** |
| `/admin viewmmr @player` | Admin (Manage Server) | See any player's MMR |
| `/admin setmmr @player value` | Admin | Set a player's MMR to an exact number |
| `/admin adjustmmr @player delta` | Admin | Add/subtract from a player's MMR |
| `/admin forcewin match_id winner` | Admin | Manually resolve a disputed match |
| `/admin cancelqueue` | Admin | Wipe the current queue/draft/match in this channel |
| `/admin ban` / `/admin unban` | Admin | Block/unblock a player from queueing |

Only members with the **Manage Server** permission can run `/admin` subcommands (enforced by Discord itself via `setDefaultMemberPermissions`, so you don't need a custom role check).

## Setup

### 1. Discord application
1. Go to https://discord.com/developers/applications → New Application.
2. Bot tab → Reset Token → copy it into `.env` as `DISCORD_TOKEN`.
3. Copy the **Application ID** into `.env` as `CLIENT_ID`.
4. OAuth2 → URL Generator → scopes: `bot`, `applications.commands`. Permissions: Send Messages, Manage Messages (optional), Embed Links, Use Slash Commands. Use the generated URL to invite the bot to your server.
5. Bot tab → enable the **Server Members Intent** (needed to look up display names for the draft).

### 2. Database
You need a PostgreSQL instance (local, Docker, or a free host like Neon/Supabase/Railway).

```bash
# quick local option with Docker:
docker run --name rl-queue-db -e POSTGRES_PASSWORD=password -e POSTGRES_DB=rl_queue_bot -p 5432:5432 -d postgres:16
```

Set `DATABASE_URL` in `.env` accordingly, e.g.
`postgresql://postgres:password@localhost:5432/rl_queue_bot`

The bot creates its own tables automatically on first startup — no manual migration needed.

### 3. Install & configure

```bash
cp .env.example .env
# fill in DISCORD_TOKEN, CLIENT_ID, DATABASE_URL, GUILD_ID (for instant dev testing)
npm install
```

Set in `.env`:
- `QUEUE_SIZE=4` for 4mans or `QUEUE_SIZE=6` for 6mans (run two bot instances / two `.env` configs if you want both simultaneously in different channels).
- `CAPTAIN_MODE=highest_mmr` or `random`.

### 4. Deploy slash commands & run

```bash
npm run deploy-commands   # registers /queue, /mmr, /admin — instant if GUILD_ID is set
npm start
```

## Notes on hosting

- This needs to run 24/7 to be useful as a live queue bot — a small VPS (e.g. a $4-6/mo box) or a platform like Railway/Fly.io works well. Discord bots can't run on serverless/free static hosting since they hold a persistent WebSocket connection.
- Your `DISCORD_TOKEN` and `DATABASE_URL` are secrets — never commit `.env` to git (a `.gitignore` isn't included by default, add one).

## Extending it

Things that are straightforward to bolt on later:
- Balanced/random team modes alongside captain draft (`config.captainMode` already scaffolds this idea; team-forming logic lives in `queueManager.js`).
- Substitute-player support mid-match.
- A `/leaderboard` command that only shows **rank tiers** (not exact MMR) if you want some public competitive visibility without breaking privacy.
- Multiple simultaneous queues per server (currently one active queue per channel — just run separate queues in separate channels for now, e.g. `#6mans-1`, `#6mans-2`).
