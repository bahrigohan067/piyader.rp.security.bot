const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const klasor = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(klasor, { recursive: true });
const db = new DatabaseSync(path.join(klasor, 'guvenlik.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS ayar (guild TEXT PRIMARY KEY, veri TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS durum (guild TEXT PRIMARY KEY, aktif INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS olay (id INTEGER PRIMARY KEY, zaman INTEGER, guild TEXT, seviye TEXT, baslik TEXT, detay TEXT);
  CREATE TABLE IF NOT EXISTS yedek (id INTEGER PRIMARY KEY, zaman INTEGER, guild TEXT, veri TEXT);
`);

module.exports = {
  ayarOku: g => { const s = db.prepare('SELECT veri FROM ayar WHERE guild=?').get(g); return s ? JSON.parse(s.veri) : null; },
  ayarYaz: (g, veri) => db.prepare('INSERT INTO ayar VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET veri=excluded.veri').run(g, JSON.stringify(veri)),
  aktifMi: g => db.prepare('SELECT aktif FROM durum WHERE guild=?').get(g)?.aktif === 1,
  aktifYap: (g, v) => db.prepare('INSERT INTO durum VALUES (?,?) ON CONFLICT(guild) DO UPDATE SET aktif=excluded.aktif').run(g, v ? 1 : 0),
  olayYaz: (g, seviye, baslik, detay) => db.prepare('INSERT INTO olay (zaman,guild,seviye,baslik,detay) VALUES (?,?,?,?,?)').run(Date.now(), g, seviye, baslik, detay),
  sonOlaylar: g => db.prepare('SELECT * FROM olay WHERE guild=? ORDER BY id DESC LIMIT 10').all(g),
  yedekYaz(g, veri) {
    db.prepare('INSERT INTO yedek (zaman,guild,veri) VALUES (?,?,?)').run(Date.now(), g, JSON.stringify(veri));
    db.prepare('DELETE FROM yedek WHERE guild=? AND id NOT IN (SELECT id FROM yedek WHERE guild=? ORDER BY id DESC LIMIT 48)').run(g, g);
  },
  // Aranan öğeyi içeren EN YENİ yedeği döner (saldırıdan sonra alınan yedek işe karışmasın diye).
  yedekBul(g, tur, id) {
    for (const s of db.prepare('SELECT veri FROM yedek WHERE guild=? ORDER BY id DESC').all(g)) {
      const bulunan = JSON.parse(s.veri)[tur].find(x => x.id === id);
      if (bulunan) return bulunan;
    }
    return null;
  }
};
