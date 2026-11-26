import Link from "next/link";
import { listStudyReleases } from "@/lib/data-center-releases";
import { fmtMoney, fmtNum } from "@/lib/data-centers";

export const metadata = { title: "Data center study releases" };

export default async function StudyReleasesPage() {
  const releases = await listStudyReleases();

  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/data-centers" className="text-sm text-[#2563EB]">&larr; Data center study</Link>
      <h1 className="mt-4 mb-3 text-3xl font-display">Data center study releases</h1>
      <p className="mb-6 text-sm text-[#475569]">
        Each release preserves a dated observation of selected all-issue contributions. The
        study dashboard uses the rolling cache. Download the manifest for the scope and file checksums.
      </p>
      {releases.map((release) => (
        <article key={release.release_id} className="border border-[#D9DEE4] rounded-lg bg-white mb-4 p-5">
          <h2 className="font-semibold">{release.scope.read_at.slice(0, 10)} · {release.basis === "state_aggregate" ? "Historical aggregates" : "Transaction ledger"}</h2>
          <p className="mt-2 text-sm">
            {fmtMoney(Number(release.totals.amount))} in tracked contributions across {fmtNum(release.totals.rows)} rows
          </p>
          {release.scope.notes && <p className="mt-2 text-sm text-[#475569]">{release.scope.notes}</p>}
          <ul className="mt-3 flex gap-4 flex-wrap text-sm text-[#2563EB]">
            <li><Link href={`/api/v1/data-centers/releases/${release.release_id}`}>Manifest</Link></li>
            {Object.keys(release.files).map((name) => (
              <li key={name}>
                <a href={`/data-center-releases/${release.release_id}/${name}`} download>{name}</a>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
