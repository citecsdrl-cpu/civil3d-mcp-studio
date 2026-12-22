import React, { useMemo, useState } from 'react';
import { Loader2, Route, TrendingUp } from 'lucide-react';
import { buildApiHeaders } from '../storage';
import type { DrawingCatalog } from '../types';

interface Props {
  connected: boolean;
  catalog: DrawingCatalog | null;
}

interface BalancedPreview {
  pvis: Array<{
    station: number;
    elevation: number;
    egElevation: number;
    cutFillDelta: number;
    gradeInPct: number | null;
    gradeOutPct: number | null;
    curveLength: number;
  }>;
  samples: Array<{ station: number; eg: number; fg: number; diff: number }>;
  metrics: {
    length: number;
    cutVolumeM3: number;
    fillVolumeM3: number;
    balanceRatioPct: number;
    offsetAppliedM: number;
    maxAbsGradePct: number;
  };
}

const DEMO_EG_TEXT = `0, 100.0
40, 101.4
80, 103.8
120, 105.2
160, 104.0
200, 102.1
240, 100.6
280, 102.0
320, 104.5
360, 105.0`;

export const AlignmentsProfilesPanel: React.FC<Props> = ({ connected, catalog }) => {
  // Alignment from polyline
  const [alignmentName, setAlignmentName] = useState('Eje_Principal');
  const [polylineHandle, setPolylineHandle] = useState('');
  const [startStation, setStartStation] = useState('0');
  const [defaultRadius, setDefaultRadius] = useState('50');
  const [addCurves, setAddCurves] = useState(true);
  const [eraseExisting, setEraseExisting] = useState(false);
  const [alignBusy, setAlignBusy] = useState(false);
  const [alignResult, setAlignResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Balanced profile
  const [profAlignment, setProfAlignment] = useState('');
  const [profSurface, setProfSurface] = useState('');
  const [egProfileName, setEgProfileName] = useState('TN_Perfil');
  const [fgProfileName, setFgProfileName] = useState('Rasante_Balanceada');
  const [maxGradePct, setMaxGradePct] = useState('6');
  const [minGradePct, setMinGradePct] = useState('0.5');
  const [pviSpacing, setPviSpacing] = useState('80');
  const [fillShrinkFactor, setFillShrinkFactor] = useState('1.10');
  const [corridorWidthM, setCorridorWidthM] = useState('10');
  const [manualEgText, setManualEgText] = useState(DEMO_EG_TEXT);
  const [createProfileView, setCreateProfileView] = useState(true);
  const [preview, setPreview] = useState<BalancedPreview | null>(null);
  const [profBusy, setProfBusy] = useState(false);
  const [profResult, setProfResult] = useState<{ ok: boolean; text: string } | null>(null);

  const parseManualPoints = () =>
    manualEgText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[,\s;\t]+/).map(Number);
        return { station: parts[0], elevation: parts[1] };
      })
      .filter((p) => Number.isFinite(p.station) && Number.isFinite(p.elevation));

  const handleCreateAlignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlignBusy(true);
    setAlignResult(null);
    try {
      const resp = await fetch('/api/workflows/alignment-from-polyline', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          alignmentName,
          polylineHandle: polylineHandle.trim() || undefined,
          startStation: Number(startStation),
          defaultRadius: Number(defaultRadius),
          addCurvesBetweenTangents: addCurves,
          eraseExistingEntities: eraseExisting,
        }),
      }).then((r) => r.json());
      setAlignResult({ ok: Boolean(resp.ok), text: resp.text || resp.error || JSON.stringify(resp, null, 2) });
    } catch (err: any) {
      setAlignResult({ ok: false, text: err?.message });
    } finally {
      setAlignBusy(false);
    }
  };

  const handlePreviewBalance = async () => {
    setProfBusy(true);
    setProfResult(null);
    try {
      const egPoints = parseManualPoints();
      const resp = await fetch('/api/workflows/profile-balance/preview', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          alignmentName: profAlignment || undefined,
          egProfileName: egProfileName || undefined,
          egPoints: egPoints.length >= 2 ? egPoints : undefined,
          maxGradePct: Number(maxGradePct),
          minGradePct: Number(minGradePct),
          pviSpacing: Number(pviSpacing),
          fillShrinkFactor: Number(fillShrinkFactor),
          corridorWidthM: Number(corridorWidthM),
        }),
      }).then((r) => r.json());
      if (!resp.ok) {
        setProfResult({ ok: false, text: resp.error || 'No se pudo calcular el balanceo.' });
      } else {
        setPreview(resp);
      }
    } catch (err: any) {
      setProfResult({ ok: false, text: err?.message });
    } finally {
      setProfBusy(false);
    }
  };

  const handleApplyBalance = async () => {
    if (!preview) return;
    setProfBusy(true);
    setProfResult(null);
    try {
      const resp = await fetch('/api/workflows/profile-balance/apply', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          alignmentName: profAlignment || alignmentName,
          surfaceName: profSurface || undefined,
          egProfileName: egProfileName || undefined,
          fgProfileName,
          pvis: preview.pvis,
          createProfileView,
        }),
      }).then((r) => r.json());
      setProfResult({ ok: Boolean(resp.ok), text: resp.text || resp.error || JSON.stringify(resp, null, 2) });
    } catch (err: any) {
      setProfResult({ ok: false, text: err?.message });
    } finally {
      setProfBusy(false);
    }
  };

  const chartPaths = useMemo(() => {
    if (!preview || preview.samples.length < 2) return null;
    const w = 600;
    const h = 200;
    const pad = 22;
    const minS = preview.samples[0].station;
    const maxS = preview.samples[preview.samples.length - 1].station;
    const allE = preview.samples.flatMap((p) => [p.eg, p.fg]);
    const minE = Math.min(...allE) - 0.8;
    const maxE = Math.max(...allE) + 0.8;
    const sx = (s: number) => pad + ((s - minS) / Math.max(1e-6, maxS - minS)) * (w - pad * 2);
    const sy = (e: number) => h - pad - ((e - minE) / Math.max(1e-6, maxE - minE)) * (h - pad * 2);
    const egPath = preview.samples.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.station).toFixed(1)},${sy(p.eg).toFixed(1)}`).join(' ');
    const fgPath = preview.pvis.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.station).toFixed(1)},${sy(p.elevation).toFixed(1)}`).join(' ');
    return { w, h, egPath, fgPath, pvis: preview.pvis.map((p) => ({ x: sx(p.station), y: sy(p.elevation), st: p.station })) };
  }, [preview]);

  return (
    <div className="panel-grid">
      <form className="panel-card" onSubmit={handleCreateAlignment}>
        <h3><Route size={17} color="#fbbf24" /> Crear Alineamiento desde Polilínea</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Convierte una polilínea seleccionada en el `.dwg` (o indicada por su Handle) en un alineamiento horizontal con curvas automáticas.
        </p>

        <div className="field-grid">
          <div className="field">
            <label>Nombre del alineamiento</label>
            <input className="text-input" value={alignmentName} onChange={(e) => setAlignmentName(e.target.value)} required />
          </div>
          <div className="field">
            <label>Handle polilínea (vacío = usar selección)</label>
            <input className="text-input" placeholder="Ej. 2A4F o dejar vacío" value={polylineHandle} onChange={(e) => setPolylineHandle(e.target.value)} />
          </div>
          <div className="field">
            <label>Progresiva inicial (m)</label>
            <input className="text-input" type="number" step="any" value={startStation} onChange={(e) => setStartStation(e.target.value)} />
          </div>
          <div className="field">
            <label>Radio de curva por defecto (m)</label>
            <input className="text-input" type="number" step="any" value={defaultRadius} onChange={(e) => setDefaultRadius(e.target.value)} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={addCurves} onChange={(e) => setAddCurves(e.target.checked)} />
            Insertar curvas entre tangentes
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={eraseExisting} onChange={(e) => setEraseExisting(e.target.checked)} />
            Borrar polilínea original
          </label>
        </div>

        <button type="submit" className="btn btn-primary" disabled={alignBusy || !connected}>
          {alignBusy && <Loader2 size={14} className="spin" />}
          {connected ? 'Crear alineamiento en Civil 3D' : 'Vincula tu Conector Civil 3D'}
        </button>
        {alignResult && <div className={`result-box ${alignResult.ok ? 'ok' : 'err'}`}>{alignResult.text}</div>}
      </form>

      <div className="panel-card" style={{ gridColumn: 'span 1' }}>
        <h3><TrendingUp size={17} color="#22d3ee" /> Perfil Ajustado y Balanceado (Corte ≈ Relleno)</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Previsualiza el ajuste vertical óptimo referenciando superficie y perfil antes de aplicarlo al dibujo `.dwg`.
        </p>

        <div className="field-grid">
          <div className="field">
            <label>Alineamiento</label>
            <input className="text-input" list="c3d-align-list" value={profAlignment} onChange={(e) => setProfAlignment(e.target.value)} placeholder="Eje_Principal" />
            <datalist id="c3d-align-list">{(catalog?.alignments || []).map((a) => <option key={a} value={a} />)}</datalist>
          </div>
          <div className="field">
            <label>Superficie EG referencia</label>
            <input className="text-input" list="c3d-surf-list-p" value={profSurface} onChange={(e) => setProfSurface(e.target.value)} placeholder="TN_TerrenoNatural" />
            <datalist id="c3d-surf-list-p">{(catalog?.surfaces || []).map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div className="field">
            <label>Nombre Perfil EG</label>
            <input className="text-input" value={egProfileName} onChange={(e) => setEgProfileName(e.target.value)} />
          </div>
          <div className="field">
            <label>Nombre Rasante Balanceada (FG)</label>
            <input className="text-input" value={fgProfileName} onChange={(e) => setFgProfileName(e.target.value)} />
          </div>
          <div className="field">
            <label>Pendiente máx. (%)</label>
            <input className="text-input" type="number" step="0.1" value={maxGradePct} onChange={(e) => setMaxGradePct(e.target.value)} />
          </div>
          <div className="field">
            <label>Espaciado entre PVIs (m)</label>
            <input className="text-input" type="number" step="5" value={pviSpacing} onChange={(e) => setPviSpacing(e.target.value)} />
          </div>
          <div className="field">
            <label>Factor comp./abund. relleno</label>
            <input className="text-input" type="number" step="0.01" value={fillShrinkFactor} onChange={(e) => setFillShrinkFactor(e.target.value)} />
          </div>
          <div className="field">
            <label>Ancho aprox. calzada (m)</label>
            <input className="text-input" type="number" step="0.5" value={corridorWidthM} onChange={(e) => setCorridorWidthM(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Estación, Cota EG (demo editable o vacío para leer desde Civil 3D)</label>
          <textarea className="textarea-input" rows={4} style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }} value={manualEgText} onChange={(e) => setManualEgText(e.target.value)} />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={createProfileView} onChange={(e) => setCreateProfileView(e.target.checked)} />
          Crear vista de perfil (`ProfileView`) automáticamente
        </label>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={handlePreviewBalance} disabled={profBusy}>
            {profBusy && <Loader2 size={14} className="spin" />} Calcular vista previa balanceada
          </button>
          <button type="button" className="btn btn-primary" onClick={handleApplyBalance} disabled={profBusy || !connected || !preview}>
            Aplicar rasante en Civil 3D
          </button>
        </div>

        {preview && (
          <>
            <div className="metric-row">
              <div className="metric-chip"><div className="k">Balance</div><div className="v" style={{ color: '#34d399' }}>{preview.metrics.balanceRatioPct}%</div></div>
              <div className="metric-chip"><div className="k">Corte est.</div><div className="v">{preview.metrics.cutVolumeM3} m³</div></div>
              <div className="metric-chip"><div className="k">Relleno aj.</div><div className="v">{preview.metrics.fillVolumeM3} m³</div></div>
              <div className="metric-chip"><div className="k">Pend. máx.</div><div className="v">{preview.metrics.maxAbsGradePct}%</div></div>
              <div className="metric-chip"><div className="k">Desfase Z</div><div className="v">{preview.metrics.offsetAppliedM >= 0 ? '+' : ''}{preview.metrics.offsetAppliedM} m</div></div>
            </div>

            {chartPaths && (
              <svg viewBox={`0 0 ${chartPaths.w} ${chartPaths.h}`} className="profile-svg">
                <path d={chartPaths.egPath} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="5,3" />
                <path d={chartPaths.fgPath} fill="none" stroke="#10b981" strokeWidth="2.5" />
                {chartPaths.pvis.map((p, idx) => (
                  <circle key={idx} cx={p.x} cy={p.y} r="3.5" fill="#22d3ee" />
                ))}
                <text x="14" y="16" fontSize="10" fill="#f59e0b">-- Terreno Natural (EG)</text>
                <text x="150" y="16" fontSize="10" fill="#10b981">— Rasante Balanceada (FG)</text>
              </svg>
            )}

            <div style={{ maxHeight: 170, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr><th>Estación</th><th>EG</th><th>FG</th><th>Δ (Rell+/Corte-)</th><th>Pend. Sal.</th><th>Long. Curva</th></tr>
                </thead>
                <tbody>
                  {preview.pvis.map((p, i) => (
                    <tr key={i}>
                      <td className="num">{p.station}</td>
                      <td className="num">{p.egElevation}</td>
                      <td className="num">{p.elevation}</td>
                      <td className="num" style={{ color: p.cutFillDelta >= 0 ? '#34d399' : '#fca5a5' }}>{p.cutFillDelta}</td>
                      <td className="num">{p.gradeOutPct !== null ? `${p.gradeOutPct}%` : '-'}</td>
                      <td className="num">{p.curveLength} m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {profResult && <div className={`result-box ${profResult.ok ? 'ok' : 'err'}`}>{profResult.text}</div>}
      </div>
    </div>
  );
};
