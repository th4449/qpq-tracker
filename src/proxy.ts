// src/proxy.ts
// Auth guard for all /admin pages and admin mutation API endpoints.
//
// How it works:
// - Access requires an httpOnly session cookie set by POSTing the admin
//   password to /api/admin/login (see src/app/api/admin/login/route.ts).
// - The cookie value is the SHA-256 hash of ADMIN_PASSWORD, so the raw
//   password is never stored in the browser.
// - FAIL CLOSED: if ADMIN_PASSWORD is not configured, every admin path
//   returns 404 (not 401, so the routes are not advertised).
// - Admin mutation API endpoints also accept Authorization: Bearer
//   CRON_SECRET so automated jobs keep working.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "qpq_admin_session";

// SHA-256 hex digest using the Web Crypto API (a global in Node.js, where
// the proxy runs)
async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminPassword = process.env.ADMIN_PASSWORD;

  // Fail closed: no password configured means no admin access at all.
  // 404 (not 401) so we do not advertise that the routes exist.
  if (!adminPassword) {
    return new NextResponse(null, { status: 404 });
  }

  // The login page and login endpoint must be reachable without a session
  if (pathname === "/admin/login" || pathname === "/api/admin/login") {
    return NextResponse.next();
  }

  // Allow automated jobs to call admin APIs with the cron secret
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (
    pathname.startsWith("/api/") &&
    cronSecret &&
    authHeader === `Bearer ${cronSecret}`
  ) {
    return NextResponse.next();
  }

  // Check the session cookie against the hash of the configured password
  const sessionToken = request.cookies.get(SESSION_COOKIE)?.value;
  const expectedToken = await sha256Hex(adminPassword);

  if (sessionToken === expectedToken) {
    return NextResponse.next();
  }

  // Unauthenticated API calls get a bare 404; page requests go to login
  if (pathname.startsWith("/api/")) {
    return new NextResponse(null, { status: 404 });
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/admin/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    // All admin pages (dashboards, login)
    "/admin/:path*",
    // Admin auth endpoint
    "/api/admin/:path*",
    // Admin mutation API endpoints (anomaly/investigation workflow)
    "/api/v1/anomalies/update",
    "/api/v1/anomalies/to-investigation",
    "/api/v1/investigations/update",
  ],
};
