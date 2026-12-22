import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { WebSocketServer, type WebSocket } from 'ws';
import { CloudAgentHub } from './cloudAgentHub.js';
import { buildTableExcelBuffer, buildTakeoffExcelBuffer } from './excelExporter.js';
import { runCivil3DGeminiChat } from './geminiAgent.js';
import { computeBalancedProfile } from './profileBalance.js';
import {
  deleteProject,
  getProjectById,
  getProjectStoreMode,
  listProjects,
  renameProject,
  saveProject,
  type TakeoffReportData,
} from './projectStore.js';
import {
  getCurrentPairCode,
  normalizePairCode,
  runWithPairCode,
  runWithRequestContext,
} from './requestContext.js';
import { CIVIL3D_TOOLSETS } from './toolsets.js';

const PORT = Number(process.env.PORT || 3001);
const LMS_URL = (process.env.LMS_URL || 'https://aula.citecplus.com').replace(/\/+$/, '');
const APP_SLUG = (process.env.APP_SLUG || 'civil3d-mcp-studio').trim();
const CONNECTOR_DOWNLOAD_URL =
  process.env.CONNECTOR_DOWNLOAD_URL ||
  'https://github.com/citecsdrl-cpu/civil3d-mcp-studio/releases/latest/download/Civil3DMcp_Conector_Setup.exe';
const CONNECTOR_SHA256_URL =
  process.env.CONNECTOR_SHA256_URL || `${CONNECTOR_DOWNLOAD_URL}.sha256`;
const CONNECTOR_VERSION = process.env.CONNECTOR_VERSION || '1.0.0';

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Upload folder for point files (.txt/.csv/.xyz)
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 50 * 1024 * 1024 } });

// Strict multi-user request isolation via AsyncLocalStorage
app.use((req, _res, next) => {
  const rawCode =
    req.header('x-pair-code') ||
    (typeof req.query.pairCode === 'string' ? req.query.pairCode : null);
  const rawApiKey = req.header('x-gemini-api-key') || null;
  const rawModel = req.header('x-gemini-model') || null;
  runWithRequestContext({ pairCode: rawCode, geminiApiKey: rawApiKey, geminiModel: rawModel }, next);
});

const server = http.createServer(app);
const cloudHub = new CloudAgentHub();

const uiWss = new WebSocketServer({ noServer: true });
const agentWss = new WebSocketServer({ noServer: true });
const wsClientPairCodes = new WeakMap<WebSocket, string | null>();

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/ws') {
    uiWss.handleUpgrade(req, socket, head, (ws) => uiWss.emit('connection', ws, req));
  } else if (url.pathname === '/ws-agent') {
    agentWss.handleUpgrade(req, socket, head, (ws) => agentWss.emit('connection', ws, req));
  } else {
    socket.destroy();
  }
});

agentWss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws-agent', 'http://localhost');
  const pairCode = url.searchParams.get('pairCode') || undefined;
  cloudHub.handleAgentConnection(ws, pairCode);
});

function broadcast(event: string, data: unknown, explicitPairCode?: string | null) {
  const target =
    explicitPairCode !== undefined ? normalizePairCode(explicitPairCode) : getCurrentPairCode();
  const payload = JSON.stringify({ event, data });
  for (const client of uiWss.clients) {
    if (client.readyState !== 1) continue;
    const clientCode = wsClientPairCodes.get(client);
    if (!target || clientCode === target) {
      client.send(payload);
    }
  }
}

cloudHub.on('agent_connected', (info) => broadcast('cloud_agent_connected', info, info?.pairCode ?? null));
cloudHub.on('agent_disconnected', (info) => broadcast('cloud_agent_disconnected', info, info?.pairCode ?? null));
cloudHub.on('tool_start', (info) => broadcast('tool_start', info, info?.pairCode ?? null));
cloudHub.on('tool_end', (info) => broadcast('tool_end', info, info?.pairCode ?? null));

uiWss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws', 'http://localhost');
  const pairCode = normalizePairCode(url.searchParams.get('pairCode'));
  wsClientPairCodes.set(ws, pairCode);
  runWithPairCode(pairCode, () => {
    const session = cloudHub.getActiveSession(pairCode);
    ws.send(
      JSON.stringify({
        event: 'hello',
        data: {
          connected: Boolean(session),
          pairCode,
          toolCount: session?.toolCount || 0,
          localInstances: session?.localInstances || [],
        },
      })
    );
  });
});

