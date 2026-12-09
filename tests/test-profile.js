'use strict';

/** Test /profile: hak akses, isi embed, dan opsi publik. */

const { ROOT, check, done } = require('./helpers');

const db = require(ROOT + '/util-database.js');
const cmd = require(ROOT + '/cmd-profile.js');
db.init();

db.addBalanceAdjustment({ user_id: '111', amount: 250000, note: 'tes profil' });

const self = { id: '111', username: 'pembeli', displayAvatarURL: () => 'https://cdn.example.com/a.png' };
const other = { id: '222', username: 'memberlain', displayAvatarURL: () => 'https://cdn.example.com/b.png' };
const guildMember = {
  displayName: 'Pembeli Utama',
  joinedAt: new Date('2024-01-02T03:04:05Z'),
  roles: { cache: new Map([['everyone', {}], ['role-1', {}]]) },
};
const roleCache = new Map();
roleCache.find = (fn) => Array.from(roleCache.values()).find(fn);
const guild = {
  members: {
    cache: new Map([
      ['111', guildMember],
      ['222', { ...guildMember, displayName: 'Member Lain' }],
    ]),
    fetch: async () => null,
  },
  roles: { cache: roleCache },
  id: 'guild-1',
};

function makeInteraction({ withGuild = true, admin = false, target = null, publik = false } = {}) {
  const out = { reply: null, defer: null, editReply: null };
  return {
    out,
    guild: withGuild ? guild : null,
    user: {
      id: '111',
      username: 'pembeli',
      tag: 'pembeli#0001',
      displayAvatarURL: () => 'https://cdn.example.com/a.png',
    },
    member: { permissions: { has: (p) => admin && p === 'Administrator' }, roles: { cache: new Map() } },
    options: { getUser: () => target, getBoolean: () => publik },
    reply: async (p) => { out.reply = p; },
    deferReply: async (p) => { out.defer = p; },
    editReply: async (p) => { out.editReply = p; },
  };
}

function fields(interaction) {
  return interaction.out.editReply?.embeds?.[0]?.data?.fields || [];
}

function fieldNames(interaction) {
  return fields(interaction).map((f) => f.name).join(' | ');
}

(async () => {
  let i = makeInteraction({ withGuild: false });
  await cmd.execute(i);
  check((i.out.reply?.content || '').includes('dalam server'), '/profile ditolak di DM');

  i = makeInteraction({ target: other });
  await cmd.execute(i);
  check((i.out.reply?.content || '').includes('Hanya admin'), 'member tidak bisa melihat profil orang lain');

  i = makeInteraction();
  await cmd.execute(i);
  check(i.out.defer?.ephemeral === true, 'profil sendiri defaultnya ephemeral');
  const names = fieldNames(i);
  check(names.includes('Nama Discord'), 'menampilkan Nama Discord');
  check(names.includes('Member Since'), 'menampilkan Member Since');
  check(names.includes('Status Role'), 'menampilkan Status Role');
  check(names.includes('Total Belanja'), 'menampilkan Total Belanja');
  check(names.includes('Progres Level'), 'menampilkan Progres Level');
  check(
    JSON.stringify(fields(i)).includes('Rp'),
    'total belanja diformat Rupiah'
  );

  i = makeInteraction({ publik: true });
  await cmd.execute(i);
  check(i.out.defer?.ephemeral === false, 'opsi publik:true menampilkan ke channel');

  i = makeInteraction({ admin: true, target: other });
  await cmd.execute(i);
  check(Boolean(i.out.editReply?.embeds?.length), 'admin bisa melihat profil member lain');
  check(
    JSON.stringify(i.out.editReply.embeds[0].data).includes('dilihat oleh'),
    'footer mencatat admin yang melihat'
  );

  i = makeInteraction({ admin: true, target: { id: '999', username: 'asing', displayAvatarURL: () => '' } });
  await cmd.execute(i);
  check((i.out.editReply?.content || '').includes('bukan member'), 'member tidak ditemukan dilaporkan');

  done();
})().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
