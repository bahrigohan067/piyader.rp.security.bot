const { Events, ChannelType, SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { GENEL } = require('../sunucular');
const { logGonder, ayar } = require('./ortak');
const { yedekAl } = require('./yedek');
const db = require('./db');

const komut = new SlashCommandBuilder().setName('guvenlik').setDescription('Güvenlik sistemi (sadece sahip)')
  .setDefaultMemberPermissions(0n);
for (const [ad, aciklama] of [['kur', 'Kontrol eder ve ilk yedeği alır'], ['ac', 'Korumayı açar'], ['kapat', 'Gözlem moduna alır'],
  ['durum', 'Durumu ve son olayları gösterir'], ['yedek', 'Şimdi yedek alır'], ['test', 'Test logu gönderir']]) {
  komut.addSubcommand(s => s.setName(ad).setDescription(aciklama));
}

const rolSecenek = o => o.setName('rol').setDescription('Rol').setRequired(true);
const kisiSecenek = o => o.setName('kisi').setDescription('Üye veya bot (ID de yapıştırabilirsin)').setRequired(true);
const kategoriSecenek = o => o.setName('kategori').setDescription('Kategori (ör. ticket)')
  .addChannelTypes(ChannelType.GuildCategory).setRequired(true);
// komut adı: [açıklama, ayar alanı, ekle mi?]
const LISTE_KOMUTLARI = {
  'rol-ekle': ['Muaf rol ekler', 'muafRoller', true],
  'rol-cikar': ['Muaf rolü çıkarır', 'muafRoller', false],
  'uye-ekle': ['Muaf üye ekler', 'muafKullanicilar', true],
  'uye-cikar': ['Muaf üyeyi çıkarır', 'muafKullanicilar', false],
  'bot-ekle': ['Güvenli bot ekler', 'guvenliBotlar', true],
  'bot-cikar': ['Güvenli botu çıkarır', 'guvenliBotlar', false],
  'kategori-ekle': ['Ticket gibi muaf kategori ekler', 'muafKategoriler', true],
  'kategori-cikar': ['Muaf kategoriyi çıkarır', 'muafKategoriler', false]
};
for (const [ad, [aciklama, alan]] of Object.entries(LISTE_KOMUTLARI)) {
  komut.addSubcommand(s => {
    s.setName(ad).setDescription(aciklama);
    if (alan === 'muafKategoriler') return s.addChannelOption(kategoriSecenek);
    return alan === 'muafRoller' ? s.addRoleOption(rolSecenek) : s.addUserOption(kisiSecenek);
  });
}
komut.addSubcommand(s => s.setName('karantina').setDescription('Karantina rolünü ayarlar').addRoleOption(rolSecenek));
komut.addSubcommand(s => s.setName('liste').setDescription('Bu sunucunun ayarlarını gösterir'));

function ayarKomutu(i, alt) {
  const g = i.guild;
  const a = ayar(g);
  if (alt === 'liste') {
    const yaz = (liste, on) => liste.map(x => `<${on}${x}>`).join(', ') || 'yok';
    return `Muaf roller: ${yaz(a.muafRoller, '@&')}\nMuaf üyeler: ${yaz(a.muafKullanicilar, '@')}\n`
      + `Güvenli botlar: ${yaz(a.guvenliBotlar, '@')}\nKarantina rolü: ${a.karantinaRolu ? `<@&${a.karantinaRolu}>` : 'yok'}\n`
      + `Muaf kategoriler: ${yaz(a.muafKategoriler, '#')}`;
  }
  if (alt === 'karantina') {
    const rol = i.options.getRole('rol');
    if (rol.id === g.id || rol.managed || a.muafRoller.includes(rol.id)) return '❌ Bu rol karantina rolü olamaz.';
    db.ayarYaz(g.id, { ...a, karantinaRolu: rol.id });
    return `✅ Karantina rolü: <@&${rol.id}>`;
  }
  const [, alan, ekle] = LISTE_KOMUTLARI[alt];
  const hedef = alan === 'muafRoller' ? i.options.getRole('rol')
    : alan === 'muafKategoriler' ? i.options.getChannel('kategori') : i.options.getUser('kisi');
  if (ekle && hedef.id === g.id) return '❌ @everyone muaf yapılamaz, yoksa koruma tamamen kapanır.';
  const liste = a[alan].filter(x => x !== hedef.id);
  if (ekle) liste.push(hedef.id);
  db.ayarYaz(g.id, { ...a, [alan]: liste });
  return `✅ ${ekle ? 'Eklendi' : 'Çıkarıldı'}: <${{ muafRoller: '@&', muafKategoriler: '#' }[alan] || '@'}${hedef.id}>`;
}

async function kontrol(g) {
  const ben = g.members.me;
  const a = ayar(g);
  const sorun = [];
  if (!a.muafRoller.length) sorun.push('Muaf rol yok: önce /guvenlik rol-ekle kullan.');
  if (!ben.permissions.has(PermissionFlagsBits.Administrator)) sorun.push('Bota Yönetici yetkisi verilmeli.');
  if (ben.roles.highest.position < g.roles.highest.position) sorun.push('Botun rolü en üste taşınmalı.');
  for (const r of a.muafRoller) if (!g.roles.cache.has(r)) sorun.push(`Muaf rol bulunamadı: ${r}`);
  if (!await g.client.channels.fetch(GENEL.LOG_KANAL_ID).catch(() => null)) sorun.push('Log kanalına erişilemiyor.');
  return sorun;
}

async function calistir(i) {
  if (!i.isChatInputCommand() || i.commandName !== 'guvenlik' || !i.guild) return;
  if (i.user.id !== GENEL.SAHIP_ID) return i.reply({ content: 'Bu komutu kullanamazsın.', flags: MessageFlags.Ephemeral });
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const g = i.guild;
  const alt = i.options.getSubcommand();
  let cevap;
  if (alt in LISTE_KOMUTLARI || alt === 'karantina' || alt === 'liste') {
    cevap = ayarKomutu(i, alt);
  } else if (alt === 'kur' || alt === 'yedek') {
    const n = await yedekAl(g, true);
    const sorun = alt === 'kur' ? await kontrol(g) : [];
    cevap = `Yedek alındı: ${n.rol} rol, ${n.kanal} kanal.\n${sorun.length ? '❌ ' + sorun.join('\n❌ ') : '✅ Sorun yok.'}`;
  } else if (alt === 'ac') {
    const sorun = await kontrol(g);
    if (sorun.length) cevap = 'Açılmadı:\n❌ ' + sorun.join('\n❌ ');
    else { await yedekAl(g, true); db.aktifYap(g.id, true); cevap = '✅ Koruma AÇIK.'; }
  } else if (alt === 'kapat') {
    db.aktifYap(g.id, false); cevap = 'Gözlem modu: olaylar bildirilir ama işlem yapılmaz.';
  } else if (alt === 'test') {
    await logGonder(g, 'DÜŞÜK', 'Test', 'Bu bir test mesajıdır.', i.user.id, 'İşlem yok.'); cevap = 'Test gönderildi, log kanalına bak.';
  } else {
    const sorun = await kontrol(g);
    const son = db.sonOlaylar(g.id).map(o => `<t:${Math.floor(o.zaman / 1000)}:R> ${o.seviye}: ${o.baslik}`).join('\n');
    cevap = `Koruma: ${db.aktifMi(g.id) ? 'AÇIK' : 'GÖZLEM'}\n${sorun.join('\n') || 'Sorun yok.'}\n\n${son || 'Olay yok.'}`;
  }
  return i.editReply(cevap.slice(0, 1900));
}

module.exports = client => {
  client.once(Events.ClientReady, () => client.application.commands.set([komut.toJSON()]).catch(console.error));
  client.on(Events.InteractionCreate, i => calistir(i).catch(console.error));
};
