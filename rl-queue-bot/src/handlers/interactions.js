const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  EmbedBuilder,
} = require('discord.js');
const config = require('../config');
const db = require('../database');
const queueManager = require('../queueManager');
const { buildQueueEmbed, buildQueueButtons } = require('../commands/queue');
const { resolveMatch } = require('./matchResolver');

async function displayName(client, guildId, userId) {
  try {
    const guild = await client.guilds.fetch(guildId);
    const member = await guild.members.fetch(userId);
    return member.displayName;
  } catch {
    return userId;
  }
}

async function buildDraftEmbed(client, queue) {
  const captain1Name = await displayName(client, queue.guildId, queue.captains[0]);
  const captain2Name = await displayName(client, queue.guildId, queue.captains[1]);
  const onTheClock = queue.turn === 0 ? captain1Name : captain2Name;

  return new EmbedBuilder()
    .setTitle('Captain Draft')
    .addFields(
      { name: `Team 1 (Captain: ${captain1Name})`, value: queue.team1.map((id) => `<@${id}>`).join('\n') || '-' },
      { name: `Team 2 (Captain: ${captain2Name})`, value: queue.team2.map((id) => `<@${id}>`).join('\n') || '-' },
      { name: 'Remaining', value: queue.remaining.map((id) => `<@${id}>`).join('\n') || '-' }
    )
    .setFooter({ text: `On the clock: ${onTheClock}` })
    .setColor(0xd69e2e);
}

async function buildDraftSelectWithNames(client, queue) {
  const select = new StringSelectMenuBuilder()
    .setCustomId('draft_pick')
    .setPlaceholder('Pick a player')
    .addOptions(
      await Promise.all(
        queue.remaining.map(async (id) => ({
          label: await displayName(client, queue.guildId, id),
          value: id,
        }))
      )
    );
  return new ActionRowBuilder().addComponents(select);
}

function buildVoteButtons(matchId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vote_team1_${matchId}`).setLabel('Team 1 Won').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`vote_team2_${matchId}`).setLabel('Team 2 Won').setStyle(ButtonStyle.Secondary)
  );
}

async function startMatch(client, queue, interactionChannel) {
  const { rows } = await db.pool.query(
    `INSERT INTO matches (guild_id, channel_id, team1, team2, captain1, captain2, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'voting') RETURNING id`,
    [
      queue.guildId,
      queue.channelId,
      JSON.stringify(queue.team1),
      JSON.stringify(queue.team2),
      queue.captains[0],
      queue.captains[1],
    ]
  );
  const matchId = rows[0].id;
  queue.matchId = matchId;

  const embed = new EmbedBuilder()
    .setTitle(`Match #${matchId} Started`)
    .addFields(
      { name: 'Team 1', value: queue.team1.map((id) => `<@${id}>`).join('\n') },
      { name: 'Team 2', value: queue.team2.map((id) => `<@${id}>`).join('\n') }
    )
    .setDescription('Play your match, then vote below for the winner once it finishes.')
    .setColor(0x2b6cb0);

  await interactionChannel.send({ embeds: [embed], components: [buildVoteButtons(matchId)] });
}

