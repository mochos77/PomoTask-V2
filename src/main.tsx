import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <Suspense fallback={<p role="status" className="p-6">Cargando vista…</p>}>
      <App />
    </Suspense>
  </ErrorBoundary>
);
