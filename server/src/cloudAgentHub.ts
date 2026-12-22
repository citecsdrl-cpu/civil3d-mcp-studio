import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { classifyToolToToolset } from './toolsets.js';

export interface EnrichedMcpTool {
  name: string;
  description: string;
  toolset: string;
  readOnly: boolean;
  destructive: boolean;
  inputSchema: Record<string, unknown>;
}

export interface Civil3DInstanceInfo {
  id: string;
  pipeName: string;
  productVersion?: string;
  dwgTitle?: string;
  dwgPath?: string;
  language?: string;
  pid?: number;
}

export interface ToolExecutionResult {
  isError: boolean;
  text: string;
  json?: unknown;
  raw?: unknown;
  durationMs: number;
}

interface PendingRpc {
  resolve: (res: any) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface PairedAgentSession {
  pairCode: string;
  ws: WebSocket;
  connectedAt: string;
  lastHeartbeatAt: string;
  machineName?: string;
  localInstances: Civil3DInstanceInfo[];
  toolCount: number;
  tools: EnrichedMcpTool[];
  instructions: string;
  serverVersion: { name?: string; version?: string } | null;
  lastCapturedImage: {
    mimeType: string;
    data: string;
    capturedAt: string;
  } | null;
  executionLog: Array<{
    id: string;
    timestamp: string;
    source: 'ui' | 'gemini' | 'system';
    toolName: string;
    args: Record<string, unknown>;
    durationMs: number;
    isError: boolean;
    summary: string;
  }>;
}

/**
 * Multi-user WebSocket Hub for Easypanel Cloud Mode:
 * Bridges cloud HTTP/Gemini requests strictly to the caller's local `Civil3DCloudBridge.exe`
 * over a persistent outbound `wss://.../ws-agent` connection isolated by `pairCode`.
 */
export class CloudAgentHub extends EventEmitter {
  private agentsByCode = new Map<string, PairedAgentSession>();
  private pendingRpcs = new Map<string, PendingRpc>();

  public generatePairCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'C3D-';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  public getConnectedAgents(filterPairCode?: string | null) {
    const normalized = filterPairCode ? filterPairCode.trim().toUpperCase() : null;
    const list = normalized
      ? this.agentsByCode.has(normalized)
        ? [this.agentsByCode.get(normalized)!]
        : []
      : Array.from(this.agentsByCode.values());

    return list.map((a) => ({
      pairCode: a.pairCode,
      machineName: a.machineName,
      connectedAt: a.connectedAt,
      lastHeartbeatAt: a.lastHeartbeatAt,
      localInstances: a.localInstances,
      toolCount: a.toolCount,
      serverVersion: a.serverVersion,
    }));
  }

  public getActiveSession(pairCode?: string | null): PairedAgentSession | null {
    const normalized = pairCode ? pairCode.trim().toUpperCase() : '';
    if (!normalized) return null;
    return this.agentsByCode.get(normalized) ?? null;
  }

  public handleAgentConnection(ws: WebSocket, initialPairCode?: string) {
    let boundCode = (initialPairCode || '').trim().toUpperCase();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'register') {
          boundCode = String(msg.pairCode || boundCode || this.generatePairCode())
            .trim()
            .toUpperCase();

          const rawTools: any[] = Array.isArray(msg.tools) ? msg.tools : [];
          const enrichedTools: EnrichedMcpTool[] = rawTools.map((t) => ({
            name: String(t.name),
            description: String(t.description || ''),
            toolset: classifyToolToToolset(String(t.name), String(t.description || '')),
            readOnly: Boolean(t.annotations?.readOnlyHint ?? t.readOnly),
            destructive: Boolean(t.annotations?.destructiveHint ?? t.destructive),
            inputSchema: (t.inputSchema as Record<string, unknown>) || { type: 'object', properties: {} },
          }));

          const session: PairedAgentSession = {
            pairCode: boundCode,
            ws,
            connectedAt: new Date().toISOString(),
            lastHeartbeatAt: new Date().toISOString(),
            machineName: msg.machineName ? String(msg.machineName) : undefined,
            localInstances: Array.isArray(msg.localInstances) ? msg.localInstances : [],
            toolCount: enrichedTools.length,
            tools: enrichedTools,
            instructions: String(msg.instructions || ''),
            serverVersion: msg.serverVersion || null,
            lastCapturedImage: null,
            executionLog: [],
          };

          const prev = this.agentsByCode.get(boundCode);
          if (prev && prev.ws !== ws) {
            try {
              prev.ws.close(1000, 'Replaced by newer agent session');
            } catch {
              // ignore
            }
          }

          this.agentsByCode.set(boundCode, session);
          ws.send(JSON.stringify({ type: 'registered', pairCode: boundCode, toolCount: enrichedTools.length }));
          this.emit('agent_connected', {
            pairCode: boundCode,
            machineName: session.machineName,
            toolCount: session.toolCount,
            localInstances: session.localInstances,
          });
          return;
        }

