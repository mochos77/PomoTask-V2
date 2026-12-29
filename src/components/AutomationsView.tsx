import React, { useState } from 'react';
import { Workflow, Plus, Trash2, Power } from 'lucide-react';
import {
  QUADRANT_META,
  STATUS_META,
  type AutomationActionType,
  type AutomationRule,
  type AutomationTriggerType,
  type EisenhowerQuadrant,
  type GroupMember,
  type TaskScope,
  type TaskStatus,
} from '../types/pomotask';

interface AutomationsViewProps {
  rules: AutomationRule[];
  scope: TaskScope;
  workspaceName: string;
  members: GroupMember[];
  currentUserId: string;
  currentUserName: string;
  canManageRules: boolean;
  onCreateRule: (payload: {
    name: string;
    triggerType: AutomationTriggerType;
    triggerValue: string;
    actionType: AutomationActionType;
    targetUserId: string;
    targetUserName: string;
  }) => Promise<void>;
  onToggleRule: (ruleId: string, enabled: boolean) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

const TRIGGER_STATUS_OPTIONS: TaskStatus[] = ['pending', 'in_progress', 'in_review', 'completed'];
const TRIGGER_QUADRANT_OPTIONS: EisenhowerQuadrant[] = ['do', 'schedule', 'delegate', 'eliminate'];

function describeRule(rule: AutomationRule): { when: string; then: string } {
  const when =
    rule.triggerType === 'status_changed'
      ? `Cuando el estado cambia a "${STATUS_META[rule.triggerValue as TaskStatus]?.label || rule.triggerValue}"`
      : `Cuando una tarea pasa a "${QUADRANT_META[rule.triggerValue as EisenhowerQuadrant]?.label || rule.triggerValue}"`;

  let then = '';
  if (rule.actionType === 'notify_user') {
    then = `Notificar en tiempo real a ${rule.targetUserName || 'usuario designado'}`;
  } else if (rule.actionType === 'notify_creator') {
    then = 'Notificar en tiempo real al creador de la tarea';
  } else if (rule.actionType === 'notify_leaders') {
    then = 'Notificar en tiempo real a los jefes del grupo';
  } else {
    then = 'Abrir aviso automático listo para enviar por Gmail';
  }

  return { when, then };
}

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  rules,
  scope,
  workspaceName,
  members,
  currentUserId,
  currentUserName,
  canManageRules,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
}) => {
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('status_changed');
  const [triggerValue, setTriggerValue] = useState<string>('completed');
  const [actionType, setActionType] = useState<AutomationActionType>('notify_creator');
  const [targetUserId, setTargetUserId] = useState<string>(currentUserId);
  const [creating, setCreating] = useState(false);

  const handleTriggerTypeChange = (next: AutomationTriggerType) => {
    setTriggerType(next);
    setTriggerValue(next === 'status_changed' ? 'completed' : 'do');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRules) return;
    setCreating(true);
    try {
      const targetMember = members.find((m) => m.uid === targetUserId);
      const resolvedTargetId =
        actionType === 'notify_user'
          ? scope === 'group' && targetMember
            ? targetMember.uid
            : currentUserId
          : '';
      const resolvedTargetName =
        actionType === 'notify_user'
          ? scope === 'group' && targetMember
            ? targetMember.displayName
            : currentUserName
          : '';

      const fallbackName =
        triggerType === 'status_changed'
          ? `Al pasar a ${STATUS_META[triggerValue as TaskStatus]?.label || triggerValue}`
          : `Al mover a ${QUADRANT_META[triggerValue as EisenhowerQuadrant]?.label || triggerValue}`;

      await onCreateRule({
        name: name.trim() || fallbackName,
        triggerType,
        triggerValue,
        actionType,
        targetUserId: resolvedTargetId,
        targetUserName: resolvedTargetName,
      });
      setName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">
          Automatizaciones y Reglas Personalizadas
        </h2>
        <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
          Configurá reglas sin código para {workspaceName}: cuando cambia el estado o cuadrante de una tarea, PomoTask dispara avisos automáticamente.
        </p>
      </div>

      {canManageRules ? (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-6 space-y-4 shadow-[0_2px_10px_rgba(31,39,33,0.03)]"
        >
          <div className="flex items-center gap-2">
            <Workflow className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
              Crear regla sin código (Cuando X → Entonces Y)
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Nombre de la regla</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Avisar revisión al líder"
                maxLength={140}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Disparador (Cuando...)</label>
              <select
                value={triggerType}
                onChange={(e) => handleTriggerTypeChange(e.target.value as AutomationTriggerType)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              >
                <option value="status_changed">El estado cambia a</option>
                <option value="quadrant_changed">El cuadrante cambia a</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Valor objetivo</label>
              <select
                value={triggerValue}
                onChange={(e) => setTriggerValue(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              >
                {triggerType === 'status_changed'
                  ? TRIGGER_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].label}
                      </option>
                    ))
                  : TRIGGER_QUADRANT_OPTIONS.map((q) => (
                      <option key={q} value={q}>
                        {QUADRANT_META[q].label} ({QUADRANT_META[q].subtitle})
                      </option>
                    ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Acción (Entonces...)</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as AutomationActionType)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              >
                <option value="notify_creator">Notificar al creador de la tarea</option>
                {scope === 'group' && (
                  <option value="notify_leaders">Notificar a los jefes del grupo</option>
                )}
                <option value="notify_user">Notificar a un usuario específico</option>
                <option value="prompt_gmail">Abrir borrador de correo Gmail</option>
              </select>
            </div>
          </div>

          {actionType === 'notify_user' && (
            <div className="max-w-sm space-y-1">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Destinatario</label>
              <select
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
              >
                {scope === 'group' && members.length > 0 ? (
                  members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.role === 'leader' ? 'Jefe' : 'Miembro'})
                    </option>
                  ))
                ) : (
                  <option value={currentUserId}>{currentUserName} (Vos)</option>
                )}
              </select>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              {creating ? 'Guardando regla...' : 'Guardar automatización'}
            </button>
          </div>
        </form>
      ) : (
        <div className="px-5 py-4 bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl text-xs text-[#364038] dark:text-[#B9C5BB]">
          Solo los Jefes de grupo o Administradores pueden crear o editar reglas de automatización en este grupo.
        </div>
      )}

      <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
            Reglas activas en {workspaceName}
          </h3>
          <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
            {rules.filter((r) => r.enabled).length}/{rules.length} activas
          </span>
        </div>

        <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
          {rules.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
              Todavía no configuraste reglas personalizadas en este espacio.
            </div>
          ) : (
            rules.map((rule) => {
              const summary = describeRule(rule);
              return (
                <div
                  key={rule.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF8F3]/60 dark:hover:bg-[#232D27]/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className={`text-sm font-semibold ${
                          rule.enabled ? 'text-[#121814] dark:text-[#F1F4F1]' : 'text-[#9CA39B] line-through'
                        }`}
                      >
                        {rule.name}
                      </p>
                      <span className="text-xs text-[#B5B9B1]">·</span>
                      <span
                        className={`text-xs font-medium ${
                          rule.enabled ? 'text-[#567A60] dark:text-[#86BF96]' : 'text-[#9CA39B]'
                        }`}
                      >
                        {rule.enabled ? 'Activa' : 'Pausada'}
                      </span>
                    </div>
                    <p className="text-xs text-[#364038] dark:text-[#B9C5BB]">
                      <span className="font-medium text-[#121814] dark:text-[#F1F4F1]">{summary.when}</span>
                      {' → '}
                      <span>{summary.then}</span>
                    </p>
                  </div>

                  {canManageRules && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleRule(rule.id, !rule.enabled)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors ${
                          rule.enabled
                            ? 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                            : 'bg-[#567A60] text-white border-[#567A60] hover:bg-[#486851]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {rule.enabled ? 'Pausar' : 'Activar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteRule(rule.id)}
                        className="p-2 text-[#9CA39B] hover:text-[#D45B43] rounded-lg"
                        aria-label="Eliminar regla"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
