// TÜM SUNUCU AYARLARI SADECE BU DOSYADA DURUR.
const GENEL = {
  SAHIP_ID: '1133815339898122320',          // /guvenlik komutunu sadece bu kişi kullanır
  LOG_SUNUCU_ID: '1581738878061256948',
  LOG_KANAL_ID: '1582882691592888403',
  GENEL_OWNER_ROL_ID: '1582092877180444732',
  YUKSEK_CEZA: 'rol_al'                     // 'rol_al' (geri alınabilir) veya 'ban'
};

// Yeni sunucu eklemek için aşağıdaki bloğu kopyalayıp yapıştır.
const SUNUCULAR = {
  '1529545898294509589': {
    ad: 'Piyade RP',
    muafRoller: [
      '1545525713032184039', '1529546007635824680', '1542271077206458489', '1544590583106895913',
      '1542262938478575636', '1544152662784876627', '1547579436361060465', '1539167256246747186'
    ],
    muafKullanicilar: [],
    guvenliBotlar: ['1544144846875267253', '1557037486478467136', '1557030714518540301'],
    karantinaRolu: ''
  }
};

module.exports = { GENEL, SUNUCULAR };
