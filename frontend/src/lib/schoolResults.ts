/** Matching by class ID avoids combining sections or academic sessions with identical names. */
export interface ResultClass {
  class_id?: string | null;
  class_name?: string | null;
  section?: string | null;
  academic_year?: string | null;
}
export interface SummaryRow extends ResultClass {
  exam_id: string;
  total_attempts?: string | number | null;
  pass_count?: string | number | null;
  avg_score?: string | number | null;
}
export const resultClassKey = (row: ResultClass) => row.class_id || JSON.stringify([row.class_name || '', row.section || '', row.academic_year || '']);
export function resultTotals(rows: readonly SummaryRow[]) {
  const attempts = rows.reduce((sum, row) => sum + Number(row.total_attempts || 0), 0);
  const passes = rows.reduce((sum, row) => sum + Number(row.pass_count || 0), 0);
  const weighted = rows.reduce((sum, row) => sum + Number(row.avg_score || 0) * Number(row.total_attempts || 0), 0);
  return { attempts, exams: new Set(rows.map(row => row.exam_id)).size,
    average: attempts ? Math.round(weighted / attempts) : null,
    passRate: attempts ? Math.round(passes / attempts * 100) : null };
}
export function resultCsvCell(value: string | number | boolean | null | undefined) {
  const raw = String(value ?? '');
  const safe = typeof value === 'string' && /^(?:[\s\uFEFF]*[=+@-]|[\t\r\n])/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}
