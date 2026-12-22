import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { getCurrentPairCode } from './requestContext.js';

export interface SavedChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  attachedView?: boolean;
}

export interface TakeoffReportData {
  dwgTitle: string;
  generatedAt: string;
  units: string;
  earthwork: Array<{
    station: string;
    cutAreaM2: number;
    fillAreaM2: number;
    cutVolM3: number;
    fillVolM3: number;
    shrinkFactor: number;
  }>;
  pavement: Array<{
    corridor: string;
    layer: string;
    thicknessM: number;
    areaM2: number;
    volumeM3: number;
  }>;
  linearElements: Array<{
    category: string;
    name: string;
    lengthM: number;
    count: number;
    notes: string;
  }>;
  traceability: Array<{
    handle: string;
    objectType: string;
    name: string;
    layer: string;
    details: string;
  }>;
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  dwgTitle: string;
  dwgId: string;
  messages: SavedChatMessage[];
  takeoffReport: TakeoffReportData | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  dwgTitle: string;
  dwgId: string;
  messageCount: number;
  hasTakeoff: boolean;
  traceCount: number;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');

let pool: Pool | null = null;
let poolUrl: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function getSessionKey(): string {
  return (getCurrentPairCode() || 'LOCAL').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

export function getProjectStoreMode(): 'postgres' | 'json' {
  return getDatabaseUrl() ? 'postgres' : 'json';
}

function getPgPool(): Pool {
  const url = getDatabaseUrl();
  if (!pool || poolUrl !== url) {
    const needsSsl =
      process.env.DATABASE_SSL === 'true' ||
      /[?&]sslmode=(require|verify-full|verify-ca)\b/i.test(url);
    pool = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
    pool.on('error', (err) => {
      console.error('[c3d-projectStore] Error inesperado en pool PostgreSQL:', err.message);
    });
    poolUrl = url;
    schemaReadyPromise = null;
  }
  return pool;
}

async function ensureSchema(): Promise<Pool> {
  const db = getPgPool();
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS c3d_studio_projects (
          id TEXT PRIMARY KEY,
          session_key TEXT NOT NULL,
          name TEXT NOT NULL,
          dwg_title TEXT NOT NULL DEFAULT '',
          dwg_id TEXT NOT NULL DEFAULT '',
          messages JSONB NOT NULL DEFAULT '[]'::jsonb,
          takeoff_report JSONB NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await db.query(`
        CREATE INDEX IF NOT EXISTS idx_c3d_studio_projects_session_updated
        ON c3d_studio_projects (session_key, updated_at DESC);
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
  return db;
}

function getJsonFilePath(): string {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  return path.join(DATA_DIR, `c3d_projects_${getSessionKey()}.json`);
}

function readJsonProjects(): SavedProjectRecord[] {
  const file = getJsonFilePath();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonProjects(list: SavedProjectRecord[]): void {
  fs.writeFileSync(getJsonFilePath(), JSON.stringify(list, null, 2), 'utf8');
}

function toSummary(p: SavedProjectRecord): SavedProjectSummary {
  return {
    id: p.id,
    name: p.name,
    dwgTitle: p.dwgTitle,
    dwgId: p.dwgId,
    messageCount: Array.isArray(p.messages) ? p.messages.length : 0,
    hasTakeoff: Boolean(p.takeoffReport),
    traceCount: Array.isArray(p.takeoffReport?.traceability) ? p.takeoffReport!.traceability.length : 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function listProjects(): Promise<SavedProjectSummary[]> {
  if (getProjectStoreMode() === 'postgres') {
    const db = await ensureSchema();
    const { rows } = await db.query(
      `SELECT id, name, dwg_title, dwg_id,
              jsonb_array_length(COALESCE(messages, '[]'::jsonb)) AS message_count,
              (takeoff_report IS NOT NULL) AS has_takeoff,
              COALESCE(jsonb_array_length(takeoff_report->'traceability'), 0) AS trace_count,
              created_at, updated_at
       FROM c3d_studio_projects
       WHERE session_key = $1
       ORDER BY updated_at DESC`,
      [getSessionKey()]
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      dwgTitle: r.dwg_title,
      dwgId: r.dwg_id,
      messageCount: Number(r.message_count || 0),
      hasTakeoff: Boolean(r.has_takeoff),
      traceCount: Number(r.trace_count || 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  return readJsonProjects()
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .map(toSummary);
}

export async function getProjectById(id: string): Promise<SavedProjectRecord | null> {
  if (getProjectStoreMode() === 'postgres') {
    const db = await ensureSchema();
    const { rows } = await db.query(
      `SELECT id, name, dwg_title, dwg_id, messages, takeoff_report, created_at, updated_at
       FROM c3d_studio_projects
       WHERE id = $1 AND session_key = $2`,
      [id, getSessionKey()]
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      name: r.name,
      dwgTitle: r.dwg_title,
      dwgId: r.dwg_id,
      messages: Array.isArray(r.messages) ? r.messages : [],
      takeoffReport: r.takeoff_report || null,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }
  return readJsonProjects().find((p) => p.id === id) || null;
}

export async function saveProject(input: {
  id?: string;
  name: string;
  dwgTitle?: string;
  dwgId?: string;
  messages?: SavedChatMessage[];
  takeoffReport?: TakeoffReportData | null;
}): Promise<SavedProjectRecord> {
  const now = new Date().toISOString();
  const id = input.id && input.id.trim() ? input.id.trim() : `c3d_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: SavedProjectRecord = {
    id,
    name: input.name.trim() || 'Proyecto Civil 3D',
    dwgTitle: input.dwgTitle || '',
    dwgId: input.dwgId || '',
    messages: Array.isArray(input.messages) ? input.messages : [],
    takeoffReport: input.takeoffReport ?? null,
    createdAt: now,
    updatedAt: now,
  };

  if (getProjectStoreMode() === 'postgres') {
    const db = await ensureSchema();
    const { rows } = await db.query(
      `INSERT INTO c3d_studio_projects (id, session_key, name, dwg_title, dwg_id, messages, takeoff_report, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         dwg_title = EXCLUDED.dwg_title,
         dwg_id = EXCLUDED.dwg_id,
         messages = EXCLUDED.messages,
         takeoff_report = EXCLUDED.takeoff_report,
         updated_at = NOW()
       WHERE c3d_studio_projects.session_key = EXCLUDED.session_key
       RETURNING id, name, dwg_title, dwg_id, messages, takeoff_report, created_at, updated_at`,
      [
        record.id,
        getSessionKey(),
        record.name,
        record.dwgTitle,
        record.dwgId,
        JSON.stringify(record.messages),
        record.takeoffReport ? JSON.stringify(record.takeoffReport) : null,
      ]
    );
    if (!rows[0]) throw new Error('No se pudo guardar el proyecto en esta sesión.');
    const r = rows[0];
    return {
      id: r.id,
      name: r.name,
      dwgTitle: r.dwg_title,
      dwgId: r.dwg_id,
      messages: Array.isArray(r.messages) ? r.messages : [],
      takeoffReport: r.takeoff_report || null,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  const all = readJsonProjects();
  const idx = all.findIndex((p) => p.id === record.id);
  if (idx >= 0) {
    record.createdAt = all[idx].createdAt;
    all[idx] = record;
  } else {
    all.push(record);
  }
  writeJsonProjects(all);
  return record;
}

export async function renameProject(id: string, name: string): Promise<SavedProjectSummary | null> {
  const cleaned = name.trim();
  if (!cleaned) return null;
  if (getProjectStoreMode() === 'postgres') {
    const db = await ensureSchema();
    const { rows } = await db.query(
      `UPDATE c3d_studio_projects
       SET name = $3, updated_at = NOW()
       WHERE id = $1 AND session_key = $2
       RETURNING id, name, dwg_title, dwg_id,
                 jsonb_array_length(COALESCE(messages, '[]'::jsonb)) AS message_count,
                 (takeoff_report IS NOT NULL) AS has_takeoff,
                 COALESCE(jsonb_array_length(takeoff_report->'traceability'), 0) AS trace_count,
                 created_at, updated_at`,
      [id, getSessionKey(), cleaned]
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      name: r.name,
      dwgTitle: r.dwg_title,
      dwgId: r.dwg_id,
      messageCount: Number(r.message_count || 0),
      hasTakeoff: Boolean(r.has_takeoff),
      traceCount: Number(r.trace_count || 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }
  const all = readJsonProjects();
  const item = all.find((p) => p.id === id);
  if (!item) return null;
  item.name = cleaned;
  item.updatedAt = new Date().toISOString();
  writeJsonProjects(all);
  return toSummary(item);
}

export async function deleteProject(id: string): Promise<boolean> {
  if (getProjectStoreMode() === 'postgres') {
    const db = await ensureSchema();
    const res = await db.query(
      `DELETE FROM c3d_studio_projects WHERE id = $1 AND session_key = $2`,
      [id, getSessionKey()]
    );
    return (res.rowCount || 0) > 0;
  }
  const all = readJsonProjects();
  const next = all.filter((p) => p.id !== id);
  if (next.length === all.length) return false;
  writeJsonProjects(next);
  return true;
}
