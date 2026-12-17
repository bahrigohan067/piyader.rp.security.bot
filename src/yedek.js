const db = require('./db');
const { alarmVarMi, ayar } = require('./ortak');

async function yedekAl(guild, zorla = false) {
  if (!zorla && alarmVarMi(guild.id)) return null;
  await guild.members.fetch().catch(() => {});
  const roller = guild.roles.cache.filter(r => r.id !== guild.id && !r.managed).map(r => ({
    id: r.id, name: r.name, color: r.color, hoist: r.hoist, mentionable: r.mentionable,
    permissions: r.permissions.bitfield.toString(), position: r.position, uyeler: r.members.map(m => m.id)
  }));
  const kanallar = guild.channels.cache.filter(c => !c.isThread()).map(c => ({
    id: c.id, name: c.name, type: c.type, parent: c.parentId, position: c.rawPosition, topic: c.topic ?? null,
    nsfw: !!c.nsfw, hiz: c.rateLimitPerUser || 0,
    izinler: c.permissionOverwrites.cache.map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() }))
  }));
  db.yedekYaz(guild.id, { roller, kanallar });
  return { rol: roller.length, kanal: kanallar.length };
}

const yeniId = new Map(); // silinen ID -> yeniden açılan ID
const guncel = id => yeniId.get(id) || id;

async function rolGeriYukle(guild, id) {
  const y = db.yedekBul(guild.id, 'roller', id);
  if (!y) return 'Bu rolün yedeği yok, geri yüklenemedi.';
  const rol = await guild.roles.create({ name: y.name, color: y.color, hoist: y.hoist, mentionable: y.mentionable, permissions: BigInt(y.permissions) });
  yeniId.set(id, rol.id);
  await rol.setPosition(Math.min(y.position, guild.members.me.roles.highest.position - 1)).catch(() => {});
  const a = ayar(guild); // silinen rol muaf listesindeyse yeni ID otomatik yazılır
  if (a.muafRoller.includes(id)) db.ayarYaz(guild.id, { ...a, muafRoller: a.muafRoller.map(r => r === id ? rol.id : r) });
  let n = 0;
  for (const uyeId of y.uyeler) await guild.members.addRole({ user: uyeId, role: rol.id }).then(() => n++, () => {});
  for (const kanal of guild.channels.cache.values()) {
    if (kanal.isThread()) continue;
    const o = db.yedekBul(guild.id, 'kanallar', kanal.id)?.izinler.find(i => i.id === id);
    if (!o) continue;
    await guild.client.rest.put(`/channels/${kanal.id}/permissions/${rol.id}`, { body: { type: 0, allow: o.allow, deny: o.deny } }).catch(() => {});
  }
  return `@${y.name} rolü yeniden açıldı ve ${n} üyeye geri verildi. YENİ ID: ${rol.id}.`;
}

const izinler = (guild, liste) => liste
  .map(o => ({ id: guncel(o.id), type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }))
  .filter(o => o.type === 1 || guild.roles.cache.has(o.id));

async function kanalGeriYukle(guild, id) {
  const y = db.yedekBul(guild.id, 'kanallar', id);
  if (!y) return 'Bu kanalın yedeği yok, geri yüklenemedi.';
  const ust = y.parent && guild.channels.cache.has(guncel(y.parent)) ? guncel(y.parent) : null;
  const kanal = await guild.channels.create({
    name: y.name, type: y.type, parent: ust, topic: y.topic ?? undefined, nsfw: y.nsfw,
    rateLimitPerUser: y.hiz, permissionOverwrites: izinler(guild, y.izinler)
  });
  yeniId.set(id, kanal.id);
  const a = ayar(guild); // muaf kategori yeniden açılırsa yeni ID yazılır
  if (a.muafKategoriler.includes(id)) db.ayarYaz(guild.id, { ...a, muafKategoriler: a.muafKategoriler.map(k => k === id ? kanal.id : k) });
  await kanal.setPosition(y.position).catch(() => {});
  if (y.type === 4) { // kategori: içindeki kanalları geri bağla
    for (const c of guild.channels.cache.values()) {
      if (!c.parentId && db.yedekBul(guild.id, 'kanallar', c.id)?.parent === id) await c.setParent(kanal.id, { lockPermissions: false }).catch(() => {});
    }
  }
  return `#${y.name} kanalı yeniden açıldı (eski mesajlar Discord tarafından silindiği için geri gelmez).`;
}

async function kanalEskiHale(guild, id) {
  const y = db.yedekBul(guild.id, 'kanallar', id);
  const kanal = guild.channels.cache.get(id);
  if (!y || !kanal) return 'Yedek bulunamadı.';
  await kanal.edit({ name: y.name, topic: y.topic, nsfw: y.nsfw, rateLimitPerUser: y.hiz, permissionOverwrites: izinler(guild, y.izinler) });
  return `#${y.name} kanalı yedekteki haline döndürüldü.`;
}

module.exports = { yedekAl, rolGeriYukle, kanalGeriYukle, kanalEskiHale };
