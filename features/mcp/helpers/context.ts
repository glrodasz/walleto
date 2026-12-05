import { IDENTITY_RATES } from "../../../helpers/fx";
import type { ExchangeRates } from "../../../helpers/fx";
import { DEFAULT_SCENARIO } from "../../../helpers/variable";
import type { MoneyContext } from "../../../helpers/aggregations";
import { CURRENCIES } from "../../../constants";
import type { Currency, Scenario, User } from "../../../types";

/** How a tool names a scenario; the app stores the end of an expense's band it picks. */
export const SCENARIO_NAMES = ["best", "average", "worst"] as const;
export type ScenarioName = (typeof SCENARIO_NAMES)[number];

const TO_STORED: Record<ScenarioName, Scenario> = {
  best: "floor",
  average: "average",
  worst: "top",
};
const TO_NAME: Record<Scenario, ScenarioName> = { floor: "best", average: "average", top: "worst" };

export function scenarioName(scenario: Scenario): ScenarioName {
  return TO_NAME[scenario];
}

export function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}

export interface ReportOptions {
  /** Read the totals in another currency; unset = the owner's display currency. */
  currency?: Currency;
  /** Count variable amounts another way; unset = the owner's saved scenario. */
  scenario?: ScenarioName;
}

export interface Report {
  ctx: MoneyContext;
  /** What every tool result says about how its figures were computed. */
  meta: {
    currency: Currency;
    scenario: ScenarioName;
    /** "live", "stale" (an old snapshot) or "unavailable" (mixed currencies summed 1:1). */
    exchangeRates: "live" | "stale" | "unavailable";
  };
}

/**
 * The same decision as `hooks/useMoneyContext`, on the server: which currency
 * everything converts into (displayCurrency ?? mainCurrency), with which
 * rates, and which end of a variable amount counts (the saved scenario, worst
 * case until the owner picks another). A tool call may override either.
 */
export function reportContext(
  user: Pick<Partial<User>, "displayCurrency" | "mainCurrency" | "scenario">,
  rates: { fx: ExchangeRates; stale: boolean } | null,
  options: ReportOptions = {}
): Report {
  const target = options.currency ?? user.displayCurrency ?? user.mainCurrency ?? "USD";
  const scenario = options.scenario
    ? TO_STORED[options.scenario]
    : (user.scenario ?? DEFAULT_SCENARIO);
  return {
    ctx: { rates: rates?.fx ?? IDENTITY_RATES, target, scenario },
    meta: {
      currency: target,
      scenario: scenarioName(scenario),
      exchangeRates: !rates ? "unavailable" : rates.stale ? "stale" : "live",
    },
  };
}

/** Money as a tool reports it: two decimals, never a float's tail. */
export function money(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}
