import { avatarInitials } from './avatar-initials';

describe('avatar initials', () => {
  it.each([
    ['  Иван   Петров  ', 'ИП'],
    ['Madonna', 'M'],
    ['Ada Byron Lovelace', 'AL'],
    [' e\u0301mile Zola ', 'E\u0301Z'],
    ['ßeta Groß', 'SG'],
    ['   ', ''],
    ['💚 123', ''],
  ])('derives at most two letter graphemes from %s', (name, expected) => {
    expect(avatarInitials(name)).toBe(expected);
  });
});
