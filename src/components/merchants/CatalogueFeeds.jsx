import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Copy, KeyRound, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Standing Apify feeds, so a shelf does not go stale between hand imports.
 *
 * A scrape is only true on the day it ran. The price buffer covers drift
 * smaller than itself, so a shelf three weeks old is a loss on every order
 * rather than a margin. Each feed here hands back one URL to paste into an
 * actor's integrations tab; after that the import happens on its own every
 * time that actor finishes a run.
 */

const BLANK = {
  merchantId: '',
  label: '',
  storeZipCode: '',
  storeAddress: '',
  priceBufferPercent: 7,
  aggregatorDiscountPercent: 0,
  // Overwritten by the server from the store's tier when left alone: a
  // grocery shelf weekly, a menu monthly.
  refreshEveryDays: 7,
  currency: 'USD',
};

const TONE = {
  ok: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-rose-100 text-rose-700',
  ignored: 'bg-slate-100 text-slate-600',
};

const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'Never run');

function copy(text, what) {
  navigator.clipboard?.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error('Could not copy. Select it and copy by hand.'),
  );
}

function FeedRow({ feed, onRemove, onRotate, onToggle, busy }) {
  const [shown, setShown] = useState(false);

  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{feed.label}</p>
          <p className="text-xs text-slate-500">
            {feed.storeZipCode}
            {feed.storeAddress ? ` · ${feed.storeAddress}` : ''} · buffer {feed.priceBufferPercent}%
            {feed.aggregatorDiscountPercent > 0
              ? ` · aggregator menu, less ${feed.aggregatorDiscountPercent}%`
              : ''}
            {feed.refreshEveryDays ? ` · every ${feed.refreshEveryDays} days` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {feed.lastStatus && (
            <Badge className={TONE[feed.lastStatus] || TONE.ignored}>{feed.lastStatus}</Badge>
          )}
          {/*
            A stale shelf breaks nothing and says nothing: the prices are
            simply last month's, and the difference comes out of our margin at
            the till. So it is said out loud.
          */}
          {feed.isStale && (
            <Badge className="bg-amber-100 text-amber-800">
              {feed.overdueDays > 0 ? `${feed.overdueDays} days overdue` : 'Due now'}
            </Badge>
          )}
          <Badge variant={feed.isActive ? 'default' : 'secondary'}>
            {feed.isActive ? 'Live' : 'Off'}
          </Badge>
        </div>
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {when(feed.lastRunAt)}
        {feed.lastStatus === 'ok' &&
          ` · ${feed.lastCreated} new, ${feed.lastUpdated} updated, ${feed.lastSkipped} skipped`}
      </p>
      {feed.lastError && (
        <p className="mt-1 text-xs text-rose-600">{feed.lastError}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => copy(feed.webhookUrl, 'Webhook URL')}>
          <Copy className="mr-1.5 h-3.5 w-3.5" />
          Copy webhook URL
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShown((v) => !v)}>
          <KeyRound className="mr-1.5 h-3.5 w-3.5" />
          {shown ? 'Hide it' : 'Show it'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onToggle(feed)}>
          {feed.isActive ? 'Switch off' : 'Switch on'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRotate(feed)}>
          <Repeat className="mr-1.5 h-3.5 w-3.5" />
          New URL
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-rose-600"
          disabled={busy}
          onClick={() => onRemove(feed)}
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          Delete
        </Button>
      </div>

      {shown && (
        <p className="mt-2 break-all rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
          {feed.webhookUrl}
        </p>
      )}
    </div>
  );
}

