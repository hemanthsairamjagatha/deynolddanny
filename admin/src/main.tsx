import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/globals.css';
import App from './App';
import AdminErrorBoundary from './components/AdminErrorBoundary';

// Handle dynamic import chunk failures from Vite background preloading
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    console.warn('[Commerce OS] Vite dynamic import preload error caught. Refreshing page for latest assets...', event);
    const reloadKey = 'admin_chunk_reload_' + window.location.pathname;
    try {
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, 'true');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AdminErrorBoundary fallbackTitle="Commerce OS Initialization Error">
      <App />
    </AdminErrorBoundary>
  </React.StrictMode>,
);
