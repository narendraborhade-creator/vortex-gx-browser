import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = error.message || 'An unexpected browser error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && typeof parsed.error === 'string') {
        friendly = `Cloud sync permission or connection error (${parsed.operationType || 'sync'}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Vortex GX ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[#0B0C10] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#14161F] border border-white/[0.12] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-400/30 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-semibold text-white">
                  Vortex GX encountered an issue
                </h1>
                <p className="text-xs text-zinc-400">Your local tabs and settings remain safe.</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 bg-[#0B0C10] border border-white/[0.08] rounded-lg p-3 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="w-full h-9 rounded-lg bg-[#FA1E4E] hover:opacity-90 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-opacity"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Reload Vortex GX</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
