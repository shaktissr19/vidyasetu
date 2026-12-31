'use client';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createClass, getClasses, updateClass, archiveClass, type SchoolClassRow } from '@/services/schoolService';
import { SectionHeader, TableSkeleton } from '@/components/ui/index';
import { SCHOOL_GRADES, schoolGradeLabel, schoolGradeSortOrder } from '@/lib/schoolGrades';
import useLanguageStore from '@/store/languageStore';
import { apiErrorText } from '@/utils/errors';
import toast from 'react-hot-toast';

const blank = { className: '8', section: 'A', roomNumber: '', academicYear: '' };

export default function SchoolClassesPage() {
  const { t, lang } = useLanguageStore();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SchoolClassRow | null>(null);
  const [form, setForm] = useState(blank);

  const q = useQuery({ queryKey: ['school-classes', true], queryFn: () => getClasses(true).then((r) => r.data.data || []) });
  const rows = useMemo(() => [...(q.data || [])].sort((a, b) => schoolGradeSortOrder(a.class_name) - schoolGradeSortOrder(b.class_name) || a.section.localeCompare(b.section)), [q.data]);
  const save = useMutation({
    mutationFn: () => editing ? updateClass(editing.id, {...form,academicYear:form.academicYear||undefined}) : createClass({...form,academicYear:form.academicYear||undefined}),
    onSuccess: async () => {
      toast.success(editing ? 'Class updated' : 'Class created');
      setShowForm(false); setEditing(null); setForm(blank);
      await qc.invalidateQueries({ queryKey: ['school-classes'] });
      await qc.invalidateQueries({ queryKey: ['school-overview'] });
    },
    onError: (error: unknown) => toast.error(apiErrorText(error)),
  });
  const archive = useMutation({
    mutationFn: (classId: string) => archiveClass(classId),
    onSuccess: async () => { toast.success('Class archived'); await qc.invalidateQueries({ queryKey: ['school-classes'] }); },
    onError: (error: unknown) => toast.error(apiErrorText(error)),
  });

  function startEdit(row: SchoolClassRow) {
    setEditing(row);
    setForm({ className: row.class_name, section: row.section, roomNumber: row.room_number || '', academicYear: row.academic_year || '' });
    setShowForm(true);
  }

  return <div className="animate-fade-up">
    <SectionHeader title={`🏷️ ${t('कक्षाएँ और सेक्शन', 'Classes & Sections')}`} sub={`${rows.filter((row) => row.is_active).length} ${t('सक्रिय कक्षाएँ', 'active class-sections')}`}>
      <button className="btn-primary" onClick={() => { setEditing(null); setForm(blank); setShowForm((v) => !v); }}>+ {t('कक्षा जोड़ें', 'Add Class')}</button>
    </SectionHeader>

    {showForm && <div className="card mb-5" style={{ border: '2px solid var(--saffron)' }}>
      <h3 className="font-display font-bold mb-4" style={{ color: 'var(--navy)' }}>{editing ? 'Edit Class / Section' : 'Create Class / Section'}</h3>
      <div className="grid sm:grid-cols-3 gap-3">
        <div><label className="text-xs font-bold block mb-1">Class</label><select className="input select" value={form.className} onChange={(e) => setForm((f) => ({ ...f, className: e.target.value }))}>{SCHOOL_GRADES.map((grade) => <option key={grade.value} value={grade.value}>{lang === 'hi' ? grade.labelHi : grade.label}</option>)}</select></div>
        <div><label className="text-xs font-bold block mb-1">Section</label><input className="input" maxLength={5} value={form.section} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value.toUpperCase() }))} /></div>
        <div><label className="text-xs font-bold block mb-1">Room</label><input className="input" maxLength={20} value={form.roomNumber} onChange={(e) => setForm((f) => ({ ...f, roomNumber: e.target.value }))} placeholder="e.g. B-203" /></div>
        <label className="text-xs font-bold">Academic session<input className="input mt-1" value={form.academicYear} disabled={!!editing} placeholder="Current school session" onChange={e=>setForm(f=>({...f,academicYear:e.target.value}))}/></label>
      </div>
      <div className="flex gap-2 mt-4"><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save'}</button><button className="btn-ghost" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button></div>
    </div>}

    <div className="card">
      {q.isLoading ? <TableSkeleton rows={5} cols={6} /> : q.isError ? <div role="alert">{apiErrorText(q.error)}</div> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Class</th><th>Room</th><th>Academic Year</th><th>Students</th><th>Teachers</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {rows.map((row) => <tr key={row.id} style={{ opacity: row.is_active ? 1 : .55 }}>
          <td className="font-semibold">{schoolGradeLabel(row.class_name, lang)}-{row.section}</td><td>{row.room_number || '—'}</td><td>{row.academic_year}</td><td>{row.student_count}</td><td>{row.teacher_count}</td><td><span className={`badge ${row.is_active ? 'badge-green' : 'badge-red'}`}>{row.is_active ? 'ACTIVE' : 'ARCHIVED'}</span></td>
          <td><div className="flex gap-2"><button className="text-xs font-semibold" style={{ color: 'var(--accent-ink)' }} onClick={() => startEdit(row)}>Edit</button>{row.is_active && <button className="text-xs font-semibold" style={{ color: '#C62828' }} disabled={archive.isPending} onClick={() => { if (confirm(`Archive ${schoolGradeLabel(row.class_name)}-${row.section}?`)) archive.mutate(row.id); }}>Archive</button>}</div></td>
        </tr>)}
      </tbody></table>{!rows.length && <div className="py-10 text-center" style={{ color: 'var(--slate)' }}>No classes configured.</div>}</div>}
    </div>
  </div>;
}