        if (msg.type === 'heartbeat' && boundCode) {
          const s = this.agentsByCode.get(boundCode);
          if (s && s.ws === ws) {
            s.lastHeartbeatAt = new Date().toISOString();
            if (Array.isArray(msg.localInstances)) s.localInstances = msg.localInstances;
            if (Array.isArray(msg.tools) && msg.tools.length !== s.tools.length) {
              s.tools = msg.tools.map((t: any) => ({
                name: String(t.name),
                description: String(t.description || ''),
                toolset: classifyToolToToolset(String(t.name), String(t.description || '')),
                readOnly: Boolean(t.annotations?.readOnlyHint ?? t.readOnly),
                destructive: Boolean(t.annotations?.destructiveHint ?? t.destructive),
                inputSchema: (t.inputSchema as Record<string, unknown>) || { type: 'object', properties: {} },
              }));
              s.toolCount = s.tools.length;
              this.emit('agent_connected', {
                pairCode: boundCode,
                machineName: s.machineName,
                toolCount: s.toolCount,
                localInstances: s.localInstances,
              });
            }
          }
          return;
        }

        if (msg.type === 'rpc_result' && msg.id) {
          const pending = this.pendingRpcs.get(String(msg.id));
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingRpcs.delete(String(msg.id));
            if (msg.error) {
              pending.reject(new Error(String(msg.error)));
            } else {
              pending.resolve(msg.result);
            }
          }
          return;
        }
      } catch (err: any) {
        console.error('[c3d-cloudHub] Mensaje inválido del agente:', err?.message);
      }
    });

    ws.on('close', () => {
      if (boundCode) {
        const current = this.agentsByCode.get(boundCode);
        if (current && current.ws === ws) {
          this.agentsByCode.delete(boundCode);
          this.emit('agent_disconnected', { pairCode: boundCode });
        }
      }
    });
  }

  public async callTool(
    pairCode: string | null,
    toolName: string,
    args: Record<string, unknown> = {},
    source: 'ui' | 'gemini' | 'system' = 'ui',
    timeoutMs = 120_000
  ): Promise<ToolExecutionResult> {
    const session = this.getActiveSession(pairCode);
    if (!session) {
      throw new Error('No hay ningún Conector Civil 3D vinculado a tu código de sesión.');
    }

    const id = `rpc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const started = Date.now();
    this.emit('tool_start', { pairCode: session.pairCode, toolName, source });

    try {
      const result: any = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pendingRpcs.delete(id);
          reject(new Error(`Timeout (${Math.round(timeoutMs / 1000)}s) ejecutando ${toolName}`));
        }, timeoutMs);
        this.pendingRpcs.set(id, { resolve, reject, timer });
        session.ws.send(JSON.stringify({ type: 'rpc_call', id, method: 'call_tool', params: { toolName, args } }));
      });

      const durationMs = Date.now() - started;
      const isError = Boolean(result?.isError);
      const text =
        typeof result?.text === 'string'
          ? result.text
          : result?.content && Array.isArray(result.content)
          ? result.content.map((c: any) => (c.type === 'text' ? c.text : JSON.stringify(c))).join('\n')
          : JSON.stringify(result, null, 2);

      let json: unknown = undefined;
      try {
        json = JSON.parse(text);
      } catch {
        // plain text response
      }

      const logEntry = {
        id,
        timestamp: new Date().toISOString(),
        source,
        toolName,
        args,
        durationMs,
        isError,
        summary: text.slice(0, 180),
      };
      session.executionLog.unshift(logEntry);
      if (session.executionLog.length > 80) session.executionLog.pop();

      this.emit('tool_end', { pairCode: session.pairCode, toolName, source, isError, durationMs });
      return { isError, text, json, raw: result, durationMs };
    } catch (err: any) {
      const durationMs = Date.now() - started;
      this.emit('tool_end', { pairCode: session.pairCode, toolName, source, isError: true, durationMs });
      throw err;
    }
  }
}
