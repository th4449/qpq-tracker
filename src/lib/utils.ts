// src/lib/utils.ts
// Shared utility helpers used across the app.
// `cn` merges Tailwind class names so conditional classes do not collide.

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Format a number as US dollars. Used throughout the app to keep currency
// presentation consistent, per docs/ENGINEERING.md conventions.
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}
