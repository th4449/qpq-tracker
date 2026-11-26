import type { DataCenterStudy } from "@/lib/data-centers";
import { listStudyReleases } from "@/lib/data-center-releases";

export const POLICY_VERIFIED_ON = "2026-11-26";

export async function studyScope(study: DataCenterStudy, refreshedAt: string) {
  const methodologyVersion = study.methodology_version ?? "legacy-cache-318";
  const utcTimestamp = (value: string) => value.replace(" ", "T").replace(/\+00(?::00)?$/, "Z");
  const releases = await listStudyReleases();
  const release = releases.find((item) =>
    item.basis === "transaction_ledger"
    && item.scope.cache_refreshed_at
    && utcTimestamp(item.scope.cache_refreshed_at) === utcTimestamp(refreshedAt)
    && item.scope.methodology_version === methodologyVersion
    && Number(item.totals.amount) === study.totals.amount
    && item.totals.rows === study.totals.rows,
  );
  return {
    basis: "rolling_study_cache",
    releaseId: release?.release_id ?? null,
    refreshedAt,
    policyVerifiedOn: POLICY_VERIFIED_ON,
    methodologyVersion,
    observedDates: { first: study.totals.first_date, last: study.totals.last_date },
    windowStartInclusive: "2023-01-01",
    contributions: "Tracked all-issue contributions by selected companies and PACs in covered state filings",
    exclusions: [
      "Internal transfers and receipts into tracked payer entities",
      "Conduit memo lines",
      "Individual payers and designated counterweights",
    ],
    lobbying: "Whole-filing client amounts on loaded filings since 2023 mentioning data centers",
    votes: "Loaded member rows, with variable coverage by roll and jurisdiction",
  };
}
