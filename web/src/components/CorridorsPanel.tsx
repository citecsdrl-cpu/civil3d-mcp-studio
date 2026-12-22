import React, { useState } from 'react';
import { FileSpreadsheet, HardHat, Loader2 } from 'lucide-react';
import { buildApiHeaders } from '../storage';
import type { DrawingCatalog, TakeoffReportData } from '../types';

interface Props {
  connected: boolean;
  catalog: DrawingCatalog | null;
  takeoffReport: TakeoffReportData | null;
  onTakeoffUpdated: (report: TakeoffReportData) => void;
}

export const CorridorsPanel: React.FC<Props> = ({ connected, catalog, takeoffReport, onTakeoffUpdated }) => {
  const [assemblyName, setAssemblyName] = useState('Seccion_Tipica_CITEC');
  const [laneWidth, setLaneWidth] = useState('3.5');
  const [laneSlopePct, setLaneSlopePct] = useState('-2.0');
  const [shoulderWidth, setShoulderWidth] = useState('1.0');
  const [shoulderSlopePct, setShoulderSlopePct] = useState('-4.0');
  const [hasCurbAndSidewalk, setHasCurbAndSidewalk] = useState(true);
  const [sidewalkWidth, setSidewalkWidth] = useState('1.5');
  const [cutSlopeRatio, setCutSlopeRatio] = useState('1.0');
  const [fillSlopeRatio, setFillSlopeRatio] = useState('1.5');
  const [pave1, setPave1] = useState('0.05');
  const [baseDepth, setBaseDepth] = useState('0.20');
  const [subBaseDepth, setSubBaseDepth] = useState('0.25');

  const [createCorridor, setCreateCorridor] = useState(true);
  const [corridorName, setCorridorName] = useState('Corredor_Principal');
  const [alignmentName, setAlignmentName] = useState('');
  const [profileName, setProfileName] = useState('');
  const [targetSurfaceName, setTargetSurfaceName] = useState('');
  const [tangentFreq, setTangentFreq] = useState('20');
  const [curveFreq, setCurveFreq] = useState('5');
  const [createTopSurface, setCreateTopSurface] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [xlsxBusy, setXlsxBusy] = useState(false);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const resp = await fetch('/api/workflows/assembly-and-corridor', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          createAssembly: true,
          createCorridor,
          assembly: {
            name: assemblyName,
            laneWidth: Number(laneWidth),
            laneSlopePct: Number(laneSlopePct),
            shoulderWidth: Number(shoulderWidth),
            shoulderSlopePct: Number(shoulderSlopePct),
            hasCurbAndSidewalk,
            sidewalkWidth: Number(sidewalkWidth),
            cutSlopeRatio: Number(cutSlopeRatio),
            fillSlopeRatio: Number(fillSlopeRatio),
            pavementDepths: { pave1: Number(pave1), pave2: 0, base: Number(baseDepth), subBase: Number(subBaseDepth) },
          },
          corridor: {
            name: corridorName,
            alignmentName,
            profileName,
            assemblyName,
            targetSurfaceName: targetSurfaceName || undefined,
            tangentFrequency: Number(tangentFreq),
            curveFrequency: Number(curveFreq),
            createTopSurface,
          },
        }),
      }).then((r) => r.json());
      setResult({
        ok: Boolean(resp.ok),
        text: JSON.stringify(resp, null, 2),
      });
    } catch (err: any) {
      setResult({ ok: false, text: err?.message });
    } finally {
      setBusy(false);
    }
  };

  const handleExportSampleTakeoff = async () => {
    setXlsxBusy(true);
    try {
      const report: TakeoffReportData = takeoffReport || {
        dwgTitle: corridorName || 'Proyecto_Civil3D',
        generatedAt: new Date().toISOString(),
        units: catalog?.units || 'm',
        earthwork: [
          { station: '0+000 - 0+100', cutAreaM2: 12.4, fillAreaM2: 8.2, cutVolM3: 1240, fillVolM3: 820, shrinkFactor: 1.1 },
          { station: '0+100 - 0+200', cutAreaM2: 6.1, fillAreaM2: 10.5, cutVolM3: 610, fillVolM3: 1050, shrinkFactor: 1.1 },
        ],
        pavement: [
          { corridor: corridorName, layer: 'Carpeta asfáltica', thicknessM: Number(pave1), areaM2: 1400, volumeM3: Number((1400 * Number(pave1)).toFixed(2)) },
          { corridor: corridorName, layer: 'Base granular', thicknessM: Number(baseDepth), areaM2: 1400, volumeM3: Number((1400 * Number(baseDepth)).toFixed(2)) },
          { corridor: corridorName, layer: 'Subbase', thicknessM: Number(subBaseDepth), areaM2: 1400, volumeM3: Number((1400 * Number(subBaseDepth)).toFixed(2)) },
        ],
        linearElements: [
          { category: 'Alineamientos', name: alignmentName || 'Eje_Principal', count: 1, lengthM: 200, notes: 'Generado en Civil 3D MCP Studio' },
        ],
        traceability: [
          { handle: 'PENDIENTE', objectType: 'Corridor', name: corridorName, layer: 'C-ROAD-CORR', details: 'Ejecuta quantity.takeoff.report conectado a Civil 3D para poblar handles reales.' },
        ],
      };
      onTakeoffUpdated(report);
      const r = await fetch('/api/workflows/takeoff/export.xlsx', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ report }),
      });
      if (!r.ok) throw new Error('Error generando Excel');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${corridorName || 'Civil3D'}_Cantidades.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setXlsxBusy(false);
    }
  };

  return (
    <form className="panel-grid" onSubmit={handleRun}>
      <div className="panel-card">
        <h3><HardHat size={17} color="#a5b4fc" /> Sección Típica Paramétrica (`Assembly`)</h3>
        <div className="field-grid">
          <div className="field"><label>Nombre del ensamblaje</label><input className="text-input" value={assemblyName} onChange={(e) => setAssemblyName(e.target.value)} required /></div>
          <div className="field"><label>Ancho de carril (m)</label><input className="text-input" type="number" step="0.1" value={laneWidth} onChange={(e) => setLaneWidth(e.target.value)} /></div>
          <div className="field"><label>Bombeo carril (%)</label><input className="text-input" type="number" step="0.1" value={laneSlopePct} onChange={(e) => setLaneSlopePct(e.target.value)} /></div>
          <div className="field"><label>Ancho berma / acot. (m)</label><input className="text-input" type="number" step="0.1" value={shoulderWidth} onChange={(e) => setShoulderWidth(e.target.value)} /></div>
          <div className="field"><label>Pendiente berma (%)</label><input className="text-input" type="number" step="0.1" value={shoulderSlopePct} onChange={(e) => setShoulderSlopePct(e.target.value)} /></div>
          <div className="field"><label>Ancho acera/banqueta (m)</label><input className="text-input" type="number" step="0.1" value={sidewalkWidth} onChange={(e) => setSidewalkWidth(e.target.value)} /></div>
          <div className="field"><label>Talud corte (H:1V)</label><input className="text-input" type="number" step="0.1" value={cutSlopeRatio} onChange={(e) => setCutSlopeRatio(e.target.value)} /></div>
          <div className="field"><label>Talud relleno (H:1V)</label><input className="text-input" type="number" step="0.1" value={fillSlopeRatio} onChange={(e) => setFillSlopeRatio(e.target.value)} /></div>
          <div className="field"><label>Carpeta asfáltica (m)</label><input className="text-input" type="number" step="0.01" value={pave1} onChange={(e) => setPave1(e.target.value)} /></div>
          <div className="field"><label>Base granular (m)</label><input className="text-input" type="number" step="0.01" value={baseDepth} onChange={(e) => setBaseDepth(e.target.value)} /></div>
          <div className="field"><label>Subbase (m)</label><input className="text-input" type="number" step="0.01" value={subBaseDepth} onChange={(e) => setSubBaseDepth(e.target.value)} /></div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={hasCurbAndSidewalk} onChange={(e) => setHasCurbAndSidewalk(e.target.checked)} />
          Incluir bordillo y acera/banqueta en ambos lados
        </label>
      </div>

      <div className="panel-card">
        <h3><HardHat size={17} color="#10b981" /> Crear Corredor + Exportar Cantidades (.XLSX)</h3>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={createCorridor} onChange={(e) => setCreateCorridor(e.target.checked)} />
          Crear corredor automáticamente con esta sección típica
        </label>
        <div className="field-grid">
          <div className="field"><label>Nombre del corredor</label><input className="text-input" value={corridorName} onChange={(e) => setCorridorName(e.target.value)} /></div>
          <div className="field"><label>Alineamiento base</label><input className="text-input" list="c3d-corr-align" value={alignmentName} onChange={(e) => setAlignmentName(e.target.value)} placeholder="Eje_Principal" /></div>
          <div className="field"><label>Perfil de diseño (FG)</label><input className="text-input" value={profileName} onChange={(e) => setProfileName(e.target.value)} placeholder="Rasante_Balanceada" /></div>
          <div className="field"><label>Superficie objetivo (EG)</label><input className="text-input" list="c3d-corr-surf" value={targetSurfaceName} onChange={(e) => setTargetSurfaceName(e.target.value)} placeholder="TN_TerrenoNatural" /></div>
          <div className="field"><label>Frec. tangentes (m)</label><input className="text-input" type="number" value={tangentFreq} onChange={(e) => setTangentFreq(e.target.value)} /></div>
          <div className="field"><label>Frec. curvas (m)</label><input className="text-input" type="number" value={curveFreq} onChange={(e) => setCurveFreq(e.target.value)} /></div>
          <datalist id="c3d-corr-align">{(catalog?.alignments || []).map((a) => <option key={a} value={a} />)}</datalist>
          <datalist id="c3d-corr-surf">{(catalog?.surfaces || []).map((s) => <option key={s} value={s} />)}</datalist>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={createTopSurface} onChange={(e) => setCreateTopSurface(e.target.checked)} />
          Crear superficie superior (`Top`) del corredor
        </label>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary" disabled={busy || !connected}>
            {busy && <Loader2 size={14} className="spin" />}
            {connected ? 'Crear sección y corredor' : 'Vincula tu Conector Civil 3D'}
          </button>
          <button type="button" className="btn" onClick={handleExportSampleTakeoff} disabled={xlsxBusy}>
            <FileSpreadsheet size={14} color="#34d399" /> {xlsxBusy ? 'Generando…' : 'Exportar Excel (.xlsx)'}
          </button>
        </div>

        {result && <div className={`result-box ${result.ok ? 'ok' : 'err'}`}>{result.text}</div>}
      </div>
    </form>
  );
};
