import React, { useState } from 'react';
import { Layers, Loader2, Mountain, Upload } from 'lucide-react';
import { buildApiHeaders } from '../storage';
import type { DrawingCatalog } from '../types';

interface Props {
  connected: boolean;
  catalog: DrawingCatalog | null;
}

export const SurfacesPanel: React.FC<Props> = ({ connected, catalog }) => {
  const [surfaceName, setSurfaceName] = useState('TN_TerrenoNatural');
  const [description, setDescription] = useState('Superficie generada desde Civil 3D MCP Studio');
  const [formatName, setFormatName] = useState('');
  const [styleName, setStyleName] = useState('');
  const [localPath, setLocalPath] = useState('');
  const [pointFile, setPointFile] = useState<File | null>(null);
  const [createPointGroup, setCreatePointGroup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Volume comparison state
  const [baseSurface, setBaseSurface] = useState('');
  const [compSurface, setCompSurface] = useState('');
  const [volBusy, setVolBusy] = useState(false);
  const [volResult, setVolResult] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCreateSurface = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pointFile && !localPath.trim()) {
      setResult({ ok: false, text: 'Selecciona un archivo de puntos (.txt/.csv/.xyz) o indica la ruta local en tu PC.' });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('surfaceName', surfaceName);
      fd.append('description', description);
      fd.append('formatName', formatName);
      fd.append('styleName', styleName);
      fd.append('localPath', localPath);
      fd.append('createPointGroup', String(createPointGroup));
      if (pointFile) fd.append('pointFile', pointFile);

      const resp = await fetch('/api/workflows/surface-from-points', {
        method: 'POST',
        headers: buildApiHeaders(),
        body: fd,
      }).then((r) => r.json());
      setResult({ ok: Boolean(resp.ok), text: resp.text || resp.error || JSON.stringify(resp, null, 2) });
    } catch (err: any) {
      setResult({ ok: false, text: err?.message || 'Error generando superficie.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCutFill = async () => {
    if (!baseSurface || !compSurface) return;
    setVolBusy(true);
    setVolResult(null);
    try {
      const resp = await fetch('/api/tools/call', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          toolName: 'calculate.cut.fill',
          args: { baseSurfaceName: baseSurface, comparisonSurfaceName: compSurface },
        }),
      }).then((r) => r.json());
      setVolResult({ ok: Boolean(resp.ok), text: resp.text || resp.error || JSON.stringify(resp, null, 2) });
    } catch (err: any) {
      setVolResult({ ok: false, text: err?.message || 'Error calculando corte/relleno.' });
    } finally {
      setVolBusy(false);
    }
  };

  return (
    <div className="panel-grid">
      <form className="panel-card" onSubmit={handleCreateSurface}>
        <h3><Mountain size={17} color="#34d399" /> Generar Superficie TIN desde Archivo de Puntos</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Compatible con Civil 3D 2024–2027 (ES/EN): los formatos de archivo y estilos se leen dinámicamente del `.dwg` activo.
        </p>

        <div className="field-grid">
          <div className="field">
            <label>Nombre de la superficie</label>
            <input className="text-input" value={surfaceName} onChange={(e) => setSurfaceName(e.target.value)} required />
          </div>
          <div className="field">
            <label>Formato de puntos (PENZD / PNEZD)</label>
            <input
              className="text-input"
              list="c3d-point-formats"
              placeholder="Auto-detectar o elegir…"
              value={formatName}
              onChange={(e) => setFormatName(e.target.value)}
            />
            <datalist id="c3d-point-formats">
              {(catalog?.pointFormats || ['PENZD (comma delimited)', 'PENZD (delimitado por comas)', 'PNEZD (comma delimited)', 'PNEZD (delimitado por comas)']).map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>
          <div className="field">
            <label>Estilo de superficie (opcional)</label>
            <input
              className="text-input"
              list="c3d-surface-styles"
              placeholder="Usar estilo activo del .dwg"
              value={styleName}
              onChange={(e) => setStyleName(e.target.value)}
            />
            <datalist id="c3d-surface-styles">
              {(catalog?.surfaceStyles || []).map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div className="field">
            <label>Descripción</label>
            <input className="text-input" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Subir archivo de puntos (.txt, .csv, .xyz)</label>
          <label className="btn" style={{ justifyContent: 'flex-start', borderStyle: 'dashed' }}>
            <Upload size={14} /> {pointFile ? pointFile.name : 'Seleccionar archivo de puntos…'}
            <input type="file" accept=".txt,.csv,.xyz,.penzd" hidden onChange={(e) => setPointFile(e.target.files?.[0] || null)} />
          </label>
        </div>

        <div className="field">
          <label>O ruta local directa en tu PC (opcional, más rápido para archivos grandes)</label>
          <input className="text-input" placeholder="C:\Proyectos\Topografia\puntos.csv" value={localPath} onChange={(e) => setLocalPath(e.target.value)} />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={createPointGroup} onChange={(e) => setCreatePointGroup(e.target.checked)} />
          Crear también un grupo de puntos COGO (`PointGroup`)
        </label>

        <button type="submit" className="btn btn-primary" disabled={busy || !connected}>
          {busy && <Loader2 size={14} className="spin" />}
          {connected ? 'Crear superficie en Civil 3D' : 'Vincula tu Conector Civil 3D'}
        </button>

        {result && <div className={`result-box ${result.ok ? 'ok' : 'err'}`}>{result.text}</div>}
      </form>

      <div className="panel-card">
        <h3><Layers size={17} color="#22d3ee" /> Comparativa de Superficies (Corte / Relleno)</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Usa la herramienta nativa `calculate.cut.fill` de Civil3D.Bridge para comparar terreno existente (EG) vs. proyecto (FG).
        </p>

        <div className="field-grid">
          <div className="field">
            <label>Superficie Base (EG)</label>
            <input className="text-input" list="c3d-surf-list" value={baseSurface} onChange={(e) => setBaseSurface(e.target.value)} placeholder="Ej. TN_TerrenoNatural" />
          </div>
          <div className="field">
            <label>Superficie Comparación (FG)</label>
            <input className="text-input" list="c3d-surf-list" value={compSurface} onChange={(e) => setCompSurface(e.target.value)} placeholder="Ej. Corredor_Top" />
          </div>
          <datalist id="c3d-surf-list">
            {(catalog?.surfaces || []).map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>

        <button className="btn" onClick={handleCutFill} disabled={volBusy || !connected || !baseSurface || !compSurface}>
          {volBusy && <Loader2 size={14} className="spin" />} Calcular movimiento de tierras
        </button>

        {volResult && <div className={`result-box ${volResult.ok ? 'ok' : 'err'}`}>{volResult.text}</div>}

        <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--text-dim)', borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
          Superficies detectadas en el `.dwg`: {(catalog?.surfaces || []).length > 0 ? catalog!.surfaces.join(', ') : 'ninguna cargada aún'}
        </div>
      </div>
    </div>
  );
};
