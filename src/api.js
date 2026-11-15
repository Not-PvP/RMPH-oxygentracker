const KEY = 'rmph-token'
// sessionStorage: the password is asked again whenever the tab or browser is closed
export const getToken = () => { try { return sessionStorage.getItem(KEY) } catch { return null } }
export const setToken = (t) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY) } catch { /* ignore */ } }

async function call(method, url, body) {
  const token = getToken()
  const res = await fetch(url, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) { const e = new Error(data.error || `Request failed (${method} ${url} → ${res.status})`); e.status = res.status; throw e }
  return data
}

export const api = {
  login: (password) => call('POST', '/api/login', { password }),
  state: () => call('GET', '/api/state'),
  addRecords: (records) => call('POST', '/api/records', { records }),
  updateRecords: (ids, patch) => call('PATCH', '/api/records', { ids, patch }),
  removeRecord: (id) => call('DELETE', `/api/records?id=${id}`),
  putDaily: (body) => call('PUT', '/api/daily', body),
  putAbg: (body) => call('PUT', '/api/abg', body),
  putSettings: (body) => call('PUT', '/api/settings', body),
}