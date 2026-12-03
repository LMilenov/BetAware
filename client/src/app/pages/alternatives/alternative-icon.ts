const outlines = {
  dumbbell: 'M6 9v6a1 1 0 0 0 1 1h1v-8H7a1 1 0 0 0-1 1ZM3 10v4h3m12-5v6a1 1 0 0 1-1 1h-1v-8h1a1 1 0 0 1 1 1Zm3 1v4h-3M8 12h8',
  'book-open': 'M12 6v14m0-14c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z',
  utensils: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 1-5 4-5 8v3h5',
  headphones: 'M3 14v-2a9 9 0 0 1 18 0v2M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm18 0h-3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2Z',
  plane: 'm21 3-4 1-4 5-9-2-2 2 8 4-3 4H4l-1 2 4 1 1 3 2-1v-3l4-3 4 7 2-2-2-9 4-5-1-4Z',
  laptop: 'M5 17V6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v11M5 17l-2 3h18l-2-3H5Z',
  waves: 'M2 7c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 13c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 19c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2',
  shoe: 'M3 16v-4l4 1 4-5 4 5 5 2a2 2 0 0 1 1 2v3H3v-4Zm0 1h18m-10-6 2 2m0 0 2-1',
  bicycle: 'M9 17a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm14 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 17l4-8 4 8H5m8 0 4-9m-2-3h3l1 12M7 9h4',
  monitor: 'M3 4h18v13H3zM8 21h8m-4-4v4m-2-13 5 2.5-5 2.5z',
  award: 'M17 8A5 5 0 1 1 7 8a5 5 0 0 1 10 0Zm-8 4-2 9 5-3 5 3-2-9m-5-4 1 1 3-3',
  languages: 'M3 6h11M8 3v3m4 0c-1 5-4 8-8 10m2-7c1 3 3 5 6 6m1 6 4-9 4 9m-7-3h6',
  coffee: 'M3 9h14v5a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9Zm14 1h2a2 2 0 0 1 0 4h-2M2 21h19M7 3v3m4-3v3',
  basket: 'm3 11 2 9h14l2-9H3Zm-1 0h20M6 11l3-7m9 7-3-7M9 14v3m6-3v3',
  earbuds: 'M9 10a3 3 0 1 0-3 3v6a1.5 1.5 0 0 0 3 0v-9Zm6 0a3 3 0 1 1 3 3v6a1.5 1.5 0 0 1-3 0v-9ZM5 10h1m12 0h1',
  watch: 'M7 8a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8Zm2-2 1-4h4l1 4m-6 12 1 4h4l1-4m-3-9v3l2 1',
  ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Zm11 2v1m0 2v2m0 2v1',
  music: 'M9 18V5l12-2v13M9 18c0 1-1.3 2-3 2s-3-1-3-2 1.3-2 3-2 3 1 3 2Zm12-2c0 1-1.3 2-3 2s-3-1-3-2 1.3-2 3-2 3 1 3 2ZM9 9l12-2',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2 21h14M4 10h10m0 3h2a2 2 0 0 1 2 2v3a2 2 0 0 0 4 0v-7l-4-4m2 2v3h2',
  wrench: 'M15 5a5 5 0 0 0-6 6L3 17a2.1 2.1 0 0 0 3 3l6-6a5 5 0 0 0 6-6l-3 3-3-3 3-3Z',
  car: 'M3 13l2-6h14l2 6m-18 0h18v6H3v-6Zm3 6v2m12-2v2M6 16h2m8 0h2',
  tag: 'M3 4h8l10 10-7 7L3 10V4Zm4 4h.01'
} as const;

type IconName = keyof typeof outlines;

const itemIcons = new Map<string, IconName>([
  ['gym membership', 'dumbbell'],
  ['books and learning', 'book-open'],
  ['dinner with friends', 'utensils'],
  ['quality headphones', 'headphones'],
  ['weekend getaway', 'plane'],
  ['technology fund', 'laptop'],
  ['swimming session', 'waves'],
  ['running shoes', 'shoe'],
  ['bicycle', 'bicycle'],
  ['online course', 'monitor'],
  ['professional certification', 'award'],
  ['language course', 'languages'],
  ['coffee with a friend', 'coffee'],
  ['groceries for a week', 'basket'],
  ['family dinner', 'utensils'],
  ['wireless earbuds', 'earbuds'],
  ['smartwatch', 'watch'],
  ['laptop', 'laptop'],
  ['cinema ticket', 'ticket'],
  ['concert ticket', 'music'],
  ['summer vacation', 'sun'],
  ['full tank of fuel', 'fuel'],
  ['car maintenance', 'wrench'],
  ['car purchase fund', 'car']
]);

const categoryIcons = new Map<string, IconName>([
  ['fitness', 'dumbbell'],
  ['education', 'book-open'],
  ['dining', 'utensils'],
  ['travel', 'plane'],
  ['technology', 'laptop'],
  ['everyday life', 'basket'],
  ['entertainment', 'ticket'],
  ['transport', 'car']
]);

const savingsGoals = new Set(['technology fund', 'car purchase fund']);

export function normalizeAlternativeLabel(label: string): string {
  return label.trim().toLowerCase();
}

export function isAlternativeSavingsGoal(name: string): boolean {
  return savingsGoals.has(normalizeAlternativeLabel(name));
}

export function resolveAlternativeIcon(name: string, category: string) {
  const icon = itemIcons.get(normalizeAlternativeLabel(name))
    ?? categoryIcons.get(normalizeAlternativeLabel(category))
    ?? 'tag';

  return { name: icon, outline: outlines[icon] };
}
