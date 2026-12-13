import { z } from "zod";
import { AVATAR_FACES, AVATAR_HAIRS, CURRENCIES, ICON_KEYS } from "../constants";
import { DOCUMENT_ID } from "../helpers/documentId";

/** A reference to another document: an id, never a path into the database. */
const IdSchema = z.string().regex(DOCUMENT_ID);

export const CurrencySchema = z.enum(CURRENCIES);

export const DomainSchema = z.enum(["INCOME", "EXPENSE", "INVESTMENT", "SAVING", "DEBT"]);

export const FrequencySchema = z.enum([
  "ONE_TIME",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
]);

export const PaymentMethodTypeSchema = z.enum([
  "CREDIT_CARD",
  "DEBIT_CARD",
  "BANK_TRANSFER",
  "DIGITAL_WALLET",
  "CASH",
  "CRYPTO_WALLET",
  "OTHER",
]);

export const RecurrentTransactionTypeSchema = z.enum([
  "SUBSCRIPTION",
  "SALARY",
  "SAVINGS_TRANSFER",
  "LOAN_PAYMENT",
  "UTILITY",
  "OTHER",
]);

export const TransactionDirectionSchema = z.enum(["IN", "OUT"]);
export const TransactionStatusSchema = z.enum(["PENDING", "PAID", "SKIPPED"]);
export const ScenarioSchema = z.enum(["floor", "average", "top"]);

/**
 * chargedAmount ⇔ chargedCurrency travel together: both set, both cleared
 * (null, on update schemas), or both absent. A charged pair in the item's own
 * currency is meaningless — it must record what a *different* currency cost.
 */
function refineChargedPair(
  v: {
    chargedAmount?: number | null;
    chargedCurrency?: string | null;
    currency?: string;
  },
  ctx: z.RefinementCtx
) {
  const amountSet = v.chargedAmount !== undefined;
  const currencySet = v.chargedCurrency !== undefined;
  const halfCleared = amountSet && (v.chargedAmount === null) !== (v.chargedCurrency === null);
  if (amountSet !== currencySet || halfCleared) {
    ctx.addIssue({
      code: "custom",
      message: "chargedAmount and chargedCurrency must be provided (or cleared) together",
      path: ["chargedAmount"],
    });
  }
  if (v.chargedCurrency && v.currency && v.chargedCurrency === v.currency) {
    ctx.addIssue({
      code: "custom",
      message: "chargedCurrency must differ from currency",
      path: ["chargedCurrency"],
    });
  }
}

export const IconKeySchema = z.enum(ICON_KEYS);

export const CategoryInputSchema = z.object({
  domain: DomainSchema,
  name: z.string().min(1).max(40).trim(),
  parentId: IdSchema.or(z.literal("")).optional(),
  icon: IconKeySchema.optional(),
});

export const CategoryUpdateSchema = z.object({
  name: z.string().min(1).max(40).trim().optional(),
  /** null clears the pick and the name decides again. */
  icon: IconKeySchema.nullable().optional(),
  hiddenFromChart: z.boolean().optional(),
  archived: z.boolean().optional(),
});

export const PaymentMethodInputSchema = z.object({
  name: z.string().min(1).max(60).trim(),
  type: PaymentMethodTypeSchema,
  // Optional during onboarding — the API defaults it to the user's mainCurrency.
  currencies: z.array(CurrencySchema).min(1).optional(),
  defaultCurrency: CurrencySchema.optional(),
  last4: z
    .string()
    .regex(/^\d{4}$/, "Must be exactly 4 digits")
    .optional(),
  // Card network (Visa, Mastercard...) or wallet provider (Wise, PayPal...).
  // Free text — suggested via a Combobox, not enforced against a fixed list.
  network: z.string().max(40).trim().optional(),
});

export const PaymentMethodUpdateSchema = z.object({
  name: z.string().min(1).max(60).trim().optional(),
  type: PaymentMethodTypeSchema.optional(),
  currencies: z.array(CurrencySchema).min(1).optional(),
  defaultCurrency: CurrencySchema.optional(),
  // null clears it (a card whose last 4 the owner removed).
  last4: z
    .string()
    .regex(/^\d{4}$/, "Must be exactly 4 digits")
    .nullable()
    .optional(),
  network: z.string().max(40).trim().optional(),
  archived: z.boolean().optional(),
});

