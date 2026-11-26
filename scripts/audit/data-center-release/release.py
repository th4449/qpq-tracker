#!/usr/bin/env python3
"""Build and independently verify the public data center study CSV release."""
import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
import tempfile
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PUBLIC = ROOT / "public" / "data-center-releases"
RELEASE_ID = re.compile(r"dc-\d{4}-\d{2}-\d{2}-[a-f0-9]{16}")

TABLE_COLUMNS = {
    "transactions": "id donor_id recipient_id family st date amount source source_url stored_type reporting_side money_type purpose_evidence_id source_row_key filing_id filing_version reported_recipient_account reported_filer_name superseded_filing mirror_source_row_key exclusion_reason",
    "filings": "source source_url reporting_side filing_id filing_version superseded_filing",
    "entities": "id name type fec_committee_id payer_family",
    "affiliations": "id source_entity_id target_entity_id relationship_type date source_url",
    "outcomes": "id title type date status official_url jurisdiction slug action_kind binding_force latest_action_date latest_action verified_on prior_event later_event evidence_locator",
    "outcome-evidence": "id source_entity_id target_outcome_id relationship_type date source_url evidence_type",
    "member-votes": "id outcome_id member_entity_id chamber congress session roll_number vote_date vote_position source_url question",
    "roll-calls": "outcome_id chamber congress session roll_number vote_date question source_url loaded_rows scope",
    "lobbying-filings": "id filing_uuid source_url filing_type filing_year filing_period amount client_entity_id registrant_entity_id superseded_by_amendment excluded_reason",
    "state-totals": "state amount rows loaded_member_votes",
    "payer-audit": "family amount rows states",
}


def csv_bytes(table, rows):
    file = io.StringIO(newline="")
    writer = csv.DictWriter(file, fieldnames=TABLE_COLUMNS[table].split(), lineterminator="\r\n")
    writer.writeheader()
    writer.writerows(rows)
    return file.getvalue().encode()


def parse_csv(data):
    return list(csv.DictReader(io.StringIO(data.decode(), newline="")))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode()


def total_amount(rows):
    return str(sum((Decimal(row["amount"] or "0") for row in rows), Decimal("0.00")))


def group_by(rows, key):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row[key]].append(row)
    return grouped


def get_rolls(votes):
    keys = ["outcome_id", "chamber", "congress", "session", "roll_number", "vote_date"]
    rolls = defaultdict(list)
    for vote in votes:
        if vote["roll_number"] not in ("", None):
            rolls[tuple(str(vote[key]) if vote[key] is not None else "" for key in keys)].append(vote)
    return [
        dict(zip(keys, key), question=next((v["question"] for v in members if v["question"]), ""),
             source_url=next((v["source_url"] for v in members if v["source_url"]), ""),
             loaded_rows=len(members), scope="loaded_members")
        for key, members in sorted(rolls.items())
    ]


def state_totals(included, outcomes, votes):
    jurisdictions = {row["id"]: row["jurisdiction"] for row in outcomes}
    vote_counts = defaultdict(int)
    for row in votes:
        vote_counts[jurisdictions[row["outcome_id"]]] += 1
    return [
        dict(state=state, amount=total_amount(rows), rows=len(rows), loaded_member_votes=vote_counts[state])
        for state, rows in sorted(group_by(included, "st").items())
    ]


def calculate(tables, basis):
    if basis == "state_aggregate":
        states = tables["state-totals"]
        payers = tables["payer-audit"]
        return {
            "amount": total_amount(states),
            "rows": sum(int(s["rows"]) for s in states),
            "states": len(states),
            "families": len(payers),
            "audit_display_amount": total_amount(payers),
        }
    included = [row for row in tables["transactions"] if not row["exclusion_reason"]]
    votes = tables["member-votes"]
    outcomes = tables["outcomes"]
    lobby = [row for row in tables["lobbying-filings"] if not row["superseded_by_amendment"] and not row["excluded_reason"]]
    dates = [row["date"] for row in included]
    people = {row["id"] for row in tables["entities"] if row["type"] == "person"}
    recipients = {row["recipient_id"] for row in included}
    return {
        "amount": total_amount(included),
        "rows": len(included),
        "states": len({row["st"] for row in included}),
        "families": len({row["family"] for row in included}),
        "donors": len({row["donor_id"] for row in included}),
        "recipients": len(recipients),
        "politicians": len(people & recipients),
        "first_date": min(dates, default=None),
        "last_date": max(dates, default=None),
        "outcomes": len(outcomes),
        "outcomes_enacted": sum(row["status"] == "enacted" for row in outcomes),
        "votes": len(votes),
        "voters": len({row["member_entity_id"] for row in votes if row["member_entity_id"]}),
        "lda_filings": len(lobby),
        "lda_amount": total_amount(lobby),
    }


def require_totals(actual, expected):
    for key, value in actual.items():
        other = expected[key]
        if key in {"amount", "lda_amount", "audit_display_amount"}:
            value, other = Decimal(value), Decimal(other or "0")
        if value != other:
            raise ValueError(f"{key}: recomputed {value}, expected {other}")


