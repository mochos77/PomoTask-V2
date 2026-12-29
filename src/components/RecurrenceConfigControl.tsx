import React from 'react';
import { Repeat, X } from 'lucide-react';
import type {
  RecurrenceCustomUnit,
  RecurrenceFrequency,
  TaskRecurrence,
} from '../types/pomotask';
import {
  DEFAULT_RECURRENCE,
  WEEKDAY_OPTIONS_ES,
  formatRecurrenceLabel,
  isActiveRecurrence,
  sanitizeRecurrence,
} from '../lib/recurrence';

interface RecurrenceConfigControlProps {
  value: TaskRecurrence;
  onChange: (next: TaskRecurrence) => void;
  disabled?: boolean;
  compact?: boolean;
}

const FREQUENCY_OPTIONS: Array<{ id: RecurrenceFrequency; label: string }> = [
  { id: 'none', label: 'No se repite' },
  { id: 'daily', label: 'Diario' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'monthly', label: 'Mensual' },
  { id: 'yearly', label: 'Anual' },
  { id: 'custom', label: 'Personalizado' },
];

export const RecurrenceConfigControl: React.FC<RecurrenceConfigControlProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  const rec = sanitizeRecurrence(value);
  const active = isActiveRecurrence(rec);
  const showWeekdays =
    rec.frequency === 'weekly' ||
    (rec.frequency === 'custom' && rec.customUnit === 'weeks');

  const handleFrequencyChange = (nextFreq: RecurrenceFrequency) => {
    if (nextFreq === 'none') {
      onChange({ ...DEFAULT_RECURRENCE });
      return;
    }
    const nextUnit: RecurrenceCustomUnit =
      nextFreq === 'weekly'
        ? 'weeks'
        : nextFreq === 'monthly'
          ? 'months'
          : nextFreq === 'yearly'
            ? 'years'
            : nextFreq === 'daily'
              ? 'days'
              : rec.customUnit || 'days';

    onChange(
      sanitizeRecurrence({
        ...rec,
        frequency: nextFreq,
        interval: nextFreq === 'custom' ? Math.max(1, rec.interval || 2) : 1,
        customUnit: nextUnit,
      })
    );
  };

  const toggleWeekday = (day: number) => {
    const exists = rec.daysOfWeek.includes(day);
    const nextDays = exists
      ? rec.daysOfWeek.filter((d) => d !== day)
      : [...rec.daysOfWeek, day].sort((a, b) => a - b);
    onChange(sanitizeRecurrence({ ...rec, daysOfWeek: nextDays }));
  };

  const summary = formatRecurrenceLabel(rec);

  return (
    <div
      className={`rounded-xl border border-[#E4E0D5] dark:border-[#2C3730] bg-[#FAF8F3] dark:bg-[#171E1A] ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D574F] dark:text-[#B4C0B6]">
          <Repeat className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
          Repetición / Tarea periódica
        </label>
        {active && summary && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-full">
            <Repeat className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" />
            {summary}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FREQUENCY_OPTIONS.map((opt) => {
          const isSelected = rec.frequency === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => handleFrequencyChange(opt.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-60 ${
                isSelected
                  ? 'bg-[#567A60] text-white border-[#567A60] shadow-xs'
                  : 'bg-white dark:bg-[#1C241F] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {active && (
        <div className="space-y-3 pt-1 border-t border-[#E4E0D5] dark:border-[#2C3730]">
          {rec.frequency === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Repetir cada</span>
              <input
                type="number"
                min={1}
                max={365}
                value={rec.interval}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    sanitizeRecurrence({
                      ...rec,
                      interval: Math.min(365, Math.max(1, Number(e.target.value) || 1)),
                    })
                  )
                }
                aria-label="Intervalo de repetición"
                className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60] disabled:opacity-60"
              />
              <select
                value={rec.customUnit}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    sanitizeRecurrence({
                      ...rec,
                      customUnit: e.target.value as RecurrenceCustomUnit,
                    })
                  )
                }
                aria-label="Unidad de tiempo de repetición"
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60] disabled:opacity-60"
              >
                <option value="days">{rec.interval === 1 ? 'día' : 'días'}</option>
                <option value="weeks">{rec.interval === 1 ? 'semana' : 'semanas'}</option>
                <option value="months">{rec.interval === 1 ? 'mes' : 'meses'}</option>
                <option value="years">{rec.interval === 1 ? 'año' : 'años'}</option>
              </select>
            </div>
          )}

          {showWeekdays && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">
                Días de la semana (opcional · si no elegís, repite el mismo día):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS_ES.map((wd) => {
                  const chosen = rec.daysOfWeek.includes(wd.day);
                  return (
                    <button
                      key={wd.day}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleWeekday(wd.day)}
                      title={wd.label}
                      className={`w-8 h-8 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-60 ${
                        chosen
                          ? 'bg-[#2E4836] text-white border-[#2E4836]'
                          : 'bg-white dark:bg-[#1C241F] text-[#28312A] dark:text-[#D5DDD6] border-[#DDD8CA] dark:border-[#344139] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]'
                      }`}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">
                Finaliza el (opcional):
              </label>
              <input
                type="date"
                value={rec.endDate}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    sanitizeRecurrence({
                      ...rec,
                      endDate: e.target.value,
                    })
                  )
                }
                aria-label="Fecha límite de repetición"
                className="px-2.5 py-1 text-xs font-mono bg-white dark:bg-[#1C241F] border border-[#DDD8CA] dark:border-[#344139] rounded-lg focus:outline-none focus:border-[#567A60] disabled:opacity-60"
              />
              {rec.endDate && !disabled && (
                <button
                  type="button"
                  onClick={() =>
                    onChange(sanitizeRecurrence({ ...rec, endDate: '' }))
                  }
                  className="p-1 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF]"
                  title="Sin fecha fin"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
              Al completar esta tarea, se creará automáticamente la próxima repetición.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
