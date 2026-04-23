// src/components/layout/BackLink.tsx
// Simple back-to-home navigation link, used on sub-pages
// so users can easily return to the main dashboard.

"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";

export function BackLink({ href = "/", label = "Back to Home" }: { href?: string; label?: string }) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-2 mb-5">
      <button
        onClick={() => router.back()}
        className="text-[12px] text-[#64748B] hover:text-[#10132A] transition-colors flex items-center gap-1"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="opacity-50">
          <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back
      </button>
      <span className="text-[10px] text-[#D9DEE4]">|</span>
      <Link
        href={href}
        className="text-[12px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
      >
        {label}
      </Link>
    </div>
  );
}
