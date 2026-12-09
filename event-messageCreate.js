'use strict';

/**
 * events/messageCreate.js
 * -----------------------------------------------------------------------------
 * Handler prefix command. Saat ini menangani `.calc` di channel #calculate.
 */

const config = require('./config.json');
const calc = require('./cmd-calc');
const guardian = require('./handler-guardian');

module.exports = {
  name: 'messageCreate',
  async execute(message, client) {
    try {
      if (!message.guild) return;

      // Guardian channel: diproses paling awal, sebelum command prefix.
      if (await guardian.handleMessage(message, client)) return;

      if (message.author.bot) return;

      const prefix = config.prefix || '.';
      if (!message.content.startsWith(prefix)) return;

      const [cmd, ...args] = message.content.slice(prefix.length).trim().split(/\s+/);
      if (!cmd) return;

      if (cmd.toLowerCase() === 'calc') {
        // Batasi penggunaan ke channel #calculate bila sudah dikonfigurasi.
        const calcChannel = config.channels.calculate;
        if (calcChannel && !String(calcChannel).startsWith('CHANNEL_ID') && message.channel.id !== calcChannel) {
          return;
        }
        await calc.prefixExecute(message, args);
      }
    } catch (err) {
      console.error('[messageCreate] Error:', err);
    }
  },
};
