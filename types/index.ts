// Structural interface compatible with both firebase-admin and firebase client SDK Timestamps
export interface Timestamp {
  seconds: number;
  nanoseconds: number;
  toDate(): Date;
}

import type { AVATAR_FACES, AVATAR_HAIRS, CURRENCIES, ICON_KEYS } from "../constants";
import type { DecimalSeparator, Decimals } from "../utils/decimal";
export type IconKey = (typeof ICON_KEYS)[number];

export type Currency = (typeof CURRENCIES)[number];
export type Domain = "INCOME" | "EXPENSE" | "INVESTMENT" | "SAVING" | "DEBT";
export type Frequency = "ONE_TIME" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";

export type TransactionStatus = "PENDING" | "PAID" | "SKIPPED";
/**
 * Which way a one-off row moves money on an account domain: IN (the default,
 * a deposit / contribution / repayment) or OUT (a withdrawal — or, on a debt,
 * money borrowed). Incomes and expenses never carry one; recurring items
 * never carry one.
 */
export type TransactionDirection = "IN" | "OUT";

export type PaymentMethodType =
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "BANK_TRANSFER"
  | "DIGITAL_WALLET"
  | "CASH"
  | "CRYPTO_WALLET"
  | "OTHER";

export type RecurrentTransactionType =
  | "SUBSCRIPTION"
  | "SALARY"
  | "SAVINGS_TRANSFER"
  | "LOAN_PAYMENT"
  | "UTILITY"
  | "OTHER";

export type ThemePreference = "light" | "dark" | "system";
/** MDY "Sep 6" · DMY "6 Sep" · YMD "2026-09-06". */
export type DateFormat = "MDY" | "DMY" | "YMD";
/** 0 = Sunday, 1 = Monday, as in Date#getDay(). */
export type WeekStart = 0 | 1;
export type Language = "en" | "es" | "pt";
/**
 * How variable amounts count in totals: best ("floor"), middle or worst ("top") case. The names
 * are the end of an expense's band; an income reads the other way (helpers/variable).
 */
export type Scenario = "floor" | "average" | "top";
export type { DecimalSeparator, Decimals } from "../utils/decimal";

export interface User {
  id: string;
  mainCurrency: Currency;
  /** Reporting currency override for dashboards; falls back to mainCurrency. */
  displayCurrency?: Currency;
  /** Which currencies the pickers offer; unset = DEFAULT_ENABLED_CURRENCIES. */
  enabledCurrencies?: Currency[];
  onboardingCompleted: boolean;
  onboardingMode?: "MAGIC" | "ASSISTED";
  /** The "what is Walleto" intro was shown; the guard then starts setup at step 1. */
  onboardingIntroSeen?: boolean;
  theme?: ThemePreference;
  dateFormat?: DateFormat;
  weekStart?: WeekStart;
  language?: Language;
  /** How numbers are written: "." → 1,234.56, "," → 1.234,56. */
  decimalSeparator?: DecimalSeparator;
  /** Fraction digits to print, 0–4; the stored value keeps its precision. */
  decimals?: Decimals;
  /** Prospect's emergency mode: what still comes in if the regular income stops. */
  emergencyPlan?: EmergencyPlan;
  /** How variable expenses and incomes count in every total; unset = "top" (worst case). */
  scenario?: Scenario;
  /** Ask for the real amount of variable expenses and incomes; unset = true. */
  confirmVariableExpenses?: boolean;
  /** The picture in the sidebar; unset = one derived from the user id (helpers/avatar). */
  avatar?: AvatarChoice;
  createdAt: Timestamp;
}

/**
 * The owner's fallback income for Prospect's runway: an unemployment benefit
 * paid monthly for a while, and/or a one-off severance. 0 means none. Always
 * written whole, so a merge never leaves a stale field behind.
 */
export interface EmergencyPlan {
  currency: Currency;
  benefitMonthly: number;
  benefitMonths: number;
  severance: number;
  /** Count investments as cash you could sell, on top of savings. */
  includeInvestments: boolean;
}

