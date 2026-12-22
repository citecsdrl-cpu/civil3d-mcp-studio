import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import WebSocket from 'ws';

const CONFIG_DIR = path.join(os.homedir(), 'AppData', 'Local', 'Civil3DMcpConector');
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
const ENDPOINTS_DIR = path.join(os.homedir(), 'AppData', 'Local', 'AutodeskMcp', 'endpoints');
const DEFAULT_CLOUD_URL = 'wss://aplicaciones-civil3d-mcp-studio.pzqci5.easypanel.host/ws-agent';

function promptWindowsPairingDialog(defaultUrl, defaultCode) {
  if (process.platform !== 'win32') return null;
  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Civil 3D MCP Studio - Vincular Conector (CITEC PLUS)'
$form.Size = New-Object System.Drawing.Size(440, 235)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.TopMost = $true

$lbl1 = New-Object System.Windows.Forms.Label
$lbl1.Location = New-Object System.Drawing.Point(16, 18)
$lbl1.Size = New-Object System.Drawing.Size(390, 20)
$lbl1.Text = 'URL del Servidor Web (WSS /ws-agent):'
$form.Controls.Add($lbl1)

$txtUrl = New-Object System.Windows.Forms.TextBox
$txtUrl.Location = New-Object System.Drawing.Point(16, 40)
$txtUrl.Size = New-Object System.Drawing.Size(390, 24)
$txtUrl.Text = '${defaultUrl.replace(/'/g, "''")}'
$form.Controls.Add($txtUrl)

$lbl2 = New-Object System.Windows.Forms.Label
$lbl2.Location = New-Object System.Drawing.Point(16, 78)
$lbl2.Size = New-Object System.Drawing.Size(390, 20)
$lbl2.Text = 'Código de Vinculación mostrado en la web (ej. C3D-4829):'
$form.Controls.Add($lbl2)

$txtCode = New-Object System.Windows.Forms.TextBox
$txtCode.Location = New-Object System.Drawing.Point(16, 100)
$txtCode.Size = New-Object System.Drawing.Size(200, 24)
$txtCode.Text = '${defaultCode.replace(/'/g, "''")}'
$form.Controls.Add($txtCode)

$btnOk = New-Object System.Windows.Forms.Button
$btnOk.Location = New-Object System.Drawing.Point(306, 145)
$btnOk.Size = New-Object System.Drawing.Size(100, 30)
$btnOk.Text = 'Conectar'
$btnOk.DialogResult = [System.Windows.Forms.DialogResult]::OK
$form.AcceptButton = $btnOk
$form.Controls.Add($btnOk)

if ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output ($txtUrl.Text.Trim() + '|' + $txtCode.Text.Trim())
}
`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], {
      encoding: 'utf8',
      timeout: 120_000,
    }).trim();
    if (!out || !out.includes('|')) return null;
    const [u, c] = out.split('|');
    return { serverUrl: u.trim(), pairCode: c.trim().toUpperCase() };
  } catch {
    return null;
  }
}

function loadConfig() {
  const args = process.argv.slice(2);
  let serverUrl = process.env.CLOUD_URL || '';
  let pairCode = process.env.PAIR_CODE || '';
  const forcePrompt = args.includes('--setup');

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--url' && args[i + 1]) serverUrl = args[++i];
    if (args[i] === '--code' && args[i + 1]) pairCode = args[++i];
  }

  let saved = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try { saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch {}
  }

  let finalUrl = (serverUrl || saved.serverUrl || '').trim();
  let finalCode = (pairCode || saved.pairCode || '').trim().toUpperCase();

  if (forcePrompt || !finalUrl || !finalCode) {
    const prompted = promptWindowsPairingDialog(finalUrl || DEFAULT_CLOUD_URL, finalCode || 'C3D-DEMO');
    if (prompted) {
      finalUrl = prompted.serverUrl || finalUrl;
      finalCode = prompted.pairCode || finalCode;
    }
  }

  finalUrl = finalUrl || DEFAULT_CLOUD_URL;
  finalCode = finalCode || 'C3D-DEMO';

  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({ serverUrl: finalUrl, pairCode: finalCode }, null, 2));
  return { serverUrl: finalUrl, pairCode: finalCode };
}

function discoverBridgeEndpoints() {
  if (!fs.existsSync(ENDPOINTS_DIR)) return [];
  const results = [];
  for (const file of fs.readdirSync(ENDPOINTS_DIR)) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(ENDPOINTS_DIR, file), 'utf8'));
      if (data?.pipeName) {
        results.push({
          id: data.pipeName,
          pipeName: data.pipeName,
          productVersion: data.productVersion || data.product || 'Civil 3D',
          pid: data.processId || data.pid,
          dwgTitle: data.drawingName || '',
          dwgPath: data.drawingPath || '',
        });
      }
    } catch {
      // ignore stale/corrupt endpoint descriptors
    }
  }
  return results;
}

function sendPipeRpc(pipeName, method, params = {}, timeoutMs = 60_000) {
  const fullPipe = pipeName.startsWith('\\\\.\\pipe\\') ? pipeName : `\\\\.\\pipe\\${pipeName}`;
  const reqId = `c3d_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload = JSON.stringify({ jsonrpc: '2.0', id: reqId, method, params }) + '\n';

  return new Promise((resolve, reject) => {
    const socket = net.createConnection(fullPipe);
    let buffer = '';
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Timeout (${timeoutMs}ms) esperando respuesta de Civil3D.Bridge (${method})`));
    }, timeoutMs);

    socket.on('connect', () => socket.write(payload));
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const nl = buffer.indexOf('\n');
      if (nl >= 0) {
        const line = buffer.slice(0, nl).trim();
        clearTimeout(timer);
        socket.end();
        try {
          const msg = JSON.parse(line);
          if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resolve(msg.result);
        } catch (err) {
          reject(err);
        }
      }
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function fetchBridgeCatalog(endpoint) {
  if (!endpoint) return { tools: [], serverVersion: null };
  try {
    const hs = await sendPipeRpc(endpoint.pipeName, 'bridge/handshake', {
      clientName: 'Civil3DMcpCloudBridge',
      protocolVersion: '1.0.0',
    }, 10_000);
    const listRes = await sendPipeRpc(endpoint.pipeName, 'tools/list', {}, 15_000);
    const tools = Array.isArray(listRes?.tools) ? listRes.tools : Array.isArray(listRes) ? listRes : [];
    return { tools, serverVersion: { name: 'Civil3D.Bridge', version: hs?.bridgeVersion || '1.0.0' } };
  } catch {
    return { tools: [], serverVersion: null };
  }
}

async function connectLoop() {
  const cfg = loadConfig();
  const wsUrl = `${cfg.serverUrl.replace(/\/+$/, '')}${cfg.serverUrl.includes('?') ? '&' : '?'}pairCode=${encodeURIComponent(cfg.pairCode)}`;
  console.log(`[Civil3DCloudBridge] Conectando a ${wsUrl} ...`);

  let ws;
  let hbTimer = null;

  const start = async () => {
    const endpoints = discoverBridgeEndpoints();
    const { tools, serverVersion } = await fetchBridgeCatalog(endpoints[0]);

    ws = new WebSocket(wsUrl);

    ws.on('open', () => {
      console.log(`[Civil3DCloudBridge] Conectado (pairCode=${cfg.pairCode}, instances=${endpoints.length}, tools=${tools.length})`);
      ws.send(JSON.stringify({
        type: 'register',
        pairCode: cfg.pairCode,
        machineName: os.hostname(),
        localInstances: endpoints,
        tools,
        serverVersion,
      }));

      hbTimer = setInterval(async () => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const eps = discoverBridgeEndpoints();
        const cat = await fetchBridgeCatalog(eps[0]);
        ws.send(JSON.stringify({
          type: 'heartbeat',
          localInstances: eps,
          tools: cat.tools,
        }));
      }, 10_000);
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'rpc_call' && msg.id && msg.method === 'call_tool') {
          const eps = discoverBridgeEndpoints();
          if (eps.length === 0) {
            ws.send(JSON.stringify({ type: 'rpc_result', id: msg.id, error: 'Civil 3D no está abierto o Civil3D.Bridge no ha cargado aún.' }));
            return;
          }
          try {
            const res = await sendPipeRpc(eps[0].pipeName, 'tools/execute', {
              toolName: msg.params?.toolName,
              arguments: msg.params?.args || {},
            }, 180_000);
            ws.send(JSON.stringify({
              type: 'rpc_result',
              id: msg.id,
              result: {
                isError: res?.success === false,
                text: typeof res === 'string' ? res : JSON.stringify(res, null, 2),
                content: [{ type: 'text', text: typeof res === 'string' ? res : JSON.stringify(res, null, 2) }],
              },
            }));
          } catch (err) {
            ws.send(JSON.stringify({ type: 'rpc_result', id: msg.id, error: err?.message || String(err) }));
          }
        }
      } catch (err) {
        console.error('[Civil3DCloudBridge] Error procesando mensaje:', err?.message);
      }
    });

    ws.on('close', () => {
      if (hbTimer) clearInterval(hbTimer);
      console.log('[Civil3DCloudBridge] Desconectado. Reintentando en 5s...');
      setTimeout(start, 5000);
    });

    ws.on('error', (err) => {
      console.error('[Civil3DCloudBridge] Error WS:', err?.message);
    });
  };

  await start();
}

connectLoop();
