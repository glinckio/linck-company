import { describe, expect, it } from 'vitest';
import {
  change,
  localToday,
  money,
  monthLabel,
  parseAmount,
  parseBalance,
  shiftMonth,
} from './finance.ts';

describe('finance helpers (ADR-0018)', () => {
  it('reads amounts the way people type them in Brazil', () => {
    expect(parseBalance('686,47')).toBe(686.47);
    expect(parseBalance('-1.050,00')).toBe(-1050);
    expect(parseBalance('R$ 0,00')).toBe(0);
    expect(parseBalance('-')).toBeNull();
    expect(parseAmount('45,90')).toBe(45.9);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('R$ 1.200')).toBe(1200);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('1,234')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('walks months and names them', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-03', -14)).toBe('2025-01');
    expect(monthLabel('2026-03')).toBe('março de 2026');
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('formats reais and the change against last month', () => {
    expect(money(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
    expect(change(110, 100)).toBe('+10%');
    expect(change(50, 100)).toBe('-50%');
    expect(change(10, 0)).toBeNull();
  });
});
