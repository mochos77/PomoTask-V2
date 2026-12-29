import React, { useState } from 'react';
import { Sparkles, Send, Plus, ArrowRightLeft, Check } from 'lucide-react';
import { getCurrentIdToken } from '../lib/firebase';
import {
  QUADRANT_META,
  type AiAssistantMessage,
  type AiReclassification,
  type AiSuggestedTask,
  type TaskItem,
} from '../types/pomotask';

interface AiAssistantViewProps {
  workspaceName: string;
  tasks: TaskItem[];
  weeklyPomodoros: number;
  onApplySuggestedTask: (suggested: AiSuggestedTask) => Promise<void>;
  onApplyReclassification: (reclass: AiReclassification) => Promise<void>;
}

const QUICK_PROMPTS = [
  'Analizá mis tareas actuales y proponé un plan Pomodoro para hoy.',
  'Revisá si alguna tarea está mal ubicada en mi Matriz de Eisenhower.',
  'Descomponé el objetivo "Lanzar nueva versión del producto" en 4 tareas priorizadas.',
  '¿En qué cuadrante debería enfocarme primero según mi carga semanal?',
];

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({
  workspaceName,
  tasks,
  weeklyPomodoros,
  onApplySuggestedTask,
  onApplyReclassification,
}) => {
  const [messages, setMessages] = useState<AiAssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({});

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    setError(null);
    setLoading(true);

    const userMsg: AiAssistantMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');

    try {
      const idToken = await getCurrentIdToken();
      const response = await fetch('/api/ai/workflow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          prompt: clean,
          workspaceName,
          weeklyPomodoros,
          todayDate: new Date().toISOString().slice(0, 10),
          tasks: tasks
            .filter((t) => t.status !== 'archived')
            .slice(0, 40)
            .map((t) => ({
              id: t.id,
              title: t.title,
              quadrant: t.quadrant,
              status: t.status,
              dueDate: t.dueDate,
              estimatedPomodoros: t.estimatedPomodoros,
              completedPomodoros: t.completedPomodoros,
              assigneeName: t.assigneeName,
            })),
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo obtener respuesta del asistente.');
      }

      const aiMsg: AiAssistantMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        suggestedTasks: data.suggestedTasks || [],
        reclassifications: data.reclassifications || [],
        timestamp: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error consultando al asistente virtual.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyTask = async (key: string, suggested: AiSuggestedTask) => {
    await onApplySuggestedTask(suggested);
    setAppliedKeys((prev) => ({ ...prev, [key]: true }));
  };

  const handleApplyReclass = async (key: string, rec: AiReclassification) => {
    await onApplyReclassification(rec);
    setAppliedKeys((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div className="space-y-5">
      <div className="pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730] flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">
            Asistente Virtual PomoTask AI
          </h2>
          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
            Analiza tus tareas en {workspaceName}, sugiere bloques Pomodoro y propone reorganizaciones en la Matriz de Eisenhower.
          </p>
        </div>
        <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums whitespace-nowrap">
          {tasks.filter((t) => t.status !== 'archived' && t.status !== 'completed').length} tareas activas
        </span>
      </div>

      <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl flex flex-col min-h-[540px] overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 && (
            <div className="space-y-5 py-6">
              <div className="flex items-center gap-2.5 text-[#121814] dark:text-[#F1F4F1]">
                <span className="w-8 h-8 rounded-xl bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] text-[#567A60] dark:text-[#86BF96] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </span>
                <h3 className="font-display text-base font-bold">
                  ¿Cómo organizamos tu jornada hoy?
                </h3>
              </div>
              <p className="text-sm text-[#364038] dark:text-[#B9C5BB] max-w-xl leading-relaxed">
                Podés pedirle al asistente que priorice tu lista actual, divida un proyecto complejo en tareas estimadas con Pomodoros o detecte qué delegar y qué agendar primero.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => void sendPrompt(qp)}
                    disabled={loading}
                    className="p-3.5 text-left text-xs font-medium text-[#344037] dark:text-[#C5D1C7] bg-[#FAF8F3] dark:bg-[#171E1A] hover:bg-[#EDF3EE] border border-[#E4E0D5] dark:border-[#2C3730] hover:border-[#C8D9CB] dark:hover:border-[#496D55] rounded-xl transition-colors"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <span className="text-xs text-[#455047] dark:text-[#A8B5AA] mb-1 font-mono tabular-nums">
                {msg.role === 'user' ? 'Vos' : 'PomoTask AI'} · {msg.timestamp}
              </span>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[#567A60] text-white'
                    : 'bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] text-[#121814] dark:text-[#F1F4F1] space-y-4'
                }`}
              >
                <p>{msg.content}</p>

                {msg.suggestedTasks && msg.suggestedTasks.length > 0 && (
                  <div className="pt-3 border-t border-[#E4E0D5] dark:border-[#2C3730] space-y-2">
                    <p className="text-xs font-semibold text-[#4D574F] dark:text-[#B4C0B6]">
                      Tareas sugeridas para incorporar:
                    </p>
                    {msg.suggestedTasks.map((st, idx) => {
                      const key = `${msg.id}_task_${idx}`;
                      const done = appliedKeys[key];
                      const qMeta = QUADRANT_META[st.quadrant];
                      return (
                        <div
                          key={key}
                          className="p-3 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">{st.title}</p>
                            {st.description && (
                              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">{st.description}</p>
                            )}
                            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                              <span className={`font-medium ${qMeta.accentText}`}>{qMeta.label}</span>
                              {' · '}
                              <span className="font-mono tabular-nums">{st.estimatedPomodoros} pomo</span>
                              {st.dueDate && ` · ${st.dueDate}`}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={done}
                            onClick={() => void handleApplyTask(key, st)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                              done
                                ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#2E4836] dark:text-[#9FD3AD] border border-[#C8D9CB] dark:border-[#334D3C]'
                                : 'bg-[#567A60] text-white hover:bg-[#486851]'
                            }`}
                          >
                            {done ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            {done ? 'Agregada' : 'Agregar tarea'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {msg.reclassifications && msg.reclassifications.length > 0 && (
                  <div className="pt-3 border-t border-[#E4E0D5] dark:border-[#2C3730] space-y-2">
                    <p className="text-xs font-semibold text-[#4D574F] dark:text-[#B4C0B6]">
                      Reorganizaciones sugeridas en Eisenhower:
                    </p>
                    {msg.reclassifications.map((rec, idx) => {
                      const key = `${msg.id}_rec_${idx}`;
                      const done = appliedKeys[key];
                      const qMeta = QUADRANT_META[rec.recommendedQuadrant];
                      const existsLocally = tasks.some((t) => t.id === rec.taskId);
                      return (
                        <div
                          key={key}
                          className="p-3 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">
                              {rec.taskTitle} → <span className={qMeta.accentText}>{qMeta.label}</span>
                            </p>
                            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">{rec.reason}</p>
                          </div>
                          {existsLocally && (
                            <button
                              type="button"
                              disabled={done}
                              onClick={() => void handleApplyReclass(key, rec)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 ${
                                done
                                  ? 'bg-[#E9F0EA] dark:bg-[#1E2E24] text-[#2E4836] dark:text-[#9FD3AD] border border-[#C8D9CB] dark:border-[#334D3C]'
                                  : 'bg-[#567A60] text-white hover:bg-[#486851]'
                              }`}
                            >
                              {done ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              )}
                              {done ? 'Aplicado' : 'Mover cuadrante'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs text-[#567A60] dark:text-[#86BF96] flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              Analizando tu flujo de trabajo...
            </div>
          )}

          {error && (
            <div className="p-3 bg-[#FCEEEB] dark:bg-[#321E1B] border border-[#F2CEC6] dark:border-[#5D332D] rounded-xl text-xs text-[#B64833]">
              {error}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="p-4 border-t border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pedile al asistente un plan de enfoque, priorización o desglose de tareas..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50 shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            Consultar
          </button>
        </form>
      </div>
    </div>
  );
};
