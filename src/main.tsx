import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/atmosphere.css'
import './styles/workspace.css'
import './styles/appearance-studio.css'
import './styles/motion.css'
import './styles/notifications.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
