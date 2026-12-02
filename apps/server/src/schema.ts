import { z } from 'zod';
import {
  AGE_BANDS,
  EMPLOYED_BANDS,
  EMPLOYMENT_TYPES,
  INCOME_BANDS,
  LOAN_PURPOSES,
  LTI_BANDS,
  POST_LOAN_FOIR_BANDS,
  bandKeys,
} from '@datashadow/core';

const en = (values: readonly string[]) => z.enum(values as unknown as [string, ...string[]]);

/**
 * The server accepts exactly this shape and nothing else (.strict() rejects
 * unknown keys). Every value is an enum, a boolean, or a fixed-format token,
 * so there is no field in which raw personal data could even be expressed.
 */
export const shadowSchema = z
  .object({
    v: z.literal(1),
    sessionId: z.string().regex(/^[0-9a-f]{32}$/),
    commitment: z.string().regex(/^[0-9a-f]{64}$/),
    features: z
      .object({
        incomeBand: en(bandKeys(INCOME_BANDS)),
        postLoanFoirBand: en(bandKeys(POST_LOAN_FOIR_BANDS)),
        ltiBand: en(bandKeys(LTI_BANDS)),
        ageBand: en(bandKeys(AGE_BANDS)),
        regionCode: z.string().regex(/^\d{2}$/),
        employmentType: en(EMPLOYMENT_TYPES),
        employedBand: en(bandKeys(EMPLOYED_BANDS)),
        loanPurpose: en(LOAN_PURPOSES),
        idChecks: z.object({ aadhaarValid: z.boolean(), panValid: z.boolean() }).strict(),
      })
      .strict(),
  })
  .strict();

/** Baseline ("traditional") endpoint: accepts the raw profile. Demo-only. */
export const rawSchema = z.object({
  fullName: z.string().max(200),
  email: z.string().max(200),
  phone: z.string().max(40),
  aadhaar: z.string().max(40),
  pan: z.string().max(20),
  dob: z.string().max(20),
  pincode: z.string().max(10),
  address: z.string().max(500),
  employmentType: en(EMPLOYMENT_TYPES),
  yearsEmployed: z.number(),
  monthlyIncome: z.number(),
  monthlyObligations: z.number(),
  loanAmount: z.number(),
  tenureMonths: z.number(),
  loanPurpose: en(LOAN_PURPOSES),
  notes: z.string().max(2000),
});

export const thresholdsSchema = z
  .object({
    approve: z.number().min(0).max(100),
    refer: z.number().min(0).max(100),
  })
  .strict()
  .refine((c) => c.refer < c.approve, { message: 'refer_must_be_less_than_approve' });

export const createTenantSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    config: thresholdsSchema.optional(),
  })
  .strict();

export const sourceFilterSchema = z.enum(['working', 'sample', 'api']);