/** A quick draft: only the name is required; the rest is whatever is known. */
export const ExpenseDraftInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    amount: z.number().positive().optional(),
    currency: CurrencySchema.optional(),
    frequency: z.enum(["MONTHLY", "YEARLY", "ONE_TIME"]).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .refine((v) => v.amount === undefined || v.currency !== undefined, {
    message: "An amount needs a currency",
    path: ["currency"],
  });
export type ExpenseDraftInput = z.infer<typeof ExpenseDraftInputSchema>;

export const TagInputSchema = z.object({
  name: z.string().trim().min(1).max(30),
});

export const TagUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(30).optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

/** Tag ids on a row; the routes check they belong to the caller. */
const TagIdsSchema = z.array(IdSchema).max(20);
const NoteSchema = z.string().trim().max(500);

export const AccountDomainSchema = z.enum(["INVESTMENT", "SAVING", "DEBT"]);
export const InterestPeriodSchema = z.enum(["MONTHLY", "YEARLY"]);

export const InterestRateSchema = z.object({
  value: z.number().min(0).max(100),
  period: InterestPeriodSchema,
});

export const AccountInputSchema = z.object({
  domain: AccountDomainSchema,
  name: z.string().min(1).max(60).trim(),
  provider: z.string().max(60).trim().optional(),
  currency: CurrencySchema,
  interestRate: InterestRateSchema.optional(),
  /** INVESTMENT only; the route rejects it elsewhere. Omitted = available. */
  emergencyAvailable: z.boolean().optional(),
});

