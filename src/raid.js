const { Events } = require('discord.js');
const { say, olay } = require('./ortak');
const db = require('./db');

const kilit = new Map();
const at = uye => uye.kick('[Güvenlik] Raid koruması').then(() => true, () => false);

async function katildi(uye) {
  const g = uye.guild;
  if (uye.user.bot) return;
  const liste = say(`${g.id}:giris`, 10000, uye);
  if (Date.now() < (kilit.get(g.id) || 0)) {
    if (db.aktifMi(g.id)) { kilit.set(g.id, Date.now() + 5 * 60000); await at(uye); }
    return;
  }
  if (liste.length >= 6) {
    kilit.set(g.id, Date.now() + 5 * 60000);
    return olay(g, {
      seviye: 'YÜKSEK', baslik: 'Raid saldırısı', ne: `${liste.length} giriş / 10 sn`, ceza: false,
      duzelt: async () => {
        let n = 0;
        for (const x of liste) if (await at(x.veri)) n++;
        return `${n} hesap atıldı. Koruma 5 dakika açık kalacak.`;
      }
    });
  }
  const gun = Math.floor((Date.now() - uye.user.createdTimestamp) / 86400000);
  if (gun < 3) return olay(g, { seviye: 'DÜŞÜK', baslik: 'Yeni hesap katıldı', ne: `Hesap yaşı: ${gun} gün`, yapan: uye.id });
}

module.exports = client => client.on(Events.GuildMemberAdd, u => katildi(u).catch(console.error));
module.exports.katildi = katildi;
