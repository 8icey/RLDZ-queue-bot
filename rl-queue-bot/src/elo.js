const config = require('./config');

/**
 * Team-based Elo update.
 * Each team's "rating" is the average MMR of its players.
 * Every player on the winning team gains the same delta; every player on the
 * losing team loses the same delta. This mirrors how NeatQueue-style bots
 * (and most 4s/6s bots) handle team MMR changes.
 */
function calculateTeamDelta(team1AvgMmr, team2AvgMmr, team1Won) {
  const expectedTeam1 = 1 / (1 + Math.pow(10, (team2AvgMmr - team1AvgMmr) / 400));
  const expectedTeam2 = 1 - expectedTeam1;

  const actualTeam1 = team1Won ? 1 : 0;
  const actualTeam2 = team1Won ? 0 : 1;

  const deltaTeam1 = Math.round(config.kFactor * (actualTeam1 - expectedTeam1));
  const deltaTeam2 = Math.round(config.kFactor * (actualTeam2 - expectedTeam2));

  return { deltaTeam1, deltaTeam2 };
}

function average(nums) {
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

module.exports = { calculateTeamDelta, average };
