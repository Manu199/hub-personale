import { describe, expect, it } from 'vitest';
import { parseEntryFile, safeFileName, serializeEntryFile } from './markdown-file';

describe('entry files', () => {
  it.each([
    ['plain', 'Testo semplice'],
    ['empty', ''],
    ['leading newlines', '\n\nDopo due righe vuote'],
    ['CRLF', 'riga 1\r\nriga 2\r\n'],
    ['looks like frontmatter', '---\nnon è frontmatter\n---\n'],
    ['unicode', 'Perché è così? 🙂 — «citazione»'],
  ])('round-trips a %s body exactly', (_name, body) => {
    const text = serializeEntryFile(
      { id: 'x', title: 'T', date: '2026-12-01T21:05:00+01:00' },
      body,
    );
    expect(parseEntryFile(text).body).toBe(body);
  });

  it('round-trips the frontmatter, omitting false flags', () => {
    const text = serializeEntryFile(
      {
        id: '0193a4c2-0000-7000-8000-000000000000',
        title: 'Titolo: con due punti # e "virgolette"',
        date: '2026-12-01T21:05:00+01:00',
        category: 'Cose imparate',
        tags: ['scuola/reti', 'homelab'],
        important: true,
        pinned: false,
      },
      'corpo',
    );
    expect(text).not.toContain('pinned');
    const { frontmatter } = parseEntryFile(text);
    expect(frontmatter).toMatchObject({
      id: '0193a4c2-0000-7000-8000-000000000000',
      title: 'Titolo: con due punti # e "virgolette"',
      date: '2026-12-01T21:05:00+01:00',
      category: 'Cose imparate',
      tags: ['scuola/reti', 'homelab'],
      important: true,
      hasTitle: true,
    });
  });

  it('reads plain Obsidian notes and their tag styles', () => {
    expect(parseEntryFile('# Nota\nsenza frontmatter')).toEqual({
      frontmatter: null,
      body: '# Nota\nsenza frontmatter',
    });
    const { frontmatter } = parseEntryFile('---\ntags: reti, homelab\naliases: [x]\n---\ncorpo');
    expect(frontmatter?.tags).toEqual(['reti', 'homelab']);
    expect(frontmatter?.hasTitle).toBe(false);
  });

  it('strips a UTF-8 BOM', () => {
    expect(parseEntryFile('﻿---\nid: a\n---\n\nx').body).toBe('x');
  });

  it('reports broken frontmatter in Italian', () => {
    expect(() => parseEntryFile('---\nid: [rotto\n---\n')).toThrow('Frontmatter YAML non valido.');
    expect(() => parseEntryFile('---\nid: a\nsenza chiusura')).toThrow(/non chiuso/);
  });
});

describe('safeFileName', () => {
  it.each([
    ['Subnetting IPv4', 'Subnetting IPv4'],
    ['a/b\\c:d*e?f"g<h>i|j', 'a b c d e f g h i j'],
    ['finisce con punto.', 'finisce con punto'],
    ['   ', 'Senza titolo'],
  ])('%j → %j', (input, expected) => {
    expect(safeFileName(input)).toBe(expected);
  });
});
