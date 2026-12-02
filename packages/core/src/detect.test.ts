import { describe, expect, it } from 'vitest';
import { profileContextDetector, redact, scanForPII, summarizeSpans } from './detect';
import { makeSyntheticAadhaar } from './validators';

const aadhaar = makeSyntheticAadhaar('23456789012');
const spaced = `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}`;

describe('PII detection', () => {
  it('finds emails, PAN, phone, Aadhaar and names in free text', () => {
    const text = `My name is Asha Rao. Mail asha@example.test, PAN ABCPD1234E, phone 98765 43210, aadhaar ${spaced}.`;
    const kinds = summarizeSpans(scanForPII(text));
    expect(kinds).toMatchObject({ NAME: 1, EMAIL: 1, PAN: 1, PHONE: 1, AADHAAR: 1 });
  });

  it('ignores 12-digit numbers that fail the Verhoeff checksum', () => {
    const bad = aadhaar.slice(0, 11) + ((Number(aadhaar[11]) + 1) % 10);
    expect(scanForPII(`ref ${bad}`).filter((s) => s.type === 'AADHAAR')).toHaveLength(0);
  });

  it('detects Luhn-valid card numbers but not random digit runs', () => {
    expect(scanForPII('card 4111 1111 1111 1111').map((s) => s.type)).toEqual(['CARD']);
    expect(scanForPII('order 4111 1111 1111 1112')).toHaveLength(0);
  });

  it('does not flag ordinary numbers or band labels', () => {
    expect(scanForPII('{"incomeBand":"50to100k","regionCode":"52"}')).toHaveLength(0);
    expect(scanForPII('I need 500000 over 60 months')).toHaveLength(0);
  });

  it('redacts spans', () => {
    const out = redact('Mail asha@example.test now');
    expect(out).toBe('Mail [EMAIL] now');
  });

  it('does not treat the +91 country code prefix as an Aadhaar', () => {
    const types = scanForPII('call +91 98765 43210').map((s) => s.type);
    expect(types).toEqual(['PHONE']);
  });

  it('catches unprefixed applicant name and PIN code with profileContextDetector', () => {
    const detector = profileContextDetector({ fullName: 'Meera Nair', pincode: '522002' });
    const spans = scanForPII('Call Meera near 522002 tomorrow', [detector]);
    expect(summarizeSpans(spans)).toMatchObject({ NAME: 1, PINCODE: 1 });
  });
});
