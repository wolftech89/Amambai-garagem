import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Registra o service worker do PWA para modo offline e atualização automática
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
