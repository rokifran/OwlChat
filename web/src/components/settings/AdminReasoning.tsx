import { useEffect, useState } from 'react';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

interface OverrideRow {
  model: string;
  supported: boolean;
  efforts: string[];
  defaultEffort: string | null;
}

interface ModelOption {
  id: string;
  reasoning?: {
    supported: boolean;
    efforts: string[];
    defaultEffort: string | null;
    source?: string;
  };
}

export function ReasoningAdmin() {
  const { t } = useLang();
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [overrides, setOverrides] = useState<OverrideRow[] | null>(null);
  const [model, setModel] = useState('');
  const [mode, setMode] = useState<'off' | 'manual'>('manual');
  const [effortsText, setEffortsText] = useState('low, medium, high');
  const [defaultEffort, setDefaultEffort] = useState('');
  const [error, setError] = useState<string | null>(null);

  function prefill(id: string, list: ModelOption[], ovs: OverrideRow[]) {
    const ov = ovs.find((o) => o.model === id);
    if (ov) {
      setMode(ov.supported ? 'manual' : 'off');
      setEffortsText(ov.efforts.join(', '));
      setDefaultEffort(ov.defaultEffort ?? '');
      return;
    }
    const auto = list.find((m) => m.id === id)?.reasoning;
    if (auto?.supported && auto.efforts.length > 0) {
      setMode('manual');
      setEffortsText(auto.efforts.join(', '));
      setDefaultEffort(auto.defaultEffort ?? '');
    } else {
      setMode('off');
      setEffortsText('');
      setDefaultEffort('');
    }
  }

  async function load() {
    const [rm, ro] = await Promise.all([fetch('/api/models'), fetch('/api/admin/reasoning')]);
    if (!rm.ok || !ro.ok) return;
    const dm = (await rm.json()) as {
      models?: string[];
      reasoning?: Record<string, NonNullable<ModelOption['reasoning']>>;
    };
    const dr = (await ro.json()) as { overrides?: OverrideRow[] };
    const list = (dm.models ?? []).map((id) => ({ id, reasoning: dm.reasoning?.[id] }));
    const ovs = dr.overrides ?? [];
    setModels(list);
    setOverrides(ovs);
    const nextModel = model && list.some((m) => m.id === model) ? model : (list[0]?.id ?? '');
    if (nextModel !== model) {
      setModel(nextModel);
      if (nextModel) prefill(nextModel, list, ovs);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function pickModel(id: string) {
    setModel(id);
    setError(null);
    prefill(id, models ?? [], overrides ?? []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!model) return;
    setError(null);
    const efforts =
      mode === 'manual'
        ? effortsText
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        : [];
    const r = await fetch('/api/admin/reasoning', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        supported: mode === 'manual',
        efforts,
        defaultEffort: mode === 'manual' ? defaultEffort.trim().toLowerCase() || null : null,
      }),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) {
      setError(d.error ?? t('saveFailed'));
      return;
    }
    window.dispatchEvent(new Event('owlchat:models-changed'));
    void load();
  }

  async function remove(modelName: string) {
    await fetch(`/api/admin/reasoning?model=${encodeURIComponent(modelName)}`, { method: 'DELETE' });
    window.dispatchEvent(new Event('owlchat:models-changed'));
    void load();
  }

  const selected = models?.find((m) => m.id === model);
  const auto = selected?.reasoning;
  let currentHint = t('reason.unknown');
  if (auto?.source && auto.source !== 'unknown') {
    const state = auto.supported
      ? auto.efforts.length > 0
        ? auto.efforts.join(', ')
        : t('reason.alwaysOn')
      : t('reason.modeOff');
    currentHint = t('reason.current', { state, source: auto.source });
  }

  return (
    <>
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('reason.thModel')}</th>
              <th>{t('reason.thValues')}</th>
              <th>{t('reason.thDefault')}</th>
              <th>{t('admin.thActions')}</th>
            </tr>
          </thead>
          <tbody>
            {overrides === null && (
              <tr>
                <td colSpan={4} className="usage-empty">
                  {t('loading')}
                </td>
              </tr>
            )}
            {overrides?.map((o) => (
              <tr key={o.model}>
                <td className="usage-mono">{o.model}</td>
                <td>
                  {o.supported
                    ? o.efforts.join(', ') || t('reason.alwaysOn')
                    : t('reason.modeOff')}
                </td>
                <td>{o.defaultEffort ?? '–'}</td>
                <td className="usage-actions">
                  <button
                    className="usage-icon-btn"
                    aria-label={t('reason.editAria', { model: o.model })}
                    title={t('edit')}
                    onClick={() => pickModel(o.model)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="usage-danger usage-icon-btn"
                    aria-label={t('reason.deleteAria', { model: o.model })}
                    title={t('delete')}
                    onClick={() => void remove(o.model)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
            {overrides?.length === 0 && (
              <tr>
                <td colSpan={4} className="usage-empty">
                  {t('reason.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {models === null ? (
        <p className="usage-sync-msg">{t('loading')}</p>
      ) : models.length === 0 ? (
        <p className="usage-sync-msg">{t('admin.noModels')}</p>
      ) : (
        <form className="usage-form" onSubmit={save}>
          <div className="usage-select-wrap">
            <select
              value={model}
              aria-label={t('reason.model')}
              onChange={(e) => pickModel(e.target.value)}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
            <ChevronDown className="usage-select-chevron icon" size={14} aria-hidden="true" />
          </div>
          <div className="usage-select-wrap">
            <select
              value={mode}
              aria-label={t('reason.mode')}
              onChange={(e) => setMode(e.target.value as 'off' | 'manual')}
            >
              <option value="manual">{t('reason.modeManual')}</option>
              <option value="off">{t('reason.modeOff')}</option>
            </select>
            <ChevronDown className="usage-select-chevron icon" size={14} aria-hidden="true" />
          </div>
          {mode === 'manual' && (
            <>
              <input
                value={effortsText}
                onChange={(e) => setEffortsText(e.target.value)}
                placeholder={t('reason.effortsPh')}
                aria-label={t('reason.effortsLabel')}
              />
              <input
                value={defaultEffort}
                onChange={(e) => setDefaultEffort(e.target.value)}
                placeholder={t('reason.defaultPh')}
                aria-label={t('reason.defaultLabel')}
              />
            </>
          )}
          <button type="submit" disabled={!model}>
            {t('save')}
          </button>
        </form>
      )}
      {models && models.length > 0 && <p className="usage-sync-msg">{currentHint}</p>}
      {error && <p className="usage-error">{error}</p>}
    </>
  );
}
