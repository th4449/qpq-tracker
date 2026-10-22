// src/app/api/admin/login/route.ts
// Handles the admin login form POST. Checks the submitted password
// against process.env.ADMIN_PASSWORD (server-side only) and, on success,
// sets an httpOnly session cookie containing the SHA-256 hash of the
// password. The middleware (src/middleware.ts) validates that cookie on
// every /admin request.
//
// FAIL CLOSED: if ADMIN_PASSWORD is not configured this endpoint
// returns 404, same as the middleware.

import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const SESSION_COOKIE = "qpq_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

// Constant-time comparison of two strings via their SHA-256 digests
// (hashing first also avoids leaking length differences)
function safeEqual(a: string, b: string): boolean {
  const da = createHash("sha256").update(a).digest();
  const db = createHash("sha256").update(b).digest();
  return timingSafeEqual(da, db);
}

export async function POST(request: NextRequest) {
  const adminPassword = process.env.ADMIN_PASSWORD;

  // Fail closed when no password is configured
  if (!adminPassword) {
    return new NextResponse(null, { status: 404 });
  }

  let submitted = "";
  try {
    const formData = await request.formData();
    submitted = String(formData.get("password") ?? "");
  } catch {
    submitted = "";
  }

  const loginUrl = new URL("/admin/login", request.nextUrl.origin);

  if (!submitted || !safeEqual(submitted, adminPassword)) {
    loginUrl.searchParams.set("error", "1");
    return NextResponse.redirect(loginUrl, { status: 303 });
  }

  // Success: set the session cookie and send the user to the dashboard
  const response = NextResponse.redirect(
    new URL("/admin/anomalies", request.nextUrl.origin),
    { status: 303 }
  );
  response.cookies.set(SESSION_COOKIE, sha256Hex(adminPassword), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
