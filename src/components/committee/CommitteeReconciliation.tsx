"use client";

import { useEffect, useState } from "react";
import { evidenceUrl } from "@/lib/reconciliation/committee";
import { schedules, scheduleNames, type CycleComparison } from "@/lib/reconciliation/compare";

type Data = { committee: string; checked: string; cycles: CycleComparison[]; outsideCycles: number };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (cents: number) => usd.format(cents / 100);
const numeric = "px-3 py-2 text-right tabular-nums whitespace-nowrap";
const link = "text-blue-800 underline underline-offset-2";
const button = "rounded border border-slate-300 px-3 py-1.5 text-sm";
const debtLabel = "D · Debt owed at period end";

function download(c: CycleComparison, data: Data, detail: boolean) {
  let rows: (string | number)[][];
  if (detail) {
    rows = [["Cycle", "Schedule", "Tracker row ID", "Date", "Contributor or payee as filed", "Amount USD", "FEC transaction ID", "FEC filing", "Original filing"],
      ...c.matches.map(m => [c.cycle, m.schedule, m.id, m.date, /^[=+@\-\t\r]/.test(m.name) ? "'" + m.name : m.name, (m.cents / 100).toFixed(2), m.transaction, m.file,
        c.filings.find(f => f.file === m.file)!.pdf])];
  } else {
    const dollars = (x: number) => (x / 100).toFixed(2);
    const source = "https://www.fec.gov/data/committee/" + data.committee + "/?cycle=" + c.cycle;
    rows = [["Cycle","Coverage start","Coverage end","FEC checked","Schedule","FEC USD","Eligible ledger USD","FEC less ledger USD","Matched tracker USD","FEC less matched USD","Status","FEC source"],
      ...schedules.map(s => { const a = c.amounts[s]; return [c.cycle,c.start,c.end,data.checked,s,dollars(a.fec),dollars(a.ledger),dollars(a.fec-a.ledger),dollars(a.matched),dollars(a.fec-a.matched),"Itemized activity",source]; }),
      [c.cycle,c.start,c.end,data.checked,"D",dollars(c.debt.closing),"","","","","Closing debt balance; no comparable tracker ledger",source]];
  }
  const csv = rows.map(row => row.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url;
  a.download = data.committee + "-" + c.cycle + (detail ? "-matched-filings.csv" : "-reconciliation.csv");
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CycleTable({ c, matched, data }: { c: CycleComparison; matched: boolean; data: Data }) {
  const [search, setSearch] = useState("");
  const matching = c.matches.filter(m => (m.name + " " + m.transaction).toLowerCase().includes(search.trim().toLowerCase()));
  const latestFiled = c.filings.reduce((latest, f) => f.filed > latest ? f.filed : latest, "");
  return <article className="mt-5 border-t border-slate-200 pt-4">
    <h3 className="text-lg font-semibold">{c.cycle} election cycle</h3>
    <p className="mb-3 text-sm text-slate-600">Coverage {c.start} to {c.end} · Latest filing {latestFiled} · {c.filings.length} periodic reports</p>
    <div className="overflow-x-auto" tabIndex={0} aria-label={c.cycle + " schedule comparison"}>
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">{c.cycle} FEC totals and {matched ? "filing-matched" : "eligible ledger"} tracker subtotals, in US dollars</caption>
        <thead className="bg-slate-100"><tr><th scope="col" className="px-3 py-2 text-left">FEC schedule</th>
          <th scope="col" className={numeric}>FEC total</th><th scope="col" className={numeric}>Tracker subtotal</th><th scope="col" className={numeric}>FEC less tracker</th></tr></thead>
        <tbody>{schedules.map(s => { const a = c.amounts[s], tracked = matched ? a.matched : a.ledger;
          return <tr key={s} className="border-b border-slate-200"><th scope="row" className="px-3 py-2 text-left font-medium">{s} · {scheduleNames[s]}</th>
            <td className={numeric}>{money(a.fec)}</td><td className={numeric}>{money(tracked)}</td><td className={numeric}>{money(a.fec-tracked)}</td></tr>;
        })}
          <tr className="border-b border-slate-200"><th scope="row" className="px-3 py-2 text-left font-medium">{debtLabel}</th>
            <td className={numeric}>{money(c.debt.closing)}</td><td className={numeric}>Not tracked</td><td className={numeric}>N/A</td></tr>
        </tbody>
      </table>
    </div>
    <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">What explains the differences?</summary>
      <div className="mt-2 space-y-2 text-slate-700">
        <p><strong>Receipts.</strong> The FEC itemized total excludes {money(c.unitemizedReceipts)} in unitemized receipts. Of the eligible tracker receipts, {money(c.amounts.A.memo)} appears on FEC memo lines. Those lines describe other entries and are excluded from the filing-matched subtotal.</p>
        <p><strong>Disbursements.</strong> Fairshake itemized {money(c.transfers)} in transfers and committee contributions. The tracker matches {money(c.amounts.B.matched)} of that amount. The other {money(c.amounts.B.fec-c.transfers)} on Schedule B covers other itemized disbursements. Another {money(c.unitemizedDisbursements)} on the summary is outside the itemized B and E totals.</p>
        <p><strong>Independent spending.</strong> The tracker matches {c.amounts.E.matchedRows} of {c.amounts.E.fecRows} periodic expenditure lines. Its eligible ledger includes {money(c.amounts.E.aggregates)} in aggregate records. Matching requires an individual filing line. Short-notice copies are excluded from the FEC total.</p>
        <p><strong>Debt.</strong> {c.debt.entries ? "Schedule D reports " + money(c.debt.incurred) + " incurred and " + money(c.debt.paid) + " paid during this cycle." : "No Schedule D entries appear in the current periodic reports for this cycle."} The table shows the closing balance from the last report. The tracker has no comparable debt ledger.</p>
        <table className="w-full text-left text-xs"><caption className="pb-1 text-left font-semibold">Tracker records by schedule (A / B / E)</caption>
          <thead><tr><th>Record status</th>{schedules.map(s => <th key={s}>{s}</th>)}</tr></thead><tbody>
          {([["Matched","matchedRows"],["FEC memo","memoRows"],["Eligible without a unique match","unmatchedRows"],["Excluded by tracker counting rules","excludedRows"]] as const).map(([label, key]) => <tr key={key}><th className="py-1 font-normal">{label}</th>{schedules.map(s => <td key={s}>{c.amounts[s][key]}</td>)}</tr>)}
          </tbody></table>
        <p className="text-xs">Rows already set aside by the tracker total {money(c.amounts.A.excluded)} in receipts, {money(c.amounts.B.excluded)} in disbursements and {money(c.amounts.E.excluded)} in independent spending. Neither tracker subtotal includes them.</p>
        {c.outOfPeriod > 0 && <p>{c.outOfPeriod} tracker records have missing dates or dates outside this filing window.</p>}
      </div>
    </details>
    <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Filing-matched tracker records ({c.matches.length})</summary>
      <label className="mt-3 block">Find a contributor, payee or transaction
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} className="mt-1 block w-full rounded border border-slate-300 px-3 py-2" />
      </label>
      <p role="status" className="my-2 text-slate-600">{matching.length} matching records</p>
      <ul className="max-h-64 divide-y divide-slate-200 overflow-y-auto">{matching.map(m => <li key={m.id} className="py-2">
        <span className="font-medium">{m.name}</span> · {money(m.cents)} · {m.date} · Schedule {m.schedule}
        <a className={"block break-all " + link} href={c.filings.find(f => f.file === m.file)!.pdf} target="_blank" rel="noreferrer">Filing {m.file} · Transaction {m.transaction}</a>
      </li>)}</ul>
    </details>
    <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Original FEC filings ({c.filings.length})</summary>
      <ul className="my-2 space-y-1">{c.filings.map(f => <li key={f.file}><a className={link} href={f.pdf} target="_blank" rel="noreferrer">{f.start} to {f.end} · Filing {f.file}</a>{f.amended && " · Amendment"} · filed {f.filed}</li>)}</ul>
    </details>
    <div className="mt-4 flex flex-wrap gap-2"><button className={button} onClick={() => download(c,data,false)}>Download {c.cycle} comparison</button>
      <button className={button} onClick={() => download(c,data,true)}>Download matched records</button></div>
  </article>;
}

export function CommitteeReconciliation({ cycle }: { cycle: number | null }) {
  const [data, setData] = useState<Data>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [matched, setMatched] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetch(evidenceUrl, { signal: controller.signal, cache: "no-store" })
      .then(async response => { if (!response.ok) throw Error(); return await response.json() as Data; })
      .then(d => { if (!controller.signal.aborted) setData(d); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  const shown = data?.cycles.filter(c => cycle == null || cycle === c.cycle).slice().reverse();
  return <section id="committee-reconciliation" aria-labelledby="reconciliation-heading" className="mb-8 rounded-lg border border-slate-300 bg-white p-4 sm:p-6">
    <h2 id="reconciliation-heading" className="text-xl font-semibold">Committee reconciliation</h2>
    {failed ? <p role="alert">The tracker ledger is unavailable. <button className={link} onClick={() => { setFailed(false); setAttempt(n => n+1); }}>Retry comparison</button></p> :
      !data ? <p role="status">Loading the filing comparison…</p> : <>
      <p className="mt-1 text-sm">Fairshake · FEC {data.committee} · Original reports checked {data.checked}</p>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">Tracker subtotal
        <select className={button} value={matched ? "matched" : "ledger"} onChange={e => setMatched(e.target.value === "matched")}>
          <option value="matched">Filing-matched records</option><option value="ledger">All eligible tracker records</option>
        </select></label>
      <p className="mt-2 text-sm text-slate-600">{matched ? "A receipt or expenditure counts when its transaction ID, date and amount match the filing. A transfer can also match a uniquely identified recipient committee’s receipt on the same date for the same amount." : "This subtotal includes the tracker’s eligible records within the filing period, including memo attributions and spending aggregates. Use the filing-matched view to see the amount supported by individual lines."} The difference is the FEC total minus the selected subtotal.</p>
      {shown?.map(c => <CycleTable key={c.cycle} c={c} data={data} matched={matched} />)}
      {!shown?.length && <p>No checked filings are available for this cycle.</p>}
      {data.outsideCycles > 0 && <p>{data.outsideCycles} tracker records fall outside the verified cycles or lack a cycle.</p>}
    </>}
  </section>;
}
