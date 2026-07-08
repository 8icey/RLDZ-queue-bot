const { EmbedBuilder } = require('discord.js');
const db = require('../database');
const { calculateTeamDelta, average } = require('../elo');

/**
 * Resolves a match: fetches it, computes MMR deltas, writes everything to the
 * DB, posts a (public) result summary WITHOUT exact MMR numbers, and clears
 * the in-memory queue for that channel.
 *
 * Exact MMR values stay private — the public summary only shows the winner
 * and the +/- point swing, never anyone's resulting total.
 */
async function resolveMatch(client, matchId, winner, resolvedBy, isAdminOverride = false) {
  const { rows } = await db.pool.query('SELECT * FROM matches WHERE id = $1', [matchId]);
  const match = rows[0];
  if (!match) throw new Error('Match not found.');
  if (match.status === 'completed') throw new Error('Match already resolved.');

  const team1 = match.team1;
  const team2 = match.team2;

  const team1Players = await Promise.all(team1.map((id) => db.getOrCreatePlayer(match.guild_id, id)));
  const team2Players = await Promise.all(team2.map((id) => db.getOrCreatePlayer(match.guild_id, id)));

  const team1Avg = average(team1Players.map((p) => p.mmr));
  const team2Avg = average(team2Players.map((p) => p.mmr));

  const team1Won = winner === 'team1';
  const { deltaTeam1, deltaTeam2 } = calculateTeamDelta(team1Avg, team2Avg, team1Won);

  for (const p of team1Players) {
    await db.adjustMmr(match.guild_id, p.user_id, deltaTeam1, 'match_result', resolvedBy, matchId);
    await db.recordResult(match.guild_id, p.user_id, team1Won);
  }
  for (const p of team2Players) {
    await db.adjustMmr(match.guild_id, p.user_id, deltaTeam2, 'match_result', resolvedBy, matchId);
    await db.recordResult(match.guild_id, p.user_id, !team1Won);
  }

  await db.pool.query(
    `UPDATE matches SET status = 'completed', winner = $1, completed_at = now() WHERE id = $2`,
    [winner, matchId]
  );

  try {
    const channel = await client.channels.fetch(match.channel_id);
    const embed = new EmbedBuilder()
      .setTitle(`Match #${matchId} Result`)
      .setDescription(
        `**${winner === 'team1' ? 'Team 1' : 'Team 2'} wins!**\n\n` +
          `Team 1: ${team1.map((id) => `<@${id}>`).join(', ')}\n` +
          `Team 2: ${team2.map((id) => `<@${id}>`).join(', ')}\n\n` +
          `MMR swing — Winners: **+${Math.max(deltaTeam1, deltaTeam2)}**, Losers: **${Math.min(deltaTeam1, deltaTeam2)}**\n` +
          `_Check \`/mmr\` for your new personal total (only visible to you)._` +
          (isAdminOverride ? '\n\n*Result set by an admin.*' : '')
      )
      .setColor(0x2f855a);
    await channel.send({ embeds: [embed] });
  } catch (err) {
    // Channel might be gone; MMR/DB updates already succeeded, so this is non-fatal.
    console.error('Could not post match result message:', err.message);
  }

  return { deltaTeam1, deltaTeam2 };
}

module.exports = { resolveMatch };
