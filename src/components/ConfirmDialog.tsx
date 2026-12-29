import React from 'react';
import { ShieldAlert, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = 'Cancelar',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A]">
          <div className="flex items-center gap-2.5">
            <ShieldAlert
              className={`w-5 h-5 shrink-0 ${variant === 'danger' ? 'text-[#D45B43]' : 'text-[#567A60] dark:text-[#86BF96]'}`}
            />
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#121814] dark:text-[#F1F4F1]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] p-1 rounded-lg transition-colors"
            aria-label="Cerrar diálogo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-3">
          <p className="text-sm text-[#364038] dark:text-[#B9C5BB] leading-relaxed">{description}</p>
          {details && details.length > 0 && (
            <div className="bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl p-3 space-y-1.5 text-xs text-[#344037] dark:text-[#C5D1C7]">
              {details.map((line, i) => (
                <div key={i} className="break-words">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-[#FAF8F3] dark:bg-[#171E1A] border-t border-[#EFECE4] dark:border-[#27322B]">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-sm font-medium text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-60 ${
              variant === 'danger'
                ? 'bg-[#D45B43] hover:bg-[#BE4B34]'
                : 'bg-[#567A60] hover:bg-[#486851]'
            }`}
          >
            {loading ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
