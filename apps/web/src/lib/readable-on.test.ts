import { describe, expect, it } from 'vitest';
import { readableOn } from './readable-on';

describe('readableOn', () => {
  it.each([
    ['#fde047', '#000000'],
    ['#1e3a8a', '#ffffff'],
    ['not a colour', 'var(--primary-foreground)'],
    ['#zzzzzz', '#ffffff'],
    // Theme colours change with the theme: so does their text.
    ['var(--destructive)', 'var(--primary-foreground)'],
  ])('%s → %s', (background, expected) => {
    expect(readableOn(background)).toBe(expected);
  });
});
