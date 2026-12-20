import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initParentScrollBridge } from './utils/haptics';

initParentScrollBridge();

// Sync theme with system preference
if (typeof window !== 'undefined' && window.matchMedia) {
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = (isDark: boolean) => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  };
  applyTheme(darkQuery.matches);
  darkQuery.addEventListener('change', (e) => applyTheme(e.matches));
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
