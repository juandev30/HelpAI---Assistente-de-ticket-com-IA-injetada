// Cliente HTTP da API REST. A chave da IA nunca passa pelo frontend.
const TOKEN_KEY = 'helpia.token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)
/** Avisado quando a sessão expira ou é revogada (o painel volta para o login). */
export const SESSION_EXPIRED = 'helpia:session-expired'
export class ApiError extends Error {
  constructor(message, status, errors = []) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

async function request(path, { method = 'GET', body, params } = {}) {
  let url = path
  if (params) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    if ([...qs].length) url += `?${qs}`
  }
  let res
  try {
    const headers = {}
    if (body) headers['Content-Type'] = 'application/json'
    const token = getToken()
    if (token && !path.startsWith('/api/public')) headers.Authorization = `Bearer ${token}`
    res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Não foi possível conectar ao servidor. Verifique se o backend está rodando.', 0)
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (res.status === 401 && !path.startsWith('/api/public') && path !== '/api/auth/login') {
    clearToken()
    window.dispatchEvent(new Event(SESSION_EXPIRED))
  }
  if (!res.ok) {
    throw new ApiError(data?.detail || `Erro ${res.status}`, res.status, data?.errors || [])
  }
  return data
}

export const api = {
  auth: {
    login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    me: () => request('/api/auth/me'),
    changePassword: (current_password, new_password) =>
      request('/api/auth/password', { method: 'POST', body: { current_password, new_password } }),
  },
  users: {
    list: () => request('/api/users'),
    create: (body) => request('/api/users', { method: 'POST', body }),
    update: (id, body) => request(`/api/users/${id}`, { method: 'PATCH', body }),
  },
  meta: () => request('/api/meta'),
  dashboard: (dias) => request('/api/dashboard', { params: { dias } }),
  activity: (limit = 80) => request('/api/activity', { params: { limit } }),

  tickets: (params) => request('/api/tickets', { params }),
  ticket: (n) => request(`/api/tickets/${n}`),
  createTicket: (body) => request('/api/tickets', { method: 'POST', body }),
  updateTicket: (n, body) => request(`/api/tickets/${n}`, { method: 'PATCH', body }),
  sendAgentMessage: (n, body) => request(`/api/tickets/${n}/messages`, { method: 'POST', body }),
  assign: (n) => request(`/api/tickets/${n}/assign`, { method: 'POST' }),
  release: (n) => request(`/api/tickets/${n}/release`, { method: 'POST' }),
  reprocess: (n) => request(`/api/tickets/${n}/reprocess`, { method: 'POST' }),

  knowledge: () => request('/api/knowledge'),
  saveKnowledge: (item) =>
    item.id ? request(`/api/knowledge/${item.id}`, { method: 'PUT', body: item }) : request('/api/knowledge', { method: 'POST', body: item }),
  deleteKnowledge: (id) => request(`/api/knowledge/${id}`, { method: 'DELETE' }),
  menu: () => request('/api/menu'),
  saveMenuItem: (item) =>
    item.id ? request(`/api/menu/${item.id}`, { method: 'PUT', body: item }) : request('/api/menu', { method: 'POST', body: item }),
  deleteMenuItem: (id) => request(`/api/menu/${id}`, { method: 'DELETE' }),
  orders: () => request('/api/orders'),
  updateOrder: (code, status) => request(`/api/orders/${code}`, { method: 'PATCH', body: { status } }),

  public: {
    meta: () => request('/api/public/meta'),
    open: (body) => request('/api/public/tickets', { method: 'POST', body }),
    ticket: (n, contact) => request(`/api/public/tickets/${n}/lookup`, { method: 'POST', body: { contact } }),
    send: (n, contact, content) => request(`/api/public/tickets/${n}/messages`, { method: 'POST', body: { contact, content } }),
  },
}
