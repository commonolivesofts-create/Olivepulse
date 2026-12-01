import { useEffect, useRef, useState } from 'react';
import { Check, Palette, RotateCcw, Save } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { BRAND_PRESETS, applyBrand } from '../../lib/brand.js';

/**
 * Company colour (2026-12-01): the admin picks one accent for the whole app — a professional preset, a custom colour
 * (the server refuses one too light for white text) or the design default. Choosing previews it at once; Save keeps
 * it for everyone; leaving without saving puts the saved colour back.
 */

const loadBrand = (signal) => apiRequest('/admin/settings/branding', { signal });

export function BrandColourForm({ canEdit }) {
  const { data: saved, error, setData } = useApiData(loadBrand);
  const [choice, setChoice] = useState(null);
  const [custom, setCustom] = useState('#1e3a8a');
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(null);
  useEffect(() => {
    savedRef.current = saved;
  }, [saved]);
  const current = choice ?? (saved ? { preset: saved.preset, color: saved.color } : null);

  // Leaving the page without saving: back to the saved colour.
  useEffect(() => () => savedRef.current && applyBrand(savedRef.current), []);

  const pick = (next) => {
    setChoice(next);
    setFlash(null);
    applyBrand(next, { persist: false });
  };

  const save = async () => {
    setSaving(true);
    setFlash(null);
    try {
      const body = current.preset === 'CUSTOM' ? current : { preset: current.preset };
      const { data, message } = await apiRequest('/admin/settings/branding', { method: 'PUT', body });
      setData(data);
      setChoice(null);
      applyBrand(data);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  const options = [{ key: 'DEFAULT', name: 'Design default', swatch: null }, ...BRAND_PRESETS];
  return (
    <Panel title="Company colour" icon={Palette}>
      <div className="flex flex-col gap-4">
        <p className="text-small text-ink-muted">
          One accent colour for buttons, links, menus, charts and the dashboard, for everyone (also on the sign-in
          page). “Design default” keeps emerald for Task Operations and navy for Attendance & HR.
        </p>
        {(flash || error) && <Alert tone={flash?.tone ?? 'error'}>{flash?.message ?? error.message}</Alert>}
        {!saved && !error && <Spinner />}
        {current && (
          <>
            <div
              className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
              role="radiogroup"
              aria-label="Company colour"
            >
              {options.map((o) => {
                const on = current.preset === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!canEdit}
                    onClick={() => pick({ preset: o.key, color: null })}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-small transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${
                      on ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-alt'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-alt text-on-fill"
                      style={o.swatch ? { backgroundColor: o.swatch } : undefined}
                    >
                      {on && <Check className="size-3.5" />}
                    </span>
                    <span className="font-medium text-ink">{o.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                label="Custom colour"
                type="color"
                value={current.preset === 'CUSTOM' ? current.color : custom}
                disabled={!canEdit}
                onChange={(e) => {
                  setCustom(e.target.value);
                  pick({ preset: 'CUSTOM', color: e.target.value });
                }}
                hint="Pick a dark enough shade: white text must stay readable on it."
                className="w-40"
              />
              {current.preset === 'CUSTOM' && (
                <span className="pb-2 font-mono text-small text-ink-muted">{current.color.toUpperCase()}</span>
              )}
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button icon={Save} onClick={save} loading={saving} disabled={!choice}>
                  Save company colour
                </Button>
                {choice && (
                  <Button
                    variant="secondary"
                    icon={RotateCcw}
                    onClick={() => {
                      setChoice(null);
                      applyBrand(saved, { persist: false });
                    }}
                  >
                    Undo preview
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
