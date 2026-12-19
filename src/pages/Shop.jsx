import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import DataTable from '@/components/shared/DataTable';
import StatusBadge from '@/components/shared/StatusBadge';
import {
  Package, ShoppingBag, Store, DollarSign, Clock, Truck, AlertTriangle, RefreshCw, Send, Search,
  Globe, ExternalLink, Mail,
} from 'lucide-react';
import GoogleFeed from '@/components/shop/GoogleFeed';
import CatalogueTidy from '@/components/shop/CatalogueTidy';
import ImageProxy from '@/components/shop/ImageProxy';
import BasketRecovery from '@/components/shop/BasketRecovery';
import WelcomeOffer from '@/components/shop/WelcomeOffer';
import { format } from 'date-fns';
import { toast } from 'sonner';

/**
 * The one unsellable reason an admin can fix from here. It has to match the
 * string the sync writes, so it is named once rather than typed twice.
 */
const NOT_IN_STORE = 'Not pushed to the Shopify store';

const money = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);

const FULFILMENT = [
  'not_started', 'pushed_to_store', 'fulfilling', 'shipped', 'delivered', 'failed',
];

function Stat({ icon: Icon, label, value, tone = 'text-violet-500' }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Icon className={`w-5 h-5 ${tone}`} />
        <div>
          <p className="text-xs text-slate-500">{label}</p>
          <p className="text-xl font-bold text-slate-900">{value}</p>
        </div>
      </div>
    </Card>
  );
}

/**
 * The supplier chain, in the order it has to happen.
 *
 * Zendrop has no create-order call, so a paid order only reaches the supplier
 * by being written into the connected Shopify store, which Zendrop then reads.
 * Showing the hops separately is what makes a stuck order diagnosable: the
 * question is never "did it fail" but "which hop did it fail at".
 */
function SupplierChain({ row }) {
  return (
    <div className="text-xs leading-5">
      <p className={row.shopifyOrderName ? 'text-slate-700' : 'text-slate-400'}>
        Shopify: {row.shopifyOrderName || 'not pushed'}
      </p>
      <p className={row.zendropOrderId ? 'text-slate-700' : 'text-slate-400'}>
        Zendrop: {row.zendropOrderId ? `#${row.zendropOrderId}${row.zendropStatus ? ` (${row.zendropStatus})` : ''}` : 'not picked up'}
      </p>
      {(row.tracking || []).length > 0 && (
        <p className="font-mono text-slate-700">
          {(row.tracking || []).map((t) => t.number).join(', ')}
        </p>
      )}
      {row.fulfillmentCost != null && (
        <p className="text-slate-500">cost {money(row.fulfillmentCost)}</p>
      )}
      {row.fulfillmentError && (
        <p className="text-red-600 max-w-[16rem] truncate" title={row.fulfillmentError}>
          {row.fulfillmentError}
        </p>
      )}
    </div>
  );
}

