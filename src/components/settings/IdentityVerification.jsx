import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { ShieldCheck, Loader2, AlertTriangle, Save } from 'lucide-react';

const ROLES = [
  { key: 'driver', label: 'Drivers', hint: 'They are paid by us and carry customer goods' },
  { key: 'merchant', label: 'Merchants', hint: 'They are paid by us and list what customers buy' },
  { key: 'buyer', label: 'Buyers', hint: 'They pay us. Verifying them cost about half of the November bill' },
];

const money = (n) => `$${Number(n || 0).toFixed(2)}`;

const Stat = ({ label, value, tone }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className={`mt-1 text-xl font-bold ${tone || 'text-slate-900'}`}>{value}</div>
  </div>
);

/**
 * Stripe Identity is billed per verification, so this panel is a spend
 * control rather than a preference. It shows what the switch is costing
 * next to the switch itself, because the two were never visible together
 * when November 2026 ran to $516.
 */
export default function IdentityVerification() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-identity'],
    queryFn: () => base44.entities.Identity.get(),
  });

  const [draft, setDraft] = React.useState(null);

  // Only adopt the server's values once, so typing is never overwritten by a
  // background refetch mid-edit.
  React.useEffect(() => {
    if (data?.policy && draft === null) {
      setDraft({
        enabled: Boolean(data.policy.enabled),
        roles: Array.isArray(data.policy.roles) ? data.policy.roles : [],
        dailyCap: data.policy.dailyCap ?? 50,
      });
    }
  }, [data, draft]);

  const save = useMutation({
    mutationFn: (payload) => base44.entities.Identity.set(payload),
    onSuccess: (res) => {
      toast.success(res?.message || 'Identity verification updated');
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: ['admin-identity'] });
    },
    onError: (e) => {
      toast.error(e?.response?.data?.message || e.message || 'Could not update');
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading verification settings
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-l-4 border-l-red-500">
        <CardContent className="p-4 text-sm text-red-700">
          Could not load verification settings: {error?.response?.data?.message || error?.message}
        </CardContent>
      </Card>
    );
  }

  const usage = data?.usage;
  const d = draft || { enabled: false, roles: [], dailyCap: 50 };
  const dirty =
    draft !== null &&
    data?.policy &&
    (d.enabled !== Boolean(data.policy.enabled) ||
      d.roles.join(',') !== (data.policy.roles || []).join(',') ||
      Number(d.dailyCap) !== Number(data.policy.dailyCap));

  const toggleRole = (key) =>
    setDraft({
      ...d,
      roles: d.roles.includes(key) ? d.roles.filter((r) => r !== key) : [...d.roles, key],
    });

  return (
    <div className="space-y-4">
      <Card className={`border-l-4 ${d.enabled ? 'border-l-amber-500' : 'border-l-emerald-500'} bg-white shadow-sm`}>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className={`${d.enabled ? 'bg-amber-100' : 'bg-emerald-100'} p-2 rounded-xl`}>
              <ShieldCheck className={`w-5 h-5 ${d.enabled ? 'text-amber-600' : 'text-emerald-600'}`} />
            </div>
            <div>
              <CardTitle className="text-base">Identity Verification (Stripe Identity)</CardTitle>
              <CardDescription className="text-xs">
                Billed per verification: a document check plus an ID-number check, about $2.00 each.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {d.enabled ? 'Verification is ON' : 'Verification is OFF'}
                </span>
                <Badge className={d.enabled ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}>
                  {d.enabled ? 'billing' : 'no spend'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {d.enabled
                  ? 'Covered roles are asked to verify, and every completed check is billed.'
                  : 'Nobody is asked to verify and nothing is billed. The app skips the step.'}
              </p>
            </div>
            <Switch checked={d.enabled} onCheckedChange={(v) => setDraft({ ...d, enabled: v })} />
          </div>

          <div className={d.enabled ? '' : 'opacity-50 pointer-events-none'}>
            <Label className="text-xs font-semibold text-slate-600">Who is asked to verify</Label>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
              {ROLES.map((r) => (
                <div key={r.key} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-800">{r.label}</span>
                    <Switch checked={d.roles.includes(r.key)} onCheckedChange={() => toggleRole(r.key)} />
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">{r.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 max-w-xs space-y-1.5">
              <Label className="text-xs font-semibold text-slate-600">Daily ceiling (whole platform)</Label>
              <Input
                type="number"
                min="0"
                value={d.dailyCap}
                onChange={(e) => setDraft({ ...d, dailyCap: e.target.value })}
                className="rounded-xl border-slate-200 h-10"
              />
              <p className="text-[11px] text-slate-500">
                Verifications started per day before new ones are refused. At about $2.00 each, this
                is the most a runaway or abused caller can cost in a day
                {Number(d.dailyCap) > 0 ? `, roughly ${money(Number(d.dailyCap) * 2)}.` : '.'}
              </p>
            </div>
          </div>

          {d.enabled && !d.roles.length && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>No roles are selected, so nobody will be asked to verify even though the switch is on.</span>
            </div>
          )}

          <div className="flex justify-end">
            <Button
              onClick={() =>
                save.mutate({ enabled: d.enabled, roles: d.roles, dailyCap: Number(d.dailyCap) })
              }
              disabled={!dirty || save.isPending}
              className="rounded-xl bg-violet-600 hover:bg-violet-700"
            >
              {save.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-l-4 border-l-slate-400 bg-white shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">What it is costing</CardTitle>
          <CardDescription className="text-xs">
            Counted from Stripe, not from our own rows, because our rows are reused and would under-count.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!usage?.configured ? (
            <p className="text-sm text-slate-500">Stripe is not configured on this environment.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Started today" value={usage.startedToday} />
                <Stat label="This month" value={usage.monthToDate.started} />
                <Stat label="Verified this month" value={usage.monthToDate.verified} />
                <Stat
                  label="Cost this month"
                  value={money(usage.monthToDate.estimatedUsd)}
                  tone={usage.monthToDate.estimatedUsd > 0 ? 'text-amber-600' : 'text-emerald-600'}
                />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Last month started" value={usage.lastMonth.started} />
                <Stat label="Last month verified" value={usage.lastMonth.verified} />
                <Stat label="Last month cost" value={money(usage.lastMonth.estimatedUsd)} />
                <Stat label="Per verification" value={money(2)} />
              </div>

              {usage.recent?.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="p-2 text-left font-semibold">When</th>
                        <th className="p-2 text-left font-semibold">Status</th>
                        <th className="p-2 text-left font-semibold">User</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.recent.map((v) => (
                        <tr key={v.id} className="border-t border-slate-100">
                          <td className="p-2 text-slate-700">{new Date(v.created).toLocaleString()}</td>
                          <td className="p-2">
                            <Badge
                              className={
                                v.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }
                            >
                              {v.status}
                            </Badge>
                          </td>
                          <td className="p-2 font-mono text-[11px] text-slate-500">{v.userId || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
