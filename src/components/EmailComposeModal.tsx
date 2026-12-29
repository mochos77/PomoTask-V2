import React, { useEffect, useState } from 'react';
import { X, Mail } from 'lucide-react';

interface EmailComposeModalProps {
  open: boolean;
  defaultTo: string;
  defaultSubject: string;
  defaultBody: string;
  onClose: () => void;
  onReviewAndConfirm: (draft: { to: string; subject: string; body: string }) => void;
}

export const EmailComposeModal: React.FC<EmailComposeModalProps> = ({
  open,
  defaultTo,
  defaultSubject,
  defaultBody,
  onClose,
  onReviewAndConfirm,
}) => {
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);

  useEffect(() => {
    if (open) {
      setTo(defaultTo);
      setSubject(defaultSubject);
      setBody(defaultBody);
    }
  }, [open, defaultTo, defaultSubject, defaultBody]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim() || !subject.trim() || !body.trim()) return;
    onReviewAndConfirm({ to: to.trim(), subject: subject.trim(), body: body.trim() });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#121814] dark:text-[#F1F4F1]">
            <Mail className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
            <h3 className="font-display text-base font-bold">Enviar notificación por Gmail</h3>
          </div>
          <button type="button" onClick={onClose} className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Destinatario (correo)</label>
            <input
              type="email"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="persona@empresa.com"
              className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Asunto</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Mensaje</label>
            <textarea
              rows={5}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#EFECE4] dark:border-[#27322B]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] shadow-sm"
            >
              Revisar y confirmar envío
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
