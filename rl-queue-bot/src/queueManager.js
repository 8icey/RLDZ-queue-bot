const config = require('./config');
const db = require('./database');

/**
 * In-memory state, keyed by Discord channel ID.
 * One active queue/draft/match per channel at a time.
 *
 * Shape of a queue object:
 * {
 *   guildId, channelId,
 *   phase: 'collecting' | 'draft' | 'active',
 *   players: [userId, ...],          // during 'collecting'
 *   captains: [userId, userId],      // during 'draft' / 'active'
 *   team1: [userId, ...], team2: [userId, ...],
 *   remaining: [userId, ...],        // undrafted players during 'draft'
 *   turn: 0 | 1,                     // whose pick it is (index into captains)
 *   matchId: number                  // set once match row is created
 * }
 */
const queues = new Map();

function getQueue(channelId) {
  return queues.get(channelId);
}

function createQueue(guildId, channelId) {
  const queue = {
    guildId,
    channelId,
    phase: 'collecting',
    players: [],
    captains: [],
    team1: [],
    team2: [],
    remaining: [],
    turn: 0,
    matchId: null,
  };
  queues.set(channelId, queue);
  return queue;
}

function clearQueue(channelId) {
  queues.delete(channelId);
}

function joinQueue(queue, userId) {
  if (queue.phase !== 'collecting') return { ok: false, reason: 'Queue is not accepting players right now.' };
  if (queue.players.includes(userId)) return { ok: false, reason: 'You are already in the queue.' };
  queue.players.push(userId);
  return { ok: true, full: queue.players.length >= config.queueSize };
}

function leaveQueue(queue, userId) {
  if (queue.phase !== 'collecting') return { ok: false, reason: 'You can no longer leave; the draft has started.' };
  const idx = queue.players.indexOf(userId);
  if (idx === -1) return { ok: false, reason: 'You are not in the queue.' };
  queue.players.splice(idx, 1);
  return { ok: true };
}

/** Pick two captains and move the queue into draft phase. Returns updated queue. */
async function startDraft(queue) {
  let ordered = [...queue.players];

  if (config.captainMode === 'highest_mmr') {
    const withMmr = await Promise.all(
      ordered.map(async (userId) => {
        const p = await db.getOrCreatePlayer(queue.guildId, userId);
        return { userId, mmr: p.mmr };
      })
    );
    withMmr.sort((a, b) => b.mmr - a.mmr);
    ordered = withMmr.map((p) => p.userId);
    queue.captains = [ordered[0], ordered[1]];
  } else {
    // random
    const shuffled = [...ordered].sort(() => Math.random() - 0.5);
    queue.captains = [shuffled[0], shuffled[1]];
  }

  queue.remaining = queue.players.filter((id) => !queue.captains.includes(id));
  queue.team1 = [queue.captains[0]];
  queue.team2 = [queue.captains[1]];
  queue.turn = 0; // captain[0] picks first
  queue.phase = 'draft';
  return queue;
}

/** Captain at queue.turn picks pickedUserId. Auto-advances turn and detects draft completion. */
function draftPick(queue, pickedUserId) {
  if (queue.phase !== 'draft') return { ok: false, reason: 'Draft is not active.' };
  if (!queue.remaining.includes(pickedUserId)) {
    return { ok: false, reason: 'That player is not available to pick.' };
  }

  const team = queue.turn === 0 ? queue.team1 : queue.team2;
  team.push(pickedUserId);
  queue.remaining = queue.remaining.filter((id) => id !== pickedUserId);

  // If only one player remains, they auto-join the team with fewer players.
  if (queue.remaining.length === 1) {
    const last = queue.remaining[0];
    if (queue.team1.length <= queue.team2.length) queue.team1.push(last);
    else queue.team2.push(last);
    queue.remaining = [];
  }

  const draftDone = queue.remaining.length === 0;
  if (!draftDone) {
    queue.turn = queue.turn === 0 ? 1 : 0;
  } else {
    queue.phase = 'active';
  }

  return { ok: true, draftDone };
}

module.exports = {
  getQueue,
  createQueue,
  clearQueue,
  joinQueue,
  leaveQueue,
  startDraft,
  draftPick,
};