def write_release(base, scope, basis, tables, totals):
    files = {f"{table}.csv": csv_bytes(table, rows) for table, rows in tables.items()}
    descriptors = {
        f"{table}.csv": {"sha256": sha(files[f"{table}.csv"]), "rows": len(rows)}
        for table, rows in tables.items()
    }
    body = {"schema_version": 1, "basis": basis, "scope": scope, "totals": totals, "files": descriptors}
    release_id = f"dc-{scope['read_at'][:10]}-{sha(json_bytes(body))[:16]}"
    root = base / release_id
    manifest = json_bytes({"release_id": release_id, **body})
    base.mkdir(parents=True, exist_ok=True)
    if root.exists():
        if (root / "manifest.json").read_bytes() != manifest:
            raise ValueError(f"Refusing to replace existing release {release_id}")
        verify_release(root)
        return root
    with tempfile.TemporaryDirectory(dir=base, prefix=".build-") as temp:
        staged = Path(temp) / release_id
        staged.mkdir()
        for filename, content in files.items():
            (staged / filename).write_bytes(content)
        (staged / "manifest.json").write_bytes(manifest)
        verify_release(staged)
        try:
            staged.rename(root)
        except OSError:
            if not root.is_dir() or (root / "manifest.json").read_bytes() != manifest:
                raise
            verify_release(root)
    return root


def verify_release(root):
    manifest = json.loads((root / "manifest.json").read_bytes())
    body = {key: value for key, value in manifest.items() if key != "release_id"}
    expected_id = f"dc-{manifest['scope']['read_at'][:10]}-{sha(json_bytes(body))[:16]}"
    if not RELEASE_ID.fullmatch(root.name) or root.name != expected_id or manifest["release_id"] != expected_id:
        raise ValueError("Release manifest identity mismatch")
    basis = manifest["basis"]
    if basis == "state_aggregate":
        required = {"state-totals", "payer-audit"}
    elif basis == "transaction_ledger":
        required = set(TABLE_COLUMNS) - {"payer-audit"}
    else:
        raise ValueError(f"Unknown release basis: {basis}")
    if set(manifest["files"]) != {f"{table}.csv" for table in required}:
        raise ValueError("Release inventory mismatch")
    tables = {}
    for filename, info in manifest["files"].items():
        data = (root / filename).read_bytes()
        if sha(data) != info["sha256"]:
            raise ValueError(f"Checksum mismatch for {filename}")
        table = filename.removesuffix(".csv")
        rows = parse_csv(data)
        if len(rows) != info["rows"] or data != csv_bytes(table, rows):
            raise ValueError(f"Invalid CSV schema or row count for {filename}")
        if "id" in TABLE_COLUMNS[table].split() and len({row["id"] for row in rows}) != len(rows):
            raise ValueError(f"Duplicate source IDs in {filename}")
        tables[table] = rows
    actual = calculate(tables, basis)
    require_totals(actual, manifest["totals"])
    if basis == "transaction_ledger":
        included = [row for row in tables["transactions"] if not row["exclusion_reason"]]
        if csv_bytes("state-totals", state_totals(included, tables["outcomes"], tables["member-votes"])) != (
            root / "state-totals.csv"
        ).read_bytes():
            raise ValueError("State totals do not match the release ledger")
        if csv_bytes("roll-calls", get_rolls(tables["member-votes"])) != (root / "roll-calls.csv").read_bytes():
            raise ValueError("Roll calls do not match member rows")
    return actual


def freeze_export(records, output):
    tables = {record["table"]: record["data"] for record in records}
    context = tables.pop("context")
    tables["roll-calls"] = get_rolls(tables["member-votes"])
    included = [row for row in tables["transactions"] if not row["exclusion_reason"]]
    tables["state-totals"] = state_totals(included, tables["outcomes"], tables["member-votes"])
    totals = calculate(tables, "transaction_ledger")
    require_totals(totals, context["totals"])
    scope = context["scope"]
    scope["coverage_exceptions"] = {
        field: sum(not row[field] for row in included)
        for field in ["source_url", "source_row_key", "reporting_side", "filing_id",
                      "filing_version", "reported_recipient_account"]
    }
    return write_release(output, scope, "transaction_ledger", tables, totals)


def export_release(output):
    result = subprocess.run(
        ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-f", str(HERE / "export.sql")],
        stdout=subprocess.PIPE, text=True, check=True,
    )
    records = [json.loads(line, parse_float=Decimal) for line in result.stdout.splitlines()]
    return freeze_export(records, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    verify = commands.add_parser("verify")
    verify.add_argument("release", type=Path)
    export = commands.add_parser("export")
    export.add_argument("--output", type=Path, default=PUBLIC)
    args = parser.parse_args()
    if args.command == "export":
        print(export_release(args.output))
    else:
        print(json.dumps(verify_release(args.release), indent=2))


if __name__ == "__main__":
    main()
