'use client';
import { useQuery } from '@tanstack/react-query';
import { getChildFees } from '@/services/parentService';
import { SectionHeader, StatusBadge } from '@/components/ui/index';
import ParentChildSwitcher from '@/components/parent/ParentChildSwitcher';
import { useParentChildContext } from '@/hooks/useParentChildContext';
import { formatCurrency, formatDate } from '@/utils/formatters';
import useLanguageStore from '@/store/languageStore';
import { apiErrorText } from '@/utils/errors';

function safeLink(value?: string | null) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}

export default function ParentFeesPage() {
  const { t } = useLanguageStore();
  const { children, selectedChildId, setSelectedChildId, isLoading: childrenLoading, isError: childrenError, refetchChildren } = useParentChildContext();

  const { data: fees = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['parent-fees', selectedChildId],
    queryFn: async () => {
      if (!selectedChildId) throw new Error('No child selected');
      return getChildFees(selectedChildId).then((r) => r.data.data);
    },
    enabled: !!selectedChildId,
  });

  const totalDue = fees
    .filter((fee) => ['PENDING', 'OVERDUE', 'PARTIAL'].includes(fee.status))
    .reduce((sum, fee) => sum + (Number(fee.amount_due) - Number(fee.amount_paid)), 0);
  const totalPaid = fees
    .reduce((sum, fee) => sum + Number(fee.amount_paid), 0);

  return (
    <div className="animate-fade-up">
      <SectionHeader title={`💰 ${t('फीस', 'Fees')}`} />

      <ParentChildSwitcher
        children={children}
        selectedChildId={selectedChildId}
        onSelect={setSelectedChildId}
        className="mb-4"
      />

      {childrenError ? <div role="alert" className="card">Could not load linked children. <button className="btn-outline" onClick={() => refetchChildren()}>Retry</button></div> : childrenLoading ? <div className="card">Loading children…</div> : !selectedChildId ? <div className="card">No linked child is available.</div> : isError ? <div role="alert" className="card">{apiErrorText(error, 'Could not load fees')} <button className="btn-outline" onClick={() => refetch()}>Retry</button></div> : <>
      <div className="grid grid-cols-2 gap-4 mb-5">
        <div className="card" style={{ borderLeft: '4px solid var(--forest)' }}>
          <p className="text-xs font-bold uppercase" style={{ color: 'var(--slate)' }}>{t('कुल भुगतान', 'Total Paid')}</p>
          <p className="font-display font-extrabold text-2xl mt-1" style={{ color: 'var(--forest)' }}>{formatCurrency(totalPaid)}</p>
        </div>
        <div className="card" style={{ borderLeft: `4px solid ${totalDue > 0 ? 'var(--saffron)' : 'var(--forest)'}` }}>
          <p className="text-xs font-bold uppercase" style={{ color: 'var(--slate)' }}>{t('बकाया', 'Outstanding')}</p>
          <p className="font-display font-extrabold text-2xl mt-1" style={{ color: totalDue > 0 ? 'var(--saffron)' : 'var(--forest)' }}>
            {totalDue > 0 ? formatCurrency(totalDue) : '✅ Nil'}
          </p>
        </div>
      </div>

      <div className="card">
        {isLoading ? <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="skeleton h-14 rounded-lg" />)}</div> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('टर्म', 'Term')}</th>
                  <th>{t('देय', 'Due')}</th>
                  <th>{t('भुगतान', 'Paid')}</th>
                  <th>{t('नियत तिथि', 'Due Date')}</th>
                  <th>{t('स्थिति', 'Status')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fees.map((fee, i) => (
                  <tr key={fee.id || i}>
                    <td className="font-semibold">{t('टर्म', 'Term')} {fee.term}</td>
                    <td className="font-bold">{formatCurrency(fee.amount_due)}</td>
                    <td style={{ color: 'var(--forest)', fontWeight: 600 }}>{formatCurrency(fee.amount_paid)}</td>
                    <td>{formatDate(fee.due_date)}</td>
                    <td><StatusBadge status={fee.status} /></td>
                    <td>
                      {safeLink(fee.receipt_url) && <a className="btn-outline text-xs" href={safeLink(fee.receipt_url)!} target="_blank" rel="noopener noreferrer">{t('रसीद', 'Receipt')}</a>}
                      {['PENDING','OVERDUE','PARTIAL'].includes(fee.status) && safeLink(fee.razorpay_payment_link) && <a className="btn-primary text-xs" href={safeLink(fee.razorpay_payment_link)!} target="_blank" rel="noopener noreferrer">{t('भुगतान', 'Pay')}</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!fees.length && <p className="py-6 text-center">No fee invoices are available for this child.</p>}
            {totalDue > 0 && !fees.some(fee => safeLink(fee.razorpay_payment_link)) && <p className="mt-4 text-sm">Online payment is not available for these invoices. Contact the school for payment options.</p>}
          </div>
        )}
      </div>
      </>}
    </div>
  );
}
