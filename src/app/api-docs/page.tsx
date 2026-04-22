// src/app/api-docs/page.tsx
// API documentation page — describes all public REST API endpoints.
// Placeholder for Stage 8.

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Documentation",
  description: "Public REST API documentation for the Quid Pro Quo Tracker.",
};

export default function ApiDocsPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-4">API Documentation</h1>
      <p className="text-[14px] text-[#64748B] mb-6">
        The Quid Pro Quo Tracker provides a public REST API for journalists,
        researchers, and watchdog organizations to query the database
        programmatically. All endpoints require an API key passed in the
        x-api-key header and are rate-limited to 100 requests per minute.
      </p>
      <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3 mt-8">Available Endpoints</h2>
      <div className="space-y-4">
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/entities</p>
          <p className="text-[#64748B] mt-1">Paginated list of entities with optional type and search filters.</p>
        </div>
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/entities/[id]</p>
          <p className="text-[#64748B] mt-1">Single entity with all connections embedded.</p>
        </div>
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/donations</p>
          <p className="text-[#64748B] mt-1">Paginated donations with donor, recipient, amount, and date filters.</p>
        </div>
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/outcomes</p>
          <p className="text-[#64748B] mt-1">Paginated policy outcomes with type, status, and date filters.</p>
        </div>
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/relationships</p>
          <p className="text-[#64748B] mt-1">Paginated relationships with entity and type filters.</p>
        </div>
        <div className="p-4 bg-white border border-[#D9DEE4] shadow-sm rounded-lg">
          <p className="font-mono text-sm text-[#64748B]">GET /api/v1/search</p>
          <p className="text-[#64748B] mt-1">Cross-entity search with a query parameter.</p>
        </div>
      </div>
      <p className="text-[#64748B] mt-8 text-sm">
        Full documentation with example requests, response schemas, and curl
        commands will be added in a future update.
      </p>
    </div>
  );
}
