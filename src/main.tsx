import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Le routeur relie chaque URL à un écran : le bouton retour et le rafraîchissement fonctionnent. */}
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
