'use strict';

/** Regression: error interaksi 10062/40060 tidak boleh membuat bot restart. */

const { ROOT, check, done, stub } = require('./helpers');

const err = (code, message = 'DiscordAPIError') => Object.assign(new Error(message), { code });
const { isHarmlessInteractionError } = require(ROOT + '/util-error.js');

check(isHarmlessInteractionError(err(10062)), '10062 = error interaksi ringan');
check(isHarmlessInteractionError(err(40060)), '40060 = error interaksi ringan');
check(isHarmlessInteractionError({ rawError: { code: 10062 } }), 'kode pada rawError dikenali');
check(!isHarmlessInteractionError(err(500)), 'error lain tetap fatal');
check(!isHarmlessInteractionError(null), 'null bukan error ringan');

// --- Stub handler sebelum router dimuat --------------------------------------
let nextError = null;
let handled = [];
const rejectOrResolve = async (name) => {
  handled.push(name);
  if (nextError) throw nextError;
};
stub('handler-ticket.js', {
  openTicket: (_c, _i, type) => rejectOrResolve('openTicket:' + type),
  showForm: () => rejectOrResolve('showForm'),
  handleConfirm: () => rejectOrResolve('handleConfirm'),
  handleCancel: () => rejectOrResolve('handleCancel'),
  handleClaim: () => rejectOrResolve('handleClaim'),
  handleRequestClose: () => rejectOrResolve('handleRequestClose'),
  closeTicket: () => rejectOrResolve('closeTicket'),
  handleModalSubmit: () => rejectOrResolve('handleModalSubmit'),
});
stub('handler-reminder.js', {
  toggle: () => rejectOrResolve('toggle'),
  notifyProductRestock: async () => 0,
});
stub('handler-rating.js', {
  handleStarButton: () => rejectOrResolve('handleStarButton'),
  handleFeedbackModal: () => rejectOrResolve('handleFeedbackModal'),
});

const router = require(ROOT + '/event-interactionCreate.js');

const realWarn = console.warn;
const realError = console.error;

function makeInteraction({ button = null, command = null } = {}) {
  const out = { reply: null, followUp: null };
  return {
    out,
    customId: button,
    commandName: command,
    isChatInputCommand: () => Boolean(command),
    isButton: () => Boolean(button),
    isModalSubmit: () => false,
    isRepliable: () => true,
    replied: false,
    deferred: false,
    reply: async (p) => {
      out.reply = p;
    },
    followUp: async (p) => {
      out.followUp = p;
    },
  };
}

function makeClient(commandError = null) {
  return {
    commands: {
      get: () => (commandError ? { execute: async () => { throw commandError; } } : { execute: async () => {} }),
    },
  };
}

(async () => {
  console.warn = () => {};
  console.error = () => {};

  nextError = err(10062);
  let t = makeInteraction({ button: 'reminder:toggle:username' });
  let threw = false;
  try { await router.execute(t, makeClient()); } catch { threw = true; }
  check(!threw, '10062 pada tombol tidak dilempar ke process');
  check(t.out.reply === null && t.out.followUp === null, '10062 tidak mencoba membalas');
  check(handled.includes('toggle'), 'handler tombol tetap dipanggil');

  nextError = new Error('boom');
  t = makeInteraction({ button: 'ticket:open:username' });
  threw = false;
  try { await router.execute(t, makeClient()); } catch { threw = true; }
  check(!threw, 'error biasa pada tombol tidak dilempar');
  check((t.out.reply?.content || '').includes('Terjadi kesalahan'), 'error biasa dibalas');
  check(handled.includes('openTicket:username'), 'handler tiket dipanggil dengan tipe produk');

  nextError = null;
  t = makeInteraction({ command: 'setstock' });
  threw = false;
  try { await router.execute(t, makeClient(err(10062))); } catch { threw = true; }
  check(!threw, '10062 pada slash command tidak dilempar');
  check(t.out.reply === null, '10062 pada slash command tidak membalas');

  t = makeInteraction({ command: 'setstock' });
  await router.execute(t, makeClient(new Error('boom')));
  check((t.out.reply?.content || '').includes('Terjadi kesalahan'), 'error biasa slash dibalas');

  t = makeInteraction({ button: 'rating:star:5' });
  nextError = err(40060);
  threw = false;
  try { await router.execute(t, makeClient()); } catch { threw = true; }
  check(!threw, '40060 tidak dilempar ke process');

  nextError = null;
  handled = [];
  t = makeInteraction({ button: 'ticket:form:start' });
  await router.execute(t, makeClient());
  check(handled.includes('showForm'), 'routing tombol lain tetap bekerja');

  console.warn = realWarn;
  console.error = realError;
  done();
})().catch((e) => {
  console.warn = realWarn;
  console.error = realError;
  console.error('Fatal:', e);
  process.exit(1);
});
