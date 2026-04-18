// src/app/api/v1/health/route.ts
// Simple health-check endpoint. Returns a JSON object so monitoring tools
// and deployment checks can confirm the API layer is reachable.
// Also a working example of how other v1 routes should be structured.

import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "qpq-tracker",
    version: "v1",
    timestamp: new Date().toISOString(),
  });
}
