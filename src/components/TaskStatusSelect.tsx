import React from 'react';
import { ChevronDown } from 'lucide-react';
import { STATUS_META, type TaskStatus } from '../types/pomotask';

interface TaskStatusSelectProps {
  value: TaskStatus;
  onChange: (nextStatus: TaskStatus) => void | Promise<void>;
  disabled?: boolean;
  size?: 'xs' | 'sm';
  fullWidth?: boolean;
  ariaLabel?: string;
}

const EDITABLE_STATUSES: TaskStatus[] = ['pending', 'in_progress', 'in_review', 'completed'];

export const TaskStatusSelect: React.FC<TaskStatusSelectProps> = ({
  value,
  onChange,
  disabled = false,
  size = 'xs',
  fullWidth = false,
  ariaLabel = 'Cambiar estado de la tarea',
}) => {
  const st = STATUS_META[value] || STATUS_META.pending;
  const options = value === 'archived' ? [...EDITABLE_STATUSES, 'archived' as TaskStatus] : EDITABLE_STATUSES;

  const sizeClasses =
    size === 'sm'
      ? 'pl-2.5 pr-7 py-1 text-xs rounded-lg'
      : 'pl-2 pr-6 py-0.5 text-[11.5px] rounded-full';

  return (
    <span
      className={`relative inline-flex items-center shrink-0 ${fullWidth ? 'w-full' : 'max-w-full'}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <select
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => {
          e.stopPropagation();
          const next = e.target.value as TaskStatus;
          if (next !== value) {
            void Promise.resolve(onChange(next)).catch(() => {});
          }
        }}
        className={`appearance-none font-semibold border cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#567A60]/40 disabled:opacity-60 disabled:cursor-not-allowed ${
          fullWidth ? 'w-full' : ''
        } ${sizeClasses} ${st.bgClass} ${st.colorClass} ${st.borderClass}`}
      >
        {options.map((statusKey) => (
          <option
            key={statusKey}
            value={statusKey}
            className="bg-white text-[#121814] dark:bg-[#1C241F] dark:text-[#F1F4F1]"
          >
            {STATUS_META[statusKey].label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-1.5 ${
          size === 'sm' ? 'w-3.5 h-3.5' : 'w-3 h-3'
        } opacity-75 ${st.colorClass}`}
      />
    </span>
  );
};
