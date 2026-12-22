import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  HardHat,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  MessageSquare,
  Mountain,
  PanelLeftOpen,
  Route,
  Send,
  X,
} from 'lucide-react';
import { AlignmentsProfilesPanel } from './components/AlignmentsProfilesPanel';
import { AuthGateScreen } from './components/AuthGateScreen';
import { CorridorsPanel } from './components/CorridorsPanel';
import { DwgSwitchModal } from './components/DwgSwitchModal';
import { ProjectsSidebar } from './components/ProjectsSidebar';
import { SurfacesPanel } from './components/SurfacesPanel';
import {
  buildApiHeaders,
  getStoredAuthUser,
  getStoredGeminiKey,
  getStoredGeminiModel,
  getStoredPairCode,
  setStoredAuthUser,
  setStoredGeminiKey,
  setStoredGeminiModel,
  setStoredPairCode,
} from './storage';
import type { ChatMessage, DrawingCatalog, LmsUser, ProjectSummaryItem, StatusResponse, TakeoffReportData } from './types';

type TabId = 'chat' | 'surfaces' | 'alignments' | 'corridors';

const STARTERS = [
  'Diagnostica la salud del dibujo .dwg activo y lista unidades, superficies y alineamientos.',
  '¿Qué formatos de archivo de puntos y estilos existen en este dibujo?',
  'Ayúdame a crear una superficie TIN desde un archivo de puntos PENZD.',
  'Revisa los corredores y genera una tabla resumen de cantidades.',
];

