// Varsayılan lig ayarları. Torbalar sitedeki "Torbalar" ekranından da değiştirilebilir.

export const DEFAULT_TITLE = 'ERÜ TIP League';

export const DEFAULT_TEAMS = [
  'ARTERSENAL FK',
  'AXON VILLA',
  'BINGO',
  'CPR',
  'EMEKLILER FK',
  'GLASGOW FC',
  'GUNNERS',
  'JUVENTUS FC',
  'KAYCELONA',
  'MED GIRONA',
  'MORPA',
  'NAKAZAT',
  'OLYMPIQUE VERTEBRA',
  'PULSENAL FK',
  'REAL MEDRID',
  'TRUVA FC',
];

export const POT_COLORS = ['#f7c948', '#b794ff', '#3fd3e3', '#ff7088'];

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function defaultConfig() {
  return {
    title: DEFAULT_TITLE,
    pots: chunk(DEFAULT_TEAMS, 4),
    own: 1, // kendi torbasından rakip sayısı
    cross: 1, // diğer her torbadan rakip sayısı
    homeAway: false, // ev sahibi / deplasman ata
  };
}
