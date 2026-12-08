import { accountLabel } from "../../../helpers/accounts";
import { paymentMethodLabel } from "../../../helpers/paymentMethodLabel";
import { tagNames } from "../../../helpers/tags";
import type { WalletoData } from "../types";

const byId = <T extends { id?: string }>(list: T[]) =>
  new Map(list.filter((x) => x.id).map((x) => [x.id as string, x]));

/** Ids into the names the app shows; a child category reads "Parent › Child". */
export function nameResolvers(
  data: Pick<WalletoData, "categories" | "tags" | "methods" | "accounts">
) {
  const categories = byId(data.categories);
  const methods = byId(data.methods);
  const accounts = byId(data.accounts);
  return {
    category(id: string | undefined): string | undefined {
      const category = id ? categories.get(id) : undefined;
      if (!category) return undefined;
      const parent = category.parentId ? categories.get(category.parentId) : undefined;
      return parent ? `${parent.name} › ${category.name}` : category.name;
    },
    method: (id: string | undefined) =>
      id && methods.has(id) ? paymentMethodLabel(methods.get(id)) : undefined,
    account: (id: string | undefined) =>
      id && accounts.has(id) ? accountLabel(accounts.get(id)!) : undefined,
    tags(ids: string[] | undefined): string[] | undefined {
      const names = tagNames(ids, data.tags);
      return names.length > 0 ? names : undefined;
    },
  };
}
