import { z } from "zod";
import records from "@/data/data-center-projects/pilot.json";

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const day = z.iso.date();
const publicUrl = z.url({ protocol: /^https$/ });
const lifecycle = z.enum(["proposed", "approved", "contracted", "under_construction", "construction_complete", "operating", "voided", "unknown"]);
const evidence = z.object({
  id,
  title: z.string(),
  url: publicUrl,
  locator: z.string().min(1),
  verifiedOn: day,
});

const phase = z.object({
  id,
  name: z.string(),
  lifecycle,
  observedOn: day,
  evidenceId: id,
});

const role = z.object({
  entity: z.string(),
  role: z.enum(["owner", "developer", "operator", "tenant", "serving_utility", "proposed_utility", "applicant"]),
  phaseId: id.optional(),
  effectiveFrom: day.nullable(),
  effectiveTo: day.nullable(),
  observedOn: day,
  evidenceId: id,
});

const known = z.object({
  disclosure: z.literal("public"),
  value: z.number().nonnegative(),
  evidenceId: id,
});

const unknown = z.object({
  disclosure: z.enum(["unknown", "redacted", "confidential", "not_applicable"]),
  value: z.null(),
  evidenceId: id.optional(),
});

const capacity = z.object({
  measurement: z.union([known, unknown]),
  basis: z.enum(["it_load", "facility_demand", "contract_demand", "generation_supply", "interconnection", "unspecified"]),
  lifecycle,
  observedOn: day,
  phaseId: id.optional(),
  note: z.string(),
});

const fiscal = z.object({
  measurement: z.union([known, unknown]),
  basis: z.enum(["modeled_rebate", "authorized_incentive", "realized_rebate", "ratepayer_cost", "capital_investment"]),
  period: z.string().nullable(),
  payer: z.string().nullable(),
  beneficiary: z.string().nullable(),
  note: z.string(),
});

const decision = z.object({
  kind: z.enum(["permit", "subsidy", "tariff", "siting", "decision", "advocacy"]),
  scope: z.enum(["project", "jurisdiction"]),
  date: day,
  label: z.string(),
  evidenceId: id,
});

const project = z.object({
  id,
  jurisdiction: z.string().regex(/^[A-Z]{2}$/),
  name: z.string(),
  locality: z.string(),
  phases: z.array(phase).min(1),
  roles: z.array(role),
  capacityMw: z.array(capacity),
  amountsUsd: z.array(fiscal),
  decisions: z.array(decision),
  evidence: z.array(evidence).min(1),
  gaps: z.array(z.string()),
}).superRefine((project, ctx) => {
  const evidenceIds = new Set(project.evidence.map((record) => record.id));
  const phaseIds = new Set(project.phases.map((phase) => phase.id));
  if (evidenceIds.size !== project.evidence.length || phaseIds.size !== project.phases.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate evidence or phase ID" });
  }
  const evidenceReferences = [
    ...project.phases, ...project.roles, ...project.decisions,
    ...project.capacityMw.map((record) => record.measurement),
    ...project.amountsUsd.map((record) => record.measurement),
  ];
  if (evidenceReferences.some(({ evidenceId }) => evidenceId && !evidenceIds.has(evidenceId))) {
    ctx.addIssue({ code: "custom", message: "Unknown evidence ID" });
  }
  if ([...project.roles, ...project.capacityMw].some(({ phaseId }) => phaseId && !phaseIds.has(phaseId))) {
    ctx.addIssue({ code: "custom", message: "Unknown phase ID" });
  }
  if (project.roles.some((role) => role.effectiveFrom && role.effectiveTo && role.effectiveFrom > role.effectiveTo)) {
    ctx.addIssue({ code: "custom", message: "Role end date precedes start date" });
  }
});

export const projectPilotSchema = z.object({
  version: id,
  verifiedOn: day,
  projects: z.array(project),
}).refine(({ projects }) => new Set(projects.map(({ id }) => id)).size === projects.length, "Duplicate campus ID");

export const projectPilot = projectPilotSchema.parse(records);