export const App: React.FC = () => {
  const [user, setUser] = useState<LmsUser | null>(() => getStoredAuthUser());
  const [authChecking, setAuthChecking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [ssoBypassLocal, setSsoBypassLocal] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('chat');
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [catalog, setCatalog] = useState<DrawingCatalog | null>(null);

  const [pairCode, setPairCode] = useState(() => getStoredPairCode());
  const [showPairModal, setShowPairModal] = useState(false);
  const [pairInput, setPairInput] = useState(() => getStoredPairCode());

  const [geminiKey, setGeminiKey] = useState(() => getStoredGeminiKey());
  const [geminiModel, setGeminiModel] = useState(() => getStoredGeminiModel());
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyInput, setKeyInput] = useState(() => getStoredGeminiKey());
  const [modelInput, setModelInput] = useState(() => getStoredGeminiModel());

  const [projects, setProjects] = useState<ProjectSummaryItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [takeoffReport, setTakeoffReport] = useState<TakeoffReportData | null>(null);

  // Safe DWG switch detection
  const lastDwgRef = useRef<{ id: string; title: string } | null>(null);
  const [switchModal, setSwitchModal] = useState<{ open: boolean; prevTitle: string; newTitle: string; newId: string }>({
    open: false,
    prevTitle: '',
    newTitle: '',
    newId: '',
  });

  // Handle CITEC PLUS SSO handoff (?token=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (token) {
      setAuthChecking(true);
      fetch('/api/auth/sso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.ok && data.user) {
            setUser(data.user);
            setStoredAuthUser(data.user);
            params.delete('token');
            const qs = params.toString();
            window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
          } else {
            setAuthError(data.error || 'Token SSO inválido o expirado.');
          }
        })
        .catch((err) => setAuthError(err?.message || 'Error verificando SSO.'))
        .finally(() => setAuthChecking(false));
    }
  }, []);

  // Ensure a pairCode exists (C3D-XXXX)
  useEffect(() => {
    if (!pairCode) {
      fetch('/api/pair/generate')
        .then((r) => r.json())
        .then((d) => {
          if (d.pairCode) {
            setPairCode(d.pairCode);
            setPairInput(d.pairCode);
            setStoredPairCode(d.pairCode);
          }
        })
        .catch(() => {});
    }
  }, [pairCode]);

  const fetchStatus = useCallback(async () => {
    try {
      const resp: StatusResponse = await fetch('/api/status', { headers: buildApiHeaders() }).then((r) => r.json());
      setStatus(resp);
      const doc = resp.activeDocument;
      if (doc && doc.id) {
        if (lastDwgRef.current && lastDwgRef.current.id !== doc.id) {
          if (messages.length > 0 || takeoffReport) {
            setSwitchModal({ open: true, prevTitle: lastDwgRef.current.title, newTitle: doc.title, newId: doc.id });
          } else {
            lastDwgRef.current = { id: doc.id, title: doc.title };
          }
        } else if (!lastDwgRef.current) {
          lastDwgRef.current = { id: doc.id, title: doc.title };
        }
      }
    } catch {
      // ignore polling errors
    }
  }, [messages.length, takeoffReport]);

  const fetchProjects = useCallback(async () => {
    try {
      const resp = await fetch('/api/projects', { headers: buildApiHeaders() }).then((r) => r.json());
      if (resp.ok && Array.isArray(resp.projects)) setProjects(resp.projects);
    } catch {
      // ignore
    }
  }, []);

  const fetchCatalog = useCallback(async () => {
    if (!status?.connected) return;
    try {
      const resp = await fetch('/api/catalog', { headers: buildApiHeaders() }).then((r) => r.json());
      if (resp.ok) {
        setCatalog({
          surfaces: Array.isArray(resp.surfaces?.items) ? resp.surfaces.items.map((x: any) => x.name || x) : [],
          alignments: Array.isArray(resp.alignments?.items) ? resp.alignments.items.map((x: any) => x.name || x) : [],
          profiles: Array.isArray(resp.profiles?.items) ? resp.profiles.items : [],
          corridors: Array.isArray(resp.corridors?.items) ? resp.corridors.items.map((x: any) => x.name || x) : [],
          pointFormats: Array.isArray(resp.pointFormats?.items) ? resp.pointFormats.items : [],
          surfaceStyles: Array.isArray(resp.catalog?.surfaceStyles) ? resp.catalog.surfaceStyles : [],
          alignmentStyles: Array.isArray(resp.catalog?.alignmentStyles) ? resp.catalog.alignmentStyles : [],
          profileStyles: Array.isArray(resp.catalog?.profileStyles) ? resp.catalog.profileStyles : [],
          labelSets: Array.isArray(resp.catalog?.labelSets) ? resp.catalog.labelSets : [],
          layers: Array.isArray(resp.catalog?.layers) ? resp.catalog.layers : [],
          units: resp.drawingInfo?.units || 'm',
        });
      }
    } catch {
      // ignore
    }
  }, [status?.connected]);

  useEffect(() => {
    void fetchStatus();
    void fetchProjects();
    const timer = setInterval(fetchStatus, 8000);
    return () => clearInterval(timer);
  }, [fetchStatus, fetchProjects, pairCode]);

  useEffect(() => {
    if (status?.connected) void fetchCatalog();
  }, [status?.connected, fetchCatalog]);

  const handleSaveProject = async () => {
    setSavingProject(true);
    try {
      const resp = await fetch('/api/projects', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: activeProjectId || undefined,
          name: status?.activeDocument?.title || 'Proyecto Civil 3D',
          dwgTitle: status?.activeDocument?.title || '',
          dwgId: status?.activeDocument?.id || '',
          messages,
          takeoffReport,
        }),
      }).then((r) => r.json());
      if (resp.ok && resp.project) {
        setActiveProjectId(resp.project.id);
        await fetchProjects();
      }
    } finally {
      setSavingProject(false);
    }
  };

  const handleOpenProject = async (id: string) => {
    const resp = await fetch(`/api/projects/${id}`, { headers: buildApiHeaders() }).then((r) => r.json());
    if (resp.ok && resp.project) {
      setActiveProjectId(resp.project.id);
      setMessages(resp.project.messages || []);
      setTakeoffReport(resp.project.takeoffReport || null);
    }
  };

  const handleRenameProject = async (id: string, name: string) => {
    await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name }),
    });
    await fetchProjects();
  };

  const handleDeleteProject = async (id: string) => {
    await fetch(`/api/projects/${id}`, { method: 'DELETE', headers: buildApiHeaders() });
    if (activeProjectId === id) setActiveProjectId(null);
    await fetchProjects();
  };

  const downloadChatMarkdown = () => {
    const md = messages.map((m) => `### ${m.role === 'user' ? 'Usuario' : 'Asistente'}\n${m.text}\n`).join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chat_civil3d_${Date.now()}.md`;
    a.click();
  };

  const handleSendChat = async (textOverride?: string) => {
    const msg = (textOverride ?? chatInput).trim();
    if (!msg || chatBusy) return;
    if (!textOverride) setChatInput('');
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: msg, timestamp: new Date().toISOString() };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatBusy(true);
    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          message: msg,
          history: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text })),
          activeDwgTitle: status?.activeDocument?.title,
        }),
      }).then((r) => r.json());
      const replyText = resp.ok ? resp.reply : `⚠️ ${resp.error || 'Error consultando Gemini.'}`;
      setMessages([...nextHistory, { id: `a_${Date.now()}`, role: 'assistant', text: replyText, timestamp: new Date().toISOString() }]);
    } catch (err: any) {
      setMessages([...nextHistory, { id: `e_${Date.now()}`, role: 'assistant', text: `⚠️ ${err?.message}`, timestamp: new Date().toISOString() }]);
    } finally {
      setChatBusy(false);
    }
  };

  if (authChecking) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#070c12', color: '#e8f1f8', gap: 10 }}>
        <Loader2 size={18} className="spin" /> Validando acceso SSO con CITEC PLUS…
      </div>
    );
  }

  if (!user && !ssoBypassLocal && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return (
      <AuthGateScreen
        initialError={authError}
        onAuthenticated={(u) => {
          setUser(u);
          setStoredAuthUser(u);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      {/* BARRA SUPERIOR MÍNIMA */}
      <header className="topbar">
        <div className="brand">
          {!sidebarOpen && (
            <button className="btn btn-ghost btn-sm" onClick={() => setSidebarOpen(true)} title="Mostrar proyectos">
              <PanelLeftOpen size={16} />
            </button>
          )}
          <div className="brand-icon"><Route size={17} /></div>
          <div>
            <div className="brand-title">Civil 3D MCP Studio</div>
            <div className="brand-sub">CITEC PLUS · {status?.activeDocument?.title || 'Sin .dwg activo'}</div>
          </div>
        </div>

        <div className="topbar-controls">
          <span className={`pill ${status?.connected ? 'ok' : 'warn'}`}>
            <span className="dot" />
            {status?.connected ? `Civil 3D conectado (${status.toolCount} tools)` : 'Desconectado'}
          </span>

          <button className="btn btn-sm" onClick={() => setShowPairModal(true)}>
            <Link2 size={13} /> {pairCode || 'Vincular'}
          </button>

          <button className="btn btn-sm" onClick={() => setShowKeyModal(true)}>
            <KeyRound size={13} color={geminiKey ? '#34d399' : '#fbbf24'} />
            {geminiKey ? 'Gemini BYOK' : 'Configurar Gemini'}
          </button>

          {user ? (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => { setUser(null); setStoredAuthUser(null); }}
              title={`Cerrar sesión (${user.email})`}
            >
              <LogOut size={13} />
            </button>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setSsoBypassLocal(false)} title="Modo local">
              {window.location.hostname === 'localhost' ? 'Local' : 'SSO'}
            </button>
          )}
        </div>
      </header>

      <div className="workspace">
        {sidebarOpen && (
          <ProjectsSidebar
            projects={projects}
            activeProjectId={activeProjectId}
            activeDwgTitle={status?.activeDocument?.title}
            saving={savingProject}
            onNewProject={() => { setActiveProjectId(null); setMessages([]); setTakeoffReport(null); }}
            onSaveCurrent={() => void handleSaveProject()}
            onOpenProject={(id) => void handleOpenProject(id)}
            onRenameProject={(id, name) => void handleRenameProject(id, name)}
            onDeleteProject={(id) => void handleDeleteProject(id)}
            onClose={() => setSidebarOpen(false)}
          />
        )}

        <main className="main-pane">
          {/* 4 TARJETAS GRANDES */}
          <div className="cards-bar">
            <button className={`studio-card ${activeTab === 'chat' ? 'active' : ''}`} onClick={() => setActiveTab('chat')}>
              <span className="studio-card-icon accent-chat"><MessageSquare size={21} /></span>
              <span>
                <span className="studio-card-title">Chat Civil 3D</span>
                <span className="studio-card-sub">Consulta, audita y edita tu .dwg con IA</span>
              </span>
            </button>
            <button className={`studio-card ${activeTab === 'surfaces' ? 'active' : ''}`} onClick={() => setActiveTab('surfaces')}>
              <span className="studio-card-icon accent-surfaces"><Mountain size={21} /></span>
              <span>
                <span className="studio-card-title">Topografía y Superficies</span>
                <span className="studio-card-sub">TIN desde puntos y volúmenes corte/relleno</span>
              </span>
            </button>
            <button className={`studio-card ${activeTab === 'alignments' ? 'active' : ''}`} onClick={() => setActiveTab('alignments')}>
              <span className="studio-card-icon accent-alignments"><Route size={21} /></span>
              <span>
                <span className="studio-card-title">Alineamientos y Perfiles</span>
                <span className="studio-card-sub">Desde polilínea y rasante balanceada</span>
              </span>
            </button>
            <button className={`studio-card ${activeTab === 'corridors' ? 'active' : ''}`} onClick={() => setActiveTab('corridors')}>
              <span className="studio-card-icon accent-corridors"><HardHat size={21} /></span>
              <span>
                <span className="studio-card-title">Corredores y Cantidades</span>
                <span className="studio-card-sub">Sección típica, corredor y Excel .xlsx</span>
              </span>
            </button>
          </div>

          <div className="content-area">
            {activeTab === 'chat' && (
              <div className="chat-wrap">
                <div className="chat-messages">
                  {messages.length === 0 ? (
                    <div className="panel-card" style={{ marginTop: 16 }}>
                      <h3>Asistente de Ingeniería Civil 3D (ES / EN)</h3>
                      <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Conecta tu instalador local con el código <code>{pairCode}</code> y usa tu propia Gemini API Key (BYOK) para trabajar sobre dibujos Civil 3D 2024–2027.
                      </p>
                      <div className="starter-grid">
                        {STARTERS.map((s) => (
                          <button key={s} className="starter-card" onClick={() => void handleSendChat(s)}>
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className={`chat-bubble ${m.role}`}>
                        {m.text}
                      </div>
                    ))
                  )}
                  {chatBusy && <div className="chat-bubble assistant"><Loader2 size={14} className="spin" /> Analizando en Civil 3D…</div>}
                </div>

                <form
                  className="chat-input-bar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendChat();
                  }}
                >
                  <input
                    className="text-input"
                    style={{ flex: 1 }}
                    placeholder="Pregunta o solicita una operación en Civil 3D…"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={chatBusy || !chatInput.trim()}>
                    <Send size={14} /> Enviar
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'surfaces' && <SurfacesPanel connected={Boolean(status?.connected)} catalog={catalog} />}
            {activeTab === 'alignments' && <AlignmentsProfilesPanel connected={Boolean(status?.connected)} catalog={catalog} />}
            {activeTab === 'corridors' && (
              <CorridorsPanel
                connected={Boolean(status?.connected)}
                catalog={catalog}
                takeoffReport={takeoffReport}
                onTakeoffUpdated={setTakeoffReport}
              />
            )}
          </div>
        </main>
      </div>

      {/* MODAL VINCULACIÓN + DESCARGA */}
      {showPairModal && (
        <div className="modal-backdrop" onClick={() => setShowPairModal(false)}>
          <div className="modal-card" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Vincular Conector Civil 3D</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowPairModal(false)}><X size={15} /></button>
            </div>
            <div className="field">
              <label>Tu código único de vinculación (`C3D-XXXX`)</label>
              <input className="text-input" style={{ fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 700 }} value={pairInput} onChange={(e) => setPairInput(e.target.value.toUpperCase())} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" onClick={() => { setPairCode(pairInput); setStoredPairCode(pairInput); setShowPairModal(false); }}>
                Guardar código
              </button>
              <a className="btn" href="https://github.com/citecsdrl-cpu/civil3d-mcp-studio/releases/latest" target="_blank" rel="noreferrer">
                <Download size={14} /> Descargar instalador (.exe)
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL GEMINI BYOK */}
      {showKeyModal && (
        <div className="modal-backdrop" onClick={() => setShowKeyModal(false)}>
          <div className="modal-card" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Configurar Gemini API Key (BYOK)</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowKeyModal(false)}><X size={15} /></button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Tu clave se guarda únicamente en tu navegador (`localStorage`) y se envía aislada por solicitud mediante `X-Gemini-Api-Key`.
            </p>
            <div className="field">
              <label>GEMINI_API_KEY</label>
              <input className="text-input" type="password" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="AIza..." />
            </div>
            <div className="field">
              <label>Modelo Gemini</label>
              <input className="text-input" value={modelInput} onChange={(e) => setModelInput(e.target.value)} placeholder="gemini-2.5-flash" />
            </div>
            <button
              className="btn btn-primary"
              onClick={() => {
                setGeminiKey(keyInput);
                setGeminiModel(modelInput);
                setStoredGeminiKey(keyInput);
                setStoredGeminiModel(modelInput);
                setShowKeyModal(false);
              }}
            >
              Guardar en este navegador
            </button>
          </div>
        </div>
      )}

      {/* MODAL CAMBIO SEGURO DE .DWG */}
      <DwgSwitchModal
        open={switchModal.open}
        previousDwgTitle={switchModal.prevTitle}
        newDwgTitle={switchModal.newTitle}
        messageCount={messages.length}
        hasTakeoff={Boolean(takeoffReport)}
        saving={savingProject}
        onDownloadChat={downloadChatMarkdown}
        onSaveAndSwitch={async () => {
          await handleSaveProject();
          setMessages([]);
          setTakeoffReport(null);
          setActiveProjectId(null);
          lastDwgRef.current = { id: switchModal.newId, title: switchModal.newTitle };
          setSwitchModal({ open: false, prevTitle: '', newTitle: '', newId: '' });
        }}
        onDiscardAndSwitch={() => {
          setMessages([]);
          setTakeoffReport(null);
          setActiveProjectId(null);
          lastDwgRef.current = { id: switchModal.newId, title: switchModal.newTitle };
          setSwitchModal({ open: false, prevTitle: '', newTitle: '', newId: '' });
        }}
        onCancel={() => setSwitchModal({ open: false, prevTitle: '', newTitle: '', newId: '' })}
      />
    </div>
  );
};
