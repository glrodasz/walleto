import type { MoneyContext } from "../../../helpers/aggregations";
import {
  availableInvestments,
  emergencyBudget,
  planInTarget,
  runwayMonths,
  RUNWAY_CAP_MONTHS,
} from "../../prospect/helpers/emergency";
import { rankCancelable } from "../../prospect/helpers/rankCancelable";
import type { RankedItem } from "../../prospect/helpers/rankCancelable";
import type { EmergencyPlan } from "../../../types";
import type { WalletoData } from "../types";
import { money } from "./context";
import { domainPositions } from "./worth";

type RunwayData = Pick<
  WalletoData,
  "user" | "plan" | "categories" | "accounts" | "transactions" | "valuations"
>;

const list = (rows: RankedItem[]) =>
  rows.map((r) => ({ name: r.item.name, monthly: money(r.monthly) }));

/**
 * Prospect's emergency mode: the regular income stops, non-essential spending
 * and every contribution pause, and the cushion (savings, plus the investment
 * accounts the owner counts as cash, plus severance) pays essentials and debt
 * while any unemployment benefit lasts. Same inputs and maths as the app.
 */
export function runwaySummary(data: RunwayData, ctx: MoneyContext, now: Date) {
  const visible = data.plan.filter((item) => !item.hiddenFromDashboard);
  const groups = rankCancelable(visible, data.categories, ctx);
  const budget = emergencyBudget(groups);

  const plan: EmergencyPlan = data.user.emergencyPlan ?? {
    currency: ctx.target,
    benefitMonthly: 0,
    benefitMonths: 0,
    severance: 0,
    includeInvestments: false,
  };
  const income = planInTarget(plan, ctx);

  const savings = domainPositions(data, "SAVING", ctx, now);
  const investments = domainPositions(data, "INVESTMENT", ctx, now);
  const sellable = availableInvestments(investments.rows, investments.accounts);
  const cushion = savings.value + (plan.includeInvestments ? sellable.value : 0);

  const emergency = { cushion, burnMonthly: budget.burnMonthly, ...income };
  const runway = runwayMonths(emergency);
  const keepEverything = runwayMonths({ ...emergency, burnMonthly: budget.fullMonthly });
  const months = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

  return {
    /** Months the cushion lasts in emergency mode; null = more than 10 years. */
    runwayMonths: months(runway),
    /** The same cushion with nothing paused. */
    runwayMonthsKeepingEverything: months(keepEverything),
    capMonths: RUNWAY_CAP_MONTHS,
    cushion: {
      total: money(cushion + income.severance),
      savings: money(savings.value),
      investmentsCounted: plan.includeInvestments ? money(sellable.value) : 0,
      investmentsAvailable: money(sellable.value),
      investmentsKeptInvested: money(sellable.held),
      includeInvestments: plan.includeInvestments,
      severance: money(income.severance),
    },
    monthly: {
      essentials: money(budget.essentialMonthly),
      debtPayments: money(budget.debtMonthly),
      /** What leaves every month in emergency mode. */
      burn: money(budget.burnMonthly),
      pausedSpending: money(budget.pausedSpending),
      pausedContributions: money(budget.pausedContributions),
      benefit: money(income.benefitMonthly),
      benefitMonths: income.benefitMonths,
    },
    essentials: list(groups.essential),
    nonEssentials: list(groups.nonEssential),
  };
}
