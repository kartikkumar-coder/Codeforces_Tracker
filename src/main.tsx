import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import './index.css'
import '@/features/appearance/styles/atmosphere.css'
import '@/app/styles/workspace.css'
import '@/features/public/public.css'
import '@/features/appearance/styles/appearance-studio.css'
import '@/app/styles/motion.css'
import '@/features/notifications/styles/notifications.css'
import App from '@/app/App'
import { initializePerformanceDiagnostics } from '@/shared/performance/diagnostics'

initializePerformanceDiagnostics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
