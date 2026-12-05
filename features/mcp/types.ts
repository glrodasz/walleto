import type {
  Account,
  Category,
  InvestmentValuation,
  PaymentMethod,
  RecurrentTransaction,
  Tag,
  Transaction,
  User,
} from "../../types";

/** Everything one tool call reads: the caller's own documents, nobody else's. */
export interface WalletoData {
  user: Partial<User>;
  /** Active recurring items: the plan. */
  plan: RecurrentTransaction[];
  /** PAID ledger rows since inception: the activity. */
  transactions: Transaction[];
  /** Archived ones included: old rows still point at them. */
  categories: Category[];
  tags: Tag[];
  methods: PaymentMethod[];
  accounts: Account[];
  valuations: InvestmentValuation[];
}
