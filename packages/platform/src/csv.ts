/** One cell of a CSV file. A spreadsheet runs a cell that starts with = + - or @ as a formula, so such text gets a quote mark in front. */
export function csvCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' && /^[\s\u0000\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(v) ? `'${v}` : String(v);
  return /["',;\t\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
/** The mark at the start tells Excel that the file is UTF-8, so Arabic stays readable. */
export const csvFile = (head: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string => `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
