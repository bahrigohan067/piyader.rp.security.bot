const { PermissionFlagsBits: P, EmbedBuilder } = require('discord.js');
const { GENEL, SUNUCULAR } = require('../sunucular');
const db = require('./db');

const TEHLIKELI = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks,
  P.BanMembers, P.KickMembers, P.ModerateMembers, P.MentionEveryone];
const tehlikeliBit = TEHLIKELI.reduce((a, b) => a | b, 0n);

// Sunucu ilk görüldüğünde otomatik kaydedilir. sunucular.js sadece başlangıç değeridir.
function ayar(guild) {
  const bos = { muafRoller: [], muafKullanicilar: [], guvenliBotlar: [], muafKategoriler: [], karantinaRolu: '' };
  const kayit = db.ayarOku(guild.id);
  if (kayit) return { ...bos, ...kayit };
  const a = { ...bos, ...SUNUCULAR[guild.id], ad: guild.name };
  db.ayarYaz(guild.id, a);
  return a;
}

async function muafMi(guild, userId) {
  const a = ayar(guild);
  if ([guild.client.user.id, guild.ownerId, GENEL.SAHIP_ID].includes(userId)) return true;
  if (a.muafKullanicilar.includes(userId) || a.guvenliBotlar.includes(userId)) return true;
  const uye = await guild.members.fetch(userId).catch(() => null);
  return !!uye && a.muafRoller.some(r => uye.roles.cache.has(r));
}

// Aynı kişi belirlenen sürede kaç kez işlem yaptı?
const sayaclar = new Map();
function say(anahtar, sureMs, veri) {
  const simdi = Date.now();
  const liste = (sayaclar.get(anahtar) || []).filter(x => simdi - x.zaman < sureMs);
  liste.push({ zaman: simdi, veri });
  sayaclar.set(anahtar, liste);
  return liste;
}
setInterval(() => {
  for (const [k, l] of sayaclar) if (!l.some(x => Date.now() - x.zaman < 120000)) sayaclar.delete(k);
}, 300000).unref();

// Saldırı sırasında yedek alınmasın.
const alarm = new Map();
const alarmVarMi = g => Date.now() < (alarm.get(g) || 0);

const sonEtiket = new Map();
async function logGonder(guild, seviye, baslik, ne, yapan, yapilan) {
  try {
    db.olayYaz(guild.id, seviye, baslik, `${ne} | ${yapilan}`);
    const kanal = await guild.client.channels.fetch(GENEL.LOG_KANAL_ID);
    const anahtar = `${guild.id}:${baslik}`;
    const etiketle = Date.now() - (sonEtiket.get(anahtar) || 0) > 30000; // etiket yağmurunu önler
    if (etiketle) sonEtiket.set(anahtar, Date.now());
    const embed = new EmbedBuilder()
      .setTitle(`${seviye === 'YÜKSEK' ? '🚨' : '⚠️'} ${seviye} | ${baslik}`.slice(0, 256))
      .setColor(seviye === 'YÜKSEK' ? 0xE74C3C : 0xF1C40F)
      .addFields(
        { name: 'Sunucu', value: `${guild.name} (${guild.id})` },
        { name: 'Ne oldu?', value: String(ne).slice(0, 1000) },
        { name: 'Kim yaptı?', value: yapan ? `<@${yapan}> (${yapan})` : 'Tespit edilemedi' },
        { name: 'Bot ne yaptı?', value: String(yapilan).slice(0, 1000) })
      .setTimestamp();
    await kanal.send({
      content: etiketle ? `<@&${GENEL.GENEL_OWNER_ROL_ID}>` : '',
      embeds: [embed],
      allowedMentions: { roles: [GENEL.GENEL_OWNER_ROL_ID] }
    });
  } catch (e) { console.error('[LOG GÖNDERİLEMEDİ]', e.message); }
}

// Saldırganı etkisiz hale getirir ve ne yapabildiğini yazı olarak döner.
const islemde = new Map();
function cezalandir(guild, userId, sebep) {
  const anahtar = `${guild.id}:${userId}`;
  if (islemde.has(anahtar)) return islemde.get(anahtar);
  const is = (async () => {
    const uye = await guild.members.fetch(userId).catch(() => null);
    if (!uye) return guild.bans.create(userId, { reason: sebep }).then(() => 'Sunucuda değildi, yasaklandı.', e => `BAŞARISIZ: ${e.message}`);
    if (uye.user.bot || GENEL.YUKSEK_CEZA === 'ban') {
      return uye.ban({ reason: sebep }).then(() => 'Yasaklandı.', e => `BAŞARISIZ (bot rolünü en üste taşıyın): ${e.message}`);
    }
    const sonuc = [];
    const alinacak = uye.roles.cache.filter(r => r.id !== guild.id && !r.managed && r.editable);
    if (alinacak.size) await uye.roles.remove(alinacak, sebep).then(
      () => sonuc.push(`Alınan roller: ${alinacak.map(r => r.name).join(', ')}`),
      e => sonuc.push(`Roller alınamadı: ${e.message}`));
    await uye.timeout(24 * 60 * 60 * 1000, sebep).then(() => sonuc.push('24 saat susturuldu.'), e => sonuc.push(`Susturulamadı: ${e.message}`));
    const k = ayar(guild).karantinaRolu;
    if (k) await uye.roles.add(k, sebep).catch(() => {});
    if (uye.roles.cache.some(r => !r.editable && r.id !== guild.id)) sonuc.push('DİKKAT: bottan yüksek rolü var, elle kontrol edin.');
    return sonuc.join('\n');
  })().finally(() => setTimeout(() => islemde.delete(anahtar), 5000));
  islemde.set(anahtar, is);
  return is;
}

// DÜŞÜK: sadece log. YÜKSEK: düzelt + cezalandır + log. Gözlem modunda hiçbir şeye dokunulmaz.
async function olay(guild, { seviye, baslik, ne, yapan, duzelt, ceza = true }) {
  if (!db.aktifMi(guild.id)) return logGonder(guild, seviye, `[GÖZLEM] ${baslik}`, ne, yapan, 'Gözlem modu: işlem yapılmadı.');
  if (seviye !== 'YÜKSEK') return logGonder(guild, seviye, baslik, ne, yapan, 'Sadece bildirildi.');
  alarm.set(guild.id, Date.now() + 10 * 60 * 1000);
  const sonuc = [];
  if (ceza && yapan) sonuc.push(await cezalandir(guild, yapan, `[Güvenlik] ${baslik}`)); // önce saldırganı durdur
  if (duzelt) {
    try { sonuc.push((await duzelt()) || 'Değişiklik geri alındı.'); }
    catch (e) { sonuc.push(`Geri alma BAŞARISIZ: ${e.message}`); }
  }
  return logGonder(guild, seviye, baslik, ne, yapan, sonuc.join('\n') || 'Bildirildi.');
}

module.exports = { TEHLIKELI, tehlikeliBit, ayar, muafMi, say, alarmVarMi, logGonder, cezalandir, olay };