// ============================================================================
// 1. HEALTH & STATUS
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'civil3d-mcp-studio',
    storeMode: getProjectStoreMode(),
    cloudMode: true,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/pair/generate', (_req, res) => {
  res.json({ ok: true, pairCode: cloudHub.generatePairCode() });
});

app.get('/api/status', (_req, res) => {
  const pairCode = getCurrentPairCode();
  const session = cloudHub.getActiveSession(pairCode);
  const activeInstance = session?.localInstances?.[0] || null;
  res.json({
    ok: true,
    pairCode,
    connected: Boolean(session),
    machineName: session?.machineName || null,
    toolCount: session?.toolCount || 0,
    serverVersion: session?.serverVersion || null,
    localInstances: session?.localInstances || [],
    activeDocument: activeInstance
      ? {
          title: activeInstance.dwgTitle || 'Dibujo activo',
          path: activeInstance.dwgPath || '',
          id: activeInstance.dwgPath || activeInstance.dwgTitle || activeInstance.id,
          productVersion: activeInstance.productVersion || '',
          language: activeInstance.language || '',
        }
      : null,
    storeMode: getProjectStoreMode(),
    hasServerGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    executionLog: session?.executionLog?.slice(0, 20) || [],
  });
});

app.get('/api/downloads/connector', (_req, res) => {
  res.json({
    ok: true,
    version: CONNECTOR_VERSION,
    downloadUrl: CONNECTOR_DOWNLOAD_URL,
    sha256Url: CONNECTOR_SHA256_URL,
  });
});

// ============================================================================
// 2. SSO CITEC PLUS (https://aula.citecplus.com)
// ============================================================================
app.get('/api/auth/config', (_req, res) => {
  res.json({
    ok: true,
    lmsConfigured: Boolean(LMS_URL),
    lmsUrl: LMS_URL,
    appSlug: APP_SLUG,
  });
});

app.post('/api/auth/sso', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const appSlug = String(req.body?.appSlug || APP_SLUG).trim();
  if (!token) {
    res.status(400).json({ ok: false, error: 'Token requerido.' });
    return;
  }
  try {
    const lmsRes = await fetch(`${LMS_URL}/api/access/exchange-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, appSlug }),
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await lmsRes.json().catch(() => ({}));
    if (!lmsRes.ok) {
      res.status(lmsRes.status).json({ ok: false, error: data.error || `HTTP ${lmsRes.status}` });
      return;
    }
    res.json({ ok: true, user: data.user });
  } catch (err: any) {
    res.status(502).json({ ok: false, error: err?.message || 'Error conectando con CITEC PLUS.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const lmsRes = await fetch(`${LMS_URL}/api/access/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: req.body?.email, password: req.body?.password }),
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await lmsRes.json().catch(() => ({}));
    if (!lmsRes.ok) {
      res.status(lmsRes.status).json({ ok: false, error: data.error || `HTTP ${lmsRes.status}` });
      return;
    }
    res.json({ ok: true, user: data.user });
  } catch (err: any) {
    res.status(502).json({ ok: false, error: err?.message || 'Error conectando con CITEC PLUS.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const lmsRes = await fetch(`${LMS_URL}/api/access/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: req.body?.name,
        email: req.body?.email,
        password: req.body?.password,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await lmsRes.json().catch(() => ({}));
    if (!lmsRes.ok) {
      res.status(lmsRes.status).json({ ok: false, error: data.error || `HTTP ${lmsRes.status}` });
      return;
    }
    res.json({ ok: true, ...data });
  } catch (err: any) {
    res.status(502).json({ ok: false, error: err?.message || 'Error conectando con CITEC PLUS.' });
  }
});