export default function CatalogueFeeds() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['catalogue-feeds'],
    queryFn: () => base44.entities.Concierge.feeds(),
  });
  const { data: merchants = [] } = useQuery({
    queryKey: ['merchants'],
    queryFn: () => base44.entities.Merchant.list(),
  });

  const feeds = data?.feeds ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['catalogue-feeds'] });
  const fail = (e) => toast.error(getErrorMessage(e));

  const create = useMutation({
    mutationFn: (body) => base44.entities.Concierge.createFeed(body),
    onSuccess: () => {
      toast.success('Feed created. Copy its URL into the actor.');
      setDraft(null);
      refresh();
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (feed) => base44.entities.Concierge.updateFeed(feed.id, { isActive: !feed.isActive }),
    onSuccess: refresh,
    onError: fail,
  });
  const rotate = useMutation({
    mutationFn: (feed) => base44.entities.Concierge.rotateFeed(feed.id),
    onSuccess: () => {
      toast.success('New URL issued. Paste it into the actor; the old one is dead.');
      refresh();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (feed) => base44.entities.Concierge.removeFeed(feed.id),
    onSuccess: () => { toast.success('Feed removed'); refresh(); },
    onError: fail,
  });

  const busy = toggle.isPending || rotate.isPending || remove.isPending;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  // The store carries the zip and the pickup address already, so picking one
  // fills them in rather than asking twice for the same facts.
  const pickStore = (id) => {
    const m = merchants.find((x) => String(x.id) === String(id));
    set({
      merchantId: id,
      label: draft?.label || m?.business_name || '',
      storeZipCode: m?.storeZipCode || draft?.storeZipCode || '',
      storeAddress: m?.storePickupAddress || draft?.storeAddress || '',
    });
  };

  const valid = draft?.merchantId && draft?.label?.trim() && draft?.storeZipCode?.trim();

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Repeat className="h-4 w-4" />
            Standing catalogue feeds
          </CardTitle>
          <p className="mt-1 text-sm text-slate-500">
            Point an Apify actor at one of these URLs and its shelf refreshes itself every time
            the scrape finishes. Prices move weekly; a buffer only covers drift smaller than itself.
          </p>
        </div>
        {!draft && (
          <Button size="sm" onClick={() => setDraft({ ...BLANK })}>
            <Plus className="mr-1.5 h-4 w-4" />
            New feed
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {draft && (
          <div className="space-y-3 rounded-xl border border-dashed p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="feed-store">Store</Label>
                <select
                  id="feed-store"
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                  value={draft.merchantId}
                  onChange={(e) => pickStore(e.target.value)}
                >
                  <option value="">Pick a store</option>
                  {merchants.map((m) => (
                    <option key={m.id} value={m.id}>{m.business_name || m.id}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-label">Name it</Label>
                <Input
                  id="feed-label"
                  value={draft.label}
                  placeholder="Publix Pine Hills, every 3 days"
                  onChange={(e) => set({ label: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-zip">Store zip code</Label>
                <Input
                  id="feed-zip"
                  value={draft.storeZipCode}
                  placeholder="32810"
                  onChange={(e) => set({ storeZipCode: e.target.value })}
                />
                <p className="text-xs text-slate-500">Drivers in this zip get the job first.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-addr">Store address</Label>
                <Input
                  id="feed-addr"
                  value={draft.storeAddress}
                  onChange={(e) => set({ storeAddress: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-buffer">Price buffer</Label>
                <Input
                  id="feed-buffer"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={draft.priceBufferPercent}
                  onChange={(e) => set({ priceBufferPercent: e.target.value })}
                />
                <p className="text-xs text-slate-500">
                  Added to every shelf price, then rounded up to the next .99.
                  6 to 8 is the usual range. Set 0 to list at the shelf price untouched.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-strip">Aggregator markup to remove (%)</Label>
                <Input
                  id="feed-strip"
                  type="number"
                  min="0"
                  max="99"
                  step="0.5"
                  value={draft.aggregatorDiscountPercent}
                  onChange={(e) => set({ aggregatorDiscountPercent: e.target.value })}
                />
                <p className="text-xs text-slate-500">
                  Only for an UberEats or DoorDash menu, which is already marked
                  up over the counter price. 15 is the usual figure. Leave 0 for
                  anything scraped from the store itself.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-days">Re-scrape every (days)</Label>
                <Input
                  id="feed-days"
                  type="number"
                  min="1"
                  max="365"
                  value={draft.refreshEveryDays}
                  onChange={(e) => set({ refreshEveryDays: e.target.value })}
                />
                <p className="text-xs text-slate-500">
                  7 for a grocery shelf, 30 for a menu. Past this the feed is
                  flagged overdue in the list above; it does not stop working.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="feed-ccy">Currency</Label>
                <Input
                  id="feed-ccy"
                  value={draft.currency}
                  onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!valid || create.isPending}
                onClick={() => create.mutate({
                  ...draft,
                  priceBufferPercent: Number(draft.priceBufferPercent) || 0,
                  aggregatorDiscountPercent: Number(draft.aggregatorDiscountPercent) || 0,
                  refreshEveryDays: Number(draft.refreshEveryDays) || 7,
                })}
              >
                {create.isPending ? 'Creating...' : 'Create feed'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
            </div>
          </div>
        )}

        {isLoading && <p className="text-sm text-slate-500">Loading feeds...</p>}

        {!isLoading && feeds.length === 0 && !draft && (
          <p className="text-sm text-slate-500">
            No feeds yet. Imports stay a manual paste until one is set up.
          </p>
        )}

        {feeds.map((feed) => (
          <FeedRow
            key={feed.id}
            feed={feed}
            busy={busy}
            onToggle={(f) => toggle.mutate(f)}
            onRotate={(f) => rotate.mutate(f)}
            onRemove={(f) => remove.mutate(f)}
          />
        ))}

        {feeds.length > 0 && (
          <p className="text-xs text-slate-400">
            In Apify: open the actor, Integrations, add a webhook on ACTOR.RUN.SUCCEEDED and paste
            the URL. Schedule groceries every 3 days and restaurants weekly. The URL contains the
            feed's secret, so treat it as a password and issue a new one if it leaks.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
