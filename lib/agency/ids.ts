// Takroriy bajarilishdan himoya: bir xil buyruq bir kunda bir marta topshiriq bo'ladi.
import { createHash } from "node:crypto";

export function idempotencyKey(...parts: (string | number | null | undefined)[]): string {
  const norm = parts.map((p) => String(p ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|");
  return createHash("sha256").update(norm).digest("hex").slice(0, 32);
}

/** Toshkent sanasi YYYY-MM-DD (UTC+5, yozgi vaqt yo'q) */
export function tashkentDate(d = new Date()): string {
  return new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);
}
