import './polyfills'
import './tv.css'
import { tv } from './setup'
import { createRoot } from 'react-dom/client'
import TvApp from './TvApp'

createRoot(document.getElementById('root')!).render(<TvApp tv={tv} />)
