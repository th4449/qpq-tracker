// src/app/admin/login/page.tsx
// Minimal admin login page. Posts the password to /api/admin/login,
// which validates it against ADMIN_PASSWORD and sets an httpOnly
// session cookie. The middleware redirects unauthenticated /admin
// requests here (and returns 404 if ADMIN_PASSWORD is not configured).

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Login",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function AdminLoginPage(
  props: {
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const hasError = searchParams?.error === "1";

  return (
    <main className="max-w-sm mx-auto px-4 py-24">
      <h1 className="text-[14px] font-normal text-[#1A3656] mb-1">
        Admin Login
      </h1>
      <p className="text-[11px] text-[#64748B] mb-6">
        This area is restricted to site editors.
      </p>

      {hasError && (
        <p className="mb-4 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          Incorrect password.
        </p>
      )}

      <form method="POST" action="/api/admin/login" className="space-y-3">
        <label className="block">
          <span className="block text-[11px] text-[#64748B] mb-1">
            Password
          </span>
          <input
            type="password"
            name="password"
            required
            autoFocus
            autoComplete="current-password"
            className="w-full rounded-md border border-[#D9DEE4] px-3 py-2 text-[13px] text-[#1A3656] focus:outline-none focus:ring-2 focus:ring-[#1A3656]/30"
          />
        </label>
        <button
          type="submit"
          className="w-full rounded-md bg-[#10132A] text-white text-[12px] py-2 hover:bg-[#1a1a2e] transition-colors"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
