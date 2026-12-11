import { prepareStorage } from './services/transfer'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AppProvider } from './store/AppStore'

import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/layout.css'
import './styles/map.css'
import './styles/pages.css'
import './styles/product.css'

/* 支持子路径部署（如 GitHub Pages 的 /campus_map/）：浏览器路由自动带上 base */
const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '')

const root = ReactDOM.createRoot(document.getElementById('root')!)
prepareStorage().then(()=>root.render(
  <React.StrictMode>
    <BrowserRouter basename={routerBase || undefined}>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
)).catch(error=>root.render(<p role="alert">{String(error)}</p>))
