/**
 * Excel (.xlsx) export helper. SheetJS is loaded on demand so it never weighs down the
 * normal app bundle — only when someone clicks a "Download Excel" button.
 */
export type SheetRow = Record<string, string | number | null | undefined>;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
export const excelNumber = num;

export async function downloadExcel(fileName: string, sheets: Record<string, SheetRow[]>): Promise<void> {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const data = rows.length ? rows : [{ Note: 'No data for this period' }];
    const sheet = XLSX.utils.json_to_sheet(data);
    // Size columns to their content so the file is readable without resizing.
    const headers = Object.keys(data[0] || {});
    sheet['!cols'] = headers.map((h) => ({
      wch: Math.min(40, Math.max(h.length, ...data.map((r) => String(r[h] ?? '').length)) + 2),
    }));
    XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31)); // Excel caps sheet names at 31 chars
  }
  XLSX.writeFile(book, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}