export interface Category {
  id?: string;
  userId: string;
  domain: Domain;
  name: string;
  parentId?: string;
  isDefault?: boolean;
  /** Picked by the user; without one the name decides (helpers/categoryIcons). */
  icon?: IconKey;
  /** Root only: left out of the domain graph and month figure (children follow). */
  hiddenFromChart?: boolean;
  archived?: boolean;
  createdAt: Timestamp;
}

/**
 * A label shared by every entry the user files under it. `name` keeps the
 * case it was entered with (whitespace removed); `key` is its lowercase form
 * and is unique per user, so "Trip2026" and "trip2026" are one tag.
 */
export interface Tag {
  id?: string;
  userId: string;
  name: string;
  key: string;
  archived?: boolean;
  createdAt?: Timestamp;
}

export interface PaymentMethod {
  id?: string;
  userId: string;
  name: string;
  type: PaymentMethodType;
  currencies: Currency[];
  defaultCurrency?: Currency;
  last4?: string;
  network?: string;
  archived?: boolean;
  createdAt: Timestamp;
}

/**
 * Domains whose entries can be filed under an account / pocket / debt. A debt
 * is a negative position: its "value checks" record what is owed.
 */
export type AccountDomain = "INVESTMENT" | "SAVING" | "DEBT";
export type InterestPeriod = "MONTHLY" | "YEARLY";

/** A rate as quoted by the bank or broker; `helpers/interest` normalises it. */
export interface InterestRate {
  value: number;
  period: InterestPeriod;
}

/**
 * An investment account or a savings pocket ("Avanza ISK", "Emergency fund").
 * Categories classify; accounts are *where* the money sits, so valuations and
 * interest attach here, not to the category.
 */
export interface Account {
  id?: string;
  userId: string;
  domain: AccountDomain;
  name: string;
  /** Bank or broker, free text. */
  provider?: string;
  currency: Currency;
  interestRate?: InterestRate;
  /**
   * INVESTMENT only: whether Prospect's emergency mode may sell it for cash.
   * Unset means available; a pension or a locked deposit is stored `false`.
   */
  emergencyAvailable?: boolean;
  archived?: boolean;
  createdAt?: Timestamp;
}

export interface RecurrentTransaction {
  id?: string;
  userId: string;
  domain: Domain;
  categoryId: string;
  /** INVESTMENT / SAVING / DEBT only: the account, pocket or debt the money goes into. */
  accountId?: string;
  name: string;
  amount: number;
  currency: Currency;
  /** EXPENSE and INCOME: the amount varies between this and `amount` (the top); see helpers/variable. */
  amountFloor?: number;
  chargedAmount?: number;
  chargedCurrency?: Currency;
  /** Tag ids (see `Tag`). */
  tags?: string[];
  note?: string;
  /** Copy the tags / note onto every payment the item writes. */
  inheritTags?: boolean;
  inheritNote?: boolean;
  /** Non-monthly cadences: chart amount × FREQ_TO_MONTHS each month instead of the real spike. */
  spreadMonthly?: boolean;
  frequency: Frequency;
  /** BIWEEKLY only: twice a month, on startDate's day and this one. */
  secondDayOfMonth?: number;
  type?: RecurrentTransactionType;
  paymentMethodId?: string;
  serviceSnapshot?: {
    serviceId: string;
    name: string;
    logoUrl?: string;
  };
  startDate: Timestamp;
  endDate?: Timestamp;
  nextOccurrence?: Timestamp;
  /**
   * Server-only: the materializer has written every occurrence up to here,
   * so it only checks what came after. Dropped when the schedule changes.
   */
  materializedThrough?: Timestamp;
  active: boolean;
  /** Kept out of every dashboard number and list; domain pages still show it. */
  hiddenFromDashboard?: boolean;
  /**
   * EXPENSE: whether it survives emergency mode in Prospect. Unset means
   * guessed (`helpers/essential.ts`); DEBT payments are always essential.
   */
  essential?: boolean;
  createdAt?: Timestamp;
}

