import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

// Add each design here and scope its CSS to html[data-design="..."].
const designs = [
  {
    id: 'aurora',
    name: 'Aurora',
    subtitle: 'Pasteles luminosos',
    swatch: 'linear-gradient(135deg,#c6a7f2,#b8dcfa,#82dfb8)',
  },
  {
    id: 'editorial',
    name: 'Editorial',
    subtitle: 'Cuaderno y tinta',
    swatch: 'linear-gradient(135deg,#4a7056 35%,#fcfaf5 35% 68%,#cf634d 68%)',
  },
  {
    id: 'submarino',
    name: 'Submarino',
    subtitle: 'Observatorio marino',
    swatch: 'linear-gradient(135deg,#061d37,#14708f,#67ffe2)',
  },
];

type MenuCoords = {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
};

export function VisualTheme({ uid }: { uid?: string }) {
  const key = uid ? 'pomotask_design:' + uid : 'pomotask_login_design';
  const [design, setDesign] = useState(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('tema')?.toLowerCase();
      const urlMatch = fromUrl ? designs.find((item) => item.id === fromUrl) : undefined;
      if (urlMatch) return urlMatch;
      const saved = localStorage.getItem(key);
      return designs.find((item) => item.id === saved) ?? designs[0];
    } catch {
      return designs[0];
    }
  });

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, designs.findIndex((item) => item.id === design.id)),
  );
  const [coords, setCoords] = useState<MenuCoords>({ left: 12, width: 224, top: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.design = design.id;
    try {
      localStorage.setItem(key, design.id);
      if (uid) localStorage.setItem('pomotask_login_design', design.id);
    } catch {
      // Keep the current design in memory when storage is unavailable.
    }
    return () => {
      delete root.dataset.design;
    };
  }, [design, key, uid]);

  const positionMenu = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 224);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < 210 && rect.top > 210) {
      setCoords({ left, width: menuWidth, bottom: window.innerHeight - rect.top + 8 });
    } else {
      setCoords({ left, width: menuWidth, top: rect.bottom + 8 });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    positionMenu();
    setActiveIndex(Math.max(0, designs.findIndex((item) => item.id === design.id)));
  }, [open, positionMenu, design.id]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((idx) => (idx + 1) % designs.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((idx) => (idx - 1 + designs.length) % designs.length);
      } else if (event.key === 'Enter' || event.key === ' ') {
        const focusedInsideMenu = menuRef.current?.contains(document.activeElement);
        if (!focusedInsideMenu) {
          event.preventDefault();
          const chosen = designs[activeIndex];
          if (chosen) setDesign(chosen);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    const handleViewport = () => setOpen(false);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleViewport);
    window.addEventListener('scroll', handleViewport, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleViewport);
      window.removeEventListener('scroll', handleViewport, true);
    };
  }, [open, activeIndex]);

  const selectDesign = (item: (typeof designs)[number]) => {
    setDesign(item);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="visual-theme">
      <button
        ref={triggerRef}
        type="button"
        className="visual-theme-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Tema visual"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="visual-theme-swatch" style={{ background: design.swatch }} aria-hidden="true" />
        <span className="visual-theme-label">Tema</span>
        <strong className="visual-theme-current">{design.name}</strong>
        <ChevronDown
          size={14}
          className="visual-theme-chevron"
          data-open={open || undefined}
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Elegir tema visual"
            className="visual-theme-menu"
            style={{
              left: coords.left,
              width: coords.width,
              ...(coords.top !== undefined ? { top: coords.top } : { bottom: coords.bottom }),
            }}
          >
            {designs.map((item, idx) => {
              const selected = item.id === design.id;
              const focused = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-focused={focused || undefined}
                  className="visual-theme-option"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectDesign(item)}
                >
                  <span
                    className="visual-theme-option-swatch"
                    style={{ background: item.swatch }}
                    aria-hidden="true"
                  />
                  <span className="visual-theme-option-text">
                    <b>{item.name}</b>
                    <small>{item.subtitle}</small>
                  </span>
                  {selected && (
                    <Check size={15} className="visual-theme-check" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
