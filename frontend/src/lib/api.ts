const ADMIN_KEY = 'emb001.adminToken'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    let msg = res.statusText
    try {
      const j = await res.json()
      msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)
    } catch { /* not json */ }
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown, h?: Record<string, string>) => request<T>('POST', p, b ?? {}, h),
}

export const adminToken = {
  get: () => sessionStorage.getItem(ADMIN_KEY) ?? '',
  set: (t: string) => sessionStorage.setItem(ADMIN_KEY, t),
  clear: () => sessionStorage.removeItem(ADMIN_KEY),
}

export const admin = {
  get: <T>(p: string) => request<T>('GET', `/api/admin${p}`, undefined, { 'X-Admin-Token': adminToken.get() }),
  post: <T>(p: string, b?: unknown) => request<T>('POST', `/api/admin${p}`, b ?? {}, { 'X-Admin-Token': adminToken.get() }),
  del: <T>(p: string) => request<T>('DELETE', `/api/admin${p}`, undefined, { 'X-Admin-Token': adminToken.get() }),
}

export function fmt(v: unknown, digits = 3): string {
  if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return '—'
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return v.toLocaleString('en-GB')
    return Math.abs(v) >= 100 ? v.toFixed(1) : v.toPrecision(digits)
  }
  return String(v)
}
