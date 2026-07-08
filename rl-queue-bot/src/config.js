require('dotenv').config();

module.exports = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID || null,
  databaseUrl: process.env.DATABASE_URL,
  defaultMmr: parseInt(process.env.DEFAULT_MMR || '1000', 10),
  kFactor: parseInt(process.env.K_FACTOR || '32', 10),
  queueSize: parseInt(process.env.QUEUE_SIZE || '6', 10), // 4 for 4mans, 6 for 6mans
  captainMode: process.env.CAPTAIN_MODE || 'highest_mmr', // 'highest_mmr' | 'random'
};
