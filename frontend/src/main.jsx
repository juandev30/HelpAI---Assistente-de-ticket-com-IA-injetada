import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './styles/global.css'
import AdminLayout, { AdminOnly } from './components/AdminLayout'
import Login from './pages/Login'
import Users from './pages/Users'
import { ToastProvider } from './components/ui'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import ActivityPage from './pages/ActivityPage'
import Knowledge from './pages/Knowledge'
import Orders from './pages/Orders'
import CustomerPortal from './pages/customer/CustomerPortal'
import CustomerTicket from './pages/customer/CustomerTicket'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<CustomerPortal />} />
          <Route path="/suporte/:number" element={<CustomerTicket />} />
          <Route path="/admin/login" element={<Login />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="atendimento" element={<Inbox />} />
            <Route path="atendimento/:number" element={<Inbox />} />
            <Route path="atividade" element={<ActivityPage />} />
            <Route path="conhecimento" element={<Knowledge />} />
            <Route path="pedidos" element={<Orders />} />
            <Route path="usuarios" element={<AdminOnly><Users /></AdminOnly>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  </React.StrictMode>,
)
