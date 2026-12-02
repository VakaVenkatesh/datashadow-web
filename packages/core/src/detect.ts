import type { RawProfile } from './types';
import { aadhaarValid, luhnValid, panValid, phoneValid, pincodeValid, stripSeparators } from './validators';

export type PIIType =
  | 'EMAIL'
  | 'PAN'
  | 'AADHAAR'
  | 'CARD'
  | 'PHONE'
  | 'DOB'
  | 'NAME'
  | 'PINCODE';

export interface PIISpan {
  type: PIIType;
  start: number;
  end: number;
  text: string;
  /** true when a checksum / format validator confirmed the match */
  validated: boolean;
}

/**
 * Pluggable detector interface. The default implementation below is
 * regex + checksum validators (fast, deterministic, fully offline). A local
 * ML NER model (e.g. transformers.js) can be added as another Detector and
 * merged with mergeSpans().
 */
export interface Detector {
  name: string;
  detect(text: string): PIISpan[];
}

interface Rule {
  type: PIIType;
  re: RegExp;
  group?: number;
  validate?: (m: string) => boolean;
  /** if validate is given, unvalidated matches are dropped */
  strict: boolean;
}

// Order matters: earlier rules win overlaps.
const RULES: Rule[] = [
  { type: 'EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, strict: false },
  { type: 'PAN', re: /(?<![A-Za-z0-9])[A-Z]{5}\d{4}[A-Z](?![A-Za-z0-9])/g, validate: panValid, strict: true },
  { type: 'CARD', re: /(?<![\d])(?:\d[ -]?){12,18}\d(?!\d)/g, validate: luhnValid, strict: true },
  {
    type: 'AADHAAR',
    re: /(?<![\d+])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g,
    validate: aadhaarValid,
    strict: true,
  },
  {
    type: 'PHONE',
    re: /(?<![\d])(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g,
    validate: phoneValid,
    strict: true,
  },
  {
    type: 'DOB',
    re: /\b(?:\d{1,2}[/-]\d{1,2}[/-](?:19|20)\d{2}|(?:19|20)\d{2}-\d{2}-\d{2})\b/g,
    strict: false,
  },
  {
    // "my name is Asha Rao", "Mr. Kumar", "Dr Sen"
    type: 'NAME',
    re: /(?:\b[Mm]y name is|\b[Nn]ame:|\b(?:Mr|Mrs|Ms|Dr|Shri|Smt)\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/g,
    group: 1,
    strict: false,
  },
];

function overlaps(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

export const regexDetector: Detector = {
  name: 'regex+checksum',
  detect(text: string): PIISpan[] {
    const taken: [number, number][] = [];
    const out: PIISpan[] = [];
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(text)) !== null) {
        const g = rule.group ?? 0;
        const matched = m[g];
        if (matched === undefined) continue;
        const start = m.index + (g === 0 ? 0 : m[0].indexOf(matched));
        const end = start + matched.length;
        if (matched.length === 0) {
          rule.re.lastIndex++;
          continue;
        }
        const validated = rule.validate ? rule.validate(matched) : false;
        if (rule.strict && !validated) continue;
        if (taken.some((t) => overlaps(t, [start, end]))) continue;
        taken.push([start, end]);
        out.push({ type: rule.type, start, end, text: matched, validated });
      }
    }
    return out.sort((a, b) => a.start - b.start);
  },
};

export function mergeSpans(...lists: PIISpan[][]): PIISpan[] {
  const all = lists.flat().sort((a, b) => a.start - b.start || b.end - a.end);
  const out: PIISpan[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && overlaps([last.start, last.end], [s.start, s.end])) continue;
    out.push(s);
  }
  return out;
}

export function scanForPII(text: string, detectors: Detector[] = [regexDetector]): PIISpan[] {
  return mergeSpans(...detectors.map((d) => d.detect(text)));
}

export function redact(text: string, spans: PIISpan[] = scanForPII(text)): string {
  let out = '';
  let cursor = 0;
  for (const s of spans) {
    out += text.slice(cursor, s.start) + `[${s.type}]`;
    cursor = s.end;
  }
  return out + text.slice(cursor);
}

export function summarizeSpans(spans: PIISpan[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of spans) out[s.type] = (out[s.type] ?? 0) + 1;
  return out;
}

/** True if the digits of two strings are the same ignoring separators. Used by the firewall. */
export function sameDigits(a: string, b: string): boolean {
  return stripSeparators(a) === stripSeparators(b);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Context-aware local detector that catches the applicant's own name, PIN code,
 * or identifiers when pasted into free text without prefixes (e.g. "Call Meera").
 */
export function profileContextDetector(
  raw: Partial<Pick<RawProfile, 'fullName' | 'pincode' | 'email' | 'phone' | 'aadhaar' | 'pan' | 'dob'>>,
): Detector {
  return {
    name: 'profile-context',
    detect(text: string): PIISpan[] {
      if (!text) return [];
      const out: PIISpan[] = [];
      const pushMatches = (re: RegExp, type: PIIType) => {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
          if (!m[0]) break;
          out.push({ type, start: m.index, end: m.index + m[0].length, text: m[0], validated: true });
        }
      };

      const fullName = raw.fullName?.trim() ?? '';
      if (fullName.length >= 3) {
        pushMatches(new RegExp(`\\b${escapeRegExp(fullName)}\\b`, 'gi'), 'NAME');
        for (const token of fullName.split(/\s+/)) {
          if (token.length >= 3) {
            pushMatches(new RegExp(`\\b${escapeRegExp(token)}\\b`, 'gi'), 'NAME');
          }
        }
      }

      const pin = raw.pincode?.trim() ?? '';
      if (pincodeValid(pin)) {
        pushMatches(new RegExp(`(?<!\\d)${escapeRegExp(pin)}(?!\\d)`, 'g'), 'PINCODE');
      }

      const literals: [string | undefined, PIIType, number][] = [
        [raw.email?.trim(), 'EMAIL', 5],
        [raw.pan?.trim(), 'PAN', 10],
        [raw.dob?.trim(), 'DOB', 8],
      ];
      for (const [val, type, minLen] of literals) {
        if (val && val.length >= minLen) {
          pushMatches(new RegExp(escapeRegExp(val), 'gi'), type);
        }
      }

      const phoneDigits = stripSeparators(raw.phone ?? '').replace(/^\+?91/, '');
      if (/^[6-9]\d{9}$/.test(phoneDigits)) {
        const flexible = phoneDigits.split('').join('[\\s-]*');
        pushMatches(new RegExp(`(?<!\\d)(?:\\+?91[\\s-]*)?${flexible}(?!\\d)`, 'g'), 'PHONE');
      }

      const aadhaarDigits = stripSeparators(raw.aadhaar ?? '');
      if (/^[2-9]\d{11}$/.test(aadhaarDigits)) {
        const flexible = aadhaarDigits.split('').join('[\\s-]*');
        pushMatches(new RegExp(`(?<!\\d)${flexible}(?!\\d)`, 'g'), 'AADHAAR');
      }

      return mergeSpans(out);
    },
  };
}