async function handleInteraction(interaction) {
  const channelId = interaction.channelId;

  // --- Queue join/leave ---
  if (interaction.isButton() && (interaction.customId === 'queue_join' || interaction.customId === 'queue_leave')) {
    const queue = queueManager.getQueue(channelId);
    if (!queue) return interaction.reply({ content: 'No active queue here. Run `/queue` to start one.', ephemeral: true });

    const player = await db.getOrCreatePlayer(queue.guildId, interaction.user.id);
    if (interaction.customId === 'queue_join' && player.banned) {
      return interaction.reply({ content: 'You are banned from joining queues.', ephemeral: true });
    }

    const result =
      interaction.customId === 'queue_join'
        ? queueManager.joinQueue(queue, interaction.user.id)
        : queueManager.leaveQueue(queue, interaction.user.id);

    if (!result.ok) return interaction.reply({ content: result.reason, ephemeral: true });

    await interaction.update({
      embeds: [buildQueueEmbed(queue)],
      components: [buildQueueButtons()],
    });

    if (result.full) {
      await queueManager.startDraft(queue);
      const embed = await buildDraftEmbed(interaction.client, queue);
      const select = await buildDraftSelectWithNames(interaction.client, queue);
      await interaction.channel.send({ embeds: [embed], components: [select] });
    }
    return;
  }

  // --- Captain draft pick ---
  if (interaction.isStringSelectMenu() && interaction.customId === 'draft_pick') {
    const queue = queueManager.getQueue(channelId);
    if (!queue || queue.phase !== 'draft') {
      return interaction.reply({ content: 'There is no active draft here.', ephemeral: true });
    }

    const currentCaptain = queue.captains[queue.turn];
    if (interaction.user.id !== currentCaptain) {
      return interaction.reply({ content: "It's not your pick.", ephemeral: true });
    }

    const pickedUserId = interaction.values[0];
    const result = queueManager.draftPick(queue, pickedUserId);
    if (!result.ok) return interaction.reply({ content: result.reason, ephemeral: true });

    if (result.draftDone) {
      const embed = await buildDraftEmbed(interaction.client, queue);
      await interaction.update({ embeds: [embed], components: [] });
      await startMatch(interaction.client, queue, interaction.channel);
    } else {
      const embed = await buildDraftEmbed(interaction.client, queue);
      const select = await buildDraftSelectWithNames(interaction.client, queue);
      await interaction.update({ embeds: [embed], components: [select] });
    }
    return;
  }

  // --- Win vote ---
  if (interaction.isButton() && (interaction.customId.startsWith('vote_team1_') || interaction.customId.startsWith('vote_team2_'))) {
    const matchId = parseInt(interaction.customId.split('_').pop(), 10);
    const vote = interaction.customId.startsWith('vote_team1_') ? 'team1' : 'team2';

    const { rows } = await db.pool.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    const match = rows[0];
    if (!match) return interaction.reply({ content: 'Match not found.', ephemeral: true });
    if (match.status === 'completed') return interaction.reply({ content: 'This match is already resolved.', ephemeral: true });

    const allPlayers = [...match.team1, ...match.team2];
    if (!allPlayers.includes(interaction.user.id)) {
      return interaction.reply({ content: 'Only players in this match can vote.', ephemeral: true });
    }

    await db.pool.query(
      `INSERT INTO match_votes (match_id, user_id, vote) VALUES ($1, $2, $3)
       ON CONFLICT (match_id, user_id) DO UPDATE SET vote = EXCLUDED.vote, voted_at = now()`,
      [matchId, interaction.user.id, vote]
    );

    const { rows: voteRows } = await db.pool.query('SELECT vote FROM match_votes WHERE match_id = $1', [matchId]);
    const team1Votes = voteRows.filter((v) => v.vote === 'team1').length;
    const team2Votes = voteRows.filter((v) => v.vote === 'team2').length;
    const majorityNeeded = Math.floor(allPlayers.length / 2) + 1;

    await interaction.reply({
      content: `Vote recorded: **${vote === 'team1' ? 'Team 1' : 'Team 2'}**. (${team1Votes} vs ${team2Votes}, need ${majorityNeeded} to confirm)`,
      ephemeral: true,
    });

    if (team1Votes >= majorityNeeded || team2Votes >= majorityNeeded) {
      const winner = team1Votes >= majorityNeeded ? 'team1' : 'team2';
      try {
        await resolveMatch(interaction.client, matchId, winner, null, false);
        queueManager.clearQueue(channelId);
      } catch (err) {
        console.error('Error resolving match from votes:', err);
      }
    }
    return;
  }
}

module.exports = { handleInteraction };
