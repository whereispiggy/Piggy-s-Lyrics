import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './App'
if (location.hash === '#overlay') document.body.classList.add('overlay')
createRoot(document.getElementById('root')!).render(<App />)
