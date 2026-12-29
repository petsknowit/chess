import React, { useEffect, useState } from 'react';
import { Gift, Percent, Plus, Receipt, Trash2 } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminRevenueOpsPanelProps {
  onNotify: (msg: string) => void;
}

export const AdminRevenueOpsPanel: React.FC<AdminRevenueOpsPanelProps> = ({ onNotify }) => {
  const [discounts, setDiscounts] = useState<Record<string, unknown>[]>([]);
  const [refunds, setRefunds] = useState<Record<string, unknown>[]>([]);
  const [payments, setPayments] = useState<Record<string, unknown>[]>([]);
  const [codeForm, setCodeForm] = useState({ code: '', discountType: 'percent', discountValue: 20, appliesTo: 'all', expiresAt: '' });
  const [trialEmail, setTrialEmail] = useState('');
  const [trialDays, setTrialDays] = useState(14);
  const [refundForm, setRefundForm] = useState({ userId: '', amountDollars: '9.99', reason: '' });

  const load = async () => {
    try {
      const res = await academyApi.adminRevenueExtras();
      setDiscounts(res.discounts);
      setRefunds(res.refunds);
      setPayments(res.recentPayments);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load revenue extras');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Discount Codes */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Percent className="h-4 w-4 text-[#E5B85C]" /> Discount &amp; Promo Codes
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await academyApi.adminCreateDiscount({
                  ...codeForm,
                  expiresAt: codeForm.expiresAt ? new Date(codeForm.expiresAt).toISOString() : null,
                });
                setCodeForm({ ...codeForm, code: '', expiresAt: '' });
                onNotify('Discount code created.');
                await load();
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Could not create code');
              }
            }}
            className="grid gap-2 sm:grid-cols-2"
          >
            <input
              required
              placeholder="CODE (e.g. CHESS25)"
              value={codeForm.code}
              onChange={(e) => setCodeForm({ ...codeForm, code: e.target.value.toUpperCase() })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <div className="flex gap-1.5">
              <select
                value={codeForm.discountType}
                onChange={(e) => setCodeForm({ ...codeForm, discountType: e.target.value })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              >
                <option value="percent">% Off</option>
                <option value="fixed_cents">Cents</option>
              </select>
              <input
                type="number"
                min={1}
                value={codeForm.discountValue}
                onChange={(e) => setCodeForm({ ...codeForm, discountValue: Number(e.target.value) })}
                className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </div>
            <input
              type="date"
              value={codeForm.expiresAt}
              onChange={(e) => setCodeForm({ ...codeForm, expiresAt: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-bold text-[#101827]">
              <Plus className="h-3.5 w-3.5" /> Create Code
            </button>
          </form>
          <div className="space-y-1.5">
            {discounts.map((d) => (
              <div key={String(d.id)} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                <div>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">{String(d.code)}</span>
                  <span className="ml-2 text-amber-600 dark:text-[#E5B85C]">
                    {d.discount_type === 'percent' ? `${String(d.discount_value)}% off` : `$${(Number(d.discount_value) / 100).toFixed(2)} off`}
                  </span>
                  <span className="ml-2 text-slate-500">Used {String(d.used_count)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void academyApi.adminToggleDiscount(String(d.id), !d.active).then(load)}
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${d.active ? 'bg-emerald-500/20 text-emerald-700 dark:text-[#22C55E]' : 'bg-slate-200 text-slate-600 dark:bg-slate-700'}`}
                  >
                    {d.active ? 'Active' : 'Paused'}
                  </button>
                  <button type="button" onClick={() => void academyApi.adminDeleteDiscount(String(d.id)).then(load)} className="text-slate-400 hover:text-red-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Trial Grants & Refunds */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Gift className="h-4 w-4 text-[#22C55E]" /> Offer Trial Membership
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await academyApi.adminGrantTrial(trialEmail.trim(), trialDays);
                  setTrialEmail('');
                  onNotify(`Trial granted until ${res.endsAt.slice(0, 10)}`);
                  await load();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Trial grant failed');
                }
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="email"
                required
                placeholder="Member email"
                value={trialEmail}
                onChange={(e) => setTrialEmail(e.target.value)}
                className="flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <input
                type="number"
                min={1}
                max={90}
                value={trialDays}
                onChange={(e) => setTrialDays(Number(e.target.value))}
                className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <button type="submit" className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-[#101827]">
                Grant Trial
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Receipt className="h-4 w-4 text-amber-500" /> Log Provider Refund
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await academyApi.adminCreateRefund({
                    userId: refundForm.userId.trim(),
                    amountCents: Math.round(Number(refundForm.amountDollars) * 100),
                    reason: refundForm.reason.trim(),
                    providerStatus: 'submitted_to_provider',
                  });
                  setRefundForm({ userId: '', amountDollars: '9.99', reason: '' });
                  onNotify('Refund submitted & logged.');
                  await load();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Refund failed');
                }
              }}
              className="grid gap-2 sm:grid-cols-3"
            >
              <input
                required
                placeholder="User ID"
                value={refundForm.userId}
                onChange={(e) => setRefundForm({ ...refundForm, userId: e.target.value })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <input
                required
                type="number"
                step="0.01"
                placeholder="Amount ($)"
                value={refundForm.amountDollars}
                onChange={(e) => setRefundForm({ ...refundForm, amountDollars: e.target.value })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-[#F8FAFC] dark:bg-[#E5B85C] dark:text-[#101827]">
                Log Refund
              </button>
              <input
                required
                placeholder="Reason for refund"
                value={refundForm.reason}
                onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                className="sm:col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </form>
            {refunds.length > 0 && (
              <div className="space-y-1 text-xs">
                {refunds.slice(0, 4).map((r) => (
                  <div key={String(r.id)} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-[#101827]">
                    <span className="truncate text-slate-800 dark:text-[#F8FAFC]">{String(r.user_id)} · {String(r.reason)}</span>
                    <span className="shrink-0 font-mono text-red-500">-${(Number(r.amount_cents) / 100).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Payment History */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Recent Payment &amp; Subscription History</h3>
        {payments.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No payment events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                <tr>
                  <th className="py-2 pr-3">Event</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Plan / Course</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.slice(0, 12).map((p) => (
                  <tr key={String(p.id)}>
                    <td className="py-2 pr-3 font-medium text-slate-900 dark:text-[#F8FAFC]">{String(p.event_type)}</td>
                    <td className="py-2 pr-3 font-mono text-slate-500">{String(p.user_id)}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-[#AAB7C9]">{String(p.opening_id || p.plan_id || '—')}</td>
                    <td className="py-2 pr-3 font-mono font-semibold text-emerald-600 dark:text-[#22C55E]">
                      ${(Number(p.amount_cents || 0) / 100).toFixed(2)}
                    </td>
                    <td className="py-2 text-slate-500">{String(p.created_at).slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
