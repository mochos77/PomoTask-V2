import React, { useState } from 'react';
import { X, Tag, Plus, Pencil, Trash2, Check, Sparkles } from 'lucide-react';
import {
  STARTER_TAG_SUGGESTIONS,
  TAG_COLOR_META,
  type TagColor,
  type TaskItem,
  type TaskTag,
} from '../types/pomotask';

interface TagManagerModalProps {
  open: boolean;
  workspaceName: string;
  tags: TaskTag[];
  tasks: TaskItem[];
  currentUserId: string;
  canDeleteAnyTag: boolean;
  onClose: () => void;
  onCreateTag: (name: string, color: TagColor) => Promise<void>;
  onUpdateTag: (tagId: string, name: string, color: TagColor) => Promise<void>;
  onDeleteTag: (tagId: string) => Promise<void>;
}

const COLOR_OPTIONS = Object.keys(TAG_COLOR_META) as TagColor[];

export const TagManagerModal: React.FC<TagManagerModalProps> = ({
  open,
  workspaceName,
  tags,
  tasks,
  currentUserId,
  canDeleteAnyTag,
  onClose,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<TagColor>('indigo');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<TagColor>('indigo');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    if (tags.some((t) => t.name.toLowerCase() === clean.toLowerCase())) {
      setError('Ya existe una etiqueta con ese nombre en este espacio.');
      return;
    }
    setError(null);
    setCreating(true);
    try {
      await onCreateTag(clean, newColor);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la etiqueta.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddStarter = async (name: string, color: TagColor) => {
    if (tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) return;
    setError(null);
    setCreating(true);
    try {
      await onCreateTag(name, color);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (tag: TaskTag) => {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.color);
    setError(null);
  };

  const handleSaveEdit = async (tagId: string) => {
    const clean = editName.trim();
    if (!clean) return;
    setSavingEdit(true);
    setError(null);
    try {
      await onUpdateTag(tagId, clean, editColor);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la etiqueta.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (tagId: string) => {
    setDeletingId(tagId);
    setError(null);
    try {
      await onDeleteTag(tagId);
      if (editingId === tagId) setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la etiqueta.');
    } finally {
      setDeletingId(null);
    }
  };

  const unusedSuggestions = STARTER_TAG_SUGGESTIONS.filter(
    (s) => !tags.some((t) => t.name.toLowerCase() === s.name.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] text-[#567A60] dark:text-[#86BF96] flex items-center justify-center">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
                Etiquetas de tareas
              </h3>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                Espacio: {workspaceName} · Creá, editá o eliminá categorías personalizadas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded-lg"
            aria-label="Cerrar gestor de etiquetas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Create Form */}
          <form onSubmit={handleCreate} className="p-4 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">Nueva etiqueta</span>
              {newName.trim() && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium ${TAG_COLOR_META[newColor].bg} ${TAG_COLOR_META[newColor].text} ${TAG_COLOR_META[newColor].border}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${TAG_COLOR_META[newColor].dot}`} />
                  {newName.trim()}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Administrativas, Depósito, Horeca..."
                maxLength={40}
                className="flex-1 px-3.5 py-2 text-sm bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
              />
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {creating ? 'Creando...' : 'Crear etiqueta'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mr-1">Color:</span>
              {COLOR_OPTIONS.map((c) => {
                const meta = TAG_COLOR_META[c];
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    title={meta.label}
                    className={`w-6 h-6 rounded-full ${meta.solidBg} flex items-center justify-center transition-transform ${
                      newColor === c ? 'ring-2 ring-offset-2 ring-[#567A60] scale-110' : 'hover:scale-105'
                    }`}
                  >
                    {newColor === c && <Check className="w-3 h-3 text-white" />}
                  </button>
                );
              })}
            </div>
          </form>

          {error && <p className="text-xs text-[#D45B43] font-medium">{error}</p>}

          {/* Quick starter suggestions */}
          {unusedSuggestions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#3E4840] dark:text-[#B0BCB2] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#C89E5D]" />
                Agregar rápido con un clic:
              </p>
              <div className="flex flex-wrap gap-2">
                {unusedSuggestions.map((s) => {
                  const meta = TAG_COLOR_META[s.color];
                  return (
                    <button
                      key={s.name}
                      type="button"
                      disabled={creating}
                      onClick={() => void handleAddStarter(s.name, s.color)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium hover:opacity-85 transition-opacity ${meta.bg} ${meta.text} ${meta.border}`}
                    >
                      <Plus className="w-3 h-3" />
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Existing tags list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Etiquetas activas ({tags.length})
              </h4>
            </div>

            <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden">
              {tags.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
                  Todavía no creaste etiquetas en este espacio. Creá una arriba o elegí alguna sugerencia.
                </p>
              ) : (
                tags.map((tag) => {
                  const meta = TAG_COLOR_META[tag.color] || TAG_COLOR_META.slate;
                  const usageCount = tasks.filter((t) => (t.tagIds || []).includes(tag.id)).length;
                  const isEditing = editingId === tag.id;
                  const canDelete = canDeleteAnyTag || tag.creatorId === currentUserId;

                  if (isEditing) {
                    return (
                      <div key={tag.id} className="p-3.5 bg-[#FAF8F3] dark:bg-[#171E1A] space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            maxLength={40}
                            autoFocus
                            className="flex-1 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#D4CFC2] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
                          />
                          <button
                            type="button"
                            disabled={savingEdit || !editName.trim()}
                            onClick={() => void handleSaveEdit(tag.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50"
                          >
                            {savingEdit ? 'Guardando...' : 'Guardar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1.5 text-xs text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                          >
                            Cancelar
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {COLOR_OPTIONS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setEditColor(c)}
                              className={`w-5 h-5 rounded-full ${TAG_COLOR_META[c].solidBg} flex items-center justify-center ${
                                editColor === c ? 'ring-2 ring-offset-1 ring-[#567A60]' : ''
                              }`}
                            >
                              {editColor === c && <Check className="w-2.5 h-2.5 text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={tag.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${meta.bg} ${meta.text} ${meta.border}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                          {tag.name}
                        </span>
                        <span className="font-mono text-xs text-[#455047] dark:text-[#A8B5AA] tabular-nums">
                          {usageCount} {usageCount === 1 ? 'tarea' : 'tareas'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(tag)}
                          title="Editar etiqueta"
                          className="p-1.5 text-[#3E4840] dark:text-[#B0BCB2] hover:text-[#121814] dark:hover:text-[#FFFFFF] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={deletingId === tag.id}
                            onClick={() => void handleDelete(tag.id)}
                            title="Borrar etiqueta"
                            className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#D45B43] hover:bg-[#FCEEEB] rounded-lg transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
