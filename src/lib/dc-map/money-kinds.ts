// src/lib/dc-map/money-kinds.ts
//
// Money kinds for the data center money map (docs/reports/data-center-map/
// PLAN.md, section 3). A local contribution is project-party money when its
// contributor holds a documented role on the project; its kind comes from
// the contributor's class and roles. moneyKind() mirrors the SQL function
// dc_money_kind (migration 312), and both run money-kind-cases.json.
//
// Kinds are never summed together. KindTotals has one slot per kind and
// form and no total field, and formatMoneyFigure() refuses a figure that
// does not say its kind and form.

import { formatUsd } from "@/lib/utils/money-labels";

export const MONEY_KINDS = [
  "corporate",
  "pac",
  "union",
  "executive_personal",
  "landowner_personal",
  "other_party_personal",
] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];

export const MONEY_FORMS = ["cash", "in_kind"] as const;
export type MoneyForm = (typeof MONEY_FORMS)[number];

export type ContributorClass = "individual" | "organization" | "pac" | "union" | "union_pac";

export type PartyRole =
  | "applicant"
  | "landowner"
  | "developer"
  | "operator"
  | "tenant"
  | "contractor"
  | "consultant"
  | "attorney"
  | "agent"
  | "union"
  | "officer";

export const KIND_LABELS: Record<MoneyKind, string> = {
  corporate: "corporate treasury",
  pac: "PAC",
  union: "union",
  executive_personal: "executive, personal",
  landowner_personal: "landowner, personal",
  other_party_personal: "party, personal",
};

export const FORM_LABELS: Record<MoneyForm, string> = {
  cash: "cash",
  in_kind: "in kind",
};

// Null means not project-party money: an unclassified contributor, or one
// with no role on the project.
export function moneyKind(
  cls: ContributorClass | null,
  roles: readonly PartyRole[] | null,
): MoneyKind | null {
  if (cls === null || !roles || roles.length === 0) return null;
  if (cls === "union" || cls === "union_pac" || roles.includes("union")) return "union";
  if (cls === "pac") return "pac";
  if (cls === "organization") return "corporate";
  if (roles.includes("landowner")) return "landowner_personal";
  if (roles.includes("officer")) return "executive_personal";
  return "other_party_personal";
}

export type KindTotals = Record<MoneyKind, Record<MoneyForm, number>>;

export type KindedAmount = { money_kind: MoneyKind; form: MoneyForm; amount: number };

export function totalsByKind(lines: readonly KindedAmount[]): KindTotals {
  const totals = Object.fromEntries(
    MONEY_KINDS.map((k) => [k, { cash: 0, in_kind: 0 }]),
  ) as KindTotals;
  for (const line of lines) {
    if (!isMoneyKind(line.money_kind) || !isMoneyForm(line.form)) {
      throw new UnlabeledFigureError(`unknown kind or form: ${String(line.money_kind)} / ${String(line.form)}`);
    }
    totals[line.money_kind][line.form] += line.amount;
  }
  return totals;
}

export class UnlabeledFigureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnlabeledFigureError";
  }
}

export function isMoneyKind(value: unknown): value is MoneyKind {
  return typeof value === "string" && (MONEY_KINDS as readonly string[]).includes(value);
}

export function isMoneyForm(value: unknown): value is MoneyForm {
  return typeof value === "string" && (MONEY_FORMS as readonly string[]).includes(value);
}

// "$5,000 (PAC, cash)". A figure without a valid kind and form is an error,
// never a bare dollar amount.
export function formatMoneyFigure(figure: {
  amount: number;
  kind?: MoneyKind | null;
  form?: MoneyForm | null;
}): string {
  if (!isMoneyKind(figure.kind) || !isMoneyForm(figure.form)) {
    throw new UnlabeledFigureError(`figure of ${figure.amount} has no kind or form`);
  }
  if (!Number.isFinite(figure.amount)) {
    throw new UnlabeledFigureError(`figure is not a number: ${figure.amount}`);
  }
  return `${formatUsd(figure.amount)} (${KIND_LABELS[figure.kind]}, ${FORM_LABELS[figure.form]})`;
}
