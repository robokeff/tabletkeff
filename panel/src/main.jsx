import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './style.css'
import { watchWindow } from './errlog.js'

watchWindow()

createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/tabletkeff/sw.js', { scope: '/tabletkeff/' }).catch(() => {}))
}
