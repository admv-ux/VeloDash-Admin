import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Upload, FileJson, AlertTriangle, SearchCheck } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Bring a scraped store catalogue in from an Apify export.
 *
 * The file is sent as it came out of the actor. The server does the field
 * guessing, because that is where it can be tested and where there is only
 * one copy of it. This screen's job is to make the operator look at what the
 * server read before any of it reaches the catalogue: the check button is a
 * dry run that writes nothing and reports exactly what the import would do.
 */

export default function CatalogueImport() {
  const [raw, setRaw] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [storeZipCode, setStoreZipCode] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [priceBufferPercent, setPriceBufferPercent] = useState(7);
  // A menu scraped from UberEats or DoorDash carries the aggregator's markup.
  // Default off, because most imports are scraped from the store itself and
  // taking 15% off those would list below what the till charges.
  const [fromAggregator, setFromAggregator] = useState(false);
  const [aggregatorDiscountPercent, setAggregatorDiscountPercent] = useState(15);
  const [currency, setCurrency] = useState('USD');
  const [excludeRestricted, setExcludeRestricted] = useState(true);
  const [checked, setChecked] = useState(null);

  const { data: allMerchants = [] } = useQuery({
    queryKey: ['merchants'],
    queryFn: () => base44.entities.Merchant.list(),
  });

  // Only the storefronts we buy from. The merchants who sell through us run
  // their own shelves and upload their own goods, so listing them here is an
  // invitation to drop a Walmart catalogue onto somebody's restaurant.
  const merchants = useMemo(
    () => allMerchants.filter((m) => m.fulfillmentType === 'concierge_pickup'),
    [allMerchants],
  );

  // Any change to the file or the numbers invalidates the last check, so the
  // import button can never run against figures the operator did not see.
  const edit = (setter) => (value) => { setChecked(null); setter(value); };
  const [sourceUrl, setSourceUrl] = useState('');

  const buildPayload = (dryRun) => {
    if (!merchantId) {
      toast.error('Choose the store this catalogue belongs to');
      return null;
    }
    if (!storeZipCode.trim()) {
      toast.error('The store zip decides which drivers see its orders');
      return null;
    }
    const link = sourceUrl.trim();
    let rows;
    if (!link) {
      try {
        rows = JSON.parse(raw);
      } catch (e) {
        toast.error(`That is not valid JSON: ${e.message}`);
        return null;
      }
    }
    return {
      merchantId,
      storeZipCode: storeZipCode.trim(),
      storeAddress: storeAddress.trim() || undefined,
      priceBufferPercent: Number(priceBufferPercent),
      aggregatorDiscountPercent: fromAggregator ? Number(aggregatorDiscountPercent) : 0,
      currency,
      // A link and a paste are the same rows by different routes, so only
      // one of them is ever sent. The link wins when both are filled in.
      ...(link ? { sourceUrl: link } : { rows }),
      dryRun,
      excludeRestricted,
    };
  };

  const check = useMutation({
    mutationFn: (payload) => base44.entities.Concierge.importCatalogue(payload),
    onSuccess: (res) => setChecked(res),
    onError: (e) => { setChecked(null); toast.error(getErrorMessage(e)); },
  });

  const importRun = useMutation({
    mutationFn: (payload) => base44.entities.Concierge.importCatalogue(payload),
    onSuccess: (res) => {
      toast.success(
        `Imported: ${res.created} new, ${res.updated} updated` +
        (res.skipped?.length ? `, ${res.skipped.length} skipped` : ''),
      );
      setRaw('');
      setSourceUrl('');
      setChecked(null);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      return toast.error('That file is over 12MB. Split the scrape into smaller runs.');
    }
    setChecked(null);
    setRaw(await file.text());
  };

  /**
   * A starter sheet with the right headers.
   *
   * The columns are the whole trick, and the fastest way to get them wrong
   * is to guess them. Two example rows so the price and image formats are
   * obvious rather than described.
   */
  const downloadTemplate = () => {
    const csv = [
      'id,name,price,description,image,category,stock',
      '1001,"Bananas, each",0.29,"Sold by the piece",https://example.com/bananas.jpg,Produce,100',
      '1002,"Whole Milk, Gallon",3.99,,,Dairy,40',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'velodash-shelf-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const busy = check.isPending || importRun.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileJson className="h-4 w-4" />
          Import a scraped catalogue
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-500">
          Paste or upload an Apify export, as it came out of the actor. Importing
          tags the store as concierge pickup, so its orders land on this queue
          rather than in a merchant's app. Re-importing updates prices in place.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="imp-store">Store</Label>
            <select
              id="imp-store"
              value={merchantId}
              onChange={(e) => {
                setChecked(null);
                setMerchantId(e.target.value);
                const m = merchants.find((x) => x.id === e.target.value);
                if (m?.storeZipCode) setStoreZipCode(m.storeZipCode);
                if (m?.storePickupAddress) setStoreAddress(m.storePickupAddress);
              }}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">
                {merchants.length ? 'Choose a store' : 'No concierge storefronts yet'}
              </option>
              {merchants.map((m) => (
                <option key={m.id} value={m.id}>{m.business_name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="imp-zip">Store zip code</Label>
            <Input id="imp-zip" value={storeZipCode} placeholder="32810"
              onChange={(e) => edit(setStoreZipCode)(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="imp-buffer">Price buffer (%)</Label>
            <Input id="imp-buffer" type="number" min="0" max="100" step="0.5"
              value={priceBufferPercent}
              onChange={(e) => edit(setPriceBufferPercent)(e.target.value)} />
            <p className="text-xs text-slate-500">
              Added to every shelf price, then rounded up to the next .99. Covers the
              drift between the scrape and what the store charges when we buy it, and
              keeps the listed price clear of the card limit. 6 to 8 is the usual range.
              A 69c item lists at 99c; set 0 to list at the shelf price untouched.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="imp-strip">Aggregator markup to remove (%)</Label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={fromAggregator}
                onChange={(e) => edit(setFromAggregator)(e.target.checked)}
              />
              <span>This menu came from UberEats or DoorDash</span>
            </label>
            <Input id="imp-strip" type="number" min="0" max="99" step="0.5"
              disabled={!fromAggregator}
              value={aggregatorDiscountPercent}
              onChange={(e) => edit(setAggregatorDiscountPercent)(e.target.value)} />
            <p className="text-xs text-slate-500">
              An aggregator menu is already marked up over the counter price, so
              this comes off before the buffer goes on. Leave the box unticked
              for anything scraped from the store itself: taking it off a
              counter price would list below what we pay at the till.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="imp-ccy">Currency</Label>
            <Input id="imp-ccy" value={currency} maxLength={3}
              onChange={(e) => edit(setCurrency)(e.target.value.toUpperCase())} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="imp-addr">Pickup address (optional)</Label>
            <Input id="imp-addr" value={storeAddress}
              onChange={(e) => edit(setStoreAddress)(e.target.value)} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="imp-url">Import from a link</Label>
          <Input
            id="imp-url"
            value={sourceUrl}
            placeholder="https://console.apify.com/storage/datasets/... or a published sheet's CSV link"
            onChange={(e) => edit(setSourceUrl)(e.target.value)}
          />
          <p className="text-xs text-slate-500">
            We fetch it ourselves, so no API token is needed as long as the
            dataset or sheet is public. An Apify dataset page works as pasted;
            so does a Google Sheet published as CSV, which is the quickest way
            to build a menu by hand. A link here is used instead of the box
            below.
          </p>
          <p className="text-xs text-slate-500">
            Columns a sheet needs: <code>id, name, price</code>. Optional:{' '}
            <code>description, image, category, stock</code>. In Sheets use
            File &rarr; Share &rarr; Publish to web, pick the tab, choose CSV,
            and paste that link here.{' '}
            <button
              type="button"
              className="font-medium text-slate-900 underline underline-offset-2"
              onClick={downloadTemplate}
            >
              Download a template
            </button>
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="imp-file">Or paste an export</Label>
          <Input id="imp-file" type="file" accept="application/json,.json" onChange={onFile} />
          <Textarea
            rows={6}
            value={raw}
            onChange={(e) => edit(setRaw)(e.target.value)}
            placeholder='[{"id": "1234", "title": "Bananas", "price": "$1.29"}]'
            className="font-mono text-xs"
          />
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={excludeRestricted}
            onChange={(e) => edit(setExcludeRestricted)(e.target.checked)}
          />
          <span>
            Skip alcohol, tobacco, lottery and anything needing a pharmacist or
            an ID check
            <span className="block text-xs text-slate-500">
              A full CVS or Walmart export carries all of them. A driver cannot
              collect them, so they are dropped before they reach the shelf.
              Leave this on unless you know the file is already clean.
            </span>
          </span>
        </label>

        {checked && (
          <div className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-600 hover:bg-emerald-600">
                {checked.created} new
              </Badge>
              <Badge variant="secondary">{checked.updated} updated</Badge>
              {checked.skipped?.length > 0 && (
                <Badge variant="destructive">{checked.skipped.length} skipped</Badge>
              )}
              {checked.restrictedSkipped > 0 && (
                <Badge className="bg-amber-500 hover:bg-amber-500">
                  {checked.restrictedSkipped} restricted
                </Badge>
              )}
              {checked.imagesIgnored > 0 && (
                <Badge variant="secondary">
                  {checked.imagesIgnored} without a usable image
                </Badge>
              )}
              <span className="text-slate-500">
                at a {checked.priceBufferPercent}% buffer
                {checked.aggregatorDiscountPercent > 0
                  ? `, after taking ${checked.aggregatorDiscountPercent}% off the menu price`
                  : ''}
              </span>
            </div>

            {checked.imagesIgnoredSample?.length > 0 && (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs">
                <p className="font-medium text-amber-900">
                  These links were in the image field and are not pictures
                </p>
                <p className="mt-1 text-amber-800">
                  We asked each server and none of them served an image. A product
                  page in an image field is the usual cause. Fix them in the feed, or
                  add the picture by name under Item pictures and every branch of the
                  chain gets it.
                </p>
                <ul className="mt-2 space-y-1 font-mono text-[11px] text-amber-900">
                  {checked.imagesIgnoredSample.map((url, i) => (
                    <li key={i} className="truncate" title={url}>{url}</li>
                  ))}
                </ul>
              </div>
            )}

            {checked.sample?.length > 0 && (
              <table className="mt-3 w-full text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="text-left font-medium">Read as</th>
                    {checked.aggregatorDiscountPercent > 0 && (
                      <th className="text-right font-medium">In the file</th>
                    )}
                    <th className="text-right font-medium">Shelf</th>
                    <th className="text-right font-medium">We list at</th>
                  </tr>
                </thead>
                <tbody>
                  {checked.sample.map((row, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-1 pr-2">{row.name}</td>
                      {checked.aggregatorDiscountPercent > 0 && (
                        <td className="py-1 text-right font-mono text-slate-400 line-through">
                          {Number(row.sourcePrice ?? row.shelfPrice).toFixed(2)}
                        </td>
                      )}
                      <td className="py-1 text-right font-mono">{row.shelfPrice.toFixed(2)}</td>
                      <td className="py-1 text-right font-mono font-semibold">
                        {row.listedPrice.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {checked.skipped?.length > 0 && (
              <div className="mt-3 flex items-start gap-2 text-xs text-slate-500">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  {checked.skipped.slice(0, 5).map((r) => (
                    <p key={r.externalId}>{r.externalId}: {r.reason}</p>
                  ))}
                  {checked.skipped.length > 5 && (
                    <p>and {checked.skipped.length - 5} more</p>
                  )}
                </div>
              </div>
            )}

            <p className="mt-3 text-xs text-slate-500">
              Nothing has been saved yet. Check the prices above read correctly,
              then import.
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            disabled={busy || (!raw.trim() && !sourceUrl.trim())}
            onClick={() => {
              const payload = buildPayload(true);
              if (payload) check.mutate(payload);
            }}
          >
            <SearchCheck className="mr-1.5 h-4 w-4" />
            {check.isPending ? 'Checking...' : 'Check the file'}
          </Button>
          <Button
            disabled={busy || !checked || !(checked.created + checked.updated)}
            onClick={() => {
              const payload = buildPayload(false);
              if (payload) importRun.mutate(payload);
            }}
          >
            <Upload className="mr-1.5 h-4 w-4" />
            {importRun.isPending ? 'Importing...' : 'Import catalogue'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
