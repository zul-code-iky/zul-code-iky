'use strict';

/** Test saldo manual: DB, total pembelian, dan command /addbalance. */

const { ROOT, check, done, stub } = require('./helpers');

const db = require(ROOT + '/util-database.js');
db.init();

let syncCalls = [];
stub('util-role-tier.js', {
  TIERS: [],
  getReachedTiers: () => [],
  resolveTierRole: () => null,
  applyPurchaseRoles: async (args) => {
    syncCalls.push(args);
    return { reached: [], added: [], missing: [], blocked: [] };
  },
});
const cmd = require(ROOT + '/cmd-addbalance.js');

// --- Lapisan database ---------------------------------------------------------
const USER = '123456789';
const before = db.getManualBalance(USER);
check(before.total === 0 && before.count === 0, 'saldo awal member = 0');

db.addBalanceAdjustment({ user_id: USER, amount: 150000, note: 'Bonus', admin_id: 'admin-1' });
db.addBalanceAdjustment({ user_id: USER, amount: -25000, note: 'Koreksi' });
const manual = db.getManualBalance(USER);
check(manual.total === 125000 && manual.count === 2, 'saldo manual menjumlahkan nilai positif & negatif');
check(db.getBalanceAdjustments(USER).length === 2, 'riwayat penyesuaian tersimpan');
check(db.listBuyerIds().includes(USER), 'member dengan saldo manual masuk daftar pembeli');

const ticket = db.createTicket({
  channel_id: '999',
  user_id: USER,
  user_tag: 'pembeli#0001',
  product_type: 'username',
});
db.updateTicket(ticket.id, { price: 75000 });
db.closeTicket(ticket.id, 'admin-1');
const spent = db.getTotalSpentByUser(USER);
check(spent.ticketTotal === 75000, 'total dari ticket CLOSED dihitung');
check(spent.manualTotal === 125000, 'total manual terpisah dari ticket');
check(spent.total === 200000, 'total pembelian = ticket + saldo manual');

// --- Command /addbalance ------------------------------------------------------
function makeInteraction({ admin = true, amount = 50000, user = null } = {}) {
  const out = { reply: null, editReply: null, defer: null };
  const target = user || { id: '777', username: 'member', bot: false };
  return {
    out,
    user: { id: 'admin-1', tag: 'admin#0001', username: 'admin' },
    member: { permissions: { has: (p) => admin && p === 'Administrator' }, roles: { cache: new Map() } },
    guild: { members: { cache: new Map([[target.id, { displayName: 'Member' }]]) } },
    options: {
      getUser: () => target,
      getInteger: () => amount,
      getString: () => 'tes saldo',
      getBoolean: () => false,
    },
    reply: async (p) => { out.reply = p; },
    deferReply: async (p) => { out.defer = p; },
    editReply: async (p) => { out.editReply = p; },
  };
}

(async () => {
  let interaction = makeInteraction({ admin: false });
  await cmd.execute(interaction);
  check((interaction.out.reply?.content || '').includes('khusus admin'), 'non-admin ditolak');

  interaction = makeInteraction({ amount: 0 });
  await cmd.execute(interaction);
  check((interaction.out.reply?.content || '').includes('tidak boleh 0'), 'nominal nol ditolak');

  syncCalls = [];
  interaction = makeInteraction({ amount: 25000 });
  await cmd.execute(interaction);
  check(syncCalls.length === 1, '/addbalance memanggil sinkronisasi role');
  check(syncCalls[0].userId === '777', 'sinkronisasi memakai ID member yang benar');
  check(Boolean(interaction.out.editReply?.embeds?.length), '/addbalance mengirim embed hasil');
  check(db.getManualBalance('777').total === 25000, 'saldo member tersimpan lewat command');

  syncCalls = [];
  interaction = makeInteraction({ amount: -10000 });
  await cmd.execute(interaction);
  check(db.getManualBalance('777').total === 15000, 'nominal negatif mengurangi saldo');

  done();
})().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
