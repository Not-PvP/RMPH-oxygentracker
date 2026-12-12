const KEY = 'cmc-token'
export const getToken = () => { try { return sessionStorage.getItem(KEY) } catch { return null } }
export const setToken = (t) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY) } catch {} }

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
  addUnmatched: (record) => call('POST', '/api/unmatched', record),
  matchUnmatched: (id, recordId) => call('PUT', '/api/unmatched', { id, recordId }),
  putSettings: (body) => call('PUT', '/api/settings', body),
}