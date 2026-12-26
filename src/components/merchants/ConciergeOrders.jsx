import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ClipboardList, Pencil, RefreshCw, Truck } from 'lucide-react';

/**
 * Every concierge order, whatever state it is in.
 *
 * The queue above holds the two states somebody acts on, and nothing else.
 * That means an order disappears from the screen the second it is released,
 * so the desk cannot see whether the thing they released ten minutes ago has
 * a driver, arrived, or failed. This is the other half: the status of the
 * day's work, and a way back into an order after it has left the queue.
 */

const STATUS_LABEL = {
  awaiting_payment: 'Waiting on payment',
  pending_concierge: 'To buy',
  ordered_awaiting_prep: 'Waiting on the store',
  ready_for_delivery: 'Released to drivers',
  driver_assigned: 'Driver on the way',
  picked_up: 'Collected',
  in_transit: 'Out for delivery',
  delivered: 'Delivered',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

/**
 * Three tones, not eleven colours: needs us, moving on its own, and over.
 * A screen where every row is a different colour says nothing.
 */
const STATUS_TONE = {
  awaiting_payment: 'bg-slate-100 text-slate-700',
  pending_concierge: 'bg-amber-100 text-amber-800',
  ordered_awaiting_prep: 'bg-amber-100 text-amber-800',
  ready_for_delivery: 'bg-sky-100 text-sky-800',
  driver_assigned: 'bg-sky-100 text-sky-800',
  picked_up: 'bg-sky-100 text-sky-800',
  in_transit: 'bg-sky-100 text-sky-800',
  delivered: 'bg-emerald-100 text-emerald-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-rose-100 text-rose-800',
  refunded: 'bg-rose-100 text-rose-800',
};

const money = (amount, currency) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' })
      .format(Number(amount) || 0);
  } catch {
    return `${currency || ''} ${Number(amount || 0).toFixed(2)}`;
  }
};

const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    : null;

export default function ConciergeOrders({ onEditDetails, onRelease, releasing }) {
  const [status, setStatus] = useState('all');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['concierge-orders', status],
    queryFn: () => base44.entities.Concierge.orders({ status, limit: 60 }),
    // Slower than the queue on purpose: this is the record of what happened,
    // not the thing somebody is working from minute to minute.
    refetchInterval: 60_000,
  });

  const orders = data?.orders || [];
  const statuses = data?.statuses || [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4" />
          All concierge orders
          <Badge variant="secondary">{orders.length}</Badge>
        </CardTitle>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Every status</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value] || value}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500">
            Newest first. The two columns above are the ones waiting on us.
          </span>
        </div>

        {isError && (
          <p className="text-sm text-rose-600">{getErrorMessage(error)}</p>
        )}

        {isLoading && (
          <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        )}

        {!isLoading && orders.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-500">
            No concierge order has been placed yet.
          </p>
        )}

        <div className="space-y-2">
          {orders.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3 text-sm dark:border-slate-800"
            >
              <div className="min-w-[150px]">
                <p className="font-semibold">{o.orderNumber}</p>
                <p className="text-xs text-slate-500">{o.storeName || 'Unknown store'}</p>
              </div>

              <span
                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                  STATUS_TONE[o.status] || 'bg-slate-100 text-slate-700'
                }`}
              >
                {STATUS_LABEL[o.status] || o.status}
              </span>

              <div className="min-w-[120px] text-xs text-slate-500">
                <p>{money(o.totalAmount, o.currency)}</p>
                <p>{o.items?.length || 0} item{o.items?.length === 1 ? '' : 's'}</p>
              </div>

              <div className="min-w-[160px] text-xs text-slate-500">
                <p>Placed {when(o.createdAt)}</p>
                {o.deliveryWindowStart && (
                  <p>
                    Window {new Date(o.deliveryWindowStart).toLocaleTimeString(undefined, {
                      hour: 'numeric', minute: '2-digit',
                    })}
                  </p>
                )}
              </div>

              <div className="min-w-[150px] text-xs text-slate-500">
                <p>{o.customerName || 'No name'}</p>
                {/*
                  The driver is the answer to the only question anybody asks
                  about a released order, so it is on the row rather than
                  behind a click.
                */}
                <p>
                  {o.driverName
                    ? `Driver: ${o.driverName}`
                    : o.status === 'ready_for_delivery'
                      ? 'No driver yet'
                      : ''}
                </p>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {o.conciergeConfirmationCode && (
                  <span className="font-mono text-xs text-slate-500">
                    #{o.conciergeConfirmationCode}
                  </span>
                )}
                {/*
                  Releasing from here as well as from the queue, because an
                  order held back for a late window is read off this list,
                  not off a column that sorts by urgency.
                */}
                {o.status === 'ordered_awaiting_prep' && onRelease && (
                  <Button
                    size="sm"
                    disabled={releasing}
                    onClick={() => onRelease(o.id)}
                  >
                    <Truck className="mr-1.5 h-4 w-4" />
                    Send a driver
                  </Button>
                )}
                {['pending_concierge', 'ordered_awaiting_prep', 'ready_for_delivery', 'driver_assigned']
                  .includes(o.status) && onEditDetails && (
                  <Button size="sm" variant="outline" onClick={() => onEditDetails(o)}>
                    <Pencil className="mr-1.5 h-4 w-4" />
                    Details
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
