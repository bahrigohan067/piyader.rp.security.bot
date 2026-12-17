require('dotenv').config();
const { Client, GatewayIntentBits: I, Events, Partials } = require('discord.js');
const { yedekAl } = require('./yedek');
const { ayar, logGonder } = require('./ortak');

const client = new Client({
  intents: [I.Guilds, I.GuildMembers, I.GuildModeration, I.GuildMessages, I.MessageContent],
  partials: [Partials.Message, Partials.Channel]
});
for (const modul of ['denetim', 'sohbet', 'raid', 'komutlar']) require(`./${modul}`)(client);

// Bot yeni bir sunucuya eklenince sunucuyu kaydeder, yedek alır ve haber verir.
client.on(Events.GuildCreate, async g => {
  ayar(g);
  await yedekAl(g, true).catch(e => console.error(g.name, e.message));
  await logGonder(g, 'DÜŞÜK', 'Yeni sunucu eklendi', 'Sunucu kaydedildi, gözlem modunda.', null, '/guvenlik rol-ekle ile muaf rolleri ekle, sonra /guvenlik kur ve /guvenlik ac.');
});

const hepsiniYedekle = async () => {
  for (const g of client.guilds.cache.values()) await yedekAl(g).catch(e => console.error(g.name, e.message));
};
client.once(Events.ClientReady, async () => {
  console.log(`Güvenlik botu açık: ${client.user.tag} (${client.guilds.cache.size} sunucu)`);
  for (const g of client.guilds.cache.values()) ayar(g);
  await hepsiniYedekle();
  setInterval(hepsiniYedekle, 30 * 60000);
});
process.on('unhandledRejection', e => console.error('[HATA]', e));

if (!process.env.BOT_TOKEN) { console.error('BOT_TOKEN tanımlı değil.'); process.exit(1); }
client.login(process.env.BOT_TOKEN);
