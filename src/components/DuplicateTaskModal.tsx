import React, { useEffect, useRef, useState } from 'react';
import { Copy, X } from 'lucide-react';
import type { TaskItem } from '../types/pomotask';
import { isActiveRecurrence } from '../lib/recurrence';

interface DuplicateTaskModalProps {
  task: TaskItem | null;
  onClose: () => void;
  onConfirm: (
    task: TaskItem,
    options: {
      customTitle: string;
      includeSubtasks: boolean;
      includeRecurrence: boolean;
    }
  ) => Promise<void>;
}

export const DuplicateTaskModal: React.FC<DuplicateTaskModalProps> = ({
  task,
  onClose,
  onConfirm,
}) => {
  const [title, setTitle] = useState('');
  const [includeSubtasks, setIncludeSubtasks] = useState(true);
  const [includeRecurrence, setIncludeRecurrence] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!task) return;
    setTitle(`${task.title} (copia)`.slice(0, 200));
    setIncludeSubtasks(true);
    setIncludeRecurrence(true);
    setSubmitting(false);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(id);
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [task, submitting, onClose]);

  if (!task) return null;

  const hasRecurrence = isActiveRecurrence(task.recurrence);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onConfirm(task, {
        customTitle: title.trim().slice(0, 200),
        includeSubtasks,
        includeRecurrence,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Copy className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
              Duplicar tarea
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] p-1"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
              Nuevo nombre de la copia
            </label>
            <input
              ref={inputRef}
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Escribí el nombre para la tarea duplicada..."
              className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
              Después de duplicar, se abrirá el detalle para que puedas editar fechas, subtareas o responsable.
            </p>
          </div>

          {(task.subtasksCount > 0 || hasRecurrence) && (
            <div className="space-y-2 p-3 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl">
              {task.subtasksCount > 0 && (
                <label className="flex items-center gap-2 text-xs text-[#2F3730] dark:text-[#D5DDD6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSubtasks}
                    onChange={(e) => setIncludeSubtasks(e.target.checked)}
                    className="rounded accent-[#567A60]"
                  />
                  <span>Incluir subtareas ({task.subtasksCount}) sin completar</span>
                </label>
              )}
              {hasRecurrence && (
                <label className="flex items-center gap-2 text-xs text-[#2F3730] dark:text-[#D5DDD6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeRecurrence}
                    onChange={(e) => setIncludeRecurrence(e.target.checked)}
                    className="rounded accent-[#567A60]"
                  />
                  <span>Copiar también la regla de repetición</span>
                </label>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFECE4] dark:border-[#27322B]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-60 shadow-sm"
            >
              <Copy className="w-3.5 h-3.5" />
              {submitting ? 'Duplicando...' : 'Duplicar y editar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
