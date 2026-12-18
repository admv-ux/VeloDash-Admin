import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Wand2, Eye } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Re-file products the supplier filed badly, or did not file at all.
 *
 * Zendrop leaves the category empty on a large minority of products, which
 * left 94 live products that no category filter could reach, and it files a
 * few by the wrong branch: an iPhone case and an LED strip light were both
 * under Clothing Accessories. The sync now reads the product's own name as a
 * second opinion, and this runs the same rules over the rows already stored.
 *
 * Preview first. A pass that silently moved a thousand products would be very
 * hard to unpick, so writing has to be asked for separately.
 */
export default function CatalogueTidy() {
  const qc = useQueryClient();
  const [result, setResult] = useState(null);

  const run = useMutation({
    mutationFn: (apply) => base44.entities.Shop.tidyCatalogue(apply),
    onSuccess: (r) => {
      setResult(r);
      if (r?.dryRun) {
        toast.success(`${r.renamed + r.recategorised} products would change`);
      } else {
        toast.success(`${r.renamed} renamed, ${r.recategorised} re-filed`);
        qc.invalidateQueries({ queryKey: ['shop-products-admin'] });
        qc.invalidateQueries({ queryKey: ['shop-admin-status'] });
      }
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const previewing = run.isPending && run.variables === false;
  const applying = run.isPending && run.variables === true;

  return (
    <Card className="p-4">
      <p className="text-sm font-semibold text-slate-900">Names and categories</p>
      <p className="text-xs text-slate-500 mt-1">
        Suppliers leave the category blank on a lot of products and file a few of them under the
        wrong heading. The sync reads the product name as a second opinion; this applies the same
        rules to what is already stored.
      </p>

      <div className="flex flex-wrap items-center gap-3 mt-4">
        <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate(false)}>
          <Eye className="w-4 h-4 mr-2" />
          {previewing ? 'Checking' : 'Preview changes'}
        </Button>
        <Button
          size="sm"
          disabled={run.isPending || !result || result.renamed + result.recategorised === 0}
          onClick={() => run.mutate(true)}
        >
          <Wand2 className="w-4 h-4 mr-2" />
          {applying ? 'Applying' : 'Apply'}
        </Button>
      </div>

      {result && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-slate-600">
            {Number(result.scanned || 0).toLocaleString()} products checked.{' '}
            {Number(result.renamed || 0).toLocaleString()} names tidied,{' '}
            {Number(result.recategorised || 0).toLocaleString()} re-filed,{' '}
            {Number(result.stillUncategorised || 0).toLocaleString()} still have no category.
            {result.dryRun ? ' Nothing was written.' : ' Saved.'}
          </p>
          {(result.samples || []).length > 0 && (
            <div className="rounded border border-slate-200 divide-y divide-slate-100">
              {result.samples.map((s) => (
                <div key={s.productId} className="px-3 py-2 text-xs">
                  <p className="text-slate-900 truncate">{s.newName || s.name}</p>
                  {s.newName && <p className="text-slate-400 truncate">was: {s.name}</p>}
                  {s.newCategory && (
                    <p className="text-slate-500">
                      {s.wasCategory ? `${s.wasCategory} - ` : 'No category - '}
                      <span className="text-emerald-600">{s.newCategory}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
          {(result.samples || []).length > 0 && (
            <p className="text-xs text-slate-400">
              Showing the first {result.samples.length} of {Number(result.renamed || 0) + Number(result.recategorised || 0)}.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
