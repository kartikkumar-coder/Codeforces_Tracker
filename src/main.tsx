import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import '@/features/appearance/styles/atmosphere.css'
import '@/app/styles/workspace.css'
import '@/features/public/public.css'
import '@/features/appearance/styles/appearance-studio.css'
import '@/app/styles/motion.css'
import '@/features/notifications/styles/notifications.css'
import App from '@/app/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
