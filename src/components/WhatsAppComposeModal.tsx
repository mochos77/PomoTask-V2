import React, { useEffect, useState } from 'react';
import { X, MessageCircle, ExternalLink, Copy, Check, AlertCircle, Smartphone } from 'lucide-react';
import {
  buildWhatsAppApiUrl,
  buildWhatsAppMeUrl,
  buildWhatsAppMobileAppUrl,
  buildWhatsAppWebUrl,
  isMobileDevice,
  sanitizeWhatsAppPhone,
} from '../lib/collaboratorUtils';

interface WhatsAppComposeModalProps {
  open: boolean;
  recipientName: string;
  defaultPhone: string;
  defaultMessage: string;
  contextLabel?: string;
  onClose: () => void;
}

export const WhatsAppComposeModal: React.FC<WhatsAppComposeModalProps> = ({
  open,
  recipientName,
  defaultPhone,
  defaultMessage,
  contextLabel,
  onClose,
}) => {
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState(defaultMessage);
  const [copied, setCopied] = useState(false);
  const [isMobile, setIsMobile] = useState(() => isMobileDevice());

  useEffect(() => {
    if (open) {
      setPhone(defaultPhone || '');
      setMessage(defaultMessage || '');
      setCopied(false);
      setIsMobile(isMobileDevice());
    }
  }, [open, defaultPhone, defaultMessage]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsMobile(isMobileDevice());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!open) return null;

  const digits = sanitizeWhatsAppPhone(phone);
  const hasPhone = digits.length >= 6;
  const waWebUrl = buildWhatsAppWebUrl(phone, message);
  const waMeUrl = buildWhatsAppMeUrl(phone, message);
  const waMobileAppUrl = buildWhatsAppMobileAppUrl(phone, message);
  const waApiUrl = buildWhatsAppApiUrl(phone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] text-[#2D5238] dark:text-[#9FD3AD] flex items-center justify-center shrink-0">
              {isMobile ? (
                <Smartphone className="w-4 h-4" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1] truncate">
                {isMobile ? 'Enviar por app de WhatsApp' : 'Enviar por WhatsApp Web'}
              </h3>
              <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] truncate">
                {contextLabel || `Para ${recipientName || 'colaborador'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] p-1"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
                Número de celular (con código de país, sin + ni espacios)
              </label>
              {digits && (
                <span className="font-mono text-xs text-[#567A60] dark:text-[#86BF96]">+{digits}</span>
              )}
            </div>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. +54 9 381 555 1234"
              className="w-full px-3.5 py-2 text-xs font-mono bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
            {!hasPhone && (
              <p className="flex items-center gap-1.5 text-xs text-[#7C5C29] dark:text-[#ECC788] bg-[#FAF3E5] dark:bg-[#2E2518] border border-[#EADAB8] dark:border-[#524227] rounded-xl px-3 py-1.5 mt-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {isMobile
                  ? 'Ingresá un número con código de país (ej. 549381...) o abrí la app de WhatsApp para elegir el contacto.'
                  : 'Ingresá un número con código de país (ej. 549381...) o abrí WhatsApp Web para elegir el contacto manualmente.'}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">Mensaje</label>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#567A60] dark:text-[#86BF96] hover:text-[#34593F] dark:hover:text-[#BCE4C7]"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copiado' : 'Copiar texto'}
              </button>
            </div>
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
          </div>

          <div className="pt-3 border-t border-[#EFECE4] dark:border-[#27322B] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
            >
              Cerrar
            </button>
            {isMobile ? (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waMobileAppUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE9E0] dark:hover:bg-[#294031]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Enlace directo app
                </a>
                <a
                  href={waApiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2E6B47] rounded-xl hover:bg-[#235437] shadow-sm"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Abrir app WhatsApp
                </a>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waMeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#34593F] dark:text-[#9FD3AD] bg-[#E8F1EB] dark:bg-[#1D2E23] border border-[#C7DEC9] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE9E0] dark:hover:bg-[#294031]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir vía wa.me
                </a>
                <a
                  href={waWebUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2E6B47] rounded-xl hover:bg-[#235437] shadow-sm"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Abrir WhatsApp Web
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
