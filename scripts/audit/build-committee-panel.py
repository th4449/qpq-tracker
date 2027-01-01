"""Refresh the panel's checked FEC baseline. Run with FEC_API_KEY in the environment.
Use only the current periodic Form 3X for each period. Stop on unfamiliar formats,
missing periods, or inconsistent control totals before publishing the snapshot.
"""
import argparse
import datetime as dt
import json
import os
import re
import tempfile
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
COMMITTEE = "C00835959"


def require(test, message):
    if not test:
        raise ValueError(message)


def cents(value):
    require(value is not None, "Missing filing amount")
    scaled = Decimal(str(value or 0)) * 100
    require(scaled == scaled.to_integral_value(), "Fractional cent")
    return int(scaled)


def api(route, **params):
    result = []
    page = 1
    while True:
        query = urlencode(dict(params, page=page, per_page=100, api_key=os.environ["FEC_API_KEY"]))
        with urlopen("https://api.open.fec.gov/v1/" + route + "/?" + query, timeout=45) as response:
            batch = json.load(response, parse_float=Decimal)
        result.extend(batch["results"])
        if page >= batch["pagination"]["pages"]:
            require(len(result) == batch["pagination"]["count"], "Incomplete FEC response")
            return result
        page += 1


def iso(raw):
    return dt.datetime.strptime(raw, "%Y%m%d").date().isoformat()


def read_report(report):
    number = report["file_number"]
    require(report["report_form"] == "Form 3X" and report["committee_id"] == COMMITTEE, "Wrong filer or form")
    require(report["fec_url"] == f"https://docquery.fec.gov/dcdev/posted/{number}.fec", "Unexpected filing URL")
    with urlopen(report["fec_url"], timeout=45) as response:
        lines = [line.rstrip("\r").split("\x1c") for line in response.read().decode("cp1252", errors="replace").split("\n") if line.strip()]
    require(lines[0][0] == "HDR" and lines[0][2] in ("8.4", "8.5"), "Unreviewed electronic filing version")
    form = lines[1]
    require(form[0] in ("F3XN", "F3XA", "F3XT") and form[1] == COMMITTEE, "Filing identity mismatch")
    for idx, field in [(23, "total_receipts_period"), (25, "total_disbursements_period"),
                       (28, "debts_owed_by_committee"), (30, "individual_unitemized_contributions_period"),
                       (50, "transfers_to_affiliated_committee_period"), (52, "independent_expenditures_period")]:
        require(cents(form[idx]) == cents(report[field]), f"Form 3X control mismatch: {number} {field}")
    totals = dict(A=0, B=0, E=0)
    count = dict(A=0, B=0, E=0)
    transfers = 0
    debts = []
    matches = []
    # Preserve the committee's filing IDs. Do not publish contributor addresses.
    for fields in lines[2:]:
        code = fields[0]
        if code == "TEXT":
            continue
        require(fields[1] == COMMITTEE, "Schedule filer mismatch")
        if code == "SD10":
            debts.append([cents(v) for v in fields[16:20]])  # opening, incurred, paid, closing
            continue
        require(re.fullmatch(r"S[AB][0-9]+[A-Z]*|SE", code), f"Unreviewed schedule in {number}: {code}")
        schedule = code[1]
        memo = fields[41 if schedule == "B" else 42].upper() == "X"
        amount = cents(fields[20])
        if not memo:
            totals[schedule] += amount
            count[schedule] += 1
            if code in ("SB22", "SB23"):
                transfers += amount
        if schedule in ("A", "E") or code in ("SB22", "SB23"):
            date = (fields[21] or fields[19]) if schedule == "E" else fields[19]
            name = fields[6] or ", ".join(part for part in fields[7:9] if part)
            item = dict(schedule=schedule, transaction=fields[2], date=iso(date), cents=amount, name=name)
            if memo:
                item["memo"] = True
            if schedule == "B":
                item["payee"] = fields[6]
            matches.append(item)
    require(totals["A"] == cents(form[23]) - cents(form[30]), f"Itemized receipts differ from summary in {number}")
    require(totals["E"] == cents(form[52]), f"Schedule E differs from line 24 in {number}")
    require(transfers == cents(form[50]) + cents(form[51]), f"Transfers differ in {number}")
    require(sum(row[3] for row in debts) == cents(form[28]), f"Debt balance differs in {number}")
    return dict(file=number, start=report["coverage_start_date"][:10], end=report["coverage_end_date"][:10],
                filed=report["receipt_date"][:10], amended=report["amendment_indicator"] == "A", pdf=report["pdf_url"],
                totals=totals, counts=count, transfers=transfers, summaryDisbursements=cents(form[25]),
                unitemizedReceipts=cents(form[30]), debt=debts, lines=matches)


def build(cycle):
    totals, = api("committee/" + COMMITTEE + "/totals", cycle=cycle)
    reports = sorted((r for r in api("reports/pac-party", cycle=cycle, committee_id=COMMITTEE) if r["most_recent"]),
                     key=lambda r: r["coverage_start_date"])
    periods = [read_report(r) for r in reports]
    require(periods and periods[0]["start"] == totals["coverage_start_date"][:10] and
            periods[-1]["end"] == totals["coverage_end_date"][:10], "Incomplete report coverage")
    for first, second in zip(periods, periods[1:]):
        require(dt.date.fromisoformat(first["end"]) + dt.timedelta(days=1) == dt.date.fromisoformat(second["start"]), "Gap or overlapping periods")
    checks = {"receipts": sum(p["totals"]["A"] + p["unitemizedReceipts"] for p in periods),
              "disbursements": sum(p["summaryDisbursements"] for p in periods),
              "independent_expenditures": sum(p["totals"]["E"] for p in periods),
              "last_debts_owed_by_committee": sum(d[3] for d in periods[-1]["debt"])}
    for field, amount in checks.items():
        require(amount == cents(totals[field]), f"Cycle summary mismatch for {cycle} {field}")
    return dict(cycle=cycle, reports=periods)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "src/lib/reconciliation/fairshake.json")
    args = parser.parse_args()
    committee, = api("committee/" + COMMITTEE)
    payees = {}
    for committee_id in ("C00836221", "C00848440"):
        affiliate, = api("committee/" + committee_id)
        payees[affiliate["name"].upper()] = committee_id
    snapshot = dict(payees=payees, committee=COMMITTEE, checked=dt.datetime.now(dt.timezone.utc).date().isoformat(),
                    cycles=[build(c) for c in sorted(set(committee["cycles"]))])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=args.output.parent, delete=False) as out:
        # Keep each report and transaction separately inspectable in the diff.
        out.write(json.dumps(snapshot, separators=(",", ":")).replace('{"file":', '\n{"file":').replace('{"schedule":', '\n{"schedule":') + "\n")
    Path(out.name).replace(args.output)
