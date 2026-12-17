// Discord'un "denetim kaydı oluştu" olayı: kimin ne yaptığı doğrudan gelir, tahmin ve bekleme yoktur.
const { AuditLogEvent: A, Events } = require('discord.js');
const { tehlikeliBit, ayar, muafMi, say, olay } = require('./ortak');
const y = require('./yedek');
const db = require('./db');

const silinenUst = new Map(); // silinen kanal ID -> kategorisi
// Kanal, muaf (ör. ticket) kategorisinin içinde mi? Yedekteki eski yeri önceliklidir.
function muafKanalMi(guild, id) {
  const yedek = db.yedekBul(guild.id, 'kanallar', id);
  const ust = yedek ? yedek.parent : silinenUst.get(id) ?? guild.channels.cache.get(id)?.parentId;
  return ayar(guild).muafKategoriler.includes(ust);
}

const yedekZamanlayici = new Map();
function yedekPlanla(guild) {
  clearTimeout(yedekZamanlayici.get(guild.id));
  yedekZamanlayici.set(guild.id, setTimeout(() => y.yedekAl(guild).catch(console.error), 60000));
}

async function isle(entry, guild) {
  const { action, executorId: yapan, targetId: hedef, changes = [] } = entry;
  if (!yapan || yapan === guild.client.user.id) return;
  if (await muafMi(guild, yapan)) return yedekPlanla(guild); // muaf kişinin değişikliği yeni yedeğe girer

  const kere = (tur, sn, veri) => say(`${guild.id}:${yapan}:${tur}`, sn * 1000, veri);
  const degisen = key => changes.find(c => c.key === key);
  const bildir = (seviye, baslik, ne, duzelt, ek = {}) => olay(guild, { seviye, baslik, ne, yapan, duzelt, ...ek });

  const kanalOlayi = [A.ChannelCreate, A.ChannelDelete, A.ChannelUpdate,
    A.ChannelOverwriteCreate, A.ChannelOverwriteUpdate, A.ChannelOverwriteDelete].includes(action);
  // @everyone'a yetkili izin verilmesi muaf kategoride bile yakalanır.
  const herkeseYetki = entry.extra?.id === guild.id && (BigInt(degisen('allow')?.new ?? 0) & tehlikeliBit) !== 0n;
  if (kanalOlayi && !herkeseYetki && muafKanalMi(guild, hedef)) return;

  switch (action) {
    case A.ChannelDelete:
      return bildir('YÜKSEK', 'Kanal silindi', `#${degisen('name')?.old ?? hedef}`, () => y.kanalGeriYukle(guild, hedef));

    case A.RoleDelete:
      return bildir('YÜKSEK', 'Rol silindi', `@${degisen('name')?.old ?? hedef}`, () => y.rolGeriYukle(guild, hedef));

    case A.ChannelCreate: {
      const liste = kere('kanalac', 15, hedef);
      if (liste.length < 3) return bildir('DÜŞÜK', 'Yetkisiz kanal açıldı', `<#${hedef}>`);
      return bildir('YÜKSEK', 'Toplu kanal açma', `${liste.length} kanal / 15 sn`, async () => {
        for (const x of liste) await guild.channels.cache.get(x.veri)?.delete().catch(() => {});
        return 'Açılan kanallar silindi.';
      });
    }

    case A.RoleCreate: {
      const liste = kere('rolac', 15, hedef);
      const tehlikeli = (guild.roles.cache.get(hedef)?.permissions.bitfield ?? 0n) & tehlikeliBit;
      if (liste.length < 3 && !tehlikeli) return bildir('DÜŞÜK', 'Yetkisiz rol açıldı', `<@&${hedef}>`);
      return bildir('YÜKSEK', tehlikeli ? 'Tehlikeli yetkili rol açıldı' : 'Toplu rol açma', `${liste.length} rol`, async () => {
        for (const x of liste) await guild.roles.cache.get(x.veri)?.delete().catch(() => {});
        return 'Açılan roller silindi.';
      });
    }

    case A.RoleUpdate: {
      const p = degisen('permissions');
      const eklenen = p ? BigInt(p.new ?? 0) & ~BigInt(p.old ?? 0) & tehlikeliBit : 0n;
      if (!eklenen) return bildir('DÜŞÜK', 'Rol ayarı değiştirildi', `<@&${hedef}>`);
      return bildir('YÜKSEK', 'Role tehlikeli yetki verildi', `<@&${hedef}>`, async () => {
        await guild.roles.cache.get(hedef).setPermissions(BigInt(p.old ?? 0));
        return 'Rol yetkileri eski haline döndürüldü.';
      });
    }

    case A.ChannelUpdate:
    case A.ChannelOverwriteCreate:
    case A.ChannelOverwriteUpdate:
    case A.ChannelOverwriteDelete: {
      const liste = kere('kanalduzen', 15, hedef);
      if (liste.length < 3 && !herkeseYetki) return bildir('DÜŞÜK', 'Kanal ayarı değiştirildi', `<#${hedef}>`);
      return bildir('YÜKSEK', 'Kanal izinleriyle oynama', `<#${hedef}> (${liste.length} değişiklik)`, async () => {
        for (const id of new Set(liste.map(x => x.veri))) await y.kanalEskiHale(guild, id);
        return 'Kanallar yedekteki haline döndürüldü.';
      });
    }

    case A.MemberRoleUpdate: {
      const eklenen = degisen('$add')?.new ?? [];
      const silinen = degisen('$remove')?.new ?? [];
      const kritik = r => ayar(guild).muafRoller.includes(r.id) || ((guild.roles.cache.get(r.id)?.permissions.bitfield ?? 0n) & tehlikeliBit) !== 0n;
      const ver = eklenen.filter(kritik);
      if (ver.length) {
        return bildir('YÜKSEK', 'Yetkisiz kritik rol verme', `<@${hedef}> üyesine: ${ver.map(r => r.name).join(', ')}`, async () => {
          for (const r of ver) await guild.members.removeRole({ user: hedef, role: r.id });
          return 'Verilen rol geri alındı.';
        });
      }
      if (!silinen.length) return;
      const liste = kere('rolsil', 10, { uye: hedef, roller: silinen.map(r => r.id) });
      const hizli = new Set(liste.map(x => x.veri.uye)).size >= 3 || liste.length >= 5;
      if (!hizli && !silinen.some(kritik)) return bildir('DÜŞÜK', 'Üyeden rol alındı', `<@${hedef}>: ${silinen.map(r => r.name).join(', ')}`);
      // Mağdur değil, rolleri SİLEN kişi cezalandırılır.
      return bildir('YÜKSEK', 'Rol gaspı (rolleri silen kişi tespit edildi)', `Mağdur: <@${hedef}>`, async () => {
        for (const { veri } of liste) for (const r of veri.roller) await guild.members.addRole({ user: veri.uye, role: r }).catch(() => {});
        return 'Silinen roller sahiplerine geri verildi.';
      });
    }

    case A.MemberBanAdd:
    case A.MemberKick: {
      const liste = kere('uyeat', 60, { id: hedef, ban: action === A.MemberBanAdd });
      if (liste.length < 2) return bildir('DÜŞÜK', 'Yetkisiz ban/kick', `Üye: <@${hedef}>`);
      return bildir('YÜKSEK', 'Toplu ban/kick', `${liste.length} üye / 60 sn`, async () => {
        for (const { veri } of liste) if (veri.ban) await guild.bans.remove(veri.id).catch(() => {});
        return 'Banlar kaldırıldı (atılan üyeler davetle geri dönmelidir).';
      });
    }

    case A.MemberPrune:
      return bildir('YÜKSEK', 'Toplu üye temizleme (prune)', 'Atılan üyeler geri getirilemez.');

    case A.BotAdd:
      if (ayar(guild).guvenliBotlar.includes(hedef)) return;
      return bildir('YÜKSEK', 'İzinsiz bot eklendi', `Bot: <@${hedef}>`, async () => {
        await guild.bans.create(hedef, { reason: 'İzinsiz bot' });
        return 'İzinsiz bot yasaklandı.';
      });

    case A.WebhookCreate:
      return bildir('YÜKSEK', 'İzinsiz webhook', `Webhook ID: ${hedef}`, async () => {
        await (await guild.client.fetchWebhook(hedef)).delete();
        return 'Webhook silindi.';
      });

    case A.GuildUpdate: {
      const isim = degisen('name');
      return bildir('YÜKSEK', 'Sunucu ayarları değiştirildi', changes.map(c => c.key).join(', '), async () => {
        if (isim) await guild.setName(isim.old);
        return isim ? 'Sunucu adı geri alındı. Diğer ayarları elle kontrol edin.' : 'Ayarları elle kontrol edin.';
      });
    }

    case A.EmojiDelete:
    case A.StickerDelete: {
      const n = kere('emoji', 30).length;
      return bildir(n < 3 ? 'DÜŞÜK' : 'YÜKSEK', 'Emoji/çıkartma silindi', `${n} adet`);
    }
  }
}

module.exports = client => {
  client.on(Events.ChannelDelete, c => {
    silinenUst.set(c.id, c.parentId);
    setTimeout(() => silinenUst.delete(c.id), 60000).unref();
  });
  client.on(Events.GuildAuditLogEntryCreate, (e, g) => isle(e, g).catch(console.error));
};
module.exports.isle = isle;
