import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocurrió un error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Pomotask ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMsg = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.operationType) {
          friendlyMsg = `Error de permisos o conexión en Firestore (${parsed.operationType} en ${parsed.path || 'colección'}): ${parsed.error}`;
        }
      } catch {
        // Keep original message
      }

      return (
        <div className="min-h-screen bg-[#F7F5EE] dark:bg-[#111613] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#9E3E2B] dark:text-[#F4A696]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-[#121814] dark:text-[#F1F4F1]">Se produjo un inconveniente en Pomotask</h2>
            </div>
            <p className="text-sm text-[#3E4840] dark:text-[#B4C0B6] leading-relaxed break-words">{friendlyMsg}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#567A60] rounded-lg hover:bg-[#486851] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Recargar Pomotask
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
