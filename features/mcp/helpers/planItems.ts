import { FREQ_TO_MONTHS, convertedBand, toMonthlyAmount } from "../../../helpers/aggregations";
import type { MoneyContext } from "../../../helpers/aggregations";
import { essentialIsGuessed, isEssential } from "../../../helpers/essential";
import type { Domain } from "../../../types";
import type { WalletoData } from "../types";
import { money } from "./context";
import { nameResolvers } from "./lookups";

/**
 * The plan, item by item: what it costs in its own currency and cadence, and
 * what that is per month in the reporting currency. Priciest per month first.
 * Hidden-from-dashboard items are listed (and flagged): they are still part
 * of the plan, only left out of the dashboard's totals.
 */
export function planItems(
  data: Pick<WalletoData, "plan" | "categories" | "tags" | "methods" | "accounts">,
  ctx: MoneyContext,
  filter: { domain?: Domain } = {}
) {
  const names = nameResolvers(data);
  return data.plan
    .filter((item) => !filter.domain || item.domain === filter.domain)
    .map((item) => {
      const band = convertedBand(item, ctx);
      return {
        id: item.id,
        name: item.name,
        domain: item.domain,
        category: names.category(item.categoryId),
        amount: item.amount,
        currency: item.currency,
        frequency: item.frequency,
        monthly: money(toMonthlyAmount(item, ctx)),
        ...(band && {
          variable: {
            lowest: item.amountFloor,
            highest: item.amount,
            monthlyLowest: money(band.floor * FREQ_TO_MONTHS[item.frequency]),
            monthlyHighest: money(band.top * FREQ_TO_MONTHS[item.frequency]),
          },
        }),
        nextPayment: item.nextOccurrence?.toDate().toISOString().slice(0, 10),
        paymentMethod: names.method(item.paymentMethodId),
        account: names.account(item.accountId),
        tags: names.tags(item.tags),
        note: item.note,
        ...(item.domain === "EXPENSE" && {
          essential: isEssential(item, data.categories),
          essentialIsGuessed: essentialIsGuessed(item),
        }),
        ...(item.hiddenFromDashboard && { hiddenFromDashboard: true }),
      };
    })
    .sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));
}
