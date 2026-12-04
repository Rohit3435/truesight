/** Known user errors are actionable. Provider payloads, IDs and traces stay server-side. */
export function publicError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/auth|sign in|session.*expired/i.test(message)) return "Please sign in again to continue.";
  if (/invalid .*public profile|one profile URL|https|unsupported format|4 MB|empty|invalid (PDF|office|RTF)|binary content|Upload no more|combined upload size|shorter|too long|Attach at least|Upload a job description|No readable text/i.test(message)) return message;
  if (/quota|credits|billing|permission/i.test(message)) return "New profile collection is temporarily unavailable. Available saved information can still be used.";
  if (/rate.limit|429|cooldown|temporarily|timed out/i.test(message)) return "Analysis is temporarily busy. Please try again shortly; your available information will be reused.";
  if (/not configured|migration|search is unavailable/i.test(message)) return "Analysis is temporarily unavailable. Please try again later.";
  if (/no public evidence|No usable|No relevant|insufficient/i.test(message)) return "This profile did not return enough public information to prepare a report.";
  if (/expired|not found/i.test(message)) return "This analysis is unavailable or has expired. Please return to the scan form.";
  if (/source validation|citation|incomplete|invalid.*JSON/i.test(message)) return "The report could not be verified against its sources. Please try again shortly.";
  return "Your analysis could not be completed. Please try again shortly.";
}
