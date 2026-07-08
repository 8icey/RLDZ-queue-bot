const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('./config');

const commands = [];
const commandsPath = path.join(__dirname, 'commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  const command = require(path.join(commandsPath, file));
  if (command.data) commands.push(command.data.toJSON());
}

const rest = new REST().setToken(config.token);

(async () => {
  try {
    const route = config.guildId
      ? Routes.applicationGuildCommands(config.clientId, config.guildId)
      : Routes.applicationCommands(config.clientId);

    const scope = config.guildId ? `guild ${config.guildId}` : 'globally';
    console.log(`Deploying ${commands.length} commands ${scope}...`);

    await rest.put(route, { body: commands });
    console.log('Commands deployed successfully.');
  } catch (err) {
    console.error(err);
  }
})();
