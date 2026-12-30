import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock3 } from 'lucide-react';
import TimeWheel, { Wheel } from './TimeWheel';

type Props = {
  label: string;
  className: string;
  disabled?: boolean;
} & (
  | {
      type: 'time';
      clearable?: boolean;
      value: string;
      onChange: (value: string) => void;
    }
  | {
      type: 'number';
      value: number;
      min: number;
      max: number;
      step?: number;
      onChange: (value: number) => void;
    }
);

export function WheelField(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  const step = props.type === 'number' ? (props.step ?? 1) : 1;
  const current =
    props.type === 'time' ? props.value || 'Sin hora' : props.value + ' min';
  function start() {
    setDraft(String(props.value || '09:00'));
    dialog.current?.showModal();
  }
  function commit() {
    dialog.current?.close();
    if (props.type === 'time') props.onChange(draft);
    else props.onChange(Number(draft));
  }
  return (
    <>
      <button
        type="button"
        className={props.className + ' wheel-trigger'}
        disabled={props.disabled}
        aria-label={props.label + ', ' + current}
        aria-haspopup="dialog"
        onClick={start}
      >
        {current}
        <Clock3 size={16} aria-hidden />
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="wheel-dialog"
          aria-label={props.label}
          onClose={() => setDraft('')}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (
              e.key === 'Enter' &&
              (e.target as HTMLElement).getAttribute('role') === 'spinbutton'
            ) {
              e.preventDefault();
              commit();
            }
          }}
        >
          <div>
            <header>
              <strong>{props.label}</strong>
              {props.type === 'time' && props.clearable !== false && (
                <button
                  type="button"
                  onClick={() => {
                    dialog.current?.close();
                    props.onChange('');
                  }}
                >
                  Limpiar
                </button>
              )}
            </header>
            {draft &&
              (props.type === 'time' ? (
                <TimeWheel
                  value={draft}
                  onChange={setDraft}
                  format="24h"
                  ariaLabel="Hora y minutos"
                  surfaceColor="transparent"
                  selectionColor="var(--stripe)"
                  inkColor="inherit"
                  rowHeight={44}
                  fontSize={26}
                />
              ) : (
                <div className="time-wheel duration-wheel">
                  <div className="tw-selection" />
                  <Wheel
                    label="Minutos"
                    bounded
                    rows={5}
                    height={44}
                    inertia={0.15}
                    settle={0.3}
                    disabled={false}
                    count={1 + Math.floor((props.max - props.min) / step)}
                    index={(Number(draft) - props.min) / step}
                    text={(i) => String(props.min + i * step)}
                    change={(i) => setDraft(String(props.min + i * step))}
                  />
                </div>
              ))}
            <footer>
              <button type="button" onClick={() => dialog.current?.close()}>
                Cancelar
              </button>
              <button type="button" onClick={commit}>
                Aceptar
              </button>
            </footer>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
