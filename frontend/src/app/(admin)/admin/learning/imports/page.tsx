'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  commitLearningImport,
  getLearningImportBatch,
  getLearningImportBatches,
  getLearningImportOptions,
  stageLearningImport,
  type LearningImportBatch,
} from '@/services/adminLearningService';
import api from '@/services/api';
import { apiErrorText } from '@/utils/errors';

function payloadLabel(payload: Record<string, unknown>): string {
  return String(payload.title || payload.prompt || payload.importKey || 'Learning row');
}

async function downloadTemplate(format: 'csv' | 'json', sample: 'BLANK' | 'EARLY_YEARS' | 'CLASS_5' | 'CLASS_8') {
  const response = await api.get(`/admin/learning/imports/template?format=${format}&sample=${sample}`, { responseType: 'blob' });
  const disposition = String(response.headers['content-disposition'] || '');
  const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1] || `vidyasetu-learning-import-${sample.toLowerCase()}.${format}`;
  const url = URL.createObjectURL(response.data as Blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function LearningBulkImporterPage() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  const optionsQuery = useQuery({
    queryKey: ['learning-import-options'],
    queryFn: () => getLearningImportOptions().then((r) => r.data.data),
  });
  const batchesQuery = useQuery({
    queryKey: ['learning-import-batches'],
    queryFn: () => getLearningImportBatches().then((r) => r.data.data || []),
  });
  const batchQuery = useQuery({
    queryKey: ['learning-import-batch', selectedBatchId],
    enabled: Boolean(selectedBatchId),
    queryFn: () => getLearningImportBatch(selectedBatchId as string).then((r) => r.data.data),
  });

  const stageMutation = useMutation({
    mutationFn: (selected: File) => stageLearningImport(selected),
    onSuccess: async (response) => {
      const batch = response.data.data;
      if (!batch) return;
      setSelectedBatchId(batch.id);
      setFile(null);
      toast.success(batch.error_rows ? `Staged with ${batch.error_rows} row(s) needing correction` : 'File validated and staged — ready to import');
      await queryClient.invalidateQueries({ queryKey: ['learning-import-batches'] });
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Could not validate import file')),
  });

  const commitMutation = useMutation({
    mutationFn: (batchId: string) => commitLearningImport(batchId),
    onSuccess: async (response) => {
      const batch = response.data.data;
      toast.success(`Imported ${batch?.imported_rows || 0} Learning row(s)`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['learning-import-batches'] }),
        queryClient.invalidateQueries({ queryKey: ['learning-import-batch', selectedBatchId] }),
        queryClient.invalidateQueries({ queryKey: ['learning-studio-resources'] }),
        queryClient.invalidateQueries({ queryKey: ['learning-studio-questions'] }),
      ]);
    },
    onError: (error: unknown) => toast.error(apiErrorText(error, 'Could not commit import batch')),
  });

  const gradesByStage = useMemo(() => {
    const groups = new Map<string, NonNullable<typeof optionsQuery.data>['grades']>();
    for (const grade of optionsQuery.data?.grades || []) groups.set(grade.stage, [...(groups.get(grade.stage) || []), grade]);
    return Array.from(groups.entries());
  }, [optionsQuery.data]);

  const selectedBatch = batchQuery.data as LearningImportBatch | undefined;

  return (
    <div className="admin-page admin-imports">
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ color: '#14213D', fontSize: 30, margin: '6px 0' }}>Bulk Import</h1>
        <p style={{ color: '#53627B', maxWidth: 980, lineHeight: 1.7 }}>
          Platform Admins can load VidyaSetu Original resources, NROER references and question-bank items in one governed batch.
          The importer works from <strong>Pre-Nursery through Class 12</strong>, across COMMON and configured national/state boards.
          Upload never publishes directly: every row is validated and previewed before the final Import action.
        </p>
      </div>

      <div className="admin-two-column">
        <section className="admin-panel admin-workspace-form">
          <h2>1. Download a template</h2>
          <p style={{ color: '#53627B', lineHeight: 1.6 }}>
            Start with a blank global template or use the Class 5/Class 8 examples to understand the format. Early-years example demonstrates Pre-Nursery/Nursery targeting. Templates are examples only; the importer itself is global.
          </p>
          <div className="admin-actions">
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('csv','BLANK').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Blank CSV</button>
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('csv','EARLY_YEARS').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Early-years CSV</button>
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('csv','CLASS_5').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Class 5 CSV</button>
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('csv','CLASS_8').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Class 8 CSV</button>
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('json','CLASS_5').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Class 5 JSON</button>
            <button type="button" className="btn-secondary" onClick={() => downloadTemplate('json','CLASS_8').catch(error => toast.error(apiErrorText(error, 'Could not download template')))}>Class 8 JSON</button>
          </div>

          <details className="admin-inline-note" style={{ marginTop: 14 }}><summary>Template instructions</summary><div className="admin-inline-note">
            <strong>Grade codes:</strong> PRE_NURSERY, NURSERY, LKG, UKG, CLASS_1 … CLASS_12. Use <strong>ALL</strong> for genuinely all-age material. Multiple values use semicolons, for example <code>CLASS_5;CLASS_6</code>.
          </div>
          <div className="admin-inline-note">
            <strong>Board codes:</strong> use COMMON for cross-board content or one/more configured boards such as CBSE;UPMSP. NROER rows must contain a genuine nroer.gov.in source URL, verified open/link-only licence and attribution.
          </div>
          <div className="admin-inline-note">
            <strong>Learning access:</strong> resource rows accept <code>access_requirement</code> = PUBLIC, REGISTERED or SUBSCRIBER. PUBLIC visibility must use PUBLIC access. REGISTERED/SUBSCRIBER access can use REGISTERED, CLASS_ONLY or SCHOOL_ONLY visibility. If omitted, PUBLIC rows default to PUBLIC and all other resource rows default to REGISTERED.
          </div></details>
        </section>

        <section className="admin-panel admin-workspace-form">
          <h2>2. Upload and validate</h2>
          <label className="admin-label">CSV or JSON file
            <input className="admin-input" type="file" accept=".csv,.json,text/csv,application/json" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          {file && <p style={{ color: '#075985', fontSize: 12 }}>{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
          <button className="btn-primary" type="button" disabled={!file || stageMutation.isPending} onClick={() => file && stageMutation.mutate(file)}>
            {stageMutation.isPending ? 'Validating…' : 'Validate & stage file'}
          </button>
          <p style={{ color: '#53627B', marginTop: 12, lineHeight: 1.6, fontSize: 12 }}>
            Maximum 5 MB / 1,000 rows per batch. Duplicate import keys, unknown grades/boards/sources, invalid licences, invalid access-policy pairs and unsafe NROER URLs are rejected before any content is created.
          </p>
        </section>
      </div>

      <details className="admin-panel admin-workspace-form" style={{ marginTop: 18 }}>
        <summary>Supported learning range</summary>
        {optionsQuery.isLoading ? <p>Loading supported grades…</p> : optionsQuery.isError ? <p role="alert">Could not load supported grades. <button className="btn-secondary" onClick={() => optionsQuery.refetch()}>Retry</button></p> : null}
        <div className="admin-responsive-grid">
          {gradesByStage.map(([stage, grades]) => (
            <div key={stage}>
              <strong style={{ color: '#92400E', fontSize: 12 }}>{stage.replaceAll('_',' ')}</strong>
              <div className="admin-pill-row" style={{ marginTop: 7 }}>{grades.map((grade) => <span key={grade.code} className="admin-chip">{grade.short_name}</span>)}</div>
            </div>
          ))}
        </div>
      </details>

      <div className="admin-two-column" style={{ marginTop: 18 }}>
        <section className="admin-panel admin-workspace-form">
          <h2>Import history</h2>
          <div className="admin-list">
            {(batchesQuery.data || []).map((batch) => (
              <button key={batch.id} type="button" className="admin-list-item" style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }} aria-pressed={selectedBatchId === batch.id} onClick={() => setSelectedBatchId(batch.id)}>
                <div className="admin-list-item-top">
                  <div><strong>{batch.source_filename}</strong><p>{batch.import_format} · {batch.total_rows} rows · {batch.imported_rows} imported</p></div>
                  <span className="admin-chip">{batch.status}</span>
                </div>
                <div className="admin-pill-row"><span className="admin-chip">{batch.valid_rows} valid</span><span className="admin-chip">{batch.error_rows} errors</span></div>
              </button>
            ))}
            {batchesQuery.isLoading ? <p>Loading imports…</p> : batchesQuery.isError ? <p role="alert">Could not load imports. <button className="btn-secondary" onClick={() => batchesQuery.refetch()}>Retry</button></p> : !batchesQuery.data?.length && <p style={{ color: '#53627B' }}>No bulk imports yet.</p>}
          </div>
        </section>

        <section className="admin-panel admin-workspace-form">
          <h2>3. Preview and import</h2>
          {selectedBatchId && batchQuery.isLoading ? <p>Loading batch…</p> : selectedBatchId && batchQuery.isError ? <p role="alert">Could not load batch. <button className="btn-secondary" onClick={() => batchQuery.refetch()}>Retry</button></p> : !selectedBatch ? <p style={{ color: '#53627B' }}>Upload a file or select an import batch to inspect every row before commit.</p> : <>
            <div className="admin-list-item-top">
              <div><strong>{selectedBatch.source_filename}</strong><p>{selectedBatch.total_rows} total · {selectedBatch.valid_rows} valid · {selectedBatch.error_rows} invalid · {selectedBatch.imported_rows} imported</p></div>
              <span className="admin-chip">{selectedBatch.status}</span>
            </div>
            <div className="admin-list" style={{ marginTop: 14, maxHeight: 560, overflowY: 'auto' }}>
              {(selectedBatch.rows || []).map((row) => (
                <article key={row.id} className="admin-list-item">
                  <div className="admin-list-item-top"><div><strong>Row {row.row_number} · {payloadLabel(row.normalized_payload)}</strong><p>{row.record_type}</p></div><span className="admin-chip">{row.validation_status}</span></div>
                  {row.errors?.map((error) => <p key={error} style={{ color: '#B42318', fontSize: 12 }}>✕ {error}</p>)}
                  {row.warnings?.map((warning) => <p key={warning} style={{ color: '#92400E', fontSize: 12 }}>⚠ {warning}</p>)}
                  <div className="admin-pill-row">
                    {Array.isArray(row.normalized_payload.gradeCodes) && (row.normalized_payload.gradeCodes as string[]).slice(0,6).map((grade) => <span className="admin-chip" key={grade}>{grade.replace('CLASS_','Class ')}</span>)}
                    {Array.isArray(row.normalized_payload.boardCodes) && (row.normalized_payload.boardCodes as string[]).slice(0,4).map((board) => <span className="admin-chip" key={board}>{board}</span>)}
                    {row.record_type === 'RESOURCE' && Boolean(row.normalized_payload.accessRequirement) && <span className="admin-chip">{String(row.normalized_payload.accessRequirement)} ACCESS</span>}
                  </div>
                </article>
              ))}
            </div>
            {selectedBatch.status !== 'COMPLETED' && <button className="btn-primary" style={{ marginTop: 14 }} type="button" disabled={selectedBatch.error_rows > 0 || selectedBatch.valid_rows !== selectedBatch.total_rows || commitMutation.isPending} onClick={() => commitMutation.mutate(selectedBatch.id)}>
              {commitMutation.isPending ? 'Importing…' : `Import ${selectedBatch.valid_rows} validated row(s)`}
            </button>}
            {selectedBatch.error_rows > 0 && <div className="admin-inline-note" style={{ marginTop: 12 }}>Import is intentionally blocked while any row is invalid. Correct the source file and upload it as a new batch; invalid data is never partially published.</div>}
          </>}
        </section>
      </div>
    </div>
  );
}
