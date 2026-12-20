import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

/**
 * The patches a driver works.
 *
 * Two shops in one area count as near each other whatever their zips, and
 * that is the only way a real metro works: the postal service splits greater
 * Orlando across 327xx and 328xx, so five restaurants on North Orange
 * Blossom Trail were invisible to a shopper eight miles away in Apopka.
 *
 * Outside an area the rule still falls back to the three-digit prefix, so an
 * area only ever adds. Clearing the list restores the cities we opened with
 * rather than closing the map.
 */

const blank = () => ({ city: '', state: '', zips: '' });

const toRows = (areas) =>
  (areas || []).map((a) => ({
    city: a.city || '',
    state: a.state || '',
    zips: (a.zips || []).join(', '),
  }));

const toAreas = (rows) =>
  rows.map((r) => ({
    city: r.city.trim(),
    state: r.state.trim(),
    zips: r.zips
      .split(/[\s,]+/)
      .map((z) => z.trim())
      .filter(Boolean),
  }));

export default function ConciergeServiceAreas() {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState([]);
  const [touched, setTouched] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['concierge-service-areas'],
    queryFn: () => base44.entities.Concierge.serviceAreas(),
  });

  useEffect(() => {
    if (data && !touched) setRows(toRows(data.areas));
  }, [data, touched]);

  const save = useMutation({
    mutationFn: () => base44.entities.Concierge.setServiceAreas(toAreas(rows)),
    onSuccess: (res) => {
      setTouched(false);
      setRows(toRows(res.areas));
      queryClient.invalidateQueries({ queryKey: ['concierge-service-areas'] });
      queryClient.invalidateQueries({ queryKey: ['concierge-stores'] });
      toast.success(
        res.fromConfig
          ? 'Cleared, so the cities we opened with are back in force.'
          : `${res.areas.length} area${res.areas.length === 1 ? '' : 's'} in force.`,
      );
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const update = (i, field, value) => {
    setTouched(true);
    setRows((r) => r.map((row, n) => (n === i ? { ...row, [field]: value } : row)));
  };

  const zipCount = rows.reduce(
    (n, r) => n + r.zips.split(/[\s,]+/).filter(Boolean).length,
    0,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-4 w-4" /> Service areas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-600">
          Zips in the same area count as near each other, however far apart their
          codes look. Greater Orlando is 327xx and 328xx, so its restaurants and
          its supermarkets only appear on the same shelf once both halves are
          named here. A zip in no area still matches anything sharing its first
          three digits.
        </p>
        {data?.fromConfig && (
          <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">
            Nothing is set, so these are the cities we opened with. Saving
            replaces them; clearing the list brings them back.
          </p>
        )}

        {isLoading && <p className="text-sm text-slate-500">Loading areas...</p>}

        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input
                className="w-[160px]"
                placeholder="City"
                value={row.city}
                onChange={(e) => update(i, 'city', e.target.value)}
              />
              <Input
                className="w-[70px]"
                placeholder="FL"
                maxLength={2}
                value={row.state}
                onChange={(e) => update(i, 'state', e.target.value)}
              />
              <Input
                className="min-w-[260px] flex-1"
                placeholder="32702, 32703, 32714, 32810"
                value={row.zips}
                onChange={(e) => update(i, 'zips', e.target.value)}
              />
              <Button
                size="icon"
                variant="ghost"
                className="text-rose-500"
                onClick={() => {
                  setTouched(true);
                  setRows((r) => r.filter((_, n) => n !== i));
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {!isLoading && rows.length === 0 && (
            <p className="text-sm text-slate-500">
              No area. Every zip falls back to its first three digits.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setTouched(true);
              setRows((r) => [...r, blank()]);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> Add area
          </Button>
          <Button size="sm" disabled={!touched || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving...' : 'Save areas'}
          </Button>
          <span className="text-sm text-slate-500">
            {rows.length} area{rows.length === 1 ? '' : 's'}, {zipCount} zip
            {zipCount === 1 ? '' : 's'}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
