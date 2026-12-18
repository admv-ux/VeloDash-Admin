import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Image, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';

/**
 * Is the shop still serving its own product photos?
 *
 * They live on a supplier's CDN and the shop fetches them through its own
 * host, so no URL on the site names that company. The piece that does the
 * fetching is an nginx block on the VPS, in no repo. Lose it and the API
 * keeps handing out URLs on our host while every single product picture
 * 404s, with nothing anywhere to say so. This asks the question out loud by
 * fetching one real photo the way a shopper would.
 */
export default function ImageProxy() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['shop-image-proxy'],
    queryFn: () => base44.entities.Shop.imageProxy(),
  });

  if (isError) {
    return (
      <Card className="p-4">
        <p className="text-sm text-slate-600">Could not check the product photos.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
      </Card>
    );
  }

  const ok = Boolean(data?.ok);
  const unproxied = Number(data?.unproxied || 0);

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <Image className={`w-5 h-5 mt-0.5 ${ok ? 'text-emerald-500' : 'text-amber-500'}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-900">Product photos</p>
          <p className="text-xs text-slate-500 mt-1">
            Photos are served from shopvelodash.com rather than linked from elsewhere, so no address
            on the shop says where they come from. The part that fetches them is configured on the
            server and not in any repository, so it is worth checking it is still there.
          </p>

          {isLoading ? (
            <p className="text-xs text-slate-400 mt-3">Checking...</p>
          ) : (
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-2">
                {ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <p className={`text-xs font-medium ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {ok
                    ? 'A real product photo loaded from our own host.'
                    : 'A product photo did not load as expected.'}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                {[
                  ['Answer', data?.status ? `${data.status} ${data?.contentType || ''}`.trim() : 'no answer'],
                  ['Size', data?.bytes ? `${Math.round(data.bytes / 1024)} KB` : 'unknown'],
                  ['Served from', data?.cache === 'HIT' ? 'our cache' : data?.cache === 'MISS' ? 'fetched fresh' : (data?.cache || 'unknown')],
                  ['Sources covered', data?.upstreams ?? 0],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="text-slate-900 truncate">{String(v)}</dd>
                  </div>
                ))}
              </dl>

              {data?.leaks && (
                <p className="text-xs text-amber-700">
                  The address tested is not on shopvelodash.com, so it is pointing at whoever hosts
                  the picture. The rewrite is not being applied to this product.
                </p>
              )}

              {unproxied > 0 && (
                <p className="text-xs text-amber-700">
                  {unproxied.toLocaleString()} live {unproxied === 1 ? 'product has a photo' : 'products have photos'} on a
                  source the shop does not cover, so {unproxied === 1 ? 'that address is' : 'those addresses are'} passed
                  through as they are. A new supplier needs adding on the server and in the code.
                </p>
              )}

              {data?.error && <p className="text-xs text-amber-700">{data.error}</p>}

              {data?.url && (
                <p className="text-[11px] text-slate-400 break-all">
                  Checked: <a className="underline" href={data.url} target="_blank" rel="noreferrer">{data.url}</a>
                </p>
              )}
            </div>
          )}
        </div>
        <Button size="sm" variant="outline" disabled={isFetching} onClick={() => refetch()}>
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </div>
    </Card>
  );
}