/** Whether the chain is wired at all, and what fulfilling draws on. */
function Wiring() {
  const { data } = useQuery({
    queryKey: ['shop-fulfilment-status'],
    queryFn: () => base44.entities.Shop.fulfillmentStatus(),
    refetchInterval: 60000,
  });
  if (!data) return null;
  const missing = [];
  if (!data.zendropConfigured) missing.push('Zendrop API token');
  if (!data.shopifyConfigured) missing.push('Shopify Admin API token');
  const credit = data.zendropCredit?.balance;

  return (
    <Card className={`p-4 ${missing.length ? 'border-amber-300 bg-amber-50' : ''}`}>
      <div className="flex items-start gap-3">
        {missing.length ? <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5" /> : <Truck className="w-5 h-5 text-emerald-500 mt-0.5" />}
        <div className="text-sm">
          {missing.length ? (
            <>
              <p className="font-semibold text-amber-900">Orders cannot reach the supplier yet</p>
              <p className="text-amber-800">
                Missing: {missing.join(' and ')}. Payments are still taken and recorded; nothing ships
                until this is set.
              </p>
            </>
          ) : (
            <p className="font-semibold text-slate-900">
              Supplier chain is wired to {data.shopifyDomain}
            </p>
          )}
          <p className="text-xs text-slate-600 mt-1">
            {data.paidOrders} paid {data.paidOrders === 1 ? 'order' : 'orders'}
            {credit != null ? ` · Zendrop credit ${money(credit)}` : ''}
            {data.zendropCreditError ? ` · credit unreadable: ${data.zendropCreditError}` : ''}
          </p>
        </div>
      </div>
    </Card>
  );
}

function Orders() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');

  const { data: summary } = useQuery({
    queryKey: ['shop-order-summary'],
    queryFn: () => base44.entities.Shop.orderSummary(),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['shop-orders', status, search],
    queryFn: () => base44.entities.Shop.orders({
      ...(status !== 'all' ? { status } : {}),
      ...(search ? { search } : {}),
      limit: 100,
    }),
  });

  const update = useMutation({
    mutationFn: ({ id, body }) => base44.entities.Shop.updateOrder(id, body),
    onSuccess: () => {
      toast.success('Order updated');
      qc.invalidateQueries({ queryKey: ['shop-orders'] });
      qc.invalidateQueries({ queryKey: ['shop-order-summary'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['shop-orders'] });
    qc.invalidateQueries({ queryKey: ['shop-order-summary'] });
    qc.invalidateQueries({ queryKey: ['shop-fulfilment-status'] });
  };

  const push = useMutation({
    mutationFn: (id) => base44.entities.Shop.pushOrder(id),
    onSuccess: (r) => { toast.success(`Pushed to Shopify as ${r.order?.shopifyOrderName || 'an order'}`); refreshAll(); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const link = useMutation({
    mutationFn: (id) => base44.entities.Shop.linkOrder(id),
    onSuccess: (r) => {
      if (r.linked) toast.success(`Zendrop order #${r.order.zendropOrderId}`);
      else toast.info('Zendrop has not picked the order up yet. Try again shortly.');
      refreshAll();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const refresh = useMutation({
    mutationFn: (id) => base44.entities.Shop.refreshOrder(id),
    onSuccess: () => { toast.success('Refreshed from Zendrop'); refreshAll(); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  /**
   * Fulfilling spends real money, so the cost is fetched and shown before
   * anything is charged. Zendrop's own API works the same way: a free preview,
   * then a confirmation valid for five minutes.
   */
  const fulfil = useMutation({
    mutationFn: async (row) => {
      const preview = await base44.entities.Shop.fulfillOrder(row.id, { confirm: false });
      const cost = money(preview?.preview?.total);
      // eslint-disable-next-line no-alert
      const ok = window.confirm(
        `Fulfil ${row.orderNumber} through Zendrop?\n\nThis charges your Zendrop account ${cost} now and cannot be undone here.`,
      );
      if (!ok) return { cancelled: true };
      return base44.entities.Shop.fulfillOrder(row.id, { confirm: true });
    },
    onSuccess: (r) => {
      if (r?.cancelled) return;
      toast.success(`Dispatched. Charged ${money(r?.preview?.total)}`);
      refreshAll();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const busy = push.isPending || link.isPending || fulfil.isPending || refresh.isPending;

  /** The one action that moves this order forward, so there is nothing to choose wrongly. */
  const NextStep = ({ row }) => {
    if (row.status !== 'paid') return <span className="text-xs text-slate-400">unpaid</span>;
    if (!row.shopifyOrderId) {
      return (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => push.mutate(row.id)}>
          <Send className="w-3.5 h-3.5 mr-1" />Push to Shopify
        </Button>
      );
    }
    if (!row.zendropOrderId) {
      return (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => link.mutate(row.id)}>
          <Search className="w-3.5 h-3.5 mr-1" />Find in Zendrop
        </Button>
      );
    }
    if (!row.fulfilledAt) {
      return (
        <Button size="sm" disabled={busy} onClick={() => fulfil.mutate(row)}>
          <Truck className="w-3.5 h-3.5 mr-1" />Fulfil
        </Button>
      );
    }
    return (
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => refresh.mutate(row.id)}>
        <RefreshCw className="w-3.5 h-3.5 mr-1" />Refresh
      </Button>
    );
  };

  const columns = [
    {
      header: 'Order',
      cell: (row) => (
        <div>
          <p className="font-mono font-bold text-slate-900">{row.orderNumber}</p>
          <p className="text-xs text-slate-500">{row.email || 'no email'}</p>
        </div>
      ),
    },
    {
      header: 'Items',
      cell: (row) => (
        <div className="max-w-xs">
          <p className="text-sm">{(row.items || []).length} line{(row.items || []).length === 1 ? '' : 's'}</p>
          <p className="truncate text-xs text-slate-500">
            {(row.items || []).map((i) => `${i.quantity} x ${i.name}`).join(', ')}
          </p>
        </div>
      ),
    },
    { header: 'Total', cell: (row) => <span className="font-semibold">{money(row.total)}</span> },
    { header: 'Payment', cell: (row) => <StatusBadge status={row.status} /> },
    {
      header: 'Fulfilment',
      cell: (row) => (
        <Select
          value={row.fulfillmentStatus}
          onValueChange={(v) => update.mutate({ id: row.id, body: { fulfillmentStatus: v } })}
        >
          <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            {FULFILMENT.map((f) => (
              <SelectItem key={f} value={f}>{f.replace(/_/g, ' ')}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      header: 'Ship to',
      cell: (row) => {
        const a = row.shippingAddress?.address || row.shippingAddress;
        if (!a) return <span className="text-xs text-slate-400">not collected</span>;
        return (
          <p className="text-xs text-slate-600">
            {[a.city, a.state, a.country].filter(Boolean).join(', ')}
          </p>
        );
      },
    },
    { header: 'Supplier', cell: (row) => <SupplierChain row={row} /> },
    { header: 'Next step', cell: (row) => <NextStep row={row} /> },
    {
      header: 'Placed',
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {row.createdAt ? format(new Date(row.createdAt), 'dd MMM HH:mm') : ''}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Wiring />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat icon={ShoppingBag} label="Orders" value={summary?.orders ?? 0} />
        <Stat icon={DollarSign} label="Paid revenue" value={money(summary?.paidRevenue)} tone="text-emerald-500" />
        <Stat icon={Package} label="Paid orders" value={summary?.paidOrders ?? 0} tone="text-emerald-500" />
        <Stat icon={Clock} label="Awaiting payment" value={summary?.awaitingPayment ?? 0} tone="text-amber-500" />
        <Stat icon={Truck} label="To fulfil" value={summary?.awaitingFulfilment ?? 0} tone="text-blue-500" />
      </div>

      <DataTable
        columns={columns}
        data={data?.orders || []}
        isLoading={isLoading}
        searchPlaceholder="Search by order number..."
        searchValue={search}
        onSearchChange={setSearch}
        filterValue={status}
        onFilterChange={setStatus}
        filterOptions={[
          { value: 'all', label: 'All payments' },
          { value: 'paid', label: 'Paid' },
          { value: 'awaiting_payment', label: 'Awaiting payment' },
          { value: 'payment_failed', label: 'Failed' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />
    </div>
  );
}

/**
 * What goes into a shelf price, and the two parts of it we decide.
 *
 * The product table used to show one figure called "Cost", which read as the
 * supplier's price with shipping still to come. It was never that. This says
 * out loud what the price is built from, and lets the duty allowance and the
 * card fee be changed without a deploy. Neither moves a price until the
 * catalogue is repriced, because prices are stored on the rows.
 */
function PricingPolicy({ onRepriced }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['shop-pricing-policy'],
    queryFn: () => base44.entities.Shop.pricingPolicy(),
  });
  const saved = data ? { ...data.policy, ...data.freight } : null;

  const [draft, setDraft] = useState(null);
  const current = draft || saved;

  const save = useMutation({
    mutationFn: (next) =>
      base44.entities.PlatformSettings.update('DEFAULT', {
        shopDutyRate: Number(next.dutyRatePct) || 0,
        shopProcessingFeeRate: Number(next.processingRatePct) || 0,
        shopProcessingFeeFixed: Number(next.processingFixedUsd) || 0,
        shopMaxShippingUsd: Number(next.maxShippingUsd) || 0,
        shopMaxShippingRatio: Number(next.maxShippingRatio) || 0,
      }),
    onSuccess: () => {
      toast.success('Saved. Reprice the catalogue to apply it.');
      setDraft(null);
      qc.invalidateQueries({ queryKey: ['shop-pricing-policy'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const reprice = useMutation({
    mutationFn: () => base44.entities.Shop.reprice(),
    onSuccess: (r) => {
      toast.success(
        `Repriced ${r?.changed ?? 0} of ${r?.examined ?? 0} products` +
          (r?.raised ? `, ${r.raised} up` : '') +
          (r?.lowered ? `, ${r.lowered} down` : '') +
          (r?.withdrawn ? `, ${r.withdrawn} withdrawn on shipping` : ''),
      );
      onRepriced?.();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const field = (key, label, suffix) => (
    <label className="text-sm">
      <span className="block text-xs font-medium text-slate-500 mb-1">{label}</span>
      <span className="flex items-center gap-1">
        <Input
          type="number"
          step="0.01"
          min="0"
          className="w-24"
          value={current?.[key] ?? ''}
          onChange={(e) => setDraft({ ...current, [key]: e.target.value })}
        />
        <span className="text-xs text-slate-400">{suffix}</span>
      </span>
    </label>
  );

  return (
    <Card className="p-4">
      <p className="text-sm font-semibold text-slate-900">How a shelf price is built</p>
      <p className="text-xs text-slate-500 mt-1">
        selling price = (product + shipping + duties + card fee) x multiplier, rounded up to the next .99.
        Product and shipping come from Zendrop per item. The multiplier is 2.2x under $15, 1.8x to $35, 1.5x above.
      </p>
      <div className="flex flex-wrap items-end gap-4 mt-4">
        {field('dutyRatePct', 'Duties', '% of goods + shipping')}
        {field('processingRatePct', 'Card fee', '% of the sale')}
        {field('processingFixedUsd', 'Card fee, flat', 'USD per order')}
        {field('maxShippingUsd', 'Shipping cap', 'USD, above this we do not list it')}
        {field('maxShippingRatio', 'Shipping limit', 'x the product price')}
        <Button
          size="sm"
          disabled={!draft || save.isPending}
          onClick={() => save.mutate(current)}
        >
          {save.isPending ? 'Saving' : 'Save rates'}
        </Button>
        <Button size="sm" variant="outline" disabled={reprice.isPending} onClick={() => reprice.mutate()}>
          {reprice.isPending ? 'Repricing' : 'Reprice the catalogue'}
        </Button>
      </div>
      <p className="text-xs text-slate-400 mt-3">
        Saving a rate changes nothing on its own: prices are stored per product, so reprice to apply it.
        The card fee defaults to Stripe's 2.9% plus the 1.5% they add for an international card.
      </p>
      <p className="text-xs text-slate-400 mt-1">
        The two shipping limits hold back products whose freight dwarfs the goods, like the gaming chair
        Zendrop quoted at $1,010.88 to ship on a $36 product. They show in the table as
        "Shipping costs too much for what it is" and are never offered to a shopper.
      </p>
    </Card>
  );
}

/**
 * Everything the shop needs a search engine to know.
 *
 * The storefront is a single-page app, so a crawler walking shopvelodash.com
 * finds exactly one page unless it is handed the list. The sitemap is that
 * list, built from the live catalogue and cached for ten minutes, which is
 * why there is a rebuild button: after an import or a reprice the new
 * products should be advertised now, not when the cache happens to expire.
 */
function SearchTraffic() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shop-sitemap'],
    queryFn: () => base44.entities.Shop.sitemap(),
  });

  const rebuild = useMutation({
    mutationFn: () => base44.entities.Shop.rebuildSitemap(),
    onSuccess: (r) => {
      toast.success(`Sitemap rebuilt with ${(r?.urls ?? 0).toLocaleString()} URLs`);
      qc.invalidateQueries({ queryKey: ['shop-sitemap'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (isError) {
    return (
      <Card className="p-4">
        <p className="text-sm text-slate-600">Could not read the sitemap.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
      </Card>
    );
  }

  const n = (v) => (isLoading ? '...' : Number(v || 0).toLocaleString());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={Globe} label="URLs in the sitemap" value={n(data?.urls)} tone="text-emerald-500" />
        <Stat icon={Package} label="Products listed" value={n(data?.products)} tone="text-violet-500" />
        <Stat icon={Store} label="Categories listed" value={n(data?.categories)} tone="text-sky-500" />
        <Stat
          icon={Clock}
          label="Built"
          value={data?.builtAt ? format(new Date(data.builtAt), 'HH:mm') : 'Not yet'}
          tone="text-amber-500"
        />
      </div>

      <ImageProxy />

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">Sitemap and robots</p>
        <p className="text-xs text-slate-500 mt-1">
          Both are served from shopvelodash.com itself. That is not cosmetic: a Sitemap line in
          robots.txt is only honoured for a file on the same host as the robots.txt naming it.
        </p>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          {/* Rendered only once the URLs are known: disabled has no meaning on a link. */}
          {[
            ['Open the sitemap', data?.sitemapUrl],
            ['Open robots.txt', data?.robotsUrl],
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
        <p className="text-xs text-slate-400 mt-3">
          Rebuild after importing a catalogue or repricing. Otherwise crawlers are served the cached
          file for up to {Math.round((data?.cacheTtlSeconds || 600) / 60)} minutes.
        </p>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">What still needs doing by hand</p>
        <p className="text-xs text-slate-500 mt-1">
          The shop cannot do these for itself. Each one needs an account we own and a human to sign in.
        </p>
        <ol className="mt-3 space-y-2 text-xs text-slate-600 list-decimal list-inside">
          <li>
            Verify shopvelodash.com in Google Search Console, then submit <code>/sitemap.xml</code>.
            Google stopped accepting sitemap pings in 2023, so this is the only way in.
          </li>
          <li>Do the same in Bing Webmaster Tools, which also feeds DuckDuckGo and ChatGPT search.</li>
          <li>Set up a Google Merchant Center feed so products can appear in Shopping results.</li>
          <li>
            Links in: a Google Business Profile, the company LinkedIn and X pages, and a listing on
            Trustpilot. Those are the four that cost nothing and are ours to create.
          </li>
          <li>Link shopvelodash.com from velocouriersvc.com, and from the app store listings.</li>
        </ol>
      </Card>
    </div>
  );
}

function Products() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  // "Which ones can I not ship, and why" is the question this table gets
  // opened to answer, so it is a filter rather than nine pages of paging.
  const [state, setState] = useState('all');
  const [reason, setReason] = useState(null);
  const [pushing, setPushing] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['shop-products-admin', search, state, reason],
    queryFn: () =>
      base44.entities.Shop.products({
        ...(search ? { search } : {}),
        ...(state !== 'all' ? { state } : {}),
        ...(reason ? { reason } : {}),
        limit: 100,
      }),
  });
  const { data: status } = useQuery({
    queryKey: ['shop-status'],
    queryFn: () => base44.entities.Shop.status(),
    // A background push changes these numbers for as long as it runs, and a
    // count that only moves when you reload reads as a push that did nothing.
    refetchInterval: pushing ? 15000 : false,
  });

  const pendingPush = status?.products?.pushable ?? 0;
  useEffect(() => {
    if (pushing && pendingPush === 0) setPushing(false);
  }, [pushing, pendingPush]);
  useEffect(() => {
    if (pushing) qc.invalidateQueries({ queryKey: ['shop-products-admin'] });
  }, [pendingPush, pushing, qc]);

  const pushOne = useMutation({
    mutationFn: (id) => base44.entities.Shop.pushProduct(id),
    onSuccess: (r) => {
      if (r?.ok) toast.success(r.message || 'On sale');
      else toast.error(r?.message || 'Could not push that to the store');
      qc.invalidateQueries({ queryKey: ['shop-products-admin'] });
      qc.invalidateQueries({ queryKey: ['shop-status'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const pushAll = useMutation({
    mutationFn: () => base44.entities.Shop.pushUnsellable(),
    onSuccess: (r) => {
      if (r?.started) {
        setPushing(true);
        toast.success(r.message);
      } else {
        toast.success(r?.message || 'Nothing to push');
      }
      qc.invalidateQueries({ queryKey: ['shop-status'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const syncStore = useMutation({
    mutationFn: () => base44.entities.Shop.syncStore(),
    onSuccess: (r) => {
      toast.success(
        `${r?.synced ?? 0} of ${r?.listed ?? 0} products are sellable` +
          (r?.skipped ? `, ${r.skipped} skipped` : '') +
          (r?.delisted ? `, ${r.delisted} delisted` : ''),
      );
      qc.invalidateQueries({ queryKey: ['shop-products-admin'] });
      qc.invalidateQueries({ queryKey: ['shop-status'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const columns = [
    {
      header: 'Product',
      cell: (row) => (
        <div className="flex items-center gap-3 max-w-md">
          {row.image && <img src={row.image} alt="" className="w-10 h-10 rounded-lg object-cover" />}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{row.name}</p>
            <p className="text-xs text-slate-500">{row.categoryName}</p>
          </div>
        </div>
      ),
    },
    {
      // One figure called "Cost" read as the product price with shipping
      // still to come, which is how a healthy $11 margin looked like $1.
      // Every part of what a sale costs is its own line now.
      header: 'What it costs us',
      cell: (row) => (
        <div className="text-xs leading-5 text-slate-600 whitespace-nowrap">
          <div>Product <span className="tabular-nums">{money(row.wholesalePrice)}</span></div>
          <div>Shipping <span className="tabular-nums">{money(row.shippingCost)}</span></div>
          {Number(row.dutyCost) > 0 && (
            <div>Duties <span className="tabular-nums">{money(row.dutyCost)}</span></div>
          )}
          <div>Card fee <span className="tabular-nums">{money(row.processingFee)}</span></div>
          <div className="border-t border-slate-200 pt-0.5 mt-0.5 font-semibold text-slate-900">
            <span className="tabular-nums">{money(row.landedCost)}</span>
          </div>
        </div>
      ),
    },
    { header: 'Multiplier', cell: (row) => <span className="text-sm">{Number(row.multiplier).toFixed(1)}x</span> },
    { header: 'Retail', cell: (row) => <span className="font-semibold">{money(row.retailPrice)}</span> },
    {
      header: 'You keep',
      cell: (row) => {
        const m = Number(row.retailPrice) - Number(row.landedCost);
        const pct = Number(row.retailPrice) > 0 ? Math.round((m / Number(row.retailPrice)) * 100) : 0;
        return (
          <div className="whitespace-nowrap">
            <span className={m > 0 ? 'text-emerald-600 font-medium' : 'text-rose-600 font-medium'}>{money(m)}</span>
            <span className="text-xs text-slate-400 ml-1">{pct}%</span>
          </div>
        );
      },
    },
    { header: 'Stock', cell: (row) => <StatusBadge status={row.inStock ? 'active' : 'offline'} /> },
    {
      header: 'Options',
      cell: (row) => <span className="text-sm text-slate-600">{row.variants?.length || 0}</span>,
    },
    {
      // The only column that says whether a product can actually be shipped.
      // A product missing from the Shopify store cannot be fulfilled at all,
      // which is why it is shown next to the price rather than buried.
      header: 'Sellable',
      cell: (row) =>
        row.isFulfillable ? (
          <StatusBadge status="active" />
        ) : (
          <span className="text-xs font-medium text-amber-600">
            {row.unsellableReason || 'Not yet diagnosed'}
          </span>
        ),
    },
    {
      header: '',
      cell: (row) =>
        row.isFulfillable || row.unsellableReason !== NOT_IN_STORE ? null : (
          <Button
            size="sm"
            variant="outline"
            disabled={pushOne.isPending}
            onClick={() => pushOne.mutate(row.id)}
          >
            {pushOne.isPending && pushOne.variables === row.id ? 'Pushing' : 'Push to store'}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Stat icon={Package} label="In catalogue" value={status?.products?.total ?? status?.active ?? 0} />
        <Stat icon={Package} label="Sellable on the shop" value={status?.products?.sellable ?? 0} />
        {(status?.products?.unsellable ?? 0) > 0 && (
          <Stat icon={Package} label="Cannot be shipped" value={status.products.unsellable} />
        )}
        <Button variant="outline" onClick={() => syncStore.mutate()} disabled={syncStore.isPending}>
          {syncStore.isPending ? 'Syncing the store (several minutes)' : 'Sync from Shopify store'}
        </Button>
      </div>

      <PricingPolicy onRepriced={() => qc.invalidateQueries({ queryKey: ['shop-products-admin'] })} />
      <CatalogueTidy />
      {/* Why the unsellable ones are unsellable. Without this the dashboard
          could only say "155 cannot be shipped", which is a number nobody can
          do anything with. Each reason is also a filter. */}
      {(status?.products?.reasons || []).length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <p className="text-sm font-semibold text-slate-900">Why {status.products.unsellable} cannot be shipped</p>
            {status.products.reasons.map((r) => (
              <button
                key={r.reason}
                type="button"
                onClick={() => {
                  setState('unsellable');
                  setReason(reason === r.reason ? null : r.reason);
                }}
                className={`text-sm underline-offset-2 hover:underline ${
                  reason === r.reason ? 'font-semibold text-slate-900 underline' : 'text-slate-600'
                }`}
              >
                {r.count} {r.reason.toLowerCase()}
              </button>
            ))}
            {pendingPush > 0 && (
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => pushAll.mutate()}
                disabled={pushAll.isPending || pushing}
              >
                {pushing ? `Pushing, ${pendingPush} to go` : `Push all ${pendingPush} to the store`}
              </Button>
            )}
          </div>
          {pendingPush > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Pushing puts the product into the Shopify store, which is the only thing Zendrop will
              dispatch from. It takes about a minute each and runs in the background, so you can
              leave this page.
            </p>
          )}
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: 'All' },
          { id: 'sellable', label: 'Sellable' },
          { id: 'unsellable', label: 'Cannot be shipped' },
          { id: 'hidden', label: 'Hidden' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setState(f.id);
              setReason(null);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              state === f.id && !reason
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {f.label}
          </button>
        ))}
        {reason && (
          <span className="rounded-full border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-medium text-white">
            {reason}
          </span>
        )}
      </div>

      <DataTable
        columns={columns}
        data={data?.products || []}
        isLoading={isLoading}
        searchPlaceholder="Search products..."
        searchValue={search}
        onSearchChange={setSearch}
      />
    </div>
  );
}

function Applications() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['shop-applications'],
    queryFn: () => base44.entities.Shop.applications({ limit: 100 }),
  });
  const update = useMutation({
    mutationFn: ({ id, body }) => base44.entities.Shop.updateApplication(id, body),
    onSuccess: () => {
      toast.success('Application updated');
      qc.invalidateQueries({ queryKey: ['shop-applications'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const columns = [
    {
      header: 'Business',
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.businessName}</p>
          <p className="text-xs text-slate-500">{row.contactName}</p>
        </div>
      ),
    },
    {
      header: 'Contact',
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <p>{row.email}</p>
          {row.phone && <p>{row.phone}</p>}
        </div>
      ),
    },
    { header: 'Country', cell: (row) => <span className="text-sm">{row.country || '-'}</span> },
    {
      // Applications now arrive from the app as well as the storefront, and in
      // the app the question is "what do you sell". Without it the decision is
      // being made off a business name alone.
      header: 'What they sell',
      cell: (row) => (
        <div className="max-w-xs text-xs text-slate-600">
          <p>{row.productCategory || '-'}</p>
          {row.website && <p className="truncate text-slate-400">{row.website}</p>}
          {row.message && <p className="mt-1 line-clamp-2 text-slate-500">{row.message}</p>}
        </div>
      ),
    },
    { header: 'Status', cell: (row) => <StatusBadge status={row.status} /> },
    {
      header: 'Decision',
      cell: (row) => (
        <Select
          value={row.status}
          onValueChange={(v) => update.mutate({ id: row.id, body: { status: v } })}
        >
          <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            {['new', 'reviewing', 'approved', 'rejected'].map((sv) => (
              <SelectItem key={sv} value={sv}>{sv}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      header: 'Received',
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {row.createdAt ? format(new Date(row.createdAt), 'dd MMM HH:mm') : ''}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={data?.applications || []}
      isLoading={isLoading}
    />
  );
}

export default function Shop() {
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Shop</h1>
        <p className="text-sm text-slate-500">
          Orders, catalogue and merchant applications from shopvelodash.com.
        </p>
      </div>

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders"><ShoppingBag className="w-4 h-4 mr-2" />Orders</TabsTrigger>
          <TabsTrigger value="products"><Package className="w-4 h-4 mr-2" />Catalogue</TabsTrigger>
          <TabsTrigger value="applications"><Store className="w-4 h-4 mr-2" />Merchant applications</TabsTrigger>
          <TabsTrigger value="seo"><Globe className="w-4 h-4 mr-2" />Search traffic</TabsTrigger>
          <TabsTrigger value="growth"><Mail className="w-4 h-4 mr-2" />Selling</TabsTrigger>
        </TabsList>
        <TabsContent value="orders" className="mt-4"><Orders /></TabsContent>
        <TabsContent value="products" className="mt-4"><Products /></TabsContent>
        <TabsContent value="applications" className="mt-4"><Applications /></TabsContent>
        <TabsContent value="seo" className="mt-4"><SearchTraffic /></TabsContent>
        <TabsContent value="growth" className="mt-4">
          <div className="space-y-6">
            <GoogleFeed />
            <BasketRecovery />
            <WelcomeOffer />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
