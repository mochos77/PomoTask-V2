import React, { useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, ListChecks, Plus, Trash2 } from 'lucide-react';
import type { AssignablePerson, InitialSubtaskDraft } from '../types/pomotask';
import { UserAvatar } from './UserAvatar';

import type { AvatarLookupMap } from './TaskDetailDrawer';

interface InitialSubtasksBuilderProps {
  subtasks: InitialSubtaskDraft[];
  onChange: (next: InitialSubtaskDraft[]) => void;
  assignablePeople: AssignablePerson[];
  defaultAssigneeId: string;
  avatarMap?: AvatarLookupMap;
  compact?: boolean;
}

export const InitialSubtasksBuilder: React.FC<InitialSubtasksBuilderProps> = ({
  subtasks,
  onChange,
  assignablePeople,
  defaultAssigneeId,
  avatarMap = {},
  compact = false,
}) => {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId);
  const [description, setDescription] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  const effectiveAssigneeId =
    assignablePeople.some((p) => p.uid === assigneeId)
      ? assigneeId
      : assignablePeople.some((p) => p.uid === defaultAssigneeId)
        ? defaultAssigneeId
        : assignablePeople[0]?.uid || '';

  const handleAdd = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const person =
      assignablePeople.find((p) => p.uid === effectiveAssigneeId) || assignablePeople[0];
    const nextItem: InitialSubtaskDraft = {
      tempId: `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      description: description.trim(),
      dueDate,
      assigneeId: person?.uid || defaultAssigneeId,
      assigneeName: person?.displayName || 'Responsable',
    };
    onChange([...subtasks, nextItem]);
    setTitle('');
    setDescription('');
    setDueDate('');
    setShowNotes(false);
  };

  const handleRemove = (tempId: string) => {
    onChange(subtasks.filter((item) => item.tempId !== tempId));
  };

  const selectedPerson = assignablePeople.find((p) => p.uid === effectiveAssigneeId);

  return (
    <div className="rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#344037] dark:text-[#C5D1C7]">
          <ListChecks className="h-3.5 w-3.5 text-[#567A60] dark:text-[#86BF96]" />
          <span>Subtareas iniciales</span>
          {subtasks.length > 0 && (
            <span className="rounded-md bg-[#E9F0EA] dark:bg-[#1E2E24] px-1.5 py-0.5 text-xs font-bold text-[#2E4836] dark:text-[#9FD3AD]">
              {subtasks.length}
            </span>
          )}
        </div>
        <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
          Opcional · con fecha límite y responsable
        </span>
      </div>

      {subtasks.length > 0 && (
        <div className="space-y-1.5">
          {subtasks.map((sub) => {
            const photo =
              avatarMap[sub.assigneeId]?.photoUrl ||
              assignablePeople.find((p) => p.uid === sub.assigneeId)?.photoUrl ||
              '';
            return (
              <div
                key={sub.tempId}
                className="flex items-start justify-between gap-2 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">{sub.title}</div>
                  {sub.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                      {sub.description}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                    <span className="inline-flex items-center gap-1 font-medium text-[#344037] dark:text-[#C5D1C7]">
                      <UserAvatar
                        uid={sub.assigneeId}
                        name={sub.assigneeName}
                        photoUrl={photo}
                        size="xs"
                      />
                      {sub.assigneeName}
                    </span>
                    {sub.dueDate && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#EFECE4] dark:bg-[#232D27] px-1.5 py-0.5 font-mono text-[11.5px] text-[#364038] dark:text-[#B9C5BB]">
                        <Calendar className="h-2.5 w-2.5" />
                        {sub.dueDate}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(sub.tempId)}
                  className="rounded p-1 text-[#455047] dark:text-[#A8B5AA] transition hover:bg-[#FCEEEB] hover:text-[#D45B43]"
                  title="Quitar subtarea"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Agregar subtarea (ej: Pedir cotización, Revisar stock)..."
            maxLength={200}
            className="flex-1 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2.5 py-1.5 text-xs text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!title.trim()}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#567A60] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#486851] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir
          </button>
        </div>

        <div className={`grid gap-2 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-12'}`}>
          <div className={compact ? '' : 'sm:col-span-5'}>
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2 py-1">
              <UserAvatar
                uid={selectedPerson?.uid}
                name={selectedPerson?.displayName || 'Usuario'}
                photoUrl={
                  (selectedPerson?.uid && avatarMap[selectedPerson.uid]?.photoUrl) ||
                  selectedPerson?.photoUrl ||
                  ''
                }
                size="xs"
              />
              <select
                value={effectiveAssigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full bg-transparent text-xs text-[#344037] dark:text-[#C5D1C7] outline-none"
                title="Responsable de la subtarea"
              >
                {assignablePeople.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.displayName}
                    {p.badge ? ` (${p.badge})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={compact ? '' : 'sm:col-span-4'}>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2 py-1.5 text-xs text-[#344037] dark:text-[#C5D1C7] outline-none focus:border-[#567A60]"
              title="Fecha límite de la subtarea"
            />
          </div>

          <div className={compact ? 'sm:col-span-2' : 'sm:col-span-3 flex items-center'}>
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2 py-1.5 text-xs font-medium text-[#364038] dark:text-[#B9C5BB] transition hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
            >
              {showNotes ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              Detalle
            </button>
          </div>
        </div>

        {showNotes && (
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={1500}
            placeholder="Notas o instrucciones de esta subtarea..."
            className="w-full rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] px-2.5 py-1.5 text-xs text-[#121814] dark:text-[#F1F4F1] outline-none focus:border-[#567A60]"
          />
        )}
      </div>
    </div>
  );
};
