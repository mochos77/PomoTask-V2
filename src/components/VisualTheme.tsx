import { useLayoutEffect, useState } from 'react';

// Add each design here and scope its CSS to html[data-design="..."].
const designs = [
  { id: 'aurora', name: 'Aurora', swatch: 'linear-gradient(125deg,#c0a2ed,#b8dcfa,#82dabe)' },
  { id: 'editorial', name: 'Editorial', swatch: 'linear-gradient(120deg,#5d745f 38%,#faf6ea 38% 68%,#bd705a 68%)' },
  { id: 'submarino', name: 'Submarino', swatch: 'linear-gradient(130deg,#061d37,#167796,#67ffe2)' },
];

export function VisualTheme({ uid }: { uid?: string }) {
  const key = uid ? 'pomotask_design:' + uid : 'pomotask_login_design';
  const [design, setDesign] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return designs.find(item => item.id === saved) ?? designs[0];
    } catch {
      return designs[0];
    }
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.design = design.id;
    try {
      localStorage.setItem(key, design.id);
      if (uid) localStorage.setItem('pomotask_login_design', design.id);
    } catch {
      // Keep the current design in memory when storage is unavailable.
    }
    return () => { delete root.dataset.design; };
  }, [design, key]);

  return (
    <label className="visual-theme">
      <span style={{ background: design.swatch }} />
      Tema
      <select aria-label="Tema visual" value={design.id} onChange={event => {
        const next = designs.find(item => item.id === event.target.value);
        if (next) setDesign(next);
      }}>
        {designs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}