export const AccountUpdateSchema = z
  .object({
    name: z.string().min(1).max(60).trim().optional(),
    // null clears the field (FieldValue.delete() server-side).
    provider: z.string().max(60).trim().nullable().optional(),
    currency: CurrencySchema.optional(),
    interestRate: InterestRateSchema.nullable().optional(),
    /** INVESTMENT only; the route rejects it elsewhere. */
    emergencyAvailable: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

export const RecurrentTransactionInputSchema = z
  .object({
    domain: DomainSchema,
    categoryId: IdSchema,
    accountId: IdSchema.optional(),
    name: z.string().min(1).max(100).trim(),
    amount: z.number().positive(),
    /** The bottom of a variable amount's band; `amount` is its top. */
    amountFloor: z.number().positive().optional(),
    currency: CurrencySchema,
    chargedAmount: z.number().positive().optional(),
    chargedCurrency: CurrencySchema.optional(),
    tags: TagIdsSchema.optional(),
    note: NoteSchema.optional(),
    inheritTags: z.boolean().optional(),
    inheritNote: z.boolean().optional(),
    spreadMonthly: z.boolean().optional(),
    essential: z.boolean().optional(),
    frequency: FrequencySchema,
    secondDayOfMonth: z.number().int().min(1).max(31).optional(),
    type: RecurrentTransactionTypeSchema.optional(),
    paymentMethodId: IdSchema.or(z.literal("")).optional(),
    startDate: z.iso.datetime().optional(),
    active: z.boolean().optional(),
  })
  .superRefine(refineChargedPair);

export const RecurrentTransactionUpdateSchema = z
  .object({
    name: z.string().min(1).max(100).trim().optional(),
    amount: z.number().positive().optional(),
    // null makes the item a fixed amount again.
    amountFloor: z.number().positive().nullable().optional(),
    currency: CurrencySchema.optional(),
    // null clears the field (FieldValue.delete() server-side).
    chargedAmount: z.number().positive().nullable().optional(),
    chargedCurrency: CurrencySchema.nullable().optional(),
    tags: TagIdsSchema.nullable().optional(),
    note: NoteSchema.nullable().optional(),
    inheritTags: z.boolean().optional(),
    inheritNote: z.boolean().optional(),
    spreadMonthly: z.boolean().optional(),
    /** Rewrite tags / note on the payments this item already wrote. Never stored. */
    applyToExisting: z.boolean().optional(),
    frequency: FrequencySchema.optional(),
    secondDayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    categoryId: IdSchema.optional(),
    accountId: IdSchema.nullable().optional(),
    paymentMethodId: IdSchema.nullable().optional(),
    type: RecurrentTransactionTypeSchema.nullable().optional(),
    startDate: z.iso.datetime().optional(),
    active: z.boolean().optional(),
    hiddenFromDashboard: z.boolean().optional(),
    essential: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (Object.keys(v).length === 0) {
      ctx.addIssue({ code: "custom", message: "At least one field is required" });
    }
    refineChargedPair(v, ctx);
  });

/** "This pays off a debt": an expense item moves, with its history, under a debt. */
export const RecurrentTransactionConvertSchema = z.object({
  domain: z.literal("DEBT"),
  categoryId: IdSchema,
  /** The debt it repays; omitted = the domain's "Unassigned" bucket. */
  accountId: IdSchema.optional(),
});

/**
 * Mark as paid: the occurrence the owner tapped. Omitted = the item's
 * nextOccurrence (the dashboard's "Coming up" list).
 */
export const RecurrentTransactionMarkPaidSchema = z
  .object({ occurredAt: z.iso.datetime().optional() })
  .default({});

export const TransactionInputSchema = z
  .object({
    domain: DomainSchema,
    categoryId: IdSchema,
    accountId: IdSchema.optional(),
    name: z.string().min(1).max(100).trim(),
    amount: z.number().positive(),
    /** The bottom of a variable amount's band; `amount` is its top. */
    amountFloor: z.number().positive().optional(),
    currency: CurrencySchema,
    chargedAmount: z.number().positive().optional(),
    chargedCurrency: CurrencySchema.optional(),
    tags: TagIdsSchema.optional(),
    note: NoteSchema.optional(),
    paymentMethodId: IdSchema.or(z.literal("")).optional(),
    occurredAt: z.iso.datetime(),
    status: TransactionStatusSchema.optional(),
    keepVariable: z.boolean().optional(),
    /** Account domains only; the route rejects it elsewhere. */
    direction: TransactionDirectionSchema.optional(),
  })
  .superRefine(refineChargedPair);

export const TransactionUpdateSchema = z
  .object({
    status: TransactionStatusSchema.optional(),
    categoryId: IdSchema.optional(),
    accountId: IdSchema.nullable().optional(),
    name: z.string().min(1).max(100).trim().optional(),
    amount: z.number().positive().optional(),
    // null confirms the row: `amount` is now the real one (the route stamps confirmedAt).
    amountFloor: z.number().positive().nullable().optional(),
    keepVariable: z.boolean().optional(),
    currency: CurrencySchema.optional(),
    occurredAt: z.iso.datetime().optional(),
    chargedAmount: z.number().positive().nullable().optional(),
    chargedCurrency: CurrencySchema.nullable().optional(),
    paymentMethodId: IdSchema.nullable().optional(),
    tags: TagIdsSchema.nullable().optional(),
    note: NoteSchema.nullable().optional(),
    // null clears it: the row is a deposit again.
    direction: TransactionDirectionSchema.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (Object.keys(v).length === 0) {
      ctx.addIssue({ code: "custom", message: "At least one field is required" });
    }
    refineChargedPair(v, ctx);
  });

export const InvestmentValuationInputSchema = z
  .object({
    /** The account being valued; omit for the domain's "No account" bucket. */
    accountId: IdSchema.optional(),
    /** Required without an account: which bucket. Ignored with one (the account's domain wins). */
    domain: AccountDomainSchema.optional(),
    /** Which category the gain this check reports belongs to. */
    categoryId: IdSchema.optional(),
    asOf: z.iso.datetime(),
    gainPct: z.number().finite(),
    value: z.number().min(0),
    // Net of withdrawals, so it can be negative; a snapshot, never summed.
    costBasis: z.number().finite(),
    currency: CurrencySchema,
    note: z.string().max(200).trim().optional(),
  })
  .refine((v) => Boolean(v.accountId) || Boolean(v.domain), {
    message: "Provide an accountId or a domain",
    path: ["accountId"],
  });

export const InvestmentValuationUpdateSchema = z
  .object({
    /** null clears it, leaving the gain unfiled. */
    categoryId: IdSchema.nullable().optional(),
    asOf: z.iso.datetime().optional(),
    gainPct: z.number().finite().optional(),
    value: z.number().min(0).optional(),
    costBasis: z.number().finite().optional(),
    /** Re-denominates the check; send the `value` and `costBasis` in it alongside. */
    currency: CurrencySchema.optional(),
    note: z.string().max(200).trim().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

export const ThemePreferenceSchema = z.enum(["light", "dark", "system"]);
/** MDY "Sep 6" · DMY "6 Sep" · YMD "2026-09-06". */
export const DateFormatSchema = z.enum(["MDY", "DMY", "YMD"]);
/** 0 = Sunday, 1 = Monday, as in Date#getDay(). */
export const WeekStartSchema = z.union([z.literal(0), z.literal(1)]);
export const LanguageSchema = z.enum(["en", "es", "pt"]);
/** "." writes 1,234.56; "," writes 1.234,56. */
export const DecimalSeparatorSchema = z.enum([".", ","]);
/** Fraction digits shown, 0–4. */
export const DecimalsSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const EmergencyPlanSchema = z.object({
  currency: CurrencySchema,
  benefitMonthly: z.number().min(0),
  benefitMonths: z.number().int().min(0).max(60),
  severance: z.number().min(0),
  includeInvestments: z.boolean(),
});

export const AvatarChoiceSchema = z.object({
  face: z.enum(AVATAR_FACES),
  hair: z.enum(AVATAR_HAIRS),
});

export const UserUpdateSchema = z
  .object({
    mainCurrency: CurrencySchema.optional(),
    displayCurrency: CurrencySchema.optional(),
    // Curated in Settings. At least one, or every picker would be empty.
    enabledCurrencies: z.array(CurrencySchema).min(1).optional(),
    onboardingCompleted: z.boolean().optional(),
    onboardingMode: z.enum(["MAGIC", "ASSISTED"]).optional(),
    onboardingIntroSeen: z.boolean().optional(),
    theme: ThemePreferenceSchema.optional(),
    dateFormat: DateFormatSchema.optional(),
    weekStart: WeekStartSchema.optional(),
    language: LanguageSchema.optional(),
    decimalSeparator: DecimalSeparatorSchema.optional(),
    decimals: DecimalsSchema.optional(),
    emergencyPlan: EmergencyPlanSchema.optional(),
    scenario: ScenarioSchema.optional(),
    confirmVariableExpenses: z.boolean().optional(),
    avatar: AvatarChoiceSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field is required",
  });

export type TagInput = z.infer<typeof TagInputSchema>;
export type TagUpdate = z.infer<typeof TagUpdateSchema>;
export type AccountInput = z.infer<typeof AccountInputSchema>;
export type AccountUpdate = z.infer<typeof AccountUpdateSchema>;
export type CategoryInput = z.infer<typeof CategoryInputSchema>;
export type CategoryUpdate = z.infer<typeof CategoryUpdateSchema>;
export type PaymentMethodInput = z.infer<typeof PaymentMethodInputSchema>;
export type PaymentMethodUpdate = z.infer<typeof PaymentMethodUpdateSchema>;
export type RecurrentTransactionInput = z.infer<typeof RecurrentTransactionInputSchema>;
export type RecurrentTransactionUpdate = z.infer<typeof RecurrentTransactionUpdateSchema>;
export type RecurrentTransactionConvert = z.infer<typeof RecurrentTransactionConvertSchema>;
export type RecurrentTransactionMarkPaid = z.infer<typeof RecurrentTransactionMarkPaidSchema>;
export type TransactionInput = z.infer<typeof TransactionInputSchema>;
export type TransactionUpdate = z.infer<typeof TransactionUpdateSchema>;
export type InvestmentValuationInput = z.infer<typeof InvestmentValuationInputSchema>;
export type InvestmentValuationUpdate = z.infer<typeof InvestmentValuationUpdateSchema>;
export type UserUpdate = z.infer<typeof UserUpdateSchema>;
