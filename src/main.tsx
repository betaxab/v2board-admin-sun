import { tr } from '@/i18n'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/global.css'
import App from './App'

const container = document.getElementById('root')
if (!container) {
  throw new Error(tr('auth.missingRoot'))
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
