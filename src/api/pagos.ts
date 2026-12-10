import { API_URL } from '../config'
import { openWompiWebCheckout } from './sistecontact'

export type AvReferenciaPagoEstado = 'pendiente' | 'pagado' | 'cancelado'

export type AvReferenciaPagoConstancia = {
  numero: string
  referenciaPago: string
  transaccionWompi: string | null
  concepto: string | null
  valor: number
  estado: string
  mensaje: string
}

export type AvReferenciaPago = {
  id: string
  codigo: string
  concepto: string | null
  valor: number
  estado: AvReferenciaPagoEstado | string
  clienteNombre: string | null
  clienteEmail: string | null
  clienteTelefono: string | null
  notas: string | null
  wompiReference: string | null
  wompiTransactionId: string | null
  wompiStatus: string | null
  pagadoEn: string | null
  constancia: AvReferenciaPagoConstancia | null
  creadoEn: string | null
  actualizadoEn: string | null
  createdBy: string | null
  createdByNombre: string | null
}

export type PagosPublicReferencia = {
  codigo: string
  concepto: string | null
  valor: number
  estado: string
  clienteNombre: string | null
  pagadoEn: string | null
  wompiTransactionId: string | null
  constancia: AvReferenciaPagoConstancia | null
}

export type WompiCheckout = {
  publicKey: string
  currency: string
  amountInCents: number
  reference: string
  integrity: string
  redirectUrl?: string | null
  customerEmail?: string | null
}

async function parseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string }
    if (data?.error) return data.error
  } catch {
    /* ignore */
  }
  return `Error ${response.status}`
}

async function publicFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  if (!response.ok) {
    throw new Error(await parseError(response))
  }
  return (await response.json()) as T
}

async function authFetch<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  })
  if (!response.ok) {
    throw new Error(await parseError(response))
  }
  return (await response.json()) as T
}

export async function listAvReferenciasPago(token: string): Promise<AvReferenciaPago[]> {
  const data = await authFetch<{ referencias: AvReferenciaPago[] }>(
    '/api/audiovisual/ventas/referencias-pago',
    token,
  )
  return data.referencias
}

export async function createAvReferenciaPago(
  token: string,
  payload: {
    concepto: string
    valor: number
    clienteNombre?: string
    clienteEmail?: string
    clienteTelefono?: string
    notas?: string
  },
): Promise<AvReferenciaPago> {
  const data = await authFetch<{ referencia: AvReferenciaPago }>(
    '/api/audiovisual/ventas/referencias-pago',
    token,
    { method: 'POST', body: JSON.stringify(payload) },
  )
  return data.referencia
}

export async function updateAvReferenciaPago(
  token: string,
  id: string,
  payload: {
    estado?: 'pendiente' | 'cancelado'
    concepto?: string
    valor?: number
    clienteNombre?: string | null
    clienteEmail?: string | null
    clienteTelefono?: string | null
    notas?: string | null
  },
): Promise<AvReferenciaPago> {
  const data = await authFetch<{ referencia: AvReferenciaPago }>(
    `/api/audiovisual/ventas/referencias-pago/${encodeURIComponent(id)}`,
    token,
    { method: 'PATCH', body: JSON.stringify(payload) },
  )
  return data.referencia
}

export async function deleteAvReferenciaPago(token: string, id: string): Promise<void> {
  await authFetch(`/api/audiovisual/ventas/referencias-pago/${encodeURIComponent(id)}`, token, {
    method: 'DELETE',
  })
}

export async function syncAvReferenciaPago(
  token: string,
  id: string,
): Promise<{ synced: boolean; reason?: string | null; referencia: AvReferenciaPago }> {
  const data = await authFetch<{
    synced: boolean
    reason?: string | null
    referencia: AvReferenciaPago
  }>(`/api/audiovisual/ventas/referencias-pago/${encodeURIComponent(id)}/sync`, token, {
    method: 'POST',
  })
  return data
}

export async function lookupPagosReferencia(codigo: string): Promise<PagosPublicReferencia> {
  const data = await publicFetch<{ referencia: PagosPublicReferencia }>(
    `/api/pagos/referencias/${encodeURIComponent(codigo.trim())}`,
  )
  return data.referencia
}

export async function iniciarPagoReferencia(payload: {
  codigo: string
  email?: string
}): Promise<{
  mock?: boolean
  mensaje?: string
  alreadyPaid?: boolean
  referencia: PagosPublicReferencia
  constancia?: AvReferenciaPagoConstancia | null
  checkout: WompiCheckout | null
}> {
  return publicFetch('/api/pagos/iniciar', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function confirmarPagoReferencia(payload: {
  codigo?: string
  reference?: string
  transactionId?: string
}): Promise<{
  ok: boolean
  estado: string
  wompiStatus?: string | null
  referencia: PagosPublicReferencia
  constancia: AvReferenciaPagoConstancia | null
}> {
  return publicFetch('/api/pagos/confirmar', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export { openWompiWebCheckout }
