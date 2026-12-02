import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { UiModeProvider } from './utils/uiMode';

/**
 * @file src/main.tsx
 * @brief React application bootstrapper for the Visual Studio 2026 web shell.
 */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiModeProvider>
      <App />
    </UiModeProvider>
  </StrictMode>,
);
