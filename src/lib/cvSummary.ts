// Shared (client + server) helpers for the "Send CV to Client" profile summary.

export interface ClientCvProfile {
  name: string;
  qualification: string;
  experience: string; // e.g. "8.5 years"
  phone: string;
  email: string;
  noticePeriod: string;
  budget: string; // approx budget / expected CTC
  position?: string;
}

export const PROFILE_ROWS: Array<{ key: keyof ClientCvProfile; label: string }> = [
  { key: "name", label: "Name" },
  { key: "position", label: "Proposed Position" },
  { key: "qualification", label: "Qualification" },
  { key: "experience", label: "Years of Experience" },
  { key: "phone", label: "Phone Number" },
  { key: "email", label: "Email ID" },
  { key: "noticePeriod", label: "Notice Period" },
  { key: "budget", label: "Approx. Budget" },
];

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

const PRESENT_RE = /present|till\s*date|to\s*date|current(ly)?|now|ongoing|continuing|onwards/i;

/** Parse one date token into a month index (year*12+month). */
function parseDateToken(tok: string, isEnd: boolean): number | null {
  const t = tok.trim().toLowerCase();
  if (!t) return null;
  if (PRESENT_RE.test(t)) {
    const d = new Date();
    return d.getFullYear() * 12 + d.getMonth();
  }
  // Month name + year: "Jan 2015", "January-2015", "Jan'15"
  let m = t.match(/([a-z]{3,9})\.?[\s,'’-]*(\d{4}|\d{2})\b/);
  if (m) {
    const mon = MONTHS[m[1].slice(0, 4)] ?? MONTHS[m[1].slice(0, 3)];
    if (mon !== undefined) {
      let y = parseInt(m[2], 10);
      if (y < 100) y += y > 50 ? 1900 : 2000;
      return y * 12 + mon;
    }
  }
  // Numeric month/year: "03/2018", "3-2018", "2018-03"
  m = t.match(/\b(\d{1,2})[/.-](\d{4})\b/);
  if (m) return parseInt(m[2], 10) * 12 + Math.min(11, Math.max(0, parseInt(m[1], 10) - 1));
  m = t.match(/\b(\d{4})[/.-](\d{1,2})\b/);
  if (m) return parseInt(m[1], 10) * 12 + Math.min(11, Math.max(0, parseInt(m[2], 10) - 1));
  // Year only
  m = t.match(/\b(19[6-9]\d|20[0-4]\d)\b/);
  if (m) return parseInt(m[1], 10) * 12 + (isEnd ? 11 : 0);
  return null;
}

/** Turn a period string like "Jan 2015 – Present" into [start,end] month indexes. */
function parsePeriod(period: string): [number, number] | null {
  if (!period) return null;
  const p = period
    .replace(/\b(\d{4})\s*-\s*(\d{4})\b/, "$1 to $2") // 2012-2016
    .replace(/([a-z]{3}\.?\s?'?\d{2,4})-([a-z])/i, "$1 to $2"); // Jan'15-Mar'18
  const parts = p
    .split(/\s+-\s+|\s*[–—]\s*|\s+(?:to|till|until|upto|up\s+to)\s+/i)
    .filter(Boolean);
  if (parts.length < 2) return null;
  const start = parseDateToken(parts[0], false);
  const end = parseDateToken(parts.slice(1).join(" "), true);
  if (start === null || end === null || end < start) return null;
  if (end - start > 50 * 12) return null;
  return [start, end];
}

/**
 * Estimate total years of experience.
 * 1) An explicit statement in the CV ("12+ years of experience") wins.
 * 2) Otherwise merge the employment periods (overlaps counted once).
 */
export function estimateExperienceYears(
  rawText: string,
  periods: string[] = [],
): string {
  const text = rawText || "";
  const stated = text.match(
    /(\d{1,2}(?:\.\d{1,2})?)\s*\+?\s*(?:years?|yrs?)\.?\s*(?:of\s+)?(?:total\s+|overall\s+|rich\s+|professional\s+|work\s+|industry\s+|relevant\s+)*(?:experience|exp\.?)/i,
  ) || text.match(/(?:total|overall)\s+experience\s*[:\-–]?\s*(\d{1,2}(?:\.\d{1,2})?)\s*\+?\s*(?:years?|yrs?)/i);
  if (stated) {
    const n = parseFloat(stated[1]);
    if (n > 0 && n < 50) return `${n} years`;
  }

  const ranges = periods.map(parsePeriod).filter(Boolean) as Array<[number, number]>;
  if (ranges.length === 0) return "";
  ranges.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curS, curE] = ranges[0];
  for (let i = 1; i < ranges.length; i++) {
    const [s, e] = ranges[i];
    if (s <= curE + 1) curE = Math.max(curE, e);
    else {
      total += curE - curS + 1;
      [curS, curE] = [s, e];
    }
  }
  total += curE - curS + 1;
  const years = Math.round((total / 12) * 10) / 10;
  return years > 0 ? `${years} ${years === 1 ? "year" : "years"} (approx.)` : "";
}

function esc(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function defaultClientSubject(p: ClientCvProfile): string {
  const bits = [p.position, p.qualification, p.experience].filter(Boolean).join(" | ");
  return `CV Submission: ${p.name || "Candidate"}${bits ? ` – ${bits}` : ""} – Nestki Consulting`;
}

export function defaultClientNote(recipientName = ""): string {
  return `Dear ${recipientName || "Sir/Madam"},\n\nGreetings from Nestki Consulting.\n\nPlease find below the profile summary of a candidate for your consideration. The detailed CV is attached for your review.\n\nKindly let us know your feedback or a suitable time for the interview.`;
}

/** Plain-text version (used for the text part and the Copy button). */
export function buildClientCvText(p: ClientCvProfile, note: string, signature: string): string {
  const rows = PROFILE_ROWS.filter((r) => r.key !== "position" || p.position)
    .map((r) => `${r.label.padEnd(20)}: ${p[r.key] || "-"}`)
    .join("\n");
  return `${note.trim()}\n\nCANDIDATE PROFILE\n${rows}\n\n${signature.trim()}`;
}

/** HTML email: note, profile table, signature. Inline styles for mail clients. */
export function buildClientCvHtml(p: ClientCvProfile, note: string, signature: string): string {
  const td = "padding:8px 12px;border:1px solid #cbd5e1;font-size:13px;vertical-align:top;";
  const rows = PROFILE_ROWS.filter((r) => r.key !== "position" || p.position)
    .map(
      (r, i) =>
        `<tr style="background:${i % 2 ? "#f8fafc" : "#ffffff"}"><td style="${td}font-weight:600;color:#334155;width:190px;">${esc(r.label)}</td><td style="${td}color:#0f172a;">${esc(p[r.key] || "-")}</td></tr>`,
    )
    .join("");
  const para = (s: string) => esc(s).replace(/\n/g, "<br/>");
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;line-height:1.55;max-width:640px;">
<p style="font-size:14px;margin:0 0 16px 0;">${para(note.trim())}</p>
<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;max-width:620px;margin:0 0 18px 0;">
<tr><td colspan="2" style="${td}background:#1e3a8a;color:#ffffff;font-weight:700;letter-spacing:.04em;">CANDIDATE PROFILE</td></tr>
${rows}
</table>
<p style="font-size:13px;margin:0;color:#334155;">${para(signature.trim())}</p>
</div>`;
}
