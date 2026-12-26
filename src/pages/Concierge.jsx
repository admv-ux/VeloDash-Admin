import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  ShoppingBag, Truck, Clock, MapPin, Phone, RefreshCw, CheckCircle2, Mail, Copy,
  AlertTriangle, TrendingUp, Snowflake, StickyNote, ShieldCheck, KeyRound, Car, Pencil,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNewOrderAlert } from '@/hooks/use-new-order-alert';
import CatalogueImport from '@/components/merchants/CatalogueImport';
import ConciergeStores from '@/components/merchants/ConciergeStores';
import ConciergeOrders from '@/components/merchants/ConciergeOrders';
import ConciergeAccounts from '@/components/merchants/ConciergeAccounts';
import ConciergeLogos from '@/components/merchants/ConciergeLogos';
import ConciergeServiceAreas from '@/components/merchants/ConciergeServiceAreas';
import ConciergeItemImages from '@/components/merchants/ConciergeItemImages';
import CatalogueFeeds from '@/components/merchants/CatalogueFeeds';

/**
 * The operations desk for concierge pickups.
 *
 * Two columns because there are exactly two things a person does here: buy
 * the order from the store, then release it to drivers once the store says
 * it is packed. Anything else belongs on the order screen.
 */

const money = (amount, currency) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' })
      .format(Number(amount) || 0);
  } catch {
    return `${currency || ''} ${Number(amount || 0).toFixed(2)}`;
  }
};

const copyText = (text, what) => {
  navigator.clipboard?.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error('Could not copy. Select it and copy by hand.'),
  );
};

const timeOnly = (iso) =>
  iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : null;

function windowLabel(order) {
  const from = timeOnly(order.deliveryWindowStart);
  const to = timeOnly(order.deliveryWindowEnd);
  return from && to ? `${from} - ${to}` : 'No window set';
}

/** Minutes left in the promised window, so a slipping order is obvious. */
function windowPressure(order) {
  if (!order.deliveryWindowEnd) return null;
  const minutes = Math.round((new Date(order.deliveryWindowEnd) - new Date()) / 60000);
  if (minutes < 0) return { text: `${Math.abs(minutes)} min late`, tone: 'late' };
  if (minutes <= 45) return { text: `${minutes} min left`, tone: 'tight' };
  return { text: `${minutes} min left`, tone: 'ok' };
}

const TIER_LABEL = {
  grocery_retail: 'Grocery & warehouse',
  fast_food: 'Fast food',
  pharmacy_otc: 'Pharmacy',
};

const TIER_BADGE = {
  grocery_retail: 'bg-emerald-100 text-emerald-800',
  fast_food: 'bg-amber-100 text-amber-800',
  pharmacy_otc: 'bg-sky-100 text-sky-800',
};

const HANDOFF_LABEL = {
  curbside: 'Curbside stall',
  counter: 'Counter or mobile shelf',
  drive_thru: 'Drive-thru',
};

