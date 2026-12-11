import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, getErrorMessage } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Plus, Edit2, Trash2, Palette, Wrench, Sparkles, AlertTriangle, RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const BLANK_SEASON = {
  key: '',
  name: '',
  enabled: true,
  startMonth: 12, startDay: 1, endMonth: 12, endDay: 26,
  priority: 50,
  primaryColor: '#c81e3c',
  secondaryColor: '#0f7b3d',
  accentColor: '#d4af37',
  headerColor: '#0b2e1c',
  effect: 'snow',
  effectIntensity: 50,
  decoration: 'santa_hat',
  bannerText: '',
  bannerHref: '',
};

/** "1 December to 6 January", so a wrapping window reads as what it is. */
function describeWindow(s) {
  const from = `${s.startDay} ${MONTHS[s.startMonth - 1]}`;
  const to = `${s.endDay} ${MONTHS[s.endMonth - 1]}`;
  const wraps = s.startMonth * 100 + s.startDay > s.endMonth * 100 + s.endDay;
  return `${from} to ${to}${wraps ? ' (across the new year)' : ''}`;
}

const titleCase = (v) =>
  String(v || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** A colour well plus the hex, because designers paste hex and pickers do not. */
function ColorField({ label, value, onChange }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-10 shrink-0 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
          aria-label={`${label} colour picker`}
        />
        <Input
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="#c81e3c"
          className="font-mono text-xs"
        />
      </div>
    </div>
  );
}

function Select({ value, onChange, options, id }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
    >
      {options.map((o) => (
        <option key={o.value ?? o} value={o.value ?? o}>
          {o.label ?? titleCase(o)}
        </option>
      ))}
    </select>
  );
}

/** Live swatch of a season's palette on its own header colour. */
function Swatch({ season }) {
  return (
    <div
      className="flex h-10 w-28 shrink-0 items-center justify-center rounded-md"
      style={{ background: season.headerColor }}
    >
      <span
        className="text-sm font-extrabold tracking-tight"
        style={{
          background: `linear-gradient(90deg, ${season.primaryColor}, ${season.secondaryColor})`,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          color: 'transparent',
        }}
      >
        VELO
      </span>
    </div>
  );
}

