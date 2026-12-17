const { Events } = require('discord.js');
const { ayar, muafMi, say, olay } = require('./ortak');

const DAVET = /(discord\.gg|discord(app)?\.com\/invite)\/[\w-]+/i;
const OLTA = /(free.{0,10}nitro|nitro.{0,10}free|steamcommunity-[\w-]*\.gift|discord-[\w-]*\.gift|discorcd[\w-]*\.com)/i;

async function incele(m, duzenleme = false) {
  const g = m.guild;
  if (!g || m.system || m.author?.id === m.client.user.id) return;
  if (m.webhookId && m.interaction) return; // slash komut cevapları
  if (!m.webhookId && (ayar(g).guvenliBotlar.includes(m.author.id) || await muafMi(g, m.author.id))) return;

  const yapan = m.webhookId ? null : m.author.id;
  const liste = duzenleme ? [] : say(`${g.id}:${m.author.id}:msj`, 5000, m);
  const etiket = m.mentions.users.size + m.mentions.roles.size;
  const spam = liste.length >= 6;
  const olta = OLTA.test(m.content);
  const davet = DAVET.test(m.content);
  const toplu = m.mentions.everyone || etiket >= 5;
  if (!spam && !olta && !davet && !toplu) return;

  const seviye = spam || olta || toplu ? 'YÜKSEK' : 'DÜŞÜK';
  const baslik = olta ? 'Oltalama bağlantısı' : toplu ? 'Toplu etiket' : spam ? 'Spam' : 'Davet bağlantısı';
  await olay(g, {
    seviye, baslik, yapan, ne: `<#${m.channelId}>: ${m.content.slice(0, 500) || '(metin yok)'}`,
    // Sohbet ihlalinde ban/rol alma yok: sadece mesajı sil ve 10 dakika sustur.
    ceza: false,
    duzelt: async () => {
      for (const x of spam ? liste.map(l => l.veri) : [m]) await x.delete().catch(() => {});
      if (m.webhookId) { await (await m.fetchWebhook()).delete(); return 'Mesaj ve webhook silindi.'; }
      if (m.author.bot) { await g.bans.create(m.author.id, { reason: baslik }); return 'Zararlı bot yasaklandı.'; }
      await m.member?.timeout(10 * 60 * 1000, baslik);
      return 'Mesaj silindi, üye 10 dakika susturuldu.';
    }
  });
  if (seviye === 'DÜŞÜK' && davet && require('./db').aktifMi(g.id)) await m.delete().catch(() => {});
}

module.exports = client => {
  client.on(Events.MessageCreate, m => incele(m).catch(console.error));
  client.on(Events.MessageUpdate, (_, m) => { if (!m.partial && m.editedTimestamp) incele(m, true).catch(console.error); });
};
module.exports.incele = incele;
