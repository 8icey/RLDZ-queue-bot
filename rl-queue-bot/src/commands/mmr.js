const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mmr')
    .setDescription('Check your own MMR and stats (only visible to you)'),

  async execute(interaction) {
    const player = await db.getOrCreatePlayer(interaction.guildId, interaction.user.id);

    const embed = new EmbedBuilder()
      .setTitle('Your Stats')
      .addFields(
        { name: 'MMR', value: `${player.mmr}`, inline: true },
        { name: 'Wins', value: `${player.wins}`, inline: true },
        { name: 'Losses', value: `${player.losses}`, inline: true },
        { name: 'Games Played', value: `${player.games_played}`, inline: true }
      )
      .setColor(0x2b6cb0)
      .setFooter({ text: 'Only you can see this.' });

    // ephemeral: true keeps this reply private to the user who ran the command,
    // which is what keeps MMR from being public like a normal leaderboard bot.
    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
