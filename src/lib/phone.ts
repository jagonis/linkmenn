/**
 * Uganda phone-number normalizer.
 * Always coerces input to the canonical "+256XXXXXXXXX" format.
 *
 * Examples:
 *   "0771496814"      -> "+256771496814"
 *   "256771496814"    -> "+256771496814"
 *   "+256 771 496 814"-> "+256771496814"
 *   "771496814"       -> "+256771496814"
 *   ""                -> ""
 */
export function normalizeUgPhone(input: string): string {
  if (!input) return "";
  // Strip everything except digits and a leading +
  let s = String(input).trim().replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = "+" + s.slice(1).replace(/\+/g, "");
  else s = s.replace(/\+/g, "");

  // Already +256...
  if (s.startsWith("+256")) return "+" + s.slice(1).replace(/\D/g, "").replace(/^256/, "256");

  const digits = s.replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("256")) return "+" + digits;
  if (digits.startsWith("0")) return "+256" + digits.slice(1);
  // 9 digits assumed local without leading 0 (e.g. "771496814")
  if (digits.length === 9) return "+256" + digits;
  // Fallback: prepend +256
  return "+256" + digits;
}

/** Pretty display: "+256 771 496 814" */
export function formatUgPhone(input: string): string {
  const n = normalizeUgPhone(input);
  if (!n.startsWith("+256") || n.length < 5) return n;
  const rest = n.slice(4);
  return `+256 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`.trim();
}
