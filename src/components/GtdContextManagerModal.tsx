import React, { useMemo, useState } from 'react';
import { AtSign, Check, Edit3, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { GtdContextItem, TaskItem } from '../types/pomotask';
import { normalizeGtdContextName } from '../lib/firestoreService';

const STARTER_GTD_CONTEXTS: Array<{ name: string; description: string }> = [
  { name: '@oficina', description: 'Tareas presenciales en oficina o escritorio' },
  { name: '@compu', description: 'Trabajo digital en computadora o sistema' },
  { name: '@reuniones', description: 'Temas para revisar en reuniones de equipo' },
  { name: '@llamadas', description: 'Llamadas telefónicas o mensajes de voz' },
  { name: '@casa', description: 'Pendientes desde casa o remotos' },
  { name: '@recados', description: 'Trámites, compras o gestiones fuera' },
];

interface GtdContextManagerModalProps {
  open: boolean;
  workspaceLabel: string;
  contexts: GtdContextItem[];
  tasks: TaskItem[];
  onClose: () => void;
  onCreateContext: (name: string, description: string) => Promise<void>;
  onUpdateContext: (contextId: string, name: string, description: string) => Promise<void>;
  onDeleteContext: (contextId: string) => Promise<void>;
  onImportStarters: (items: Array<{ name: string; description: string }>) => Promise<void>;
}

export const GtdContextManagerModal: React.FC<GtdContextManagerModalProps> = ({
  open,
  workspaceLabel,
  contexts,
  tasks,
  onClose,
  onCreateContext,
  onUpdateContext,
  onDeleteContext,
  onImportStarters,
}) => {
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editingStarterName, setEditingStarterName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const usageByName = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.context) {
        map.set(t.context, (map.get(t.context) || 0) + 1);
      }
    }
    return map;
  }, [tasks]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGtdContextName(newName);
    if (!normalized || normalized === '@') {
      setError('Ingresá un nombre para el contexto (ej. @deposito o @clientes).');
      return;
    }
    if (contexts.some((c) => c.name.toLowerCase() === normalized.toLowerCase())) {
      setError(`Ya existe el contexto ${normalized}.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreateContext(normalized, newDescription.trim());
      setNewName('');
      setNewDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el contexto.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (contextId: string) => {
    const normalized = normalizeGtdContextName(editName);
    if (!normalized || normalized === '@') {
      setError('El nombre del contexto no puede estar vacío.');
      return;
    }
    if (
      contexts.some(
        (c) => c.id !== contextId && c.name.toLowerCase() === normalized.toLowerCase()
      )
    ) {
      setError(`Ya existe otro contexto llamado ${normalized}.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUpdateContext(contextId, normalized, editDescription.trim());
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el contexto.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (contextId: string) => {
    setBusy(true);
    setError('');
    try {
      await onDeleteContext(contextId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el contexto.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportAllStarters = async () => {
    setBusy(true);
    setError('');
    try {
      await onImportStarters(STARTER_GTD_CONTEXTS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron importar los contextos iniciales.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStarterEdit = async (originalName: string) => {
    const normalized = normalizeGtdContextName(editName);
    if (!normalized || normalized === '@') {
      setError('El nombre del contexto no puede estar vacío.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const nextList = STARTER_GTD_CONTEXTS.map((item) =>
        item.name === originalName
          ? { name: normalized, description: editDescription.trim() }
          : item
      );
      await onImportStarters(nextList);
      setEditingStarterName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el contexto.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStarter = async (nameToRemove: string) => {
    setBusy(true);
    setError('');
    try {
      const remaining = STARTER_GTD_CONTEXTS.filter((item) => item.name !== nameToRemove);
      await onImportStarters(remaining);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el contexto inicial.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] text-[#567A60] dark:text-[#86BF96]">
              <AtSign className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#121814] dark:text-[#F1F4F1]">Contextos GTD</h2>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                Creá, editá o eliminá contextos para <span className="font-semibold text-[#344037] dark:text-[#C5D1C7]">{workspaceLabel}</span>.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] p-3.5 space-y-2.5"
          >
            <div className="text-xs font-semibold text-[#344037] dark:text-[#C5D1C7]">Nuevo contexto GTD</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej: @deposito, @clientes, @horeca"
                maxLength={40}
                className="sm:col-span-5 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-3 py-2 text-sm text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
              />
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Descripción opcional..."
                maxLength={160}
                className="sm:col-span-5 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-3 py-2 text-sm text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
              />
              <button
                type="submit"
                disabled={busy || !newName.trim()}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-[#567A60] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#486851] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Crear
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-[#F2CEC6] dark:border-[#5D332D] bg-[#FCEEEB] dark:bg-[#321E1B] px-3 py-2 text-xs font-medium text-[#B64833]">
              {error}
            </div>
          )}

          {contexts.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#3E4840] dark:text-[#B0BCB2]">
                  Contextos configurados ({contexts.length})
                </span>
              </div>
              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] rounded-2xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F]">
                {contexts.map((ctx) => {
                  const isEditing = editingId === ctx.id;
                  const count = usageByName.get(ctx.name) || 0;
                  return (
                    <div key={ctx.id} className="p-3">
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={40}
                              className="rounded-xl border border-[#D4CFC2] dark:border-[#344139] px-2.5 py-1.5 text-sm font-medium text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
                              placeholder="@contexto"
                            />
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              maxLength={160}
                              className="rounded-xl border border-[#D4CFC2] dark:border-[#344139] px-2.5 py-1.5 text-sm text-[#4D574F] dark:text-[#B4C0B6] outline-none focus:border-[#567A60]"
                              placeholder="Descripción opcional"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] px-2.5 py-1 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveEdit(ctx.id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#567A60] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#486851] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Guardar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="rounded-lg border border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] px-2 py-0.5 text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">
                                {ctx.name}
                              </span>
                              <span className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                                {count} {count === 1 ? 'tarea' : 'tareas'}
                              </span>
                            </div>
                            {ctx.description && (
                              <p className="mt-1 truncate text-xs text-[#3E4840] dark:text-[#B0BCB2]">{ctx.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(ctx.id);
                                setEditName(ctx.name);
                                setEditDescription(ctx.description || '');
                                setError('');
                              }}
                              className="rounded-lg p-1.5 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                              title="Editar contexto"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(ctx.id)}
                              className="rounded-lg p-1.5 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#FCEEEB] hover:text-[#D45B43] disabled:opacity-50"
                              title="Eliminar contexto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EADAB8] dark:border-[#524227] bg-[#FAF3E5] dark:bg-[#2E2518] px-3.5 py-2.5">
                <p className="text-xs text-[#7F5922]">
                  Estás usando los contextos GTD predeterminados. Podés personalizarlos, editar cualquiera o importar la lista base.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleImportAllStarters}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#567A60] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#486851] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Importar iniciales
                </button>
              </div>

              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] rounded-2xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F]">
                {STARTER_GTD_CONTEXTS.map((starter) => {
                  const isEditing = editingStarterName === starter.name;
                  const count = usageByName.get(starter.name) || 0;
                  return (
                    <div key={starter.name} className="p-3">
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={40}
                              className="rounded-xl border border-[#D4CFC2] dark:border-[#344139] px-2.5 py-1.5 text-sm font-medium text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
                            />
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              maxLength={160}
                              className="rounded-xl border border-[#D4CFC2] dark:border-[#344139] px-2.5 py-1.5 text-sm text-[#4D574F] dark:text-[#B4C0B6] outline-none focus:border-[#567A60]"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingStarterName(null)}
                              className="rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] px-2.5 py-1 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveStarterEdit(starter.name)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#567A60] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#486851] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Guardar cambios
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="rounded-lg border border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] px-2 py-0.5 text-xs font-bold text-[#344037] dark:text-[#C5D1C7]">
                                {starter.name}
                              </span>
                              <span className="text-xs text-[#455047] dark:text-[#A8B5AA]">
                                {count} {count === 1 ? 'tarea' : 'tareas'}
                              </span>
                            </div>
                            <p className="mt-1 truncate text-xs text-[#3E4840] dark:text-[#B0BCB2]">{starter.description}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStarterName(starter.name);
                                setEditName(starter.name);
                                setEditDescription(starter.description);
                                setError('');
                              }}
                              className="rounded-lg p-1.5 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                              title="Editar contexto"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteStarter(starter.name)}
                              className="rounded-lg p-1.5 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#FCEEEB] hover:text-[#D45B43] disabled:opacity-50"
                              title="Eliminar contexto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#567A60] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#486851]"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
