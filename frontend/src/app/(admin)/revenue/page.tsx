'use client';
import { useQuery } from '@tanstack/react-query';
import { getRevenue } from '@/services/adminService';
import { StatCard } from '@/components/ui/index';
import { formatCurrency } from '@/utils/formatters';

export default function AdminRevenuePage() {
  const { data: rev, isLoading, isError, refetch } = useQuery({ queryKey: ['admin-revenue'], queryFn: () => getRevenue().then((r) => r.data.data) });

  const paidSchools = rev?.planBreakdown?.reduce((sum, plan) => sum + Number(plan.school_count || 0), 0) || 0;
  const averageArpu = rev?.mrr && rev?.planBreakdown
    ? Math.round(rev.mrr / Math.max(1, rev.planBreakdown.reduce((sum, plan) => sum + Number(plan.school_count || 0), 0)))
    : 0;

  if (isLoading) return <p role="status">Loading revenue…</p>;
  if (isError) return <div role="alert" className="admin-error-note">Could not load revenue. <button className="btn-secondary" onClick={() => refetch()}>Retry</button></div>;
  return (
    <div className="animate-fade-up">
      <h1 className="font-display font-extrabold text-2xl text-white mb-6">Revenue Dashboard</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 stagger">
        <StatCard label="MRR" value={formatCurrency(rev?.mrr || 0)} sub="Monthly recurring" />
        <StatCard label="ARR" value={formatCurrency(rev?.arr || 0)} sub="Annualized" />
        <StatCard label="Paid Schools" value={paidSchools} sub="Active subscriptions" />
        <StatCard label="Avg ARPU" value={formatCurrency(averageArpu)} sub="Per school/month" />
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="card-navy">
          <h3 className="font-display font-bold text-base text-white mb-4">Plan breakdown</h3>
          <div className="overflow-x-auto">
            <table className="tbl" style={{ color: 'rgba(255,255,255,0.7)' }}>
              <thead>
                <tr>
                  {['Plan', 'Schools', 'Monthly Revenue'].map((h) => <th key={h} style={{ color: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.05)' }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {(rev?.planBreakdown || []).map((plan) => (
                  <tr key={plan.plan} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td className="font-semibold text-white">{plan.plan}</td>
                    <td>{plan.school_count}</td>
                    <td style={{ color: '#92400E', fontWeight: 700 }}>{formatCurrency(plan.monthly_revenue)}</td>
                  </tr>
                ))}
              {!rev?.planBreakdown?.length && <tr><td colSpan={3}>No plan revenue recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-navy">
          <h3 className="font-display font-bold text-base text-white mb-4">Monthly trend</h3>
          <div className="space-y-3">
            {!rev?.monthlyTrend?.length && <p className="admin-muted">No monthly revenue recorded yet.</p>}
            {(rev?.monthlyTrend || []).slice(-6).map((month) => {
              const max = Math.max(...(rev?.monthlyTrend || []).map((row) => Number(row.revenue || 0)));
              const pct = max > 0 ? Math.round((Number(month.revenue || 0) / max) * 100) : 0;
              return (
                <div key={month.month}>
                  <div className="flex justify-between text-xs mb-1">
                    <span style={{ color: 'rgba(255,255,255,0.6)' }}>{month.month}</span>
                    <span style={{ color: '#92400E', fontWeight: 700 }}>{formatCurrency(month.revenue)}</span>
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: '#DCE8F7' }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(to right, var(--saffron), var(--saffron-light))' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

