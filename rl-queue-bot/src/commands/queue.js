const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const config = require('../config');
const queueManager = require('../queueManager');

function buildQueueEmbed(queue) {
  return new EmbedBuilder()
    .setTitle(`Queue (${queue.players.length}/${config.queueSize})`)
    .setDescription(
      queue.players.length
        ? queue.players.map((id) => `<@${id}>`).join('\n')
        : 'No one has joined yet.'
    )
    .setColor(0x2b6cb0);
}

function buildQueueButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('queue_join').setLabel('Join').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('queue_leave').setLabel('Leave').setStyle(ButtonStyle.Danger)
  );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('queue')
    .setDescription('Start or check a 4s/6s queue in this channel'),

  async execute(interaction) {
    const channelId = interaction.channelId;
    let queue = queueManager.getQueue(channelId);

    if (!queue) {
      queue = queueManager.createQueue(interaction.guildId, channelId);
      await interaction.reply({
        embeds: [buildQueueEmbed(queue)],
        components: [buildQueueButtons()],
      });
      return;
    }

    await interaction.reply({
      embeds: [buildQueueEmbed(queue)],
      components: queue.phase === 'collecting' ? [buildQueueButtons()] : [],
      ephemeral: true,
    });
  },

  buildQueueEmbed,
  buildQueueButtons,
};
