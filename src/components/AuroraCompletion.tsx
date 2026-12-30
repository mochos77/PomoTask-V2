import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

export function AuroraCompletion({ title, dismiss }: { title: string; dismiss: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(dismiss, 2300);
    return () => window.clearTimeout(timer);
  }, [dismiss]);

  return createPortal(
    <div className="auroraSuccess" role="status">
      <span aria-hidden="true"><Check size={34} strokeWidth={3} /></span>
      <strong>¡Tarea completada!</strong>
      <small>{title}</small>
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} aria-hidden="true" style={{ rotate: i * 22.5 + 'deg' }} />
      ))}
    </div>,
    document.body,
  );
}
