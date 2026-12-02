// Multiplication, permutation and inverse tables for the Verhoeff algorithm
// (the checksum used by Aadhaar numbers).
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function verhoeffValid(num: string): boolean {
  if (!/^\d+$/.test(num)) return false;
  let c = 0;
  const digits = num.split('').reverse().map(Number);
  digits.forEach((d, i) => {
    c = D[c]![P[i % 8]![d]!]!;
  });
  return c === 0;
}

export function verhoeffCheckDigit(num: string): number {
  let c = 0;
  const digits = num.split('').reverse().map(Number);
  digits.forEach((d, i) => {
    c = D[c]![P[(i + 1) % 8]![d]!]!;
  });
  return INV[c]!;
}

export function stripSeparators(s: string): string {
  return s.replace(/[\s-]/g, '');
}

/** Aadhaar: 12 digits, first digit 2-9, valid Verhoeff checksum. */
export function aadhaarValid(raw: string): boolean {
  const s = stripSeparators(raw);
  return /^[2-9]\d{11}$/.test(s) && verhoeffValid(s);
}

/** Build a checksum-valid synthetic Aadhaar from 11 digits (first digit 2-9). */
export function makeSyntheticAadhaar(first11: string): string {
  if (!/^[2-9]\d{10}$/.test(first11)) throw new Error('first11 must be 11 digits starting with 2-9');
  return first11 + verhoeffCheckDigit(first11);
}

/** PAN: AAAAA9999A, 4th letter is the holder-type code. */
export function panValid(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  return /^[A-Z]{5}\d{4}[A-Z]$/.test(s) && 'ABCFGHLJPT'.includes(s[3]!);
}

export function luhnValid(raw: string): boolean {
  const s = stripSeparators(raw);
  if (!/^\d{13,19}$/.test(s)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = s.length - 1; i >= 0; i--) {
    let d = s.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function normalizePhone(raw: string): string {
  let s = stripSeparators(raw).replace(/^\+/, '');
  if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  else if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return s;
}

export function phoneValid(raw: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizePhone(raw));
}

export function emailValid(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
}

export function pincodeValid(raw: string): boolean {
  return /^[1-9]\d{5}$/.test(raw.trim());
}

/** Age in whole years on `today`, or NaN for an invalid / future date. */
export function ageOn(dobIso: string, today: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso.trim());
  if (!m) return NaN;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return NaN;
  const ty = today.getUTCFullYear();
  let age = ty - y;
  const beforeBirthday =
    today.getUTCMonth() < mo - 1 || (today.getUTCMonth() === mo - 1 && today.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age < 0 ? NaN : age;
}
