export type Schedule = "A" | "B" | "E";
export const schedules: Schedule[] = ["A", "B", "E"];
export const scheduleNames = { A: "Itemized receipts", B: "Itemized disbursements", E: "Independent expenditures" };
type Line = { name: string; schedule: string; transaction: string; date: string; cents: number; memo?: boolean; payee?: string };
type Report = { file: number; start: string; end: string; filed: string; amended: boolean; pdf: string;
  totals: Record<Schedule, number>; counts: Record<Schedule, number>; transfers: number;
  summaryDisbursements: number; unitemizedReceipts: number; debt: number[][]; lines: Line[] };
export type Ledger = { id: string; cycle: number | null; schedule: Schedule; cents: number; date: string | null;
  eligible: boolean; transaction: string | null; lineId: string | null; recipientFec: string | null; aggregate: boolean | null };
type LineSource = Line & { file: number };
type Match = { name: string; id: string; file: number; transaction: string; cents: number; date: string; schedule: Schedule };
function balance() {
  return { fec: 0, ledger: 0, matched: 0, memo: 0, unmatched: 0, aggregates: 0, excluded: 0,
    matchedRows: 0, ledgerRows: 0, fecRows: 0, memoRows: 0, unmatchedRows: 0, excludedRows: 0 };
}

export function compareCycle(cycle: number, reports: Report[], ledger: Ledger[], payees: Record<string, string>) {
  const start = reports[0].start;
  const end = reports[reports.length - 1].end;
  const amounts = { A: balance(), B: balance(), E: balance() };
  const keys = new Map<string, LineSource[]>();
  const keyFor = (schedule: string, identity: string, date: string, cents: number) =>
    JSON.stringify([schedule, identity, date, cents]);
  const matches: Match[] = [];
  let transfers = 0, debtIncurred = 0, debtPaid = 0, debtEntries = 0, unitemizedReceipts = 0, summaryDisbursements = 0;
  for (const report of reports) {
    for (const s of schedules) {
      amounts[s].fec += report.totals[s];
      amounts[s].fecRows += report.counts[s];
    }
    transfers += report.transfers;
    unitemizedReceipts += report.unitemizedReceipts;
    summaryDisbursements += report.summaryDisbursements;
    for (const [, incurred, paid] of report.debt) {
      debtIncurred += incurred; debtPaid += paid; debtEntries++;
    }
    for (const line of report.lines) {
      const identity = line.schedule === "B" ? payees[line.payee?.toUpperCase() ?? ""] : line.transaction;
      if (!identity) continue;
      const key = keyFor(line.schedule, identity, line.date, line.cents);
      const values = keys.get(key) ?? [];
      values.push({ ...line, file: report.file });
      keys.set(key, values);
    }
  }
  const candidates = new Map<string, { row: Ledger; line: LineSource }[]>();
  let outOfPeriod = 0;
  for (const row of ledger.filter(r => r.cycle === cycle)) {
    if (!row.date || row.date < start || row.date > end) { outOfPeriod++; continue; }
    const stats = amounts[row.schedule];
    if (!row.eligible) { stats.excluded += row.cents; stats.excludedRows++; continue; }
    stats.ledger += row.cents;
    stats.ledgerRows++;
    if (row.aggregate) stats.aggregates += row.cents;
    // Counterparty receipts need their own FEC line identifier and a unique
    // mirror in the filing committee's Schedule B. Dates and amounts alone are insufficient.
    const identity = row.schedule === "B" ? (row.lineId && row.recipientFec) : row.transaction;
    const lines = identity && !row.aggregate ? keys.get(keyFor(row.schedule, identity, row.date, row.cents)) : undefined;
    if (lines?.length !== 1) continue;
    const line = lines[0];
    if (line.memo) { stats.memo += row.cents; stats.memoRows++; continue; }
    const id = JSON.stringify([line.file, line.schedule, line.transaction]);
    const group = candidates.get(id) ?? [];
    group.push({ row, line });
    candidates.set(id, group);
  }
  for (const group of candidates.values()) {
    if (group.length !== 1) continue;
    const { row, line } = group[0];
    amounts[row.schedule].matched += row.cents;
    amounts[row.schedule].matchedRows++;
    matches.push({ name: line.name, id: row.id, schedule: row.schedule, date: line.date, cents: line.cents, file: line.file, transaction: line.transaction });
  }
  for (const s of schedules) {
    const a = amounts[s];
    a.unmatched = a.ledger - a.matched - a.memo;
    a.unmatchedRows = a.ledgerRows - a.matchedRows - a.memoRows;
  }
  return { cycle, start, end, outOfPeriod, amounts, transfers, unitemizedReceipts,
    unitemizedDisbursements: summaryDisbursements - amounts.B.fec - amounts.E.fec,
    debt: { entries: debtEntries, incurred: debtIncurred, paid: debtPaid,
      closing: reports[reports.length - 1].debt.reduce((sum, d) => sum + d[3], 0) },
    filings: reports.map(r => ({ file: r.file, start: r.start, end: r.end, filed: r.filed, pdf: r.pdf, amended: r.amended })),
    matches };
}
export type CycleComparison = ReturnType<typeof compareCycle>;
