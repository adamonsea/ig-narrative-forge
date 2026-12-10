/**
 * One safe CSV cell: values that a spreadsheet would run as a formula (starting =, +, -, @, tab or
 * carriage return) get a leading apostrophe, and every cell is quoted with inner quotes doubled.
 */
export function csvCell(value: unknown): string {
  let s = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
