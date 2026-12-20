import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Store, MapPin, AlertTriangle, Image as ImageIcon } from 'lucide-react';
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

/**
 * The storefronts that exist, and whether each is taking orders.
 *
 * Pausing one stops it offering windows at all, which is the only honest
 * thing to show on a public holiday or in a zip we have nobody in. A store
 * that merely has no drivers still takes orders, so this is deliberately a
 * separate switch from anything automatic.
 */
function StoreList() {
  const queryClient = useQueryClient();
  const [pausing, setPausing] = useState(null);

  const { data: merchants = [], isLoading } = useQuery({
    queryKey: ['merchants'],
    queryFn: () => base44.entities.Merchant.list(),
  });

  const stores = useMemo(
    () => merchants.filter((m) => m.fulfillmentType === 'concierge_pickup'),
    [merchants],
  );

  const [logoFor, setLogoFor] = useState(null);

  const setLogo = useMutation({
    mutationFn: ({ id, logoUrl }) => base44.entities.Concierge.setStoreLogo(id, logoUrl),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
      setLogoFor(null);
      toast.success(res.message);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const pause = useMutation({
    mutationFn: ({ id, until, reason }) =>
      base44.entities.Concierge.pauseStore(id, until, reason),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
      setPausing(null);
      toast.success(res.message);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (isLoading || stores.length === 0) return null;

  const pausedNow = (m) =>
    m.conciergePausedUntil && new Date(m.conciergePausedUntil) > new Date();

  return (
    <div className="pt-2 border-t">
      <p className="font-medium mb-2 text-sm">Storefronts ({stores.length})</p>
      <div className="space-y-2">
        {stores.map((m) => (
          <div
            key={m.id}
            className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
          >
            {/* The sign this shop shows in the app, and the stand-in on any
                of its products with no picture of their own. */}
            <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded border bg-slate-50">
              {m.logoUrl ? (
                <img
                  src={m.logoUrl}
                  alt=""
                  className="h-full w-full object-contain"
                  onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                />
              ) : (
                <ImageIcon className="h-4 w-4 text-slate-300" />
              )}
            </span>
            <span className="font-medium">{m.businessName}</span>
            {m.conciergeTier && (
              <span className={`rounded px-1.5 py-0.5 text-xs ${TIER_STYLE[m.conciergeTier] || 'bg-slate-100 text-slate-700'}`}>
                {m.conciergeLeadMinutes} min
              </span>
            )}
            {!m.conciergeChainSlug && (
              // Production has one of these: a merchant flagged concierge by
              // hand with no chain behind it. It is not a shop anyone can be
              // sent to, and the app and the website both skip it, so say so
              // here rather than leave it looking set up.
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
                No chain set, so shoppers never see it
              </span>
            )}
            {m.itemCount === 0 && (
              // A storefront created and never stocked looks exactly like a
              // broken one from the app: the shop appears on the rail and
              // the shelf below it is bare. Say which it is.
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                No items yet
              </span>
            )}
            {m.itemCount > 0 && (
              <span className="text-xs text-slate-500">{m.itemCount} items</span>
            )}
            {pausedNow(m) ? (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs text-rose-800">
                Paused until {new Date(m.conciergePausedUntil).toLocaleDateString()}
                {m.conciergePauseReason ? ` - ${m.conciergePauseReason}` : ''}
              </span>
            ) : (
              <span className="text-xs text-slate-500">Taking orders</span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {logoFor === m.id ? (
                <LogoForm
                  busy={setLogo.isPending}
                  initial={m.logoUrl || ''}
                  onCancel={() => setLogoFor(null)}
                  onSave={(logoUrl) => setLogo.mutate({ id: m.id, logoUrl })}
                />
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setLogoFor(m.id)}>
                  Logo
                </Button>
              )}
              {pausedNow(m) ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pause.isPending}
                  onClick={() => pause.mutate({ id: m.id, until: null, reason: null })}
                >
                  Resume
                </Button>
              ) : pausing === m.id ? (
                <PauseForm
                  busy={pause.isPending}
                  onCancel={() => setPausing(null)}
                  onPause={(until, reason) => pause.mutate({ id: m.id, until, reason })}
                />
              ) : (
                <Button size="sm" variant="outline" onClick={() => setPausing(m.id)}>
                  Pause
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * One shop's own sign.
 *
 * Clearing it falls back to the chain's mark rather than to nothing: a
 * storefront showing no sign at all is the thing this is here to fix.
 */
function LogoForm({ busy, initial, onCancel, onSave }) {
  const [url, setUrl] = useState(initial);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://.../this-branch.png"
        className="max-w-[260px]"
      />
      <Button size="sm" disabled={busy} onClick={() => onSave(url.trim() || null)}>
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** Until when, and why. Both go on the record, because next week nobody remembers. */
function PauseForm({ busy, onCancel, onPause }) {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const [until, setUntil] = useState(tomorrow);
  const [reason, setReason] = useState('');

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="date"
        value={until}
        onChange={(e) => setUntil(e.target.value)}
        className="max-w-[150px]"
      />
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Christmas Day"
        className="max-w-[180px]"
      />
      <Button
        size="sm"
        disabled={busy || !until}
        onClick={() => onPause(new Date(`${until}T23:59:59`).toISOString(), reason.trim() || null)}
      >
        Pause
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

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

  const registerShelves = useMutation({
    mutationFn: () => base44.entities.Concierge.registerShelves(),
    onSuccess: (res) => {
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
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

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => create.mutate()} disabled={!canCreate || create.isPending}>
            {create.isPending ? 'Creating...' : 'Create storefront'}
          </Button>
          {/* The grocery, food and pharmacy screens list by category TYPE,
              and the type lives on the category row. Imports write those
              rows now; catalogues brought in before that did not, and their
              shelves are invisible on those screens until this runs. */}
          <Button
            variant="outline"
            disabled={registerShelves.isPending}
            onClick={() => registerShelves.mutate()}
          >
            {registerShelves.isPending ? 'Registering...' : 'Register imported shelves'}
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Press Register if an imported catalogue is missing from the
          Grocery, Food or Pharmacy screen in the app. It reads the shelves
          off the products themselves and is safe to press twice.
        </p>

        <StoreList />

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
