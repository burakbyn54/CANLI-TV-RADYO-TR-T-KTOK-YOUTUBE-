import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application error caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#080a0f] text-stone-100 p-6">
          <div className="max-w-md w-full rounded-3xl border border-white/10 bg-[#121621] p-6 text-center shadow-2xl space-y-4">
            <h1 className="text-xl font-extrabold text-white">Bir şeyler ters gitti</h1>
            <p className="text-sm text-stone-300">
              Uygulama beklenmeyen bir durumla karşılaştı. Sayfayı yenileyebilir veya önbelleği temizleyip yeniden başlatabilirsiniz.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm cursor-pointer transition"
              >
                Sayfayı Yenile
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.clear();
                    sessionStorage.clear();
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm cursor-pointer transition"
              >
                Önbelleği Temizle
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
