const { Pool } = require('pg');
const config = require('./config');

// Neon (and most free hosted Postgres) requires SSL. Localhost/Docker doesn't.
const isLocal = /localhost|127\.0\.0\.1/.test(config.databaseUrl);
const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      guild_id    TEXT NOT NULL,
      user_id     TEXT NOT NULL,
      mmr         INTEGER NOT NULL DEFAULT ${config.defaultMmr},
      wins        INTEGER NOT NULL DEFAULT 0,
      losses      INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      banned      BOOLEAN NOT NULL DEFAULT FALSE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS matches (
      id            SERIAL PRIMARY KEY,
      guild_id      TEXT NOT NULL,
      channel_id    TEXT NOT NULL,
      team1         JSONB NOT NULL,
      team2         JSONB NOT NULL,
      captain1      TEXT,
      captain2      TEXT,
      status        TEXT NOT NULL DEFAULT 'in_progress', -- in_progress | voting | completed | cancelled
      winner        TEXT, -- 'team1' | 'team2' | null
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at  TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS match_votes (
      match_id    INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL,
      vote        TEXT NOT NULL, -- 'team1' | 'team2'
      voted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (match_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS mmr_history (
      id          SERIAL PRIMARY KEY,
      guild_id    TEXT NOT NULL,
      user_id     TEXT NOT NULL,
      old_mmr     INTEGER NOT NULL,
      new_mmr     INTEGER NOT NULL,
      reason      TEXT NOT NULL, -- 'match_result' | 'admin_set' | 'admin_adjust'
      changed_by  TEXT, -- admin's user id, null if automatic
      match_id    INTEGER REFERENCES matches(id) ON DELETE SET NULL,
      changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

async function getOrCreatePlayer(guildId, userId) {
  const existing = await pool.query(
    'SELECT * FROM players WHERE guild_id = $1 AND user_id = $2',
    [guildId, userId]
  );
  if (existing.rows[0]) return existing.rows[0];

  const inserted = await pool.query(
    `INSERT INTO players (guild_id, user_id, mmr) VALUES ($1, $2, $3) RETURNING *`,
    [guildId, userId, config.defaultMmr]
  );
  return inserted.rows[0];
}

async function setMmr(guildId, userId, newMmr, reason, changedBy = null, matchId = null) {
  const player = await getOrCreatePlayer(guildId, userId);
  await pool.query('UPDATE players SET mmr = $1 WHERE guild_id = $2 AND user_id = $3', [
    newMmr,
    guildId,
    userId,
  ]);
  await pool.query(
    `INSERT INTO mmr_history (guild_id, user_id, old_mmr, new_mmr, reason, changed_by, match_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [guildId, userId, player.mmr, newMmr, reason, changedBy, matchId]
  );
  return newMmr;
}

async function adjustMmr(guildId, userId, delta, reason, changedBy = null, matchId = null) {
  const player = await getOrCreatePlayer(guildId, userId);
  const newMmr = Math.max(0, player.mmr + delta);
  return setMmr(guildId, userId, newMmr, reason, changedBy, matchId);
}

async function recordResult(guildId, userId, won) {
  await getOrCreatePlayer(guildId, userId);
  if (won) {
    await pool.query(
      'UPDATE players SET wins = wins + 1, games_played = games_played + 1 WHERE guild_id = $1 AND user_id = $2',
      [guildId, userId]
    );
  } else {
    await pool.query(
      'UPDATE players SET losses = losses + 1, games_played = games_played + 1 WHERE guild_id = $1 AND user_id = $2',
      [guildId, userId]
    );
  }
}

async function setBanned(guildId, userId, banned) {
  await getOrCreatePlayer(guildId, userId);
  await pool.query('UPDATE players SET banned = $1 WHERE guild_id = $2 AND user_id = $3', [
    banned,
    guildId,
    userId,
  ]);
}

module.exports = {
  pool,
  initSchema,
  getOrCreatePlayer,
  setMmr,
  adjustMmr,
  recordResult,
  setBanned,
};
