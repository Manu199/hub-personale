import { describe, expect, it } from 'vitest';
import { fromRomeInputValue, romeToday, toRomeInputValue } from '@/lib/rome-time';
import { linkifyDiaryMarkdown } from './markdown-links';

describe('Rome datetime-local values', () => {
  it('shows instants in Italian time', () => {
    expect(toRomeInputValue('2026-12-01T20:05:00.000Z')).toBe('2026-12-01T21:05');
    expect(toRomeInputValue('2026-07-15T06:30:00.000Z')).toBe('2026-07-15T08:30');
  });

  it('reads values back as Italian time, across DST', () => {
    expect(fromRomeInputValue('2026-12-01T21:05')).toBe('2026-12-01T20:05:00.000Z');
    expect(fromRomeInputValue('2026-07-15T08:30')).toBe('2026-07-15T06:30:00.000Z');
    expect(fromRomeInputValue('2026-03-29T04:00')).toBe('2026-03-29T02:00:00.000Z');
    expect(fromRomeInputValue('2026-12-01')).toBeNull();
  });

  it('knows the Italian date of today', () => {
    expect(romeToday(new Date('2026-12-01T23:30:00.000Z'))).toBe('2026-12-02');
  });
});

describe('linkifyDiaryMarkdown', () => {
  it('turns links and tags into pseudo-links', () => {
    expect(linkifyDiaryMarkdown('Vedi [[Subnetting IPv4|il subnetting]] e #scuola/Reti.')).toBe(
      'Vedi [il subnetting](qg-link:Subnetting%20IPv4) e [#scuola/Reti](qg-tag:scuola%2Freti).',
    );
    expect(linkifyDiaryMarkdown('[[VLAN#Trunk]]')).toBe('[VLAN#Trunk](qg-link:VLAN)');
  });

  it('leaves code, headings and numbers alone', () => {
    const text = '# Titolo\n`#codice [[no]]`\n```\n#blocco\n```\nissue #42';
    expect(linkifyDiaryMarkdown(text)).toBe(text);
  });

  it('escapes brackets in labels', () => {
    expect(linkifyDiaryMarkdown('[[a|x [y] z]]')).toBe('[[a|x [y] z]]'); // not a valid link
    expect(linkifyDiaryMarkdown('[[Nota (bozza)]]')).toBe('[Nota (bozza)](qg-link:Nota%20(bozza))');
  });
});