/** How often a draft repeats, when the user already knows; absent = decide later. */
export type DraftFrequency = "MONTHLY" | "YEARLY" | "ONE_TIME";

/**
 * A new expense jotted down in a hurry: a name and whatever else is known.
 * Kept on the user doc (`users.expenseDrafts`), never in `recurrentTransactions`,
 * so no total, plan, forecast or materializer can ever count it. "Turn into
 * expense" opens the full form with these fields filled in.
 */
export interface ExpenseDraft {
  id: string;
  name: string;
  amount?: number;
  currency?: Currency;
  frequency?: DraftFrequency;
  /** MONTHLY: the payment day, 1–31. */
  dayOfMonth?: number;
  /** YEARLY / ONE_TIME: YYYY-MM-DD (yearly reads its month and day). */
  date?: string;
  /** ISO timestamp. */
  createdAt: string;
}

export interface Transaction {
  id?: string;
  userId: string;
  domain: Domain;
  recurrentTransactionId?: string;
  categoryId: string;
  /** INVESTMENT / SAVING / DEBT only: inherited from the item or picked on the form. */
  accountId?: string;
  /** INVESTMENT / SAVING / DEBT one-offs only; absent means IN. */
  direction?: TransactionDirection;
  name: string;
  amount: number;
  currency: Currency;
  /** Copied from a variable item: the row's band until its real amount is confirmed. */
  amountFloor?: number;
  /** "Keep it variable": the band is the answer, so it's never asked for. */
  keepVariable?: boolean;
  /** When the real amount replaced the band; `occurredAt` never moves. */
  confirmedAt?: Timestamp;
  chargedAmount?: number;
  chargedCurrency?: Currency;
  /** Tag ids (see `Tag`). */
  tags?: string[];
  note?: string;
  paymentMethodId?: string;
  occurredAt: Timestamp;
  status: TransactionStatus;
  createdAt?: Timestamp;
}

/**
 * A point-in-time statement of what an account / pocket — or the domain's
 * "No account" bucket — is worth. `domain` is always written; `accountId`
 * names the account, absent for the bucket. Cost basis and value are
 * snapshots in `currency` at recording time, so history stays truthful when
 * rates or items change later.
 */
export interface InvestmentValuation {
  id?: string;
  userId: string;
  domain?: AccountDomain;
  accountId?: string;
  /**
   * Which category the gain this check reports is filed under, so it lands in
   * the right row of the month's breakdown. An account can hold several
   * categories and only its owner knows which one moved, so this is picked,
   * never derived. Absent on checks recorded before it was asked for — and on
   * pre-account valuations, where it is the category being valued and
   * `valuationDomain` resolves the domain through it.
   */
  categoryId?: string;
  asOf: Timestamp;
  /** 0 = break-even, 100 = doubled, -20 = lost a fifth. */
  gainPct: number;
  value: number;
  /**
   * Contributions to date as the form saw them, converted at that day's rate.
   * Serves the history row and `gainPct`; the totals never read it, because a
   * snapshot freezes one day's exchange rate and the ledger does not.
   */
  costBasis: number;
  currency: Currency;
  note?: string;
  createdAt?: Timestamp;
}

export interface ServicePrice {
  tier: string;
  amount: number;
  currency: Currency;
  frequency: Frequency;
}

// Prices keyed by ISO 3166-1 alpha-2 country code ("US", "CO", "MX", etc.)
// Use key "DEFAULT" for services with a single global price (no per-country variation)
export interface Service {
  id?: string;
  name: string;
  logoUrl?: string;
  domain: Domain;
  defaultCategoryHint?: string;
  prices: Record<string, ServicePrice[]>;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** The four drawings in data/avatarFaces.json (DiceBear "Lorelei", drawn by scripts/avatars). */
export type AvatarFace = (typeof AVATAR_FACES)[number];

export type AvatarHair = (typeof AVATAR_HAIRS)[number];

/** Which face and hair color the owner picked in Settings. Always written whole. */
export interface AvatarChoice {
  face: AvatarFace;
  hair: AvatarHair;
}
