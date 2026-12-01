import { describe, expect, it } from 'vitest';
import { replaceSendQuantityPart, splitSendQuantity } from './sendQuantity';

describe('sending quantities', () => {
  it('edits the number and unit independently', () => {
    expect(splitSendQuantity('20 pcs')).toEqual({ quantity: '20', unit: 'pcs' });
    expect(replaceSendQuantityPart('20 pcs', 'quantity', '10')).toBe('10 pcs');
    expect(replaceSendQuantityPart('10 pcs', 'unit', 'box')).toBe('10 box');
  });
  it('supports decimal quantities and adding a unit to a bare number', () => {
    expect(replaceSendQuantityPart('20', 'quantity', '2.5')).toBe('2.5');
    expect(replaceSendQuantityPart('2.5', 'unit', 'boxes')).toBe('2.5 boxes');
  });
  it.each(['', '0', '-1', 'abc', 'Infinity'])('rejects invalid sending quantity %s', (value) => {
    expect(() => replaceSendQuantityPart('20 pcs', 'quantity', value)).toThrow();
  });
});
