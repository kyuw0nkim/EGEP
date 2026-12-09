export function toCsv(rows: (string | number | boolean | undefined | null)[][]): string {
  const esc = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // 엑셀에서 한글이 깨지지 않도록 BOM을 붙인다.
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}
