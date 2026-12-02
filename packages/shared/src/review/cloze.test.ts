import { describe, expect, it } from 'vitest';
import { cardContentSchema } from '../schemas/review';
import { clozeOrdinals, clozePlainText, renderCloze } from './cloze';

const TEXT = 'Il livello {{c1::3}} del modello OSI è {{c2::rete::un nome}}; IP è al {{c1::3}}.';

describe('cloze', () => {
  it('finds one card per number', () => {
    expect(clozeOrdinals(TEXT)).toEqual([1, 2]);
    expect(clozeOrdinals('{{c3::a}} e {{c10::b}} e {{c2::   }}')).toEqual([3, 10]);
    expect(clozeOrdinals('nessuna lacuna {{c1:x}}')).toEqual([]);
  });

  it('hides the asked deletion and shows the others', () => {
    expect(renderCloze(TEXT, 1, 'question')).toEqual([
      { kind: 'text', text: 'Il livello ' },
      { kind: 'blank', hint: null },
      { kind: 'text', text: ' del modello OSI è rete; IP è al ' },
      { kind: 'blank', hint: null },
      { kind: 'text', text: '.' },
    ]);
    expect(renderCloze(TEXT, 2, 'question')).toContainEqual({ kind: 'blank', hint: 'un nome' });
    expect(renderCloze(TEXT, 2, 'answer')).toEqual([
      { kind: 'text', text: 'Il livello 3 del modello OSI è ' },
      { kind: 'answer', text: 'rete' },
      { kind: 'text', text: '; IP è al 3.' },
    ]);
  });

  it('flattens to plain text', () => {
    expect(clozePlainText(TEXT)).toBe('Il livello 3 del modello OSI è rete; IP è al 3.');
  });

  it('requires at least one deletion in a cloze card', () => {
    expect(cardContentSchema.safeParse({ kind: 'cloze', text: 'niente', extra: '' }).success).toBe(
      false,
    );
    expect(
      cardContentSchema.safeParse({ kind: 'cloze', text: 'La {{c1::CPU}}', extra: '' }).success,
    ).toBe(true);
    expect(cardContentSchema.safeParse({ kind: 'basic', front: 'Q', back: '' }).success).toBe(
      false,
    );
  });
});
