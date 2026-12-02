import { ScenarioPicker } from "../molecules/ScenarioPicker";
import { useMoneyContext } from "../../hooks/useMoneyContext";
import { useRecurrentTransactions } from "../../hooks/useRecurrentTransactions";
import { canVary, isVariable } from "../../helpers/variable";

/**
 * The scenario picker, in the header of the pages whose figures it moves (dashboard,
 * expenses, incomes, Prospect). Nothing to choose until a plan item varies.
 */
export function ScenarioBar() {
  const { scenario, setScenario } = useMoneyContext();
  const { items } = useRecurrentTransactions();
  if (!items.some((i) => i.active && canVary(i.domain) && isVariable(i))) return null;
  return <ScenarioPicker value={scenario} onChange={setScenario} />;
}
