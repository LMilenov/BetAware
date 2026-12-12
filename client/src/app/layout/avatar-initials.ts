const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function avatarInitials(name: string): string {
  const initials = name.trim().split(/\s+/u).flatMap(word => {
    for (const { segment } of graphemes.segment(word)) {
      if (!/\p{L}/u.test(segment)) continue;
      const [first] = graphemes.segment(segment.toUpperCase());
      return [first.segment];
    }
    return [];
  });
  return initials.length > 1 ? initials[0] + initials[initials.length - 1] : initials[0] ?? '';
}
