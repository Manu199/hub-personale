import { describe, expect, it } from 'vitest';
import {
  blankOutCode,
  extractHashtags,
  extractWikiLinks,
  normalizeTag,
  normalizeTitle,
  plainExcerpt,
} from './markdown';

describe('normalizeTag', () => {
  it.each([
    ['#Reti', 'reti'],
    ['scuola/Reti', 'scuola/reti'],
    ['  homelab/proxmox ', 'homelab/proxmox'],
    ['perché', 'perché'],
    ['c_plus-plus', 'c_plus-plus'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeTag(input)).toBe(expected);
  });

  it.each(['', '#', '2026', '12/3', 'a b', 'a//b', '/a', 'a/', 'x'.repeat(65), 'ciao!'])(
    'rejects %j',
    (input) => {
      expect(normalizeTag(input)).toBeNull();
    },
  );
});

describe('extractHashtags', () => {
  it('finds plain and hierarchical tags, lower-cased and de-duplicated', () => {
    const body =
      'Oggi #Scuola/Reti: subnetting. Poi #homelab e ancora #scuola/reti.\n#idea alla fine';
    expect(extractHashtags(body)).toEqual(['scuola/reti', 'homelab', 'idea']);
  });

  it('ignores headings, URLs fragments, numbers and HTML entities', () => {
    const body = [
      '# Titolo',
      '## Sezione',
      'Vedi https://example.org/pagina#ancora e la issue #42',
      'Simbolo &#169; e prezzo 5#',
      'parola#attaccata',
    ].join('\n');
    expect(extractHashtags(body)).toEqual([]);
  });

  it('ignores tags inside code blocks and inline code', () => {
    const body = [
      'Testo #vero',
      '```bash',
      'echo "#falso"',
      '```',
      'e `#anchefalso` in linea',
      '~~~',
      '#nascosto',
      '~~~',
    ].join('\n');
    expect(extractHashtags(body)).toEqual(['vero']);
  });

  it('handles an unterminated code fence as code until the end', () => {
    expect(extractHashtags('#prima\n```\n#dentro')).toEqual(['prima']);
  });
});

describe('extractWikiLinks', () => {
  it('extracts targets with aliases and sections, de-duplicated by normalized title', () => {
    const body = 'Vedi [[Subnetting IPv4]] e [[subnetting  ipv4|qui]] e [[VLAN#Trunk]] e [[ ]]';
    expect(extractWikiLinks(body)).toEqual(['Subnetting IPv4', 'VLAN']);
  });

  it('ignores links inside code', () => {
    expect(extractWikiLinks('`[[Finto]]` e [[Vero]]')).toEqual(['Vero']);
  });
});

describe('normalizeTitle', () => {
  it('is case-insensitive and collapses spaces', () => {
    expect(normalizeTitle('  Subnetting   IPv4 ')).toBe('subnetting ipv4');
  });
});

describe('blankOutCode', () => {
  it('keeps the length so offsets stay valid', () => {
    const text = 'a `b` c\n```\nd\n```\ne';
    expect(blankOutCode(text)).toHaveLength(text.length);
    expect(blankOutCode(text)).not.toContain('b');
  });
});

describe('plainExcerpt', () => {
  it('strips Markdown syntax', () => {
    const body =
      '## Cosa ho imparato\n- Il **subnetting** con [[VLAN|le VLAN]] e [doc](https://x.y)\n> citazione';
    expect(plainExcerpt(body)).toBe('Cosa ho imparato Il subnetting con le VLAN e doc citazione');
  });

  it('cuts long text on a word boundary with an ellipsis', () => {
    const excerpt = plainExcerpt('parola '.repeat(100), 50);
    expect(excerpt.length).toBeLessThanOrEqual(51);
    expect(excerpt.endsWith('parola…')).toBe(true);
  });
});
