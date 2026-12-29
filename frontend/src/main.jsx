import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

import authService from './services/authService';

sessionStorage.removeItem('token');
sessionStorage.removeItem('user');

async function start() {
  try {
    await authService.restore();
  } catch (error) {
    if (error.response?.status !== 401) console.warn('Unable to restore session');
  }
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
