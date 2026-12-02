import { describe, expect, it } from 'vitest';
import { escapeText, foldLine, vtimezone } from './ics';

describe('ics writer', () => {
  it('escapes TEXT values', () => {
    expect(escapeText(String.raw`a,b;c\d` + '\nriga')).toBe(String.raw`a\,b\;c\\d\nriga`);
  });

  it('folds at 75 octets without splitting UTF-8 characters', () => {
    const line = `SUMMARY:${'è'.repeat(80)}`;
    const folded = foldLine(line);
    const lines = folded.split('\r\n');
    expect(lines.length).toBeGreaterThan(1);
    for (const piece of lines) expect(Buffer.byteLength(piece)).toBeLessThanOrEqual(75);
    expect(lines.slice(1).every((piece) => piece.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    expect(foldLine('SHORT:ok')).toBe('SHORT:ok');
  });

  it('describes Europe/Rome with yearly DST rules and a fixed zone without them', () => {
    expect(vtimezone('Europe/Rome', 2026)).toEqual([
      'BEGIN:VTIMEZONE',
      'TZID:Europe/Rome',
      'BEGIN:DAYLIGHT',
      'DTSTART:19700101T020000',
      'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
      'TZOFFSETFROM:+0100',
      'TZOFFSETTO:+0200',
      'END:DAYLIGHT',
      'BEGIN:STANDARD',
      'DTSTART:19700101T030000',
      'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
      'TZOFFSETFROM:+0200',
      'TZOFFSETTO:+0100',
      'END:STANDARD',
      'END:VTIMEZONE',
    ]);
    expect(vtimezone('Asia/Tokyo', 2026)).toContain('TZOFFSETTO:+0900');
  });
});
