import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Image as ImageIcon, Search, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';

/**
 * The picture library.
 *
 * A scraped catalogue rarely carries a usable photo, and the same bunch of
 * bananas is on the shelf of every branch of every chain. So a picture is
 * keyed by the item's own name rather than by the row that needed it: set it
 * once and every import of that name picks it up, in every store.
 *
 * A chain can override: "Great Value Milk" at Walmart is not the carton
 * Publix sells. Leaving the chain blank means every chain, which is the
 * right default for produce.
 */

const EVERY = '__every__';

export default function ConciergeItemImages() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const [chainSlug, setChainSlug] = useState(EVERY);
  const [item, setItem] = useState('');
  const [url, setUrl] = useState('');
  const [harvestEverywhere, setHarvestEverywhere] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['concierge-item-images'],
    queryFn: () => base44.entities.Concierge.itemImages(),
  });
  const { data: chainData } = useQuery({
    queryKey: ['concierge-chains'],
    queryFn: () => base44.entities.Concierge.chains(),
  });

  const items = useMemo(() => data?.items || [], [data]);
  const chains = useMemo(() => chainData?.chains || [], [chainData]);

  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (i) =>
        i.item.toLowerCase().includes(needle) ||
        (i.chainName || '').toLowerCase().includes(needle),
    );
  }, [items, filter]);

  const save = useMutation({
    mutationFn: ({ slug, name, pictureUrl }) =>
      base44.entities.Concierge.setItemImage(slug, name, pictureUrl),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['concierge-item-images'] });
      toast.success(res.message || 'Saved.');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const apply = useMutation({
    mutationFn: () => base44.entities.Concierge.applyItemImages(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['merchant-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      if (res.filled) toast.success(res.message);
      else toast.info(res.message);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  /**
   * The library starts empty, which is the reason it never gets used: there
   * is nothing to spread until somebody types a few hundred URLs. A scrape
   * does bring photos for some rows, so this reads those back in and turns
   * one good import into every branch's pictures.
   */
  const harvest = useMutation({
    mutationFn: (everyChain) => base44.entities.Concierge.harvestItemImages(everyChain),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['concierge-item-images'] });
      if (res.learned) toast.success(res.message);
      else toast.info(res.message);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  /**
   * Take the picture itself rather than a link to a page showing it.
   *
   * Every bad entry so far has been the same mistake: a share link or a
   * brand page pasted where a .jpg was wanted, which saves fine and then
   * shows nothing. A file picker cannot make that mistake, and the copy we
   * keep cannot rot when somebody else's page moves.
   */
  const pickFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      return toast.error('That is not an image file.');
    }
    setUploading(true);
    try {
      const res = await base44.entities.Upload.uploadFile(file, 'products');
      const uploaded = res?.url || res?.data?.url;
      if (!uploaded) throw new Error('The upload came back with no address.');
      setUrl(uploaded);
      if (!item.trim()) {
        // The file name is usually the item name, which saves typing it
        // twice. Still editable before saving.
        setItem(file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim());
      }
      toast.success('Picture uploaded. Check the name, then add it.');
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const add = () => {
    const name = item.trim();
    const pictureUrl = url.trim();
    if (!name) return toast.error('Give the item a name.');
    if (!pictureUrl) return toast.error('Give the picture a URL.');
    if (!/^https?:\/\//i.test(pictureUrl)) {
      return toast.error('A picture URL must start with http.');
    }
    save.mutate(
      { slug: chainSlug === EVERY ? null : chainSlug, name, pictureUrl },
      {
        onSuccess: () => {
          setItem('');
          setUrl('');
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4" /> Item pictures
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-600">
          One picture per item name, reused by every store that sells it. An
          import with no photo of its own looks here first. Pick a chain only
          when that chain&apos;s own-brand item should not share the picture.
        </p>

        <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 p-2">
          <select
            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
            value={chainSlug}
            onChange={(e) => setChainSlug(e.target.value)}
          >
            <option value={EVERY}>Every chain</option>
            {chains.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <Input
            className="w-[220px]"
            placeholder="Bananas"
            value={item}
            onChange={(e) => setItem(e.target.value)}
          />
          <Input
            className="min-w-[260px] flex-1"
            placeholder="https://.../bananas.jpg"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 px-3 text-sm font-medium hover:bg-slate-50">
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Upload'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <Button size="sm" disabled={save.isPending || uploading} onClick={add}>
            {save.isPending ? 'Saving...' : 'Add picture'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-[260px]">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Find an item"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={harvest.isPending}
            onClick={() => harvest.mutate(harvestEverywhere)}
          >
            <Sparkles className="mr-2 h-4 w-4" />
            {harvest.isPending ? 'Reading shelves...' : 'Learn from the shelves'}
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={harvestEverywhere}
              onChange={(e) => setHarvestEverywhere(e.target.checked)}
            />
            file under every chain
          </label>
          <Button
            variant="outline"
            size="sm"
            disabled={apply.isPending || items.length === 0}
            onClick={() => apply.mutate()}
          >
            <Wand2 className="mr-2 h-4 w-4" />
            {apply.isPending ? 'Filling in...' : 'Fill in blanks'}
          </Button>
          <span className="text-sm text-slate-500">
            {items.length} picture{items.length === 1 ? '' : 's'} in the library
          </span>
        </div>

        {isLoading && <p className="text-sm text-slate-500">Loading pictures...</p>}

        {!isLoading && items.length === 0 && (
          <p className="text-sm text-slate-500">
            Nothing here yet. Press <strong>Learn from the shelves</strong> to
            read in the pictures imports already brought, or add one by hand
            above. Until a picture is in here, an import with no photo of its
            own leaves the item blank.
          </p>
        )}

        <div className="space-y-1">
          {shown.map((row) => (
            <ItemRow
              key={row.key}
              row={row}
              busy={save.isPending}
              onClear={() =>
                save.mutate({ slug: row.chainSlug, name: row.item, pictureUrl: null })
              }
            />
          ))}
          {!isLoading && items.length > 0 && shown.length === 0 && (
            <p className="text-sm text-slate-500">Nothing matches that.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * A URL that is a web page rather than a picture loads as nothing, and
 * saying so here is the only way anybody finds out before an import uses it.
 */
function ItemRow({ row, busy, onClear }) {
  const [broken, setBroken] = useState(false);

  return (
    <div className="flex items-center gap-3 rounded-md border border-slate-100 p-2">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-slate-50">
        {broken ? (
          <ImageIcon className="h-4 w-4 text-rose-400" />
        ) : (
          <img
            src={row.url}
            alt={row.item}
            className="h-10 w-10 object-contain"
            onError={() => setBroken(true)}
            onLoad={() => setBroken(false)}
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">{row.item}</p>
        {broken ? (
          <p className="text-xs text-rose-600">Not a picture, so nothing will show</p>
        ) : (
          <p className="truncate text-xs text-slate-500">
            {row.chainName || 'Every chain'}
          </p>
        )}
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="text-rose-500"
        disabled={busy}
        onClick={onClear}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}
