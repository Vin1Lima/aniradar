import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/big-shoulders-display'
import '@fontsource-variable/figtree'
import { initAndroid } from './lib/android'
import './styles.css'

// no Android a ponte nativa precisa estar pronta antes das telas (helper.ts lê o endereço ao carregar)
void initAndroid()
  .catch(() => {})
  .then(() => import('./App'))
  .then(({ default: App }) =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