export default function Appearance() {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState(null);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['appearance'],
    queryFn: () => base44.entities.Appearance.get(),
  });

  // The form is local state so a half-finished edit is not thrown away by a
  // background refetch. Seeded once, when the first payload lands.
  useEffect(() => {
    if (data?.settings && !settings) setSettings(data.settings);
  }, [data, settings]);

  const seasons = data?.seasons ?? [];
  const options = data?.options ?? { themeModes: [], effects: [], decorations: [] };
  const activeKey = data?.activeSeasonKey ?? null;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['appearance'] });

  const saveSettings = useMutation({
    mutationFn: (payload) => base44.entities.Appearance.update(payload),
    onSuccess: (res) => {
      setSettings(res.settings);
      invalidate();
      toast.success('Appearance saved. The public site picks this up within a minute.');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const createSeason = useMutation({
    mutationFn: (payload) => base44.entities.Appearance.createSeason(payload),
    onSuccess: () => { setCreating(false); invalidate(); toast.success('Season created'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const updateSeason = useMutation({
    mutationFn: ({ id, ...payload }) => base44.entities.Appearance.updateSeason(id, payload),
    onSuccess: () => { setEditing(null); invalidate(); toast.success('Season updated'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const deleteSeason = useMutation({
    mutationFn: (id) => base44.entities.Appearance.deleteSeason(id),
    onSuccess: () => { setDeleting(null); invalidate(); toast.success('Season deleted'); },
    onError: (e) => { setDeleting(null); toast.error(getErrorMessage(e)); },
  });

  const seedDefaults = useMutation({
    mutationFn: () => base44.entities.Appearance.seedDefaults(),
    onSuccess: () => { invalidate(); toast.success('Default holidays restored'); },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const maintenanceOn = settings?.shopMaintenance || settings?.appMaintenance;

  const sorted = useMemo(
    () => [...seasons].sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name)),
    [seasons],
  );

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-900" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="font-medium">Could not load appearance settings.</p>
            <p className="text-sm text-slate-500">{getErrorMessage(error)}</p>
            <Button onClick={() => refetch()}>Try again</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const set = (patch) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Appearance</h1>
          <p className="text-sm text-slate-500">
            Holiday themes for shopvelodash.com and the seasonal logo in the app, plus
            maintenance mode.
          </p>
        </div>
        {activeKey ? (
          <Badge className="bg-emerald-600 hover:bg-emerald-600">
            <Sparkles className="mr-1 h-3 w-3" />
            Live now: {seasons.find((s) => s.key === activeKey)?.name ?? activeKey}
          </Badge>
        ) : (
          <Badge variant="secondary">No season running</Badge>
        )}
      </div>

      {maintenanceOn && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold">Maintenance mode is on.</p>
            <p>
              {settings.shopMaintenance && settings.appMaintenance
                ? 'Both the shop and the app are closed to the public.'
                : settings.shopMaintenance
                  ? 'The shop is closed to the public. The app is unaffected.'
                  : 'The app is closed to the public. The shop is unaffected.'}
            </p>
          </div>
        </div>
      )}

      {/* ── Theme ─────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="h-4 w-4" /> Theme
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="themeMode">Mode</Label>
              <Select
                id="themeMode"
                value={settings?.themeMode ?? 'auto'}
                onChange={(v) => set({ themeMode: v })}
                options={[
                  { value: 'auto', label: 'Automatic: follow the calendar' },
                  { value: 'off', label: 'Off: plain brand all year' },
                  { value: 'forced', label: 'Forced: run one season now' },
                ]}
              />
              <p className="text-xs text-slate-500">
                Forced ignores the dates, which is how you preview a season before it opens.
              </p>
            </div>

            {settings?.themeMode === 'forced' && (
              <div className="space-y-1.5">
                <Label htmlFor="forced">Season to force</Label>
                <Select
                  id="forced"
                  value={settings?.forcedSeasonKey ?? ''}
                  onChange={(v) => set({ forcedSeasonKey: v })}
                  options={[
                    { value: '', label: 'Choose a season' },
                    ...sorted.map((s) => ({ value: s.key, label: s.name })),
                  ]}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label className="text-sm">Animated effects</Label>
              <p className="text-xs text-slate-500">
                Snow, confetti and the rest. Off still keeps the palette and the logo.
                A visitor who asks their device for reduced motion is always honoured.
              </p>
            </div>
            <Switch
              checked={!!settings?.effectsEnabled}
              onCheckedChange={(v) => set({ effectsEnabled: v })}
            />
          </div>

          <div>
            <Label className="text-sm">Brand palette, when no season is running</Label>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <ColorField label="Primary" value={settings?.brandPrimary}
                onChange={(v) => set({ brandPrimary: v })} />
              <ColorField label="Secondary" value={settings?.brandSecondary}
                onChange={(v) => set({ brandSecondary: v })} />
              <ColorField label="Header" value={settings?.brandHeader}
                onChange={(v) => set({ brandHeader: v })} />
            </div>
            {settings && (
              <div className="mt-3">
                <Swatch season={{
                  headerColor: settings.brandHeader,
                  primaryColor: settings.brandPrimary,
                  secondaryColor: settings.brandSecondary,
                }} />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Maintenance ───────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wrench className="h-4 w-4" /> Maintenance mode
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label className="text-sm">Close the shop</Label>
                <p className="text-xs text-slate-500">shopvelodash.com</p>
              </div>
              <Switch
                checked={!!settings?.shopMaintenance}
                onCheckedChange={(v) => set({ shopMaintenance: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label className="text-sm">Close the app</Label>
                <p className="text-xs text-slate-500">The VeloHUB phone app</p>
              </div>
              <Switch
                checked={!!settings?.appMaintenance}
                onCheckedChange={(v) => set({ appMaintenance: v })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mTitle">Headline</Label>
            <Input
              id="mTitle"
              value={settings?.maintenanceTitle ?? ''}
              onChange={(e) => set({ maintenanceTitle: e.target.value })}
              maxLength={120}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mMsg">Message</Label>
            <Textarea
              id="mMsg"
              rows={3}
              value={settings?.maintenanceMessage ?? ''}
              onChange={(e) => set({ maintenanceMessage: e.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mEnds">Back by (optional)</Label>
              <Input
                id="mEnds"
                type="datetime-local"
                value={
                  settings?.maintenanceEndsAt
                    ? new Date(settings.maintenanceEndsAt).toISOString().slice(0, 16)
                    : ''
                }
                onChange={(e) =>
                  set({
                    maintenanceEndsAt: e.target.value
                      ? new Date(e.target.value).toISOString()
                      : null,
                  })
                }
              />
              <p className="text-xs text-slate-500">
                Leave empty rather than promise a time you might miss.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mKey">Preview key (optional)</Label>
              <Input
                id="mKey"
                value={settings?.maintenanceBypassKey ?? ''}
                onChange={(e) => set({ maintenanceBypassKey: e.target.value || null })}
                placeholder="A word only the team knows"
                className="font-mono text-xs"
              />
              <p className="text-xs text-slate-500">
                Open the shop with <code>?preview=&lt;key&gt;</code> to check a fix while
                everyone else still sees the notice.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={() => saveSettings.mutate(settings)}
          disabled={!settings || saveSettings.isPending}
        >
          {saveSettings.isPending ? 'Saving...' : 'Save appearance'}
        </Button>
      </div>

      {/* ── Seasons ───────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Seasons</CardTitle>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => seedDefaults.mutate()}
              disabled={seedDefaults.isPending}
            >
              <RotateCcw className="mr-1.5 h-4 w-4" />
              Restore defaults
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              New season
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {sorted.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No seasons yet. Restore the defaults to get the usual holidays.
            </p>
          ) : (
            <div className="space-y-2">
              {sorted.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <Swatch season={s} />
                  <div className="min-w-[180px] flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{s.name}</span>
                      {s.key === activeKey && (
                        <Badge className="bg-emerald-600 hover:bg-emerald-600">Live</Badge>
                      )}
                      {!s.enabled && <Badge variant="secondary">Off</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">{describeWindow(s)}</p>
                    <p className="text-xs text-slate-400">
                      {titleCase(s.effect)} &middot; {titleCase(s.decoration)} &middot;
                      {' '}priority {s.priority}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={s.enabled}
                      onCheckedChange={(v) =>
                        updateSeason.mutate({ id: s.id, enabled: v })
                      }
                      aria-label={`${s.name} enabled`}
                    />
                    <Button variant="ghost" size="icon" onClick={() => setEditing(s)}>
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleting(s)}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <SeasonDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New season"
        initial={BLANK_SEASON}
        options={options}
        keyEditable
        busy={createSeason.isPending}
        onSubmit={(v) => createSeason.mutate(v)}
      />

      <SeasonDialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={`Edit ${editing?.name ?? ''}`}
        initial={editing}
        options={options}
        busy={updateSeason.isPending}
        onSubmit={(v) => updateSeason.mutate({ id: editing.id, ...v })}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The season and its palette are removed. This cannot be undone, though
              "Restore defaults" brings back any of the holidays we ship with.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteSeason.mutate(deleting.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SeasonDialog({ open, onClose, title, initial, options, keyEditable, busy, onSubmit }) {
  const [form, setForm] = useState(initial ?? BLANK_SEASON);

  // Reopening the dialog on a different season must not show the last one.
  useEffect(() => {
    if (open) setForm(initial ?? BLANK_SEASON);
  }, [open, initial]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const dayOptions = (month) =>
    Array.from({ length: DAYS_IN_MONTH[(month || 1) - 1] }, (_, i) => ({
      value: i + 1, label: String(i + 1),
    }));

  const submit = () => {
    if (!form.name?.trim()) return toast.error('Give the season a name');
    if (keyEditable && !/^[a-z0-9_]{2,40}$/.test(form.key || '')) {
      return toast.error('Key must be lowercase letters, numbers and underscores');
    }
    onSubmit({
      ...form,
      startMonth: Number(form.startMonth), startDay: Number(form.startDay),
      endMonth: Number(form.endMonth), endDay: Number(form.endDay),
      priority: Number(form.priority),
      effectIntensity: Number(form.effectIntensity),
      bannerText: form.bannerText?.trim() || null,
      bannerHref: form.bannerHref?.trim() || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sName">Name</Label>
              <Input id="sName" value={form.name || ''}
                onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sKey">Key</Label>
              <Input
                id="sKey"
                value={form.key || ''}
                onChange={(e) => set({ key: e.target.value.toLowerCase() })}
                disabled={!keyEditable}
                className="font-mono text-xs"
                placeholder="christmas"
              />
              {!keyEditable && (
                <p className="text-xs text-slate-500">
                  Fixed after creation: it is how the theme is forced.
                </p>
              )}
            </div>
          </div>

          <div>
            <Label className="text-sm">Runs every year from</Label>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Select value={form.startMonth}
                onChange={(v) => set({ startMonth: Number(v), startDay: 1 })}
                options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))} />
              <Select value={form.startDay}
                onChange={(v) => set({ startDay: Number(v) })}
                options={dayOptions(form.startMonth)} />
              <Select value={form.endMonth}
                onChange={(v) => set({ endMonth: Number(v), endDay: 1 })}
                options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))} />
              <Select value={form.endDay}
                onChange={(v) => set({ endDay: Number(v) })}
                options={dayOptions(form.endMonth)} />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {describeWindow({
                startMonth: Number(form.startMonth), startDay: Number(form.startDay),
                endMonth: Number(form.endMonth), endDay: Number(form.endDay),
              })}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <ColorField label="Primary" value={form.primaryColor}
              onChange={(v) => set({ primaryColor: v })} />
            <ColorField label="Secondary" value={form.secondaryColor}
              onChange={(v) => set({ secondaryColor: v })} />
            <ColorField label="Accent" value={form.accentColor}
              onChange={(v) => set({ accentColor: v })} />
            <ColorField label="Header background" value={form.headerColor}
              onChange={(v) => set({ headerColor: v })} />
          </div>

          <div className="rounded-lg border p-3">
            <p className="mb-2 text-xs text-slate-500">Preview</p>
            <Swatch season={form} />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sEffect">Effect</Label>
              <Select id="sEffect" value={form.effect}
                onChange={(v) => set({ effect: v })} options={options.effects} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sDec">Logo decoration</Label>
              <Select id="sDec" value={form.decoration}
                onChange={(v) => set({ decoration: v })} options={options.decorations} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sInt">Intensity ({form.effectIntensity})</Label>
              <Input id="sInt" type="range" min={0} max={100}
                value={form.effectIntensity}
                onChange={(e) => set({ effectIntensity: Number(e.target.value) })} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sBanner">Banner text (optional)</Label>
              <Input id="sBanner" value={form.bannerText || ''} maxLength={160}
                onChange={(e) => set({ bannerText: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sHref">Banner link (optional)</Label>
              <Input id="sHref" value={form.bannerHref || ''}
                onChange={(e) => set({ bannerHref: e.target.value })}
                placeholder="/browse?sort=price_asc" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sPrio">Priority</Label>
              <Input id="sPrio" type="number" value={form.priority}
                onChange={(e) => set({ priority: e.target.value })} />
              <p className="text-xs text-slate-500">
                Highest wins when two seasons overlap. Black Friday beats Christmas at 80.
              </p>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label className="text-sm">Enabled</Label>
              <Switch checked={!!form.enabled}
                onCheckedChange={(v) => set({ enabled: v })} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? 'Saving...' : 'Save season'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
