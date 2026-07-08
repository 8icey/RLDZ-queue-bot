const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
} = require('discord.js');
const db = require('../database');
const queueManager = require('../queueManager');
const { resolveMatch } = require('../handlers/matchResolver');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Admin tools for managing MMR and matches')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('viewmmr')
        .setDescription("View a player's MMR (admin only)")
        .addUserOption((opt) => opt.setName('player').setDescription('Player').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('setmmr')
        .setDescription("Set a player's MMR to an exact value")
        .addUserOption((opt) => opt.setName('player').setDescription('Player').setRequired(true))
        .addIntegerOption((opt) =>
          opt.setName('value').setDescription('New MMR value').setRequired(true).setMinValue(0)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('adjustmmr')
        .setDescription("Add or subtract from a player's MMR")
        .addUserOption((opt) => opt.setName('player').setDescription('Player').setRequired(true))
        .addIntegerOption((opt) =>
          opt.setName('delta').setDescription('Amount to add (use negative to subtract)').setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('forcewin')
        .setDescription('Manually resolve a match when players disagree')
        .addIntegerOption((opt) =>
          opt.setName('match_id').setDescription('Match ID (shown in the vote embed)').setRequired(true)
        )
        .addStringOption((opt) =>
          opt
            .setName('winner')
            .setDescription('Which team won')
            .setRequired(true)
            .addChoices({ name: 'Team 1', value: 'team1' }, { name: 'Team 2', value: 'team2' })
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('cancelqueue')
        .setDescription('Cancel the queue/draft/match currently active in this channel')
    )
    .addSubcommand((sub) =>
      sub
        .setName('ban')
        .setDescription('Ban a player from joining queues')
        .addUserOption((opt) => opt.setName('player').setDescription('Player').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('unban')
        .setDescription('Unban a player')
        .addUserOption((opt) => opt.setName('player').setDescription('Player').setRequired(true))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    if (sub === 'viewmmr') {
      const target = interaction.options.getUser('player');
      const player = await db.getOrCreatePlayer(guildId, target.id);
      const embed = new EmbedBuilder()
        .setTitle(`${target.username}'s Stats (admin view)`)
        .addFields(
          { name: 'MMR', value: `${player.mmr}`, inline: true },
          { name: 'Wins', value: `${player.wins}`, inline: true },
          { name: 'Losses', value: `${player.losses}`, inline: true },
          { name: 'Banned', value: player.banned ? 'Yes' : 'No', inline: true }
        )
        .setColor(0x9c4221);
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === 'setmmr') {
      const target = interaction.options.getUser('player');
      const value = interaction.options.getInteger('value');
      await db.setMmr(guildId, target.id, value, 'admin_set', interaction.user.id);
      return interaction.reply({
        content: `Set ${target.username}'s MMR to **${value}**.`,
        ephemeral: true,
      });
    }

    if (sub === 'adjustmmr') {
      const target = interaction.options.getUser('player');
      const delta = interaction.options.getInteger('delta');
      const newMmr = await db.adjustMmr(guildId, target.id, delta, 'admin_adjust', interaction.user.id);
      return interaction.reply({
        content: `Adjusted ${target.username}'s MMR by **${delta >= 0 ? '+' : ''}${delta}**. New MMR: **${newMmr}**.`,
        ephemeral: true,
      });
    }

    if (sub === 'forcewin') {
      const matchId = interaction.options.getInteger('match_id');
      const winner = interaction.options.getString('winner');
      try {
        await resolveMatch(interaction.client, matchId, winner, interaction.user.id, true);
        return interaction.reply({ content: `Match #${matchId} resolved: **${winner}** wins.`, ephemeral: true });
      } catch (err) {
        return interaction.reply({ content: `Could not resolve match: ${err.message}`, ephemeral: true });
      }
    }

    if (sub === 'cancelqueue') {
      const existed = queueManager.getQueue(interaction.channelId);
      queueManager.clearQueue(interaction.channelId);
      return interaction.reply({
        content: existed ? 'Queue/draft/match cancelled for this channel.' : 'There was nothing active in this channel.',
        ephemeral: true,
      });
    }

    if (sub === 'ban' || sub === 'unban') {
      const target = interaction.options.getUser('player');
      await db.setBanned(guildId, target.id, sub === 'ban');
      return interaction.reply({
        content: `${target.username} has been ${sub === 'ban' ? 'banned from' : 'unbanned and can rejoin'} queues.`,
        ephemeral: true,
      });
    }
  },
};
