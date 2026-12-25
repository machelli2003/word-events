/** Cells that start like a formula get a leading apostrophe so Excel shows them as text. */
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (columns: { key: string; label: string; money?: boolean }[], rows: Record<string, any>[]) =>
  "\uFEFF" +
  [columns.map((c) => cell(c.label + (c.money ? " (GHS)" : ""))), ...rows.map((r) => columns.map((c) => cell(c.money && r[c.key] != null ? Number((r[c.key] / 100).toFixed(2)) : r[c.key])))]
    .map((r) => r.join(","))
    .join("\r\n");
