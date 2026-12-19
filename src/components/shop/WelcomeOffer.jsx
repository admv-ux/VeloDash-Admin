import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Users, MailCheck, MailX, AlertTriangle, Save } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ShopStat from './ShopStat';

/**
 * The first order discount, and the email list it builds.
 *
 * The code is created in Stripe, not here: this stores the string the
 * storefront promises and emails out. An offer with no code behind it stays
 * off whatever the switch says, because a promise the checkout will reject is
 * worse than no offer.
 */
export default function WelcomeOffer() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shop-welcome-offer'],
    queryFn: () => base44.entities.Shop.welcomeOffer(),
  });

  // Adopt the server's values once only, so a background refetch cannot
  // overwrite a value somebody is in the middle of typing.
  useEffect(() => {
    if (data?.policy && draft === null) setDraft(data.policy);
  }, [data, draft]);

  const policy = draft ?? data?.policy ?? null;

  const save = useMutation({
    mutationFn: (body) => base44.entities.Shop.setWelcomeOffer(body),
    onSuccess: (r) => {
      toast.success(r?.policy?.enabled ? 'The offer is live' : 'The offer is off');
      setDraft(r?.policy ?? null);
      qc.invalidateQueries({ queryKey: ['shop-welcome-offer'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (isError) {
    return (
      <Card className="p-4">
        <p className="text-sm text-slate-600">Could not read the welcome offer.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
      </Card>
    );
  }

  const n = (v) => (isLoading ? '...' : Number(v || 0).toLocaleString());
  const hasCode = Boolean((policy?.code || '').trim());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <ShopStat icon={Users} label="Addresses collected" value={n(data?.total)} tone="text-emerald-500" />
        <ShopStat icon={MailCheck} label="Codes delivered" value={n(data?.sent)} tone="text-sky-500" />
        <ShopStat icon={MailX} label="Asked to be left alone" value={n(data?.unsubscribed)} tone="text-slate-400" />
      </div>

      {/*
        The list itself, which is a different question from whether a discount
        is running. Somebody who asks to hear about deals has asked, so this
        ships on; the offer below ships off because it promises a code.
      */}
      <Card className="p-4 border-l-4 border-l-sky-500">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Deals and discounts list</p>
            <p className="text-xs text-slate-500 mt-1">
              An optional signup box in the shop footer and on the order
              confirmation. Never required to browse, order or pay. With no
              discount running it simply takes the address and sends nothing.
            </p>
          </div>
          <Switch
            checked={Boolean(policy?.signupEnabled)}
            disabled={save.isPending || !policy}
            onCheckedChange={(checked) => {
              setDraft((d) => ({ ...(d || {}), signupEnabled: checked }));
              save.mutate({ signupEnabled: checked });
            }}
          />
        </div>

        <div className="mt-4">
          <p className="text-xs text-slate-500 mb-1">What the box says</p>
          <Input
            value={policy?.signupLabel ?? ''}
            placeholder="Exclusive deals and discounts"
            onChange={(e) => setDraft((d) => ({ ...(d || {}), signupLabel: e.target.value }))}
          />
        </div>

        <Button
          size="sm"
          className="mt-4"
          disabled={save.isPending || !policy}
          onClick={() => save.mutate({ signupLabel: policy?.signupLabel })}
        >
          <Save className="w-4 h-4 mr-2" />
          Save
        </Button>

        <p className="text-xs text-slate-400 mt-3">
          A discount running below replaces this wording with the offer, since
          a code in hand is the better thing to put in front of somebody.
        </p>
      </Card>

      <Card className="p-4 border-l-4 border-l-emerald-500">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">First order discount</p>
            <p className="text-xs text-slate-500 mt-1">
              A signup box in the shop footer. The shopper gets the code by email, which is what
              makes giving us the address worth something to them.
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

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500 mb-1">What the box says</p>
            <Input
              value={policy?.label ?? ''}
              placeholder="10% off your first order"
              onChange={(e) => setDraft((d) => ({ ...(d || {}), label: e.target.value }))}
            />
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-1">The Stripe promotion code</p>
            <Input
              value={policy?.code ?? ''}
              placeholder="WELCOME10"
              className="font-mono"
              onChange={(e) => setDraft((d) => ({ ...(d || {}), code: e.target.value }))}
            />
          </div>
        </div>

        <Button
          size="sm"
          className="mt-4"
          disabled={save.isPending || !policy}
          onClick={() => save.mutate({ label: policy?.label, code: policy?.code })}
        >
          <Save className="w-4 h-4 mr-2" />
          Save
        </Button>

        {!hasCode && (
          <p className="text-xs text-amber-600 mt-3 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            No code set, so the box does not appear on the shop however this switch is set. Create a
            coupon and a promotion code in Stripe first, then paste the code here.
          </p>
        )}
        <p className="text-xs text-slate-400 mt-3">
          Checkout already accepts promotion codes, so the code works the moment it exists in
          Stripe. Nothing here changes what anyone is charged on its own.
        </p>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">Latest signups</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500 text-left">
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Where from</th>
                <th className="py-2 pr-3 font-medium">Code sent</th>
                <th className="py-2 font-medium">When</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent || []).map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-2 pr-3">{r.email}</td>
                  <td className="py-2 pr-3 text-slate-500">{r.source}</td>
                  <td className="py-2 pr-3">
                    {r.unsubscribedAt
                      ? <span className="text-slate-400">unsubscribed</span>
                      : r.welcomeSent ? 'yes' : <span className="text-amber-600">no</span>}
                  </td>
                  <td className="py-2 text-slate-500">
                    {r.createdAt ? format(new Date(r.createdAt), 'd MMM HH:mm') : ''}
                  </td>
                </tr>
              ))}
              {!isLoading && (data?.recent || []).length === 0 && (
                <tr><td colSpan={4} className="py-4 text-center text-slate-400">Nobody has signed up yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
