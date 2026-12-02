import { describe, expect, it } from 'vitest';
import {
  aadhaarValid,
  ageOn,
  luhnValid,
  makeSyntheticAadhaar,
  normalizePhone,
  panValid,
  phoneValid,
  verhoeffCheckDigit,
  verhoeffValid,
} from './validators';

describe('verhoeff / aadhaar', () => {
  it('matches the classic Verhoeff test vector 236 -> 2363', () => {
    expect(verhoeffCheckDigit('236')).toBe(3);
    expect(verhoeffValid('2363')).toBe(true);
    expect(verhoeffValid('2364')).toBe(false);
  });
  it('generates checksum-valid synthetic Aadhaar numbers', () => {
    const a = makeSyntheticAadhaar('23456789012');
    expect(a).toHaveLength(12);
    expect(aadhaarValid(a)).toBe(true);
    expect(aadhaarValid(a.slice(0, 11) + ((Number(a[11]) + 1) % 10))).toBe(false);
  });
  it('rejects wrong length and leading 0/1', () => {
    expect(aadhaarValid('12345678901')).toBe(false);
    expect(aadhaarValid('123456789012')).toBe(false);
  });
  it('accepts spaces and hyphens', () => {
    const a = makeSyntheticAadhaar('34567890123');
    expect(aadhaarValid(`${a.slice(0, 4)} ${a.slice(4, 8)}-${a.slice(8)}`)).toBe(true);
  });
});

describe('pan / luhn / phone', () => {
  it('validates PAN format and holder code', () => {
    expect(panValid('ABCPD1234E')).toBe(true);
    expect(panValid('abcpd1234e')).toBe(true);
    expect(panValid('ABCXD1234E')).toBe(false); // X is not a holder type
    expect(panValid('ABCP1234DE')).toBe(false);
  });
  it('validates Luhn numbers', () => {
    expect(luhnValid('4111 1111 1111 1111')).toBe(true);
    expect(luhnValid('4111 1111 1111 1112')).toBe(false);
  });
  it('normalizes and validates Indian mobiles', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(phoneValid('+91 98765 43210')).toBe(true);
    expect(phoneValid('1234567890')).toBe(false);
  });
});

describe('ageOn', () => {
  const today = new Date(Date.UTC(2026, 11, 1));
  it('computes whole years and handles birthdays', () => {
    expect(ageOn('1990-12-01', today)).toBe(36);
    expect(ageOn('1990-12-02', today)).toBe(35);
  });
  it('rejects invalid and future dates', () => {
    expect(ageOn('2026-02-30', today)).toBeNaN();
    expect(ageOn('2030-01-01', today)).toBeNaN();
    expect(ageOn('garbage', today)).toBeNaN();
  });
});
