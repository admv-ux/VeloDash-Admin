import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Mail, ShoppingCart, CheckCircle2, Percent, Send, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ShopStat from './ShopStat';

/**
 * Abandoned baskets, and the one email that chases them.
 *
 * This is the only thing in Velo that writes to a customer who did not ask to
 * hear from us, so it ships off and the switch lives here. The copy is fixed
 * in the backend; what an admin controls is whether it goes at all and how
 * long it waits.
 */
export default function BasketRecovery() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shop-basket-recovery'],
    queryFn: () => base44.entities.Shop.basketRecovery(),
  });

  // Adopted once only. A background refetch must not overwrite a number
  // somebody is in the middle of typing.
  // Adopt the server's values once only, so a background refetch cannot
  // overwrite a value somebody is in the middle of typing.
  useEffect(() => {
    if (data?.policy && draft === null) setDraft(data.policy);
  }, [data, draft]);

  const policy = draft ?? data?.policy ?? null;

  const save = useMutation({
    mutationFn: (body) => base44.entities.Shop.setBasketRecovery(body),
    onSuccess: (r) => {
      toast.success(r?.policy?.enabled ? 'Basket recovery is on' : 'Basket recovery is off');
      setDraft(r?.policy ?? null);
      qc.invalidateQueries({ queryKey: ['shop-basket-recovery'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const run = useMutation({
    mutationFn: () => base44.entities.Shop.runBasketRecovery(),
    onSuccess: (r) => {
      if (r?.skipped) toast.message(`Nothing sent: ${r.skipped}`);
      else toast.success(`${r?.sent ?? 0} of ${r?.considered ?? 0} baskets emailed`);
      qc.invalidateQueries({ queryKey: ['shop-basket-recovery'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (isError) {
    return (
      <Card className="p-4">
        <p className="text-sm text-slate-600">Could not read basket recovery.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
      </Card>
    );
  }

  const n = (v) => (isLoading ? '...' : Number(v || 0).toLocaleString());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ShopStat icon={ShoppingCart} label="Baskets left unpaid" value={n(data?.abandoned)} tone="text-amber-500" />
        <ShopStat icon={Mail} label="Nudged" value={n(data?.emailed)} tone="text-sky-500" />
        <ShopStat icon={CheckCircle2} label="Came back and paid" value={n(data?.recovered)} tone="text-emerald-500" />
        <ShopStat icon={Percent} label="Of those nudged" value={isLoading ? '...' : `${data?.recoveryRate ?? 0}%`} />
      </div>

      <Card className="p-4 border-l-4 border-l-amber-500">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Basket recovery email</p>
            <p className="text-xs text-slate-500 mt-1">
              One email, once, to somebody who built a basket and did not pay. It never goes to a
              basket that was paid for, and never twice to the same one.
            </p>
          </div>
          <Switch
            checked={Boolean(policy?.enabled)}
            disabled={save.isPending || !policy}
            onCheckedChange={(checked) => {
              setDraft((d) => ({ ...(d || {}), enabled: checked }));
              save.mutate({ enabled: checked });
            }}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <p className="text-xs text-slate-500 mb-1">Wait this many minutes</p>
            <Input
              type="number"
              min={15}
              max={4320}
              className="w-32"
              value={policy?.delayMinutes ?? ''}
              onChange={(e) =>
                setDraft((d) => ({ ...(d || {}), delayMinutes: Number(e.target.value) }))
              }
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={save.isPending || !policy}
            onClick={() => save.mutate({ delayMinutes: Number(policy?.delayMinutes) })}
          >
            Save the delay
          </Button>
          <Button
            size="sm"
            disabled={run.isPending || !policy?.enabled}
            onClick={() => run.mutate()}
          >
            <Send className={`w-4 h-4 mr-2 ${run.isPending ? 'animate-pulse' : ''}`} />
            {run.isPending ? 'Sweeping' : 'Sweep now'}
          </Button>
        </div>
        <p className="text-xs text-slate-400 mt-3">
          Anything under 15 minutes is refused: a shopper who is still typing their card in would get
          an email telling them they left. Baskets older than 72 hours are dropped rather than
          chased.
        </p>
        {!policy?.enabled && (
          <p className="text-xs text-amber-600 mt-2 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Off. Nothing is being sent, and the baskets above are going unanswered.
          </p>
        )}
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">Baskets waiting</p>
        <p className="text-xs text-slate-500 mt-1">
          The most recent unpaid baskets. A tick means that one has already been nudged.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500 text-left">
                <th className="py-2 pr-3 font-medium">Order</th>
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Total</th>
                <th className="py-2 pr-3 font-medium">Started</th>
                <th className="py-2 font-medium">Nudged</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent || []).map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.orderNumber}</td>
                  <td className="py-2 pr-3">{r.email || <span className="text-slate-400">none</span>}</td>
                  <td className="py-2 pr-3">${Number(r.total || 0).toFixed(2)}</td>
                  <td className="py-2 pr-3 text-slate-500">
                    {r.createdAt ? format(new Date(r.createdAt), 'd MMM HH:mm') : ''}
                  </td>
                  <td className="py-2">
                    {r.recoveryEmailSentAt
                      ? <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      : <span className="text-slate-300">no</span>}
                  </td>
                </tr>
              ))}
              {!isLoading && (data?.recent || []).length === 0 && (
                <tr><td colSpan={5} className="py-4 text-center text-slate-400">No unpaid baskets</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
