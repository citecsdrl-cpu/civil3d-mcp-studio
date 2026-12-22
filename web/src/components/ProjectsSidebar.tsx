import React, { useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  FolderKanban,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectSummaryItem } from '../types';

interface Props {
  projects: ProjectSummaryItem[];
  activeProjectId: string | null;
  activeDwgTitle?: string;
  saving: boolean;
  onNewProject: () => void;
  onSaveCurrent: () => void;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
  onClose: () => void;
}

export const ProjectsSidebar: React.FC<Props> = ({
  projects,
  activeProjectId,
  activeDwgTitle,
  saving,
  onNewProject,
  onSaveCurrent,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.dwgTitle || '').toLowerCase().includes(q)
    );
  }, [projects, search]);

  const commitRename = () => {
    if (editingId && editName.trim()) onRenameProject(editingId, editName.trim());
    setEditingId(null);
  };

  return (
    <aside className="projects-sidebar">
      <div className="projects-sidebar-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13 }}>
          <FolderKanban size={16} color="#10b981" />
          <span>Proyectos</span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: 4 }} title="Ocultar menú">
          <PanelLeftClose size={15} />
        </button>
      </div>

      <div className="projects-sidebar-actions">
        <button className="btn btn-primary btn-sm" style={{ width: '100%' }} onClick={onNewProject}>
          <Plus size={14} /> Nuevo proyecto
        </button>
        <button
          className="btn btn-sm"
          style={{ width: '100%' }}
          onClick={onSaveCurrent}
          disabled={saving}
          title={activeDwgTitle ? `Guardar sesión de ${activeDwgTitle}` : 'Guardar sesión actual'}
        >
          <Save size={13} /> {saving ? 'Guardando…' : 'Guardar actual'}
        </button>
      </div>

      {projects.length > 3 && (
        <div style={{ padding: '0 10px 8px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={12} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="text"
              className="text-input"
              placeholder="Buscar proyecto .dwg…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', padding: '5px 8px 5px 26px', fontSize: 12 }}
            />
          </div>
        </div>
      )}

      <div className="projects-list">
        {filtered.length === 0 ? (
          <div className="projects-empty">
            {projects.length === 0
              ? 'Aún no hay proyectos guardados. Usa "Guardar actual" para conservar tu chat y cómputos.'
              : 'Sin coincidencias.'}
          </div>
        ) : (
          filtered.map((p) => (
            <div
              key={p.id}
              className={`project-card ${p.id === activeProjectId ? 'active' : ''}`}
              onClick={() => editingId !== p.id && onOpenProject(p.id)}
            >
              {editingId === p.id ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    className="text-input"
                    style={{ flex: 1, padding: '3px 6px', fontSize: 12 }}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                  />
                  <button className="btn btn-ghost btn-sm" style={{ padding: 3 }} onClick={commitRename}>
                    <Check size={12} color="#10b981" />
                  </button>
                  <button className="btn btn-ghost btn-sm" style={{ padding: 3 }} onClick={() => setEditingId(null)}>
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="project-card-top">
                    <span className="project-card-name" title={p.name}>{p.name}</span>
                    <div className="project-card-btns" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: 2 }}
                        onClick={() => { setEditingId(p.id); setEditName(p.name); }}
                        title="Renombrar"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: 2, color: '#f87171' }}
                        onClick={() => {
                          if (confirm(`¿Eliminar "${p.name}"?`)) onDeleteProject(p.id);
                        }}
                        title="Eliminar"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                  {p.dwgTitle && <div className="project-card-doc" title={p.dwgTitle}>{p.dwgTitle}</div>}
                  <div className="project-card-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <MessageSquare size={10} /> {p.messageCount}
                    </span>
                    {p.hasTakeoff && (
                      <span className="project-badge-xlsx"><FileSpreadsheet size={10} /> XLSX</span>
                    )}
                    <span style={{ marginLeft: 'auto' }}>
                      {new Date(p.updatedAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
                    </span>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
