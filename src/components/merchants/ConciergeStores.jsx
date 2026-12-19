import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Store, MapPin, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Create the storefront a chain's catalogue is imported into.
 *
 * A price belongs to one shop, not to a brand: a Walmart in Brentwood and a
 * Walmart in Hollywood are different shelves. So the unit here is chain plus
 * zip, and an import has to land on exactly one of them. Creating the same
 * pair twice is harmless and simply hands back the store that exists.
 */

const TIER_LABEL = {
  grocery_retail: 'Grocery & warehouse',
  fast_food: 'Fast food',
  pharmacy_otc: 'Pharmacy & wellness',
};

const TIER_STYLE = {
  grocery_retail: 'bg-emerald-100 text-emerald-800',
  fast_food: 'bg-amber-100 text-amber-800',
  pharmacy_otc: 'bg-sky-100 text-sky-800',
};

export default function ConciergeStores() {
  const queryClient = useQueryClient();
  const [chainSlug, setChainSlug] = useState('');
  const [zip, setZip] = useState('');
  const [address, setAddress] = useState('');
  const [branch, setBranch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['concierge-chains'],
    queryFn: () => base44.entities.Concierge.chains(),
  });

  const chains = data?.chains || [];
  const launchAreas = data?.launchAreas || [];
  const chain = useMemo(
    () => chains.find((c) => c.slug === chainSlug) || null,
    [chains, chainSlug],
  );

  const launchZips = useMemo(
    () => new Set(launchAreas.flatMap((a) => a.zips)),
    [launchAreas],
  );
  // Only a warning: a store outside these is allowed, it simply has no
  // drivers yet, and the operator is the one who knows whether that is about
  // to change.
  const outsideLaunchArea = /^\d{5}$/.test(zip.trim()) && !launchZips.has(zip.trim());

  const create = useMutation({
    mutationFn: () =>
      base44.entities.Concierge.provisionStore({
        chainSlug,
        zip: zip.trim(),
        address: address.trim() || undefined,
        branch: branch.trim() || undefined,
      }),
    onSuccess: (result) => {
      toast.success(result.message);
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
      setAddress('');
      setBranch('');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const unservable = chain?.pickupSupport === 'none';
  const canCreate = Boolean(chainSlug) && /^\d{5}$/.test(zip.trim()) && !unservable;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Store className="w-5 h-5" />
          Concierge storefronts
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-500">
          Create the store first, then import its catalogue against it. One
          storefront per shop, not per brand: a zip with four Walmarts needs
          four, because the prices and the pickup door are different at each.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="cs-chain">Chain</Label>
            <select
              id="cs-chain"
              className="w-full h-10 px-3 border rounded-md bg-white"
              value={chainSlug}
              onChange={(e) => setChainSlug(e.target.value)}
              disabled={isLoading}
            >
              <option value="">Select a chain</option>
              {Object.keys(TIER_LABEL).map((tier) => (
                <optgroup key={tier} label={TIER_LABEL[tier]}>
                  {chains
                    .filter((c) => c.tier === tier)
                    .map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="cs-zip">Store zip code</Label>
            <Input
              id="cs-zip"
              value={zip}
              placeholder="90015"
              onChange={(e) => setZip(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="cs-branch">Branch (optional)</Label>
            <Input
              id="cs-branch"
              value={branch}
              placeholder="Olympic Blvd"
              onChange={(e) => setBranch(e.target.value)}
            />
            <p className="text-xs text-slate-500 mt-1">
              A zip often has three or four of the same chain. Name the branch
              and each one gets its own storefront and its own shelf.
            </p>
          </div>

          <div>
            <Label htmlFor="cs-address">Pickup address (optional)</Label>
            <Input
              id="cs-address"
              value={address}
              placeholder="Street the driver actually goes to"
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
        </div>

        {chain && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge className={TIER_STYLE[chain.tier]}>{TIER_LABEL[chain.tier]}</Badge>
            <span className="text-slate-500">
              Earliest window opens {chain.leadMinutes} minutes after the order
            </span>
            {chain.membershipRequired && (
              <Badge className="bg-purple-100 text-purple-800">
                Needs our club membership
              </Badge>
            )}
            {chain.pickupSupport === 'limited' && (
              <Badge className="bg-amber-100 text-amber-800">
                Only some branches take online pickup
              </Badge>
            )}
            {chain.source === 'aggregator' && (
              <Badge className="bg-slate-100 text-slate-700">
                Aggregator prices, set the buffer to 0 on import
              </Badge>
            )}
          </div>
        )}

        {unservable && (
          <div className="flex items-start gap-2 p-3 rounded-md bg-red-50 text-red-800 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              {chain.name} has no online pickup, so an order placed against it
              could never be bought. It cannot be set up until in-store runners
              exist.
            </span>
          </div>
        )}

        {outsideLaunchArea && !unservable && (
          <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 text-amber-800 text-sm">
            <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              We have no drivers in {zip.trim()} yet. The store can still be
              created, but nothing there will be claimed until one is active.
            </span>
          </div>
        )}

        <Button onClick={() => create.mutate()} disabled={!canCreate || create.isPending}>
          {create.isPending ? 'Creating...' : 'Create storefront'}
        </Button>

        {launchAreas.length > 0 && (
          <div className="pt-2 border-t text-sm">
            <p className="font-medium mb-1">Where we have drivers</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-500">
              {launchAreas.map((a) => (
                <span key={`${a.city}-${a.state}`}>
                  <span className="text-slate-700">{a.city}, {a.state}</span>{' '}
                  {a.zips.join(', ')}
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
