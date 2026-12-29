import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../lib/theme';

interface ThemeSelectorProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
  compact?: boolean;
  className?: string;
}

const OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'light', label: 'Claro', title: 'Tema claro', icon: Sun },
  { id: 'dark', label: 'Oscuro', title: 'Tema oscuro', icon: Moon },
  { id: 'system', label: 'Sistema', title: 'Tema del sistema', icon: Monitor },
];

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  preference,
  onChange,
  compact = false,
  className = '',
}) => {
  return (
    <div
      role="group"
      aria-label="Seleccionar tema de apariencia"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#EFECE4] dark:bg-[#232D27] border border-[#DDD8CA] dark:border-[#344139] ${className}`}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={opt.title}
            aria-label={opt.title}
            aria-pressed={active}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              compact ? 'px-2 py-1.5 text-xs' : 'flex-1 px-2.5 py-1.5 text-xs'
            } ${
              active
                ? 'bg-white dark:bg-[#141B16] text-[#121814] dark:text-[#F1F4F1] font-bold shadow-xs'
                : 'text-[#364038] dark:text-[#B4C0B6] font-semibold hover:text-[#121814] dark:hover:text-[#F1F4F1]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            {!compact && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
