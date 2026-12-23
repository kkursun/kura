// Varsayılan lig ayarları. Torbalar sitedeki "Torbalar" ekranından da değiştirilebilir.

export const DEFAULT_TITLE = 'ERÜ TIP League';

// Puan durumu sırasıyla: ilk 8 bir grup, son 8 bir grup.
export const DEFAULT_TEAMS = [
  'MORPA',
  'GLASGOW FC',
  'KAYCELONA',
  'EMEKLILER FK',
  'AXON VILLA',
  'MED GIRONA',
  'CPR',
  'JUVENTUS FC',
  'REAL MEDRID',
  'ARTERSENAL FK',
  'GUNNERS',
  'BINGO',
  'TRUVA FC',
  'PULSENAL FK',
  'OLYMPIQUE VERTEBRA',
  'NAKAZAT',
];

export const GROUP_SIZE = 8;

export const POT_COLORS = ['#f7c948', '#b794ff', '#3fd3e3', '#ff7088'];

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function defaultConfig() {
  return {
    title: DEFAULT_TITLE,
    pots: chunk(DEFAULT_TEAMS, GROUP_SIZE),
    own: 4, // kendi grubundan rakip sayısı
    cross: 0, // diğer gruptan rakip sayısı (0 = gruplar tamamen ayrı)
    homeAway: false, // ev sahibi / deplasman ata
  };
}
