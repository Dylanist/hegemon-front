// Latin subsets only; the handful of kanji fall back to the system's Japanese fonts.
import '@fontsource/shippori-mincho-b1/latin-500.css';
import '@fontsource/shippori-mincho-b1/latin-ext-500.css';
import '@fontsource/shippori-mincho-b1/latin-700.css';
import '@fontsource/shippori-mincho-b1/latin-ext-700.css';
import '@fontsource/shippori-mincho-b1/latin-800.css';
import '@fontsource/shippori-mincho-b1/latin-ext-800.css';
import '@fontsource/zen-kaku-gothic-new/latin-400.css';
import '@fontsource/zen-kaku-gothic-new/latin-ext-400.css';
import '@fontsource/zen-kaku-gothic-new/latin-500.css';
import '@fontsource/zen-kaku-gothic-new/latin-ext-500.css';
import '@fontsource/zen-kaku-gothic-new/latin-700.css';
import '@fontsource/zen-kaku-gothic-new/latin-ext-700.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getRunner } from './game/runner';
import { useUi } from './game/store';
import { App } from './ui/App';

// Debug handle for poking at a running game from the console during development.
if (import.meta.env.DEV) Object.assign(window, { hegemon: { getRunner, ui: useUi } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