function OrderCard({ order, children, onNote, noteBusy }) {
  const pressure = windowPressure(order);
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{order.orderNumber}</p>
          <p className="text-xs text-slate-500">{order.storeName || 'Unknown store'}</p>
          {order.conciergeTier && (
            <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${TIER_BADGE[order.conciergeTier] || 'bg-slate-100 text-slate-700'}`}>
              {TIER_LABEL[order.conciergeTier] || order.conciergeTier}
            </span>
          )}
        </div>
        <div className="text-right">
          <p className="font-semibold">{money(order.totalAmount, order.currency)}</p>
          <p className="text-xs text-slate-500">
            {order.items?.length || 0} item{order.items?.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="secondary" className="gap-1">
          <Clock className="h-3 w-3" />
          {windowLabel(order)}
        </Badge>
        {pressure && (
          <Badge
            className={
              pressure.tone === 'late'
                ? 'bg-red-600 hover:bg-red-600'
                : pressure.tone === 'tight'
                  ? 'bg-amber-500 hover:bg-amber-500'
                  : 'bg-emerald-600 hover:bg-emerald-600'
            }
          >
            {pressure.text}
          </Badge>
        )}
        {order.storeZipCode && (
          <Badge variant="outline" className="gap-1">
            <MapPin className="h-3 w-3" />
            {order.storeZipCode}
          </Badge>
        )}
        {order.hasTemperatureSensitive && (
          <Badge className="gap-1 bg-sky-600 hover:bg-sky-600">
            <Snowflake className="h-3 w-3" />
            Hot or cold
          </Badge>
        )}
        {order.holdForMinutes > 0 && (
          <Badge className="gap-1 bg-slate-600 hover:bg-slate-600">
            <Clock className="h-3 w-3" />
            Place in {order.holdForMinutes} min
          </Badge>
        )}
      </div>

      {order.customerName && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <Phone className="h-3 w-3" />
          {order.customerName}
          {order.customerPhone ? ` - ${order.customerPhone}` : ''}
        </p>
      )}

      {order.deliveryAddress && (
        <p className="mt-1 text-xs text-slate-500">{order.deliveryAddress}</p>
      )}

      {Array.isArray(order.items) && order.items.length > 0 && (
        <ul className="mt-3 space-y-0.5 border-t pt-3 text-xs text-slate-600 dark:text-slate-400">
          {order.items.slice(0, 6).map((it, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="truncate">{it.quantity} x {it.productName}</span>
              <span className="shrink-0">{money(it.itemTotal, order.currency)}</span>
            </li>
          ))}
          {order.items.length > 6 && (
            <li className="text-slate-400">and {order.items.length - 6} more</li>
          )}
        </ul>
      )}

      {/*
        What the customer wants done about anything the store is out of. Read
        before the buyer walks the aisle, not after, which is the whole reason
        it is asked at checkout.
      */}
      {order.substitutionPreference && (
        <p className="mt-3 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
          <span className="font-semibold">
            {order.substitutionPreference === 'refund'
              ? 'Out of stock: refund that line, do not swap it.'
              : 'Out of stock: closest equivalent is fine.'}
          </span>
          {order.substitutionNote ? ` "${order.substitutionNote}"` : ''}
        </p>
      )}

      {order.holdForMinutes > 0 && (
        <p className="mt-3 rounded-lg bg-slate-100 p-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Hot food. Placing it now means it waits {order.holdForMinutes} minutes on a shelf
          and arrives cold. Leave it until nearer the window.
        </p>
      )}

      {Number(order.partialRefundTotal) > 0 && (
        <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
          {money(order.partialRefundTotal, order.currency)} already refunded on this order.
        </p>
      )}

      {onNote && <StaffNoteField order={order} busy={noteBusy} onSave={onNote} />}

      <div className="mt-4">{children}</div>
    </div>
  );
}

/**
 * What the person handling this order needs the next person to know.
 *
 * Not the order history, which records what happened to the order. This is
 * "the store rang back", "the first card bounced", "used the Hollywood
 * login". Never shown to the customer.
 */
function StaffNoteField({ order, busy, onSave }) {
  const saved = order.conciergeStaffNote || '';
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(saved);

  React.useEffect(() => { setNote(order.conciergeStaffNote || ''); }, [order.id, order.conciergeStaffNote]);

  if (!open) {
    return saved ? (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-left text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
      >
        <StickyNote className="mt-0.5 h-3 w-3 shrink-0" />
        <span>{saved}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 w-full text-center text-[11px] text-slate-500 underline-offset-2 hover:underline"
      >
        Add a note for whoever picks this up next
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <Textarea
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Store rang back, ready at 2:10. Used the second login."
      />
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          disabled={busy || note === saved}
          onClick={() => { onSave(note); setOpen(false); }}
        >
          Save note
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { setNote(saved); setOpen(false); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Give back part of the money without cancelling the order.
 *
 * The store had three of the five things and the customer said refund rather
 * than substitute, so the rest of the order still goes out. Folded away until
 * it is wanted, because most orders never need it.
 */
function RefundPartField({ order, busy, onRefund }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const left = Number(order.totalAmount) - Number(order.partialRefundTotal || 0);
  const value = Number(amount);
  const valid =
    amount !== '' && Number.isFinite(value) && value > 0 && value <= left && reason.trim() !== '';

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 w-full text-center text-[11px] text-slate-500 underline-offset-2 hover:underline"
      >
        Store was out of something? Refund part of this order
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg border p-2">
      <div className="flex items-center gap-2">
        <Input
          type="number"
          step="0.01"
          min="0"
          max={left}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={left.toFixed(2)}
          className="max-w-[110px]"
        />
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Out of the 2L milk"
          className="flex-1"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={busy || !valid} onClick={() => onRefund(value, reason.trim())}>
          Refund {money(value || 0, order.currency)}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <span className="text-[11px] text-slate-500">
          {money(left, order.currency)} left on this order
        </span>
      </div>
    </div>
  );
}

/**
 * The contact a concierge order is placed under at the store.
 *
 * Shown on this screen rather than buried in settings because it is read on
 * every single order the desk places. Copy buttons because it is typed into
 * someone else's checkout form, where a typo in an email address is silent:
 * the store's "your order is ready" message simply never arrives, and the
 * order sits here forever.
 */
function ContactBar({ contact, onSaved }) {
  const [draft, setDraft] = useState(null);

  const save = useMutation({
    mutationFn: (body) => base44.entities.Concierge.setContact(body),
    onSuccess: () => { toast.success('Contact saved'); setDraft(null); onSaved(); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (draft) {
    return (
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="cc-email">Order email</Label>
            <Input
              id="cc-email"
              type="email"
              className="w-64 font-mono"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cc-phone">Order phone (optional)</Label>
            <Input
              id="cc-phone"
              className="w-48 font-mono"
              placeholder="+1 407 555 0100"
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            />
          </div>
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(draft)}>
            {save.isPending ? 'Saving...' : 'Save'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
        <span className="text-sm font-medium">Order under</span>
        <button
          type="button"
          onClick={() => copyText(contact.email, 'Email')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm hover:bg-slate-200 dark:bg-slate-800"
        >
          <Mail className="h-3.5 w-3.5" />
          {contact.email}
          <Copy className="h-3 w-3 text-slate-400" />
        </button>
        {contact.phone && (
          <button
            type="button"
            onClick={() => copyText(contact.phone, 'Phone number')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm hover:bg-slate-200 dark:bg-slate-800"
          >
            <Phone className="h-3.5 w-3.5" />
            {contact.phone}
            <Copy className="h-3 w-3 text-slate-400" />
          </button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDraft({ email: contact.email, phone: contact.phone || '' })}
        >
          Change
        </Button>
        <span className="text-xs text-slate-500">
          Give these at the store's checkout, never the customer's. The store's "ready for pickup"
          message has to reach us, or the job is never released.
        </span>
      </CardContent>
    </Card>
  );
}

/**
 * Raise the driver's pay on a job nobody took.
 *
 * The amount is typed rather than fixed because what it takes to shift a job
 * depends on the hour and the city, and the person watching the screen knows
 * that better than a constant does.
 */
function BoostField({ order, maxBoost, busy, onBoost }) {
  const [amount, setAmount] = useState(order.conciergeDispatchBoost > 0 ? '' : '5');
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value > 0 && value <= maxBoost;

  return (
    <div className="flex items-center gap-2">
      <Input
        type="number"
        min="1"
        max={maxBoost}
        step="0.5"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="5"
        className="max-w-[110px]"
      />
      <Button
        className="flex-1"
        disabled={busy || !valid}
        onClick={() => onBoost(value)}
      >
        <TrendingUp className="mr-1.5 h-4 w-4" />
        {order.conciergeDispatchBoostedAt ? 'Raise again' : 'Widen search and boost pay'}
      </Button>
    </div>
  );
}

export default function Concierge() {
  const queryClient = useQueryClient();
  const [ordering, setOrdering] = useState(null);
  const [editingDetails, setEditingDetails] = useState(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['concierge-queue'],
    queryFn: () => base44.entities.Concierge.queue(),
    // An operations queue that is a minute stale sends a driver to a store
    // that has not packed anything, so it refreshes on its own.
    refetchInterval: 30_000,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['concierge-queue'] });

  const markOrdered = useMutation({
    mutationFn: ({ id, ...payload }) => base44.entities.Concierge.markOrdered(id, payload),
    onSuccess: () => { setOrdering(null); invalidate(); toast.success('Pickup details saved'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const updateDetails = useMutation({
    mutationFn: ({ id, ...payload }) => base44.entities.Concierge.updatePickupDetails(id, payload),
    onSuccess: () => {
      setEditingDetails(null);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['concierge-orders'] });
      toast.success('Pickup details updated');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const boost = useMutation({
    mutationFn: ({ id, amount }) => base44.entities.Concierge.boostDispatch(id, amount),
    onSuccess: () => { invalidate(); toast.success('Search widened and pay raised'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const setNote = useMutation({
    mutationFn: ({ id, note }) => base44.entities.Concierge.setStaffNote(id, note),
    onSuccess: () => { invalidate(); toast.success('Note saved'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const refundPart = useMutation({
    mutationFn: ({ id, amount, reason }) =>
      base44.entities.Concierge.refundPart(id, amount, reason),
    onSuccess: () => { invalidate(); toast.success('Refunded to the wallet'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const verify = useMutation({
    mutationFn: ({ id, method }) => base44.entities.Concierge.verifyCustomer(id, method),
    onSuccess: () => { invalidate(); toast.success('Checked. You can buy this one now'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  // The logins we rotate through, so a card can name the one to buy on. One
  // call for the page rather than one per card.
  const accountsQuery = useQuery({
    queryKey: ['concierge-accounts'],
    queryFn: () => base44.entities.Concierge.accounts(),
    staleTime: 60_000,
  });

  const useAccount = useMutation({
    mutationFn: (id) => base44.entities.Concierge.useAccount(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['concierge-accounts'] });
      toast.success(res?.message || 'Counted');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const checkIn = useMutation({
    mutationFn: (id) => base44.entities.Concierge.checkIn(id),
    onSuccess: () => { invalidate(); toast.success('The driver has been told'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const markReady = useMutation({
    mutationFn: (id) => base44.entities.Concierge.markReady(id),
    onSuccess: (res) => {
      invalidate();
      toast.success(
        `Released to drivers in ${res?.order?.storeZipCode || 'the area'}`,
      );
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const orders = data?.orders ?? [];
  // Something landing on a queue that refreshes itself is easy to miss, so a
  // new order both sounds and shows. The sound can be refused by the browser
  // until somebody clicks; the banner is the half that always works.
  const alert = useNewOrderAlert(
    React.useMemo(() => (data?.orders ?? []).map((o) => o.id), [data?.orders]),
  );
  const unclaimed = data?.unclaimed ?? [];
  const maxBoost = Number(data?.maxDispatchBoost ?? 50);
  const storeDelays = data?.storeDelays ?? [];
  const awaitingCheckIn = data?.awaitingCheckIn ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];
  // Least used first is the order the server returns, so the first active one
  // for a chain is the one whose turn it is.
  const nextAccountFor = (chainSlug) =>
    chainSlug ? accounts.find((a) => a.chainSlug === chainSlug && a.isActive) || null : null;
  const contact = data?.contact;
  // Hot food and a trolley of groceries are different errands on different
  // clocks, so the desk can narrow to one of them during a rush.
  const [tierFilter, setTierFilter] = React.useState('all');
  const shown = orders.filter(
    (o) => tierFilter === 'all' || (o.conciergeTier || 'unknown') === tierFilter,
  );
  const toBuy = shown.filter((o) => o.status === 'pending_concierge');
  const awaitingPrep = shown.filter((o) => o.status === 'ordered_awaiting_prep');
  const tierCount = (t) =>
    orders.filter((o) => t === 'all' || (o.conciergeTier || 'unknown') === t).length;

  if (isError) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="font-medium">Could not load the concierge queue.</p>
            <p className="text-sm text-slate-500">{getErrorMessage(error)}</p>
            <Button onClick={() => refetch()}>Try again</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Concierge queue</h1>
          <p className="text-sm text-slate-500">
            Orders we buy from the store ourselves. Nothing here is visible to a driver
            until you release it.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/*
        The contact to give the store when placing the order. It has to be
        ours, not the customer's: the store's "your order is ready" message is
        what tells this desk to release the job, and if it goes to the customer
        we never hear it and the order sits here.
      */}
      {contact?.email && (
        <ContactBar contact={contact} onSaved={invalidate} />
      )}

      <div className="flex flex-wrap gap-2">
        {[
          ['all', 'All'],
          ['grocery_retail', 'Grocery & warehouse'],
          ['fast_food', 'Fast food'],
          ['pharmacy_otc', 'Pharmacy'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTierFilter(value)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              tierFilter === value
                ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {label} ({tierCount(value)})
          </button>
        ))}
      </div>

      {alert.newCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
          </span>
          <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
            {alert.newCount} new order{alert.newCount === 1 ? '' : 's'} just came in
          </span>
          {alert.soundBlocked && (
            <Button size="sm" variant="outline" onClick={alert.testSound}>
              Turn the sound on
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={alert.acknowledge}>
            Got it
          </Button>
        </div>
      )}

      {/*
        Released and nobody took it. The shopping is bought and sitting on a
        shelf by now, so this is the most urgent thing on the screen: the
        choice is between paying a little more and refunding the order.
      */}
      {unclaimed.length > 0 && (
        <Card className="border-amber-300 dark:border-amber-700">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              No driver has taken these
              <Badge variant="secondary">{unclaimed.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {unclaimed.map((o) => (
              <OrderCard
                  key={o.id}
                  order={o}
                  noteBusy={setNote.isPending}
                  onNote={(note) => setNote.mutate({ id: o.id, note })}
                >
                <div className="mb-3 rounded-lg bg-amber-50 p-3 text-xs dark:bg-amber-950/40">
                  <p>
                    Released {timeOnly(o.readyAt) || 'earlier'} to drivers in{' '}
                    <span className="font-semibold">{o.storeZipCode || 'no zip'}</span>.
                  </p>
                  {o.conciergeDispatchBoostedAt ? (
                    <p className="mt-1 font-semibold">
                      Already boosted by {money(o.conciergeDispatchBoost, o.currency)}, and open to
                      the whole sorting area.
                    </p>
                  ) : (
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      Boosting opens it to the whole sorting area at once and pays the extra
                      straight to the driver.
                    </p>
                  )}
                </div>
                <BoostField
                  order={o}
                  maxBoost={maxBoost}
                  busy={boost.isPending}
                  onBoost={(amount) => boost.mutate({ id: o.id, amount })}
                />
              </OrderCard>
            ))}
          </CardContent>
        </Card>
      )}

      {/*
        A driver is parked in a numbered bay and the store does not know. Only
        we can tell them: the order sits on our account, so the store's "I have
        arrived" button is ours to press. Until somebody does, the driver waits
        and the window runs down.
      */}
      {awaitingCheckIn.length > 0 && (
        <Card className="border-sky-300 dark:border-sky-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-sky-700 dark:text-sky-400">
              <Car className="h-4 w-4" />
              Check these drivers in with the store
              <Badge variant="secondary">{awaitingCheckIn.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {awaitingCheckIn.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                noteBusy={setNote.isPending}
                onNote={(note) => setNote.mutate({ id: o.id, note })}
              >
                <div className="mb-3 rounded-lg bg-sky-50 p-3 text-xs dark:bg-sky-950/40">
                  <p className="font-semibold">
                    {o.conciergeStallNumber
                      ? `Parked in bay ${o.conciergeStallNumber}`
                      : 'At the store'}
                    {o.conciergeArrivedAt
                      ? ` since ${timeOnly(o.conciergeArrivedAt)} (${Math.max(
                          0,
                          Math.round((Date.now() - new Date(o.conciergeArrivedAt)) / 60000),
                        )} min)`
                      : ''}
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    {HANDOFF_LABEL[o.conciergeHandoffType] || 'Pickup'} at{' '}
                    {o.storeName || 'the store'}, confirmation{' '}
                    <span className="font-mono font-semibold">
                      {o.conciergeConfirmationCode || 'not set'}
                    </span>
                    {o.conciergePickupName ? ` under ${o.conciergePickupName}` : ''}.
                  </p>
                </div>
                <Button
                  className="w-full"
                  disabled={checkIn.isPending}
                  onClick={() => checkIn.mutate(o.id)}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  I told the store they are here
                </Button>
              </OrderCard>
            ))}
          </CardContent>
        </Card>
      )}

      {/*
        A driver is at the counter and the order is not there. Nothing here
        happens on its own: somebody has to ring the store or release the
        driver, and both are judgement calls.
      */}
      {storeDelays.length > 0 && (
        <Card className="border-rose-300 dark:border-rose-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-400">
              <Clock className="h-4 w-4" />
              Driver waiting at the store
              <Badge variant="secondary">{storeDelays.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {storeDelays.map((o) => (
              <OrderCard
                  key={o.id}
                  order={o}
                  noteBusy={setNote.isPending}
                  onNote={(note) => setNote.mutate({ id: o.id, note })}
                >
                <div className="rounded-lg bg-rose-50 p-3 text-xs dark:bg-rose-950/40">
                  <p className="font-semibold">
                    Reported {timeOnly(o.conciergeStoreDelayReportedAt) || 'just now'}
                    {o.conciergeStoreDelayReportedAt
                      ? ` (${Math.max(
                          0,
                          Math.round((Date.now() - new Date(o.conciergeStoreDelayReportedAt)) / 60000),
                        )} min ago)`
                      : ''}
                  </p>
                  {o.conciergeStoreDelayNote && (
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      "{o.conciergeStoreDelayNote}"
                    </p>
                  )}
                  <p className="mt-1 text-slate-500">
                    Confirmation {o.conciergeConfirmationCode || 'not set'} at{' '}
                    {o.storeName || 'the store'}.
                  </p>
                </div>
              </OrderCard>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Step 1: buy it ──────────────────────────────────────── */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShoppingBag className="h-4 w-4" />
              Place with the store
              <Badge variant="secondary">{toBuy.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ) : toBuy.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Nothing waiting to be bought.
              </p>
            ) : (
              toBuy.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  noteBusy={setNote.isPending}
                  onNote={(note) => setNote.mutate({ id: o.id, note })}
                >
                  <LoginToUse
                    account={nextAccountFor(o.conciergeChainSlug)}
                    busy={useAccount.isPending}
                    onUsed={(id) => useAccount.mutate(id)}
                  />
                  <VerifyPanel
                    order={o}
                    busy={verify.isPending}
                    onVerify={(method) => verify.mutate({ id: o.id, method })}
                  />
                  <Button
                    className="w-full"
                    onClick={() => setOrdering(o)}
                    disabled={o.conciergeVerificationRequired && !o.conciergeVerifiedAt}
                  >
                    I placed this order
                  </Button>
                </OrderCard>
              ))
            )}
          </CardContent>
        </Card>

        {/* ── Step 2: release it ──────────────────────────────────── */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Truck className="h-4 w-4" />
              Waiting on the store
              <Badge variant="secondary">{awaitingPrep.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ) : awaitingPrep.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Nothing waiting to be packed.
              </p>
            ) : (
              awaitingPrep.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  noteBusy={setNote.isPending}
                  onNote={(note) => setNote.mutate({ id: o.id, note })}
                >
                  <div className="mb-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                    <p>
                      <span className="text-slate-500">Confirmation</span>{' '}
                      <span className="font-mono font-semibold">
                        {o.conciergeConfirmationCode || 'not set'}
                      </span>
                    </p>
                    <p className="mt-1">
                      <span className="text-slate-500">Under the name</span>{' '}
                      <span className="font-semibold">{o.conciergePickupName || 'not set'}</span>
                    </p>
                    {o.conciergeHandoffType && (
                      <p className="mt-1">
                        <span className="text-slate-500">Collected at</span>{' '}
                        <span className="font-semibold">
                          {HANDOFF_LABEL[o.conciergeHandoffType] || o.conciergeHandoffType}
                        </span>
                      </p>
                    )}
                    {o.conciergePickupInstructions && (
                      <p className="mt-1 text-slate-500">{o.conciergePickupInstructions}</p>
                    )}
                  </div>
                  {(() => {
                    // The same three the server insists on. Shown as a
                    // disabled button with the reason, rather than letting
                    // the click fail with a toast.
                    const missing = [
                      !o.conciergeConfirmationCode && 'the confirmation number',
                      !o.conciergeHandoffType && 'how it is handed over',
                      !o.storeZipCode && 'the store zip',
                    ].filter(Boolean);
                    return (
                      <>
                        <Button
                          className="w-full"
                          onClick={() => markReady.mutate(o.id)}
                          disabled={markReady.isPending || missing.length > 0}
                        >
                          <CheckCircle2 className="mr-1.5 h-4 w-4" />
                          Order ready for pickup
                        </Button>
                        <Button
                          variant="outline"
                          className="mt-2 w-full"
                          onClick={() => setEditingDetails(o)}
                        >
                          <Pencil className="mr-1.5 h-4 w-4" />
                          Change the pickup details
                        </Button>
                        <RefundPartField
                          order={o}
                          busy={refundPart.isPending}
                          onRefund={(amount, reason) =>
                            refundPart.mutate({ id: o.id, amount, reason })
                          }
                        />
                        <p className="mt-2 text-center text-[11px] text-slate-500">
                          {missing.length > 0
                            ? `Still needs ${missing.join(', ')}.`
                            : `Opens the job to drivers near ${o.storeZipCode}.`}
                        </p>
                      </>
                    );
                  })()}
                </OrderCard>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <ConciergeOrders
        onEditDetails={setEditingDetails}
        onRelease={(id) => markReady.mutate(id)}
        releasing={markReady.isPending}
      />

      <ConciergeStores />
      <ConciergeServiceAreas />
      <ConciergeLogos />
      <ConciergeItemImages />
      <ConciergeAccounts />
      <CatalogueImport />

      <CatalogueFeeds />

      <PickupDetailsDialog
        order={ordering}
        busy={markOrdered.isPending}
        onClose={() => setOrdering(null)}
        onSubmit={(values) => markOrdered.mutate({ id: ordering.id, ...values })}
      />

      <PickupDetailsDialog
        order={editingDetails}
        mode="edit"
        busy={updateDetails.isPending}
        onClose={() => setEditingDetails(null)}
        onSubmit={(values) => updateDetails.mutate({ id: editingDetails.id, ...values })}
      />
    </div>
  );
}

const VERIFY_METHODS = [
  { value: 'billing_zip', label: 'Billing zip matched' },
  { value: 'email_otp', label: 'Email code confirmed' },
  { value: 'phone_call', label: 'Spoke to them' },
];

/**
 * A large first order, held until somebody checks it is real.
 *
 * The money at risk is ours: the shopping is bought before anybody has
 * delivered anything, so a stolen card on a first order costs the whole
 * basket. The server refuses to record a purchase until one of these is
 * pressed; the button above is disabled to match.
 */
function VerifyPanel({ order, busy, onVerify }) {
  if (!order.conciergeVerificationRequired) return null;

  if (order.conciergeVerifiedAt) {
    const label =
      VERIFY_METHODS.find((m) => m.value === order.conciergeVerificationMethod)?.label ||
      order.conciergeVerificationMethod;
    return (
      <p className="mb-2 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        Checked at {timeOnly(order.conciergeVerifiedAt)}: {label}
      </p>
    );
  }

  return (
    <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
        <ShieldCheck className="h-3.5 w-3.5" />
        Check this customer before buying
      </p>
      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
        First order, and a large one. We pay the store up front, so a card that
        turns out not to be theirs costs us the whole basket. Pick whichever you
        did.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {VERIFY_METHODS.map((m) => (
          <Button
            key={m.value}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onVerify(m.value)}
          >
            {m.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * Which of a chain's logins to buy on.
 *
 * One account placing every order for a chain is what gets an account closed,
 * so the desk is told whose turn it is and counts the use.
 */
function LoginToUse({ account, busy, onUsed }) {
  if (!account) return null;
  return (
    <div className="mb-3 flex items-center gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800">
      <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      <span className="min-w-0 flex-1">
        Buy on <span className="font-semibold">{account.label}</span>
        <span className="text-slate-500"> ({account.useCount} so far)</span>
      </span>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => onUsed(account.id)}>
        Used it
      </Button>
    </div>
  );
}

function PickupDetailsDialog({ order, busy, mode = 'place', onClose, onSubmit }) {
  const [form, setForm] = useState({});
  const editing = mode === 'edit';

  // Seeded each time it opens, so reopening on another order never shows the
  // previous one's confirmation number. Placing starts blank because those
  // facts do not exist yet; correcting starts from what is on the order,
  // because retyping four right fields to fix one wrong one is how the
  // other three get broken.
  React.useEffect(() => {
    if (order) {
      const ready = order.conciergeEstimatedReadyAt
        ? new Date(order.conciergeEstimatedReadyAt)
        : null;
      setForm({
        confirmationCode: editing ? order.conciergeConfirmationCode || '' : '',
        pickupName: editing ? order.conciergePickupName || '' : '',
        handoffType: order.conciergeHandoffType || '',
        pickupInstructions: editing ? order.conciergePickupInstructions || '' : '',
        storeZipCode: order.storeZipCode || '',
        storeAddress: order.storeAddress || '',
        storeTotalPaid: editing && order.conciergeStoreTotalPaid != null
          ? String(order.conciergeStoreTotalPaid)
          : '',
        readyTime: editing && ready
          ? `${String(ready.getHours()).padStart(2, '0')}:${String(ready.getMinutes()).padStart(2, '0')}`
          : '',
      });
    }
  }, [order, editing]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = () => {
    if (!form.confirmationCode?.trim()) {
      return toast.error('The store confirmation number is what the driver quotes at the counter');
    }
    if (!form.pickupName?.trim()) return toast.error('Enter the name the order is under');
    if (!form.handoffType) {
      return toast.error('Choose how the order is handed over, or the driver will not know where to stand');
    }
    if (!form.storeZipCode?.trim()) {
      return toast.error('The store zip decides which drivers see the job');
    }
    // The time input gives "14:30", which only means anything against a date.
    // Today's, rolled to tomorrow if it has already passed, which is what a
    // store saying "half two" at midnight means.
    let estimatedReadyAt;
    if (form.readyTime) {
      const [h, m] = form.readyTime.split(':').map(Number);
      const at = new Date();
      at.setHours(h, m, 0, 0);
      if (at < new Date()) at.setDate(at.getDate() + 1);
      estimatedReadyAt = at.toISOString();
    }

    onSubmit({
      ...form,
      estimatedReadyAt,
      storeTotalPaid: form.storeTotalPaid === '' ? undefined : Number(form.storeTotalPaid),
    });
  };

  return (
    <Dialog open={!!order} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? 'Correct the pickup details' : 'Pickup details'} for {order?.orderNumber}
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-slate-500">
          {editing
            ? 'Change what the driver will be told. The order stays where it is; only these facts move.'
            : 'Enter what the store gave you when you placed the order. The driver reads these at the counter, so a typo here sends them away empty handed.'}
        </p>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="conf">Store confirmation number</Label>
            <Input id="conf" value={form.confirmationCode || ''} className="font-mono"
              onChange={(e) => set({ confirmationCode: e.target.value })} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pname">Pickup name</Label>
            <Input id="pname" value={form.pickupName || ''} placeholder="VeloDash - Solomon"
              onChange={(e) => set({ pickupName: e.target.value })} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="handoff">How it is handed over</Label>
            <select
              id="handoff"
              value={form.handoffType || ''}
              onChange={(e) => set({ handoffType: e.target.value })}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Choose one</option>
              <option value="curbside">Curbside stall</option>
              <option value="counter">In-store counter or mobile shelf</option>
              <option value="drive_thru">Drive-thru</option>
            </select>
            <p className="text-xs text-slate-500">
              Pulling into a numbered bay, walking to a shelf and sitting in a
              lane are three different errands. The driver's screen shows the
              one you pick here.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pins">Pickup instructions (optional)</Label>
            <Textarea id="pins" rows={2} value={form.pickupInstructions || ''}
              placeholder="Curbside bay 4, or inside at the pickup shelf"
              onChange={(e) => set({ pickupInstructions: e.target.value })} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="zip">Store zip code</Label>
              <Input id="zip" value={form.storeZipCode || ''} placeholder="32810"
                onChange={(e) => set({ storeZipCode: e.target.value })} />
              <p className="text-xs text-slate-500">
                Drivers in this zip get the job first.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="saddr">Store address</Label>
              <Input id="saddr" value={form.storeAddress || ''}
                onChange={(e) => set({ storeAddress: e.target.value })} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="paid">What the store charged ({order?.currency || 'USD'})</Label>
              <Input
                id="paid"
                type="number"
                step="0.01"
                min="0"
                value={form.storeTotalPaid ?? ''}
                placeholder={order ? String(order.totalAmount) : ''}
                onChange={(e) => set({ storeTotalPaid: e.target.value })}
              />
              <p className="text-xs text-slate-500">
                The till total, not what the customer paid. This is the number that says
                whether the markup is holding.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ready">Store's estimated ready time</Label>
              <Input
                id="ready"
                type="time"
                value={form.readyTime || ''}
                onChange={(e) => set({ readyTime: e.target.value })}
              />
              <p className="text-xs text-slate-500">
                Only a guide. The job is still released by hand when the store says it
                is actually packed.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? 'Saving...' : editing ? 'Save the correction' : 'Save and wait for the store'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
