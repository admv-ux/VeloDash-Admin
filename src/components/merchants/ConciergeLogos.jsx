import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Image as ImageIcon, Search } from 'lucide-react';
import { toast } from 'sonner';

/**
 * A mark for each chain we buy from.
 *
 * A scraped catalogue usually arrives with no usable pictures at all: the
 * first real file had "https://unsplash.com" in every image field, which is
 * a web page and not a photo. A shelf of grey boxes tells a shopper nothing
 * about whose shelf it is, and the chain's sign is the one picture we can
 * always be sure of.
 *
 * Set once per chain, because a storefront exists per zip: a Walmart in
 * Apopka and a Walmart in Burbank are different shops and the same sign.
 * Saving also pushes the mark to that chain's shops, so there is no second
 * step for anyone to forget. A shop given its own sign by hand keeps it.
 */

const TIER_LABEL = {
  grocery_retail: 'Grocery & warehouse',
  fast_food: 'Fast food',
  pharmacy_otc: 'Pharmacy & wellness',
};

export default function ConciergeLogos() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const [drafts, setDrafts] = useState({});
  // A link that is a web page rather than a picture loads as nothing, which
  // looks exactly like a chain with no mark at all. Several of the first
  // marks saved were share links and landing pages, so say which.
  const [broken, setBroken] = useState({});

  const { data, isLoading } = useQuery({
    queryKey: ['concierge-chains'],
    queryFn: () => base44.entities.Concierge.chains(),
  });

  const chains = useMemo(() => data?.chains || [], [data]);

  const save = useMutation({
    mutationFn: ({ slug, logoUrl }) => base44.entities.Concierge.setChainLogo(slug, logoUrl),
    onSuccess: (res, vars) => {
      toast.success(res.message);
      setDrafts((d) => {
        const next = { ...d };
        delete next[vars.slug];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['concierge-chains'] });
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return chains;
    return chains.filter((c) => c.name.toLowerCase().includes(needle));
  }, [chains, filter]);

  const withLogo = chains.filter((c) => c.logoUrl).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="w-5 h-5" />
          Chain logos
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-500">
          One mark per chain, used on the store card in the app and as the
          stand-in on any product of theirs with no picture of its own.
          Saving pushes it to every storefront of that chain; a storefront
          given its own sign by hand keeps it.
        </p>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              value={filter}
              placeholder="Find a chain"
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <span className="text-sm text-slate-500">
            {withLogo} of {chains.length} have one
          </span>
        </div>

        {isLoading && <p className="text-sm text-slate-500">Loading chains...</p>}

        <div className="max-h-[420px] overflow-y-auto divide-y rounded-md border">
          {shown.map((chain) => {
            const draft = drafts[chain.slug];
            const value = draft !== undefined ? draft : (chain.logoUrl || '');
            const dirty = draft !== undefined && draft !== (chain.logoUrl || '');
            const busy = save.isPending && save.variables?.slug === chain.slug;

            return (
              <div key={chain.slug} className="flex flex-wrap items-center gap-3 p-2">
                <div className={`h-10 w-10 shrink-0 overflow-hidden rounded border ${broken[chain.slug] ? 'border-rose-300 bg-rose-50' : 'bg-slate-50'}`}>
                  {chain.logoUrl ? (
                    <img
                      src={chain.logoUrl}
                      alt=""
                      className="h-full w-full object-contain"
                      onError={() => setBroken((b) => ({ ...b, [chain.slug]: true }))}
                      onLoad={() => setBroken((b) => (b[chain.slug] ? { ...b, [chain.slug]: false } : b))}
                    />
                  ) : null}
                </div>
                <div className="min-w-[160px]">
                  <p className="text-sm font-medium">{chain.name}</p>
                  {broken[chain.slug] ? (
                    <p className="text-xs font-medium text-rose-600">
                      Not a picture, so nothing will show
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500">{TIER_LABEL[chain.tier] || chain.tier}</p>
                  )}
                </div>
                <Input
                  className="flex-1 min-w-[220px]"
                  value={value}
                  placeholder="https://.../walmart.png"
                  onChange={(e) => setDrafts((d) => ({ ...d, [chain.slug]: e.target.value }))}
                />
                <Button
                  size="sm"
                  disabled={!dirty || busy}
                  onClick={() => save.mutate({ slug: chain.slug, logoUrl: value.trim() || null })}
                >
                  {busy ? 'Saving...' : 'Save'}
                </Button>
                {chain.logoUrl && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => save.mutate({ slug: chain.slug, logoUrl: null })}
                  >
                    Clear
                  </Button>
                )}
              </div>
            );
          })}
          {!isLoading && shown.length === 0 && (
            <p className="p-3 text-sm text-slate-500">No chain matches that.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
