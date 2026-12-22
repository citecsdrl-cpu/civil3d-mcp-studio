import React, { useState } from 'react';
import { AlertTriangle, Loader2, LogIn, Route, UserPlus } from 'lucide-react';
import type { LmsUser } from '../types';

interface Props {
  initialError?: string | null;
  onAuthenticated: (user: LmsUser) => void;
}

export const AuthGateScreen: React.FC<Props> = ({ initialError, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError || null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());

      if (!resp.ok) {
        setError(resp.error || 'No se pudo iniciar sesión.');
      } else if (resp.user) {
        onAuthenticated(resp.user);
      } else if (mode === 'register') {
        setInfoMsg(resp.message || 'Cuenta creada. Ahora puedes iniciar sesión.');
        setMode('login');
      }
    } catch (err: any) {
      setError(err?.message || 'Error conectando con CITEC PLUS.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#070c12', padding: 20 }}>
      <form
        onSubmit={handleSubmit}
        className="modal-card"
        style={{ width: '100%', maxWidth: 420, borderColor: 'rgba(16, 185, 129, 0.35)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-icon"><Route size={18} /></div>
          <div>
            <h1 style={{ fontSize: 16.5, margin: 0 }}>Civil 3D MCP Studio</h1>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Acceso SSO con tu cuenta de CITEC PLUS (aula.citecplus.com)
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setMode('login'); setError(null); }}
          >
            <LogIn size={13} /> Iniciar sesión
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setMode('register'); setError(null); }}
          >
            <UserPlus size={13} /> Crear cuenta
          </button>
        </div>

        {error && (
          <div className="result-box err" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={14} /> {error}
          </div>
        )}
        {infoMsg && <div className="result-box ok">{infoMsg}</div>}

        {mode === 'register' && (
          <div className="field">
            <label>Nombre completo</label>
            <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        )}
        <div className="field">
          <label>Correo electrónico</label>
          <input className="text-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label>Contraseña</label>
          <input className="text-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={14} className="spin" />}
          {mode === 'login' ? 'Entrar a Civil 3D MCP Studio' : 'Registrar cuenta CITEC PLUS'}
        </button>
      </form>
    </div>
  );
};
