import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { KeyRound, Plus } from 'lucide-react';
import { toast } from 'sonner';

/**
 * The logins we rotate through, chain by chain.
 *
 * One account placing every pickup order for a chain reads as resale and gets
 * closed, which takes the whole chain offline with it. So each chain holds
 * three to five, the desk is told whose turn it is, and a use is counted.
 *
 * No password is stored here or anywhere on the server. This records WHICH
 * account an order went on, not how to sign into it: a password column would
 * turn one database leak into every store account we have.
 */

const timeAgo = (iso) => {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
};

export default function ConciergeAccounts() {
  const queryClient = useQueryClient();
  const [chainSlug, setChainSlug] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [disabling, setDisabling] = useState(null);
  const [reason, setReason] = useState('');

  const { data: chainsData } = useQuery({
    queryKey: ['concierge-chains'],
    queryFn: () => base44.entities.Concierge.chains(),
    staleTime: 60 * 60_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['concierge-accounts'],
    queryFn: () => base44.entities.Concierge.accounts(),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['concierge-accounts'] });

  const add = useMutation({
    mutationFn: (payload) => base44.entities.Concierge.addAccount(payload),
    onSuccess: () => {
      invalidate();
      setLabel('');
      setNote('');
      toast.success('Added to the rotation');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const setActive = useMutation({
    mutationFn: ({ id, isActive, reason: why }) =>
      base44.entities.Concierge.setAccountActive(id, isActive, why),
    onSuccess: (res) => {
      invalidate();
      setDisabling(null);
      setReason('');
      toast.success(res?.message || 'Saved');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const chains = chainsData?.chains ?? [];
  const accounts = data?.accounts ?? [];

  // Grouped by chain because that is the only way the list is read: the
  // question is always "whose turn is it at Costco", never "show me all 40".
  const byChain = useMemo(() => {
    const names = new Map(chains.map((c) => [c.slug, c.name]));
    const groups = new Map();
    for (const a of accounts) {
      const key = a.chainSlug;
      if (!groups.has(key)) groups.set(key, { name: names.get(key) || key, rows: [] });
      groups.get(key).rows.push(a);
    }
    return [...groups.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [accounts, chains]);

  const submit = (e) => {
    e.preventDefault();
    if (!chainSlug) return toast.error('Pick a chain first');
    add.mutate({ chainSlug, label: label.trim(), note: note.trim() || undefined });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4" />
          Store logins we rotate
          <Badge variant="secondary">{accounts.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-xs text-slate-500">
          Three to five per chain. The desk is shown the least used one when it
          buys, which is what stops a single account carrying a chain's whole
          volume and getting closed. Record which account it is, never its
          password.
        </p>

        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <div>
            <Label htmlFor="account-chain">Chain</Label>
            <select
              id="account-chain"
              value={chainSlug}
              onChange={(e) => setChainSlug(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Pick a chain</option>
              {chains.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="account-label">Which account</Label>
            <Input
              id="account-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="orders+la1@velodash.com"
              className="mt-1"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={add.isPending}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add
            </Button>
          </div>
          <div className="sm:col-span-3">
            <Label htmlFor="account-note">Note (optional)</Label>
            <Input
              id="account-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Membership runs to March. Card ending 4412."
              className="mt-1"
            />
          </div>
        </form>

        {isLoading ? (
          <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        ) : byChain.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No logins recorded yet.
          </p>
        ) : (
          <div className="space-y-4">
            {byChain.map(([slug, group]) => (
              <div key={slug}>
                <p className="text-sm font-semibold">{group.name}</p>
                <div className="mt-1.5 space-y-1.5">
                  {group.rows.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold">{a.label}</span>
                        {a.isActive ? (
                          <Badge variant="secondary">{a.useCount} orders</Badge>
                        ) : (
                          <Badge className="bg-rose-100 text-rose-800">Out of rotation</Badge>
                        )}
                        <span className="text-slate-500">last used {timeAgo(a.lastUsedAt)}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto"
                          disabled={setActive.isPending}
                          onClick={() =>
                            a.isActive
                              ? setDisabling(a.id)
                              : setActive.mutate({ id: a.id, isActive: true, reason: null })
                          }
                        >
                          {a.isActive ? 'Take out' : 'Put back'}
                        </Button>
                      </div>
                      {a.note && <p className="mt-1 text-slate-500">{a.note}</p>}
                      {!a.isActive && a.disabledReason && (
                        <p className="mt-1 text-rose-600 dark:text-rose-400">{a.disabledReason}</p>
                      )}
                      {disabling === a.id && (
                        <div className="mt-2 flex gap-2">
                          <Input
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Why, so nobody puts it back by mistake"
                            className="h-9"
                          />
                          <Button
                            size="sm"
                            disabled={setActive.isPending}
                            onClick={() =>
                              setActive.mutate({ id: a.id, isActive: false, reason: reason.trim() })
                            }
                          >
                            Take out
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => { setDisabling(null); setReason(''); }}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
