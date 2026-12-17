import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// In development or if stale service workers exist in the browser, unregister them to avoid caching issues
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    import('virtual:pwa-register').then(({ registerSW }) => {
      registerSW({ immediate: true });
    }).catch(() => {});
  } else {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const r of registrations) {
        r.unregister();
      }
    }).catch(() => {});
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  try {
    const root = createRoot(rootElement);
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  } catch (err) {
    console.error('Fatal initialization error:', err);
    rootElement.innerHTML = `
      <div style="min-height: 100vh; background-color: #080a0f; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; font-family: sans-serif; text-align: center;">
        <h2 style="font-size: 1.25rem; font-weight: bold; margin-bottom: 8px;">Uygulama Başlatılamadı</h2>
        <p style="color: #a8a29e; font-size: 0.875rem; margin-bottom: 16px;">Önbellek temizlenerek yeniden başlatılabilir.</p>
        <button onclick="localStorage.clear(); sessionStorage.clear(); window.location.reload();" style="padding: 10px 20px; border-radius: 12px; background-color: #e11d48; color: white; border: none; font-weight: bold; cursor: pointer;">
          Önbelleği Temizle ve Yeniden Yükle
        </button>
      </div>
    `;
  }
}
