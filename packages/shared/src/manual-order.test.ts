import { describe, expect, it } from 'vitest';
import { manualOrder } from './manual-order';

const item = (id: string, position: number | null = null) => ({ id, position });
const ids = (list: { id: string }[]) => list.map((entry) => entry.id).join('');

describe('manualOrder', () => {
  it('keeps the automatic order until something is dragged', () => {
    expect(ids(manualOrder([item('a'), item('b'), item('c')]))).toBe('abc');
  });
  it('follows the positions chosen by hand', () => {
    expect(ids(manualOrder([item('a', 2), item('b', 0), item('c', 1)]))).toBe('bca');
  });
  it('puts new rows before the first dragged row they normally precede', () => {
    expect(ids(manualOrder([item('x'), item('a', 1), item('y'), item('b', 0)]))).toBe('xyba');
    expect(ids(manualOrder([item('a', 1), item('b', 0), item('z')]))).toBe('baz');
  });
  it('falls back to the automatic order between equal positions', () => {
    expect(ids(manualOrder([item('a', 0), item('b', 0)]))).toBe('ab');
  });
});
