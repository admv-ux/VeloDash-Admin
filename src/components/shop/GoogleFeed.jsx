import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Package, ShoppingCart, Clock, ExternalLink, RefreshCw, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ShopStat from './ShopStat';

/**
 * The Google Shopping feed.
 *
 * Free Shopping listings are the only channel the shop can open without a
 * budget, and the feed is the whole of it. The numbers matter because Merchant
 * Center silently drops a row it cannot parse: a count that falls is the only
 * warning anyone gets.
 */
export default function GoogleFeed() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shop-feed'],
    queryFn: () => base44.entities.Shop.feed(),
  });

  const rebuild = useMutation({
    mutationFn: () => base44.entities.Shop.rebuildFeed(),
    onSuccess: (r) => {
      toast.success(`Feed rebuilt with ${(r?.inFeed ?? 0).toLocaleString()} products`);
      qc.invalidateQueries({ queryKey: ['shop-feed'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (isError) {
    return (
      <Card className="p-4">
        <p className="text-sm text-slate-600">Could not read the product feed.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
      </Card>
    );
  }

  const n = (v) => (isLoading ? '...' : Number(v || 0).toLocaleString());
  const dropped = Number(data?.excluded || 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ShopStat icon={ShoppingCart} label="Products in the feed" value={n(data?.inFeed)} tone="text-emerald-500" />
        <ShopStat icon={Package} label="In stock" value={n(data?.inStock)} />
        <ShopStat icon={AlertTriangle} label="Left out" value={n(data?.excluded)} tone={dropped > 0 ? 'text-amber-500' : 'text-slate-400'} />
        <ShopStat
          icon={Clock}
          label="Built"
          value={data?.builtAt ? format(new Date(data.builtAt), 'HH:mm') : 'Not yet'}
          tone="text-amber-500"
        />
      </div>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">Google Merchant Center feed</p>
        <p className="text-xs text-slate-500 mt-1">
          Prices are in US dollars with US delivery included, so the feed covers the United States
          only. Advertising a price we would not charge is what gets a Merchant Center account
          suspended, and every other destination is priced differently.
        </p>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          {[
            ['Open the XML feed', data?.xmlUrl],
            ['Download the CSV', data?.csvUrl],
          ]
            .filter(([, href]) => href)
            .map(([label, href]) => (
              <Button key={label} size="sm" variant="outline" asChild>
                <a href={href} target="_blank" rel="noreferrer">
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {label}
                </a>
              </Button>
            ))}
          <Button size="sm" disabled={rebuild.isPending} onClick={() => rebuild.mutate()}>
            <RefreshCw className={`w-4 h-4 mr-2 ${rebuild.isPending ? 'animate-spin' : ''}`} />
            {rebuild.isPending ? 'Rebuilding' : 'Rebuild now'}
          </Button>
        </div>
        {dropped > 0 && (
          <p className="text-xs text-amber-600 mt-3">
            {dropped.toLocaleString()} products are not in the feed. A row is left out when it has no
            price, no title, or no image served over https, because Google rejects all three.
          </p>
        )}
        <p className="text-xs text-slate-400 mt-3">
          The feed is cached for {Math.round((data?.cacheTtlSeconds || 3600) / 60)} minutes. Rebuild
          after an import or a reprice, otherwise Google fetches the old prices.
        </p>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">Getting it in front of shoppers</p>
        <p className="text-xs text-slate-500 mt-1">
          The feed is ready to submit. These steps need an account and a person signed into it.
        </p>
        <ol className="mt-3 space-y-2 text-xs text-slate-600 list-decimal list-inside">
          <li>Create a Google Merchant Center account and claim shopvelodash.com.</li>
          <li>
            Under Products, add a scheduled fetch pointing at the XML URL above. Daily is enough.
          </li>
          <li>
            Opt in to free listings in Merchant Center. They cost nothing and are the point of the
            feed: paid Shopping campaigns are a separate decision.
          </li>
          <li>Expect two to five days for the first review, and fix whatever it flags.</li>
        </ol>
      </Card>
    </div>
  );
}