// ============================================================================
// 3. PROYECTOS (PostgreSQL c3d_studio_projects / JSON fallback)
// ============================================================================
app.get('/api/projects', async (_req, res) => {
  try {
    res.json({ ok: true, projects: await listProjects(), storeMode: getProjectStoreMode() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

app.get('/api/projects/:id', async (req, res) => {
  try {
    const proj = await getProjectById(req.params.id);
    if (!proj) {
      res.status(404).json({ ok: false, error: 'Proyecto no encontrado.' });
      return;
    }
    res.json({ ok: true, project: proj });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

app.post('/api/projects', async (req, res) => {
  try {
    const saved = await saveProject(req.body || {});
    res.json({ ok: true, project: saved });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

app.patch('/api/projects/:id', async (req, res) => {
  try {
    const updated = await renameProject(req.params.id, String(req.body?.name || ''));
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Proyecto no encontrado.' });
      return;
    }
    res.json({ ok: true, project: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

app.delete('/api/projects/:id', async (req, res) => {
  try {
    const deleted = await deleteProject(req.params.id);
    res.json({ ok: true, deleted });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

// ============================================================================
// 4. HERRAMIENTAS MCP & CATÁLOGO DEL DIBUJO (.DWG ES/EN)
// ============================================================================
app.get('/api/tools', (_req, res) => {
  const session = cloudHub.getActiveSession(getCurrentPairCode());
  res.json({
    ok: true,
    connected: Boolean(session),
    toolsets: CIVIL3D_TOOLSETS,
    tools: session?.tools || [],
  });
});

app.post('/api/tools/call', async (req, res) => {
  const toolName = String(req.body?.toolName || '').trim();
  const args = (req.body?.args && typeof req.body.args === 'object' ? req.body.args : {}) as Record<string, unknown>;
  if (!toolName) {
    res.status(400).json({ ok: false, error: 'toolName es requerido.' });
    return;
  }
  try {
    const result = await cloudHub.callTool(getCurrentPairCode(), toolName, args, 'ui');
    res.json({ ok: !result.isError, ...result });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

app.get('/api/catalog', async (_req, res) => {
  const pairCode = getCurrentPairCode();
  const session = cloudHub.getActiveSession(pairCode);
  if (!session) {
    res.json({ ok: false, connected: false, error: 'Conector Civil 3D no vinculado.' });
    return;
  }
  const hasTool = (name: string) => session.tools.some((t) => t.name === name);
  const safeCall = async (name: string, args: Record<string, unknown> = {}) => {
    if (!hasTool(name)) return null;
    try {
      const r = await cloudHub.callTool(pairCode, name, args, 'system', 20_000);
      return r.json ?? r.text;
    } catch {
      return null;
    }
  };
  const [drawingInfo, surfaces, alignments, profiles, corridors, pointFormats, catalog] = await Promise.all([
    safeCall('drawing_info'),
    safeCall('list_surfaces'),
    safeCall('list_alignments'),
    safeCall('list_profiles'),
    safeCall('list_corridors'),
    safeCall('list_point_file_formats'),
    safeCall('list_drawing_catalog'),
  ]);
  res.json({
    ok: true,
    connected: true,
    drawingInfo,
    surfaces,
    alignments,
    profiles,
    corridors,
    pointFormats,
    catalog,
  });
});

// ============================================================================
// 5. FLUJOS DE TRABAJO CIVIL 3D (4 TARJETAS PRINCIPALES)
// ============================================================================

// 5A. Superficie TIN desde archivo de puntos (sube contenido al puente o usa ruta local)
app.post('/api/workflows/surface-from-points', upload.single('pointFile'), async (req, res) => {
  try {
    const pairCode = getCurrentPairCode();
    const surfaceName = String(req.body?.surfaceName || 'TN_Superficie').trim();
    const formatName = String(req.body?.formatName || '').trim();
    const styleName = String(req.body?.styleName || '').trim();
    const description = String(req.body?.description || 'Creada desde Civil 3D MCP Studio').trim();
    const createPointGroup = req.body?.createPointGroup === 'true' || req.body?.createPointGroup === true;
    const localPath = String(req.body?.localPath || '').trim();

    let fileContent: string | undefined;
    let fileName: string | undefined;
    if (req.file) {
      fileContent = fs.readFileSync(req.file.path, 'utf8');
      fileName = req.file.originalname;
      fs.unlink(req.file.path, () => {});
    }

    const args: Record<string, unknown> = {
      surfaceName,
      description,
      createPointGroup,
      confirm: true,
      ...(formatName ? { formatName } : {}),
      ...(styleName ? { styleName } : {}),
      ...(localPath ? { filePath: localPath } : {}),
      ...(fileContent ? { fileContent, fileName } : {}),
    };

    const result = await cloudHub.callTool(pairCode, 'create_surface_from_points', args, 'ui', 180_000);
    res.json({ ok: !result.isError, ...result });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

// 5B. Crear alineamiento desde polilínea(s)
app.post('/api/workflows/alignment-from-polyline', async (req, res) => {
  try {
    const args: Record<string, unknown> = {
      alignmentName: String(req.body?.alignmentName || 'Eje_Principal').trim(),
      polylineHandle: req.body?.polylineHandle ? String(req.body.polylineHandle).trim() : undefined,
      startStation: Number(req.body?.startStation ?? 0),
      addCurvesBetweenTangents: req.body?.addCurvesBetweenTangents !== false,
      defaultRadius: Number(req.body?.defaultRadius ?? 50),
      eraseExistingEntities: Boolean(req.body?.eraseExistingEntities),
      styleName: req.body?.styleName ? String(req.body.styleName).trim() : undefined,
      labelSetName: req.body?.labelSetName ? String(req.body.labelSetName).trim() : undefined,
      layerName: req.body?.layerName ? String(req.body.layerName).trim() : undefined,
      confirm: true,
    };
    const result = await cloudHub.callTool(getCurrentPairCode(), 'create_alignment_from_polyline', args, 'ui');
    res.json({ ok: !result.isError, ...result });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

// 5C. Preview matemático del Perfil Balanceado (Corte/Relleno) — sin tocar aún el .dwg
app.post('/api/workflows/profile-balance/preview', async (req, res) => {
  try {
    let egPoints: Array<{ station: number; elevation: number }> = Array.isArray(req.body?.egPoints)
      ? req.body.egPoints
      : [];

    // If no manual points provided, try reading EG profile from Civil 3D
    if (egPoints.length < 2 && req.body?.alignmentName && req.body?.egProfileName) {
      const pairCode = getCurrentPairCode();
      const sampled = await cloudHub.callTool(
        pairCode,
        'sample_profile_stations',
        {
          alignmentName: String(req.body.alignmentName),
          profileName: String(req.body.egProfileName),
          interval: Number(req.body.sampleInterval || 20),
        },
        'system'
      );
      const data: any = sampled.json;
      if (Array.isArray(data?.points)) egPoints = data.points;
      else if (Array.isArray(data?.data?.points)) egPoints = data.data.points;
    }

    const balanced = computeBalancedProfile({
      egPoints,
      maxGradePct: Number(req.body?.maxGradePct ?? 8),
      minGradePct: Number(req.body?.minGradePct ?? 0.3),
      pviSpacing: req.body?.pviSpacing ? Number(req.body.pviSpacing) : undefined,
      pviCount: req.body?.pviCount ? Number(req.body.pviCount) : undefined,
      kCrest: Number(req.body?.kCrest ?? 12),
      kSag: Number(req.body?.kSag ?? 15),
      fillShrinkFactor: Number(req.body?.fillShrinkFactor ?? 1.1),
      corridorWidthM: Number(req.body?.corridorWidthM ?? 10),
    });

    res.json({ ok: true, ...balanced });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

// 5D. Aplicar perfil EG + rasante balanceada (FG) en Civil 3D
app.post('/api/workflows/profile-balance/apply', async (req, res) => {
  try {
    const args: Record<string, unknown> = {
      alignmentName: String(req.body?.alignmentName || '').trim(),
      surfaceName: req.body?.surfaceName ? String(req.body.surfaceName).trim() : undefined,
      egProfileName: req.body?.egProfileName ? String(req.body.egProfileName).trim() : undefined,
      fgProfileName: String(req.body?.fgProfileName || 'Rasante_Balanceada').trim(),
      pvis: Array.isArray(req.body?.pvis) ? req.body.pvis : [],
      createProfileView: Boolean(req.body?.createProfileView),
      styleName: req.body?.styleName ? String(req.body.styleName).trim() : undefined,
      labelSetName: req.body?.labelSetName ? String(req.body.labelSetName).trim() : undefined,
      confirm: true,
    };
    const result = await cloudHub.callTool(getCurrentPairCode(), 'create_balanced_profile', args, 'ui');
    res.json({ ok: !result.isError, ...result });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

// 5E. Crear Sección Típica (Assembly) y Corredor vinculado
app.post('/api/workflows/assembly-and-corridor', async (req, res) => {
  try {
    const pairCode = getCurrentPairCode();
    const assemblyPayload = req.body?.assembly || {};
    const corridorPayload = req.body?.corridor || {};

    let assemblyResult = null;
    if (req.body?.createAssembly !== false) {
      assemblyResult = await cloudHub.callTool(
        pairCode,
        'create_assembly',
        {
          assemblyName: String(assemblyPayload.name || 'Seccion_Tipica_CITEC').trim(),
          laneWidth: Number(assemblyPayload.laneWidth ?? 3.5),
          laneSlopePct: Number(assemblyPayload.laneSlopePct ?? -2.0),
          shoulderWidth: Number(assemblyPayload.shoulderWidth ?? 1.0),
          shoulderSlopePct: Number(assemblyPayload.shoulderSlopePct ?? -4.0),
          hasCurbAndSidewalk: Boolean(assemblyPayload.hasCurbAndSidewalk),
          sidewalkWidth: Number(assemblyPayload.sidewalkWidth ?? 1.5),
          cutSlopeRatio: Number(assemblyPayload.cutSlopeRatio ?? 1.0),
          fillSlopeRatio: Number(assemblyPayload.fillSlopeRatio ?? 1.5),
          pavementDepths: assemblyPayload.pavementDepths || {
            pave1: 0.05,
            pave2: 0.075,
            base: 0.2,
            subBase: 0.25,
          },
          symmetric: assemblyPayload.symmetric !== false,
          insertX: Number(assemblyPayload.insertX ?? 0),
          insertY: Number(assemblyPayload.insertY ?? 0),
          confirm: true,
        },
        'ui'
      );
      if (assemblyResult.isError) {
        res.json({ ok: false, stage: 'assembly', ...assemblyResult });
        return;
      }
    }

    let corridorResult = null;
    if (req.body?.createCorridor !== false && corridorPayload.alignmentName && corridorPayload.profileName) {
      corridorResult = await cloudHub.callTool(
        pairCode,
        'create_corridor',
        {
          corridorName: String(corridorPayload.name || 'Corredor_Principal').trim(),
          alignmentName: String(corridorPayload.alignmentName).trim(),
          profileName: String(corridorPayload.profileName).trim(),
          assemblyName: String(corridorPayload.assemblyName || assemblyPayload.name || 'Seccion_Tipica_CITEC').trim(),
          targetSurfaceName: corridorPayload.targetSurfaceName
            ? String(corridorPayload.targetSurfaceName).trim()
            : undefined,
          tangentFrequency: Number(corridorPayload.tangentFrequency ?? 20),
          curveFrequency: Number(corridorPayload.curveFrequency ?? 5),
          createTopSurface: corridorPayload.createTopSurface !== false,
          createDatumSurface: Boolean(corridorPayload.createDatumSurface),
          confirm: true,
        },
        'ui',
        180_000
      );
    }

    res.json({
      ok: !corridorResult?.isError,
      assemblyResult,
      corridorResult,
    });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message });
  }
});

// 5F. Exportación Excel (.xlsx) de Cantidades y Tablas del Chat
app.post('/api/workflows/takeoff/export.xlsx', async (req, res) => {
  try {
    const report = req.body?.report as TakeoffReportData;
    if (!report || typeof report !== 'object') {
      res.status(400).json({ ok: false, error: 'report es requerido.' });
      return;
    }
    const buf = await buildTakeoffExcelBuffer(report);
    const safeName = (report.dwgTitle || 'Civil3D_Cantidades').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_Cantidades.xlsx"`);
    res.send(buf);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

app.post('/api/export/table.xlsx', async (req, res) => {
  try {
    const title = String(req.body?.title || 'Tabla_Civil3D');
    const headers: string[] = Array.isArray(req.body?.headers) ? req.body.headers : [];
    const rows: string[][] = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const buf = await buildTableExcelBuffer(title, headers, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx"`);
    res.send(buf);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

// ============================================================================
// 6. CHAT GEMINI (BYOK ISOLADO POR USUARIO)
// ============================================================================
app.post('/api/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ ok: false, error: 'message es requerido.' });
    return;
  }
  try {
    const result = await runCivil3DGeminiChat(cloudHub, {
      message,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      activeDwgTitle: req.body?.activeDwgTitle ? String(req.body.activeDwgTitle) : undefined,
      selectedToolsets: Array.isArray(req.body?.selectedToolsets) ? req.body.selectedToolsets : undefined,
    });
    res.json({ ok: true, ...result });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || 'Error en Gemini API.' });
  }
});

// Serve frontend in production
const webDist = path.resolve(process.cwd(), 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

server.listen(PORT, () => {
  console.log(`[Civil 3D MCP Studio] Servidor listo en http://localhost:${PORT} (store=${getProjectStoreMode()})`);
});
