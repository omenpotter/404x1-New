import '@/preview/storage.js'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import '@/index.css'
import '@/styles/design-system.css'

async function start() {
  // Private demo build only: install the in-browser backend before anything renders. Dead code in every other build.
  if (import.meta.env.VITE_PREVIEW_DEMO === 'true') {
    const { installDemoBackend } = await import('@/preview/install.js');
    await installDemoBackend();
  }
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}
start();
// Safety: if the app never reaches a page with the shared layout (error or sign-in states), do not leave the shell covering it.
setTimeout(() => document.getElementById('boot-shell')?.remove(), 12000);
