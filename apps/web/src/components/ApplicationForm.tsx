import type { ReactNode } from 'react';
import { EMPLOYMENT_TYPES, LOAN_PURPOSES, type ProfileErrors, type RawProfile } from '@datashadow/core';

const EMPLOYMENT_LABELS: Record<(typeof EMPLOYMENT_TYPES)[number], string> = {
  salaried: 'Salaried',
  business: 'Business owner',
  self_employed: 'Self-employed',
  other: 'Other',
};
const PURPOSE_LABELS: Record<(typeof LOAN_PURPOSES)[number], string> = {
  home: 'Home',
  vehicle: 'Vehicle',
  education: 'Education',
  business: 'Business',
  personal: 'Personal',
};

interface Props {
  value: RawProfile;
  errors: ProfileErrors;
  busy: boolean;
  onChange: (next: RawProfile) => void;
  onSubmit: () => void;
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && (
        <p className="error" id={`${id}-err`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function ApplicationForm({ value, errors, busy, onChange, onSubmit }: Props) {
  const set = <K extends keyof RawProfile>(k: K, v: RawProfile[K]) => onChange({ ...value, [k]: v });

  const text = (k: 'fullName' | 'email' | 'phone' | 'aadhaar' | 'pan' | 'pincode' | 'address', label: string, extra?: { hint?: string; inputMode?: 'numeric' | 'tel' | 'email'; type?: string }) => (
    <Field id={`f-${k}`} label={label} error={errors[k]} hint={extra?.hint}>
      <input
        id={`f-${k}`}
        type={extra?.type ?? 'text'}
        inputMode={extra?.inputMode}
        autoComplete="off"
        spellCheck={false}
        value={value[k]}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `f-${k}-err` : undefined}
        onChange={(e) => set(k, e.target.value)}
      />
    </Field>
  );

  const num = (k: 'yearsEmployed' | 'monthlyIncome' | 'monthlyObligations' | 'loanAmount' | 'tenureMonths', label: string, extra?: { hint?: string; step?: number }) => (
    <Field id={`f-${k}`} label={label} error={errors[k]} hint={extra?.hint}>
      <input
        id={`f-${k}`}
        type="number"
        min={0}
        step={extra?.step ?? 1}
        inputMode="decimal"
        autoComplete="off"
        value={value[k] === 0 ? '' : value[k]}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `f-${k}-err` : undefined}
        onChange={(e) => set(k, e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </Field>
  );

  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <fieldset>
        <legend>About you</legend>
        <div className="grid2">
          {text('fullName', 'Full name')}
          {text('phone', 'Mobile number', { inputMode: 'tel' })}
          {text('email', 'Email', { inputMode: 'email' })}
          <Field id="f-dob" label="Date of birth" error={errors.dob}>
            <input id="f-dob" type="date" value={value.dob} aria-invalid={!!errors.dob} onChange={(e) => set('dob', e.target.value)} />
          </Field>
          {text('pincode', 'PIN code', { inputMode: 'numeric' })}
          {text('address', 'Address')}
        </div>
      </fieldset>

      <fieldset>
        <legend>ID documents</legend>
        <div className="grid2">
          {text('aadhaar', 'Aadhaar number', { inputMode: 'numeric', hint: 'Checked against its checksum in this browser.' })}
          {text('pan', 'PAN', { hint: 'Format-checked in this browser.' })}
        </div>
      </fieldset>

      <fieldset>
        <legend>Work and income</legend>
        <div className="grid2">
          <Field id="f-employmentType" label="Employment type" error={errors.employmentType}>
            <select id="f-employmentType" value={value.employmentType} onChange={(e) => set('employmentType', e.target.value as RawProfile['employmentType'])}>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EMPLOYMENT_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          {num('yearsEmployed', 'Years in current work', { step: 0.5 })}
          {num('monthlyIncome', 'Monthly income (₹)')}
          {num('monthlyObligations', 'Existing EMIs per month (₹)')}
        </div>
      </fieldset>

      <fieldset>
        <legend>The loan</legend>
        <div className="grid2">
          {num('loanAmount', 'Amount (₹)')}
          {num('tenureMonths', 'Tenure (months)')}
          <Field id="f-loanPurpose" label="Purpose" error={errors.loanPurpose}>
            <select id="f-loanPurpose" value={value.loanPurpose} onChange={(e) => set('loanPurpose', e.target.value as RawProfile['loanPurpose'])}>
              {LOAN_PURPOSES.map((t) => (
                <option key={t} value={t}>
                  {PURPOSE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset>
        <legend>Notes for the lender</legend>
        <Field id="f-notes" label="Anything else" hint="Free text often contains personal details. It is scanned here and never sent.">
          <textarea id="f-notes" rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </fieldset>

      <button className="primary" type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Check eligibility'}
      </button>
    </form>
  );
}
