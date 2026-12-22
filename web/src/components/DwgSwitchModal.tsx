import React from 'react';
import { AlertTriangle, ArrowRight, Download, Save, Trash2, X } from 'lucide-react';

interface Props {
  open: boolean;
  previousDwgTitle: string;
  newDwgTitle: string;
  messageCount: number;
  hasTakeoff: boolean;
  saving: boolean;
  onDownloadChat: () => void;
  onSaveAndSwitch: () => void;
  onDiscardAndSwitch: () => void;
  onCancel: () => void;
}

export const DwgSwitchModal: React.FC<Props> = ({
  open,
  previousDwgTitle,
  newDwgTitle,
  messageCount,
  hasTakeoff,
  saving,
  onDownloadChat,
  onSaveAndSwitch,
  onDiscardAndSwitch,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-card" style={{ width: 520, maxWidth: '94vw' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(245,158,11,0.16)', color: '#fbbf24', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: 15.5 }}>Cambio de dibujo `.dwg` detectado</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Elige si deseas guardar o descargar el avance antes de limpiar la sesión para el nuevo dibujo.
              </div>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}><X size={15} /></button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 9, background: '#09111b', border: '1px solid var(--border)', fontSize: 12.5 }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
            {previousDwgTitle || 'Sesión anterior'}
          </span>
          <ArrowRight size={15} color="#10b981" />
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700, color: '#34d399' }}>
            {newDwgTitle}
          </span>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          Se limpiarán para evitar mezclar datos:
          <ul style={{ margin: '6px 0 0 18px' }}>
            {messageCount > 0 && <li><strong>{messageCount}</strong> mensajes de chat</li>}
            {hasTakeoff && <li>Los cómputos/cantidades del dibujo anterior</li>}
          </ul>
        </div>

        {messageCount > 0 && (
          <div>
            <button type="button" className="btn btn-sm" onClick={onDownloadChat}>
              <Download size={13} /> Descargar chat (.md)
            </button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
          <button className="btn btn-ghost btn-sm" onClick={onCancel} disabled={saving}>Cancelar</button>
          <button className="btn btn-sm" style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.4)' }} onClick={onDiscardAndSwitch} disabled={saving}>
            <Trash2 size={13} /> Cambiar sin guardar
          </button>
          <button className="btn btn-primary btn-sm" onClick={onSaveAndSwitch} disabled={saving}>
            <Save size={13} /> {saving ? 'Guardando…' : 'Guardar y cambiar'}
          </button>
        </div>
      </div>
    </div>
  );
};
