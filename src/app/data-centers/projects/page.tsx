import Link from "next/link";
import { projectPilot } from "@/lib/data-center-projects";

export const metadata = { title: "Data center project pilot" };

export default function ProjectPilotPage() {
  return (
    <div className="max-w-4xl mx-auto">
      <Link href="/data-centers" className="text-sm text-[#2563EB]">&larr; Data center study</Link>
      <h1 className="mt-4 mb-3 text-3xl font-display">Data center project pilot</h1>
      <p className="mb-5 text-sm text-[#475569]">
        {projectPilot.projects.length} projects across six states. Evidence reviewed {projectPilot.verifiedOn}.
        Jurisdiction-level decisions give policy context. Project links identify the campus in the evidence.
      </p>
      <div className="flex flex-wrap gap-4 text-sm text-[#2563EB]">
        <Link href="/api/v1/data-centers/projects" className="underline">Project data (JSON)</Link>
        <a href="/data-center-coverage/2026-11-26.csv" className="underline" download>Jurisdiction coverage (CSV)</a>
      </div>
      {projectPilot.projects.map((project) => {
        const sources = new Map(project.evidence.map((record) => [record.id, record]));
        return (
          <article key={project.id} id={project.id} className="border border-[#D9DEE4] rounded-lg bg-white my-5 p-5">
            <h2 className="text-xl font-display">{project.name}</h2>
            <p className="mt-1 text-sm text-[#475569]">{project.locality}, {project.jurisdiction}</p>
            <ul className="my-3 space-y-1 text-sm">
              {project.phases.map((phase) => (
                <li key={phase.id} id={phase.id}>
                  {phase.name} · {phase.lifecycle.replaceAll("_", " ")} · {phase.observedOn}
                </li>
              ))}
            </ul>
            <ul className="my-3 space-y-1 text-sm">
              {project.roles.map((role) => (
                <li key={`${role.entity}-${role.phaseId ?? project.id}-${role.role}`}>
                  <a className="text-[#2563EB] hover:underline" href={sources.get(role.evidenceId)?.url}>{role.entity}</a>
                  {" "}· {role.role.replaceAll("_", " ")} · observed {role.observedOn}
                </li>
              ))}
              {project.decisions.map((record) => (
                <li key={`${record.date}-${record.label}`}>
                  <span className="text-[#475569]">{record.date} · {record.scope} · </span>
                  <a className="text-[#2563EB] hover:underline" href={sources.get(record.evidenceId)?.url}>{record.label}</a>
                </li>
              ))}
            </ul>
            {project.capacityMw.map(({ measurement, basis, note }) => (
              <p key={basis} className="my-1 text-sm">
                {basis.replaceAll("_", " ")} · {measurement.value === null ? measurement.disclosure : `${measurement.value.toLocaleString("en-US")} MW`}. {note}
              </p>
            ))}
            {project.amountsUsd.map(({ measurement, basis, note }) => (
              <p key={basis} className="my-1 text-sm">
                {basis.replaceAll("_", " ")} · {measurement.value === null ? measurement.disclosure : measurement.value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}. {note}
              </p>
            ))}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-[#2563EB]">Evidence and missing records</summary>
              <ul className="mt-2 list-disc pl-5">
                {project.evidence.map((source) => (
                  <li key={source.id}><a href={source.url} className="text-[#2563EB] hover:underline">{source.title}</a> · {source.locator}</li>
                ))}
              </ul>
              {project.gaps.map((gap) => <p key={gap} className="mt-2 text-[#475569]">{gap}</p>)}
            </details>
          </article>
        );
      })}
    </div>
  );
}
