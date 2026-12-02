const outlines = {
  dumbbell: 'M6 9v6a1 1 0 0 0 1 1h1v-8H7a1 1 0 0 0-1 1ZM3 10v4h3m12-5v6a1 1 0 0 1-1 1h-1v-8h1a1 1 0 0 1 1 1Zm3 1v4h-3M8 12h8',
  'book-open': 'M12 6v14m0-14c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z',
  utensils: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 1-5 4-5 8v3h5',
  headphones: 'M3 14v-2a9 9 0 0 1 18 0v2M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm18 0h-3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2Z',
  plane: 'm21 3-4 1-4 5-9-2-2 2 8 4-3 4H4l-1 2 4 1 1 3 2-1v-3l4-3 4 7 2-2-2-9 4-5-1-4Z',
  laptop: 'M5 17V6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v11M5 17l-2 3h18l-2-3H5Z',
  tag: 'M3 4h8l10 10-7 7L3 10V4Zm4 4h.01'
} as const;

type IconName = keyof typeof outlines;

const itemIcons = new Map<string, IconName>([
  ['gym membership', 'dumbbell'],
  ['books and learning', 'book-open'],
  ['dinner with friends', 'utensils'],
  ['quality headphones', 'headphones'],
  ['weekend getaway', 'plane'],
  ['technology fund', 'laptop']
]);

const categoryIcons = new Map<string, IconName>([
  ['fitness', 'dumbbell'],
  ['education', 'book-open'],
  ['dining', 'utensils'],
  ['travel', 'plane'],
  ['technology', 'laptop']
]);

export function resolveAlternativeIcon(name: string, category: string) {
  const icon = itemIcons.get(name.trim().toLowerCase())
    ?? categoryIcons.get(category.trim().toLowerCase())
    ?? 'tag';

  return { name: icon, outline: outlines[icon] };
}
