/** Utilidades de cookies + consentimiento (Ley 1581 / cookies). */

export const CONSENT_COOKIE = 'nodefex_consent'
export const CONSENT_VERSION = 1

export type CookieConsentState = {
  version: number
  /** Siempre true: sesión de pago, preferencia de consentimiento, seguridad. */
  essential: true
  /** Preferencias de UI, recordar referencia, experiencia. */
  functional: boolean
  /** Medición / mejora (desactivado hasta aceptar). */
  analytics: boolean
  /** Tratamiento de datos personales no estrictamente necesarios. */
  dataProcessing: boolean
  decidedAt: string
}

const DEFAULT_ESSENTIAL: CookieConsentState = {
  version: CONSENT_VERSION,
  essential: true,
  functional: false,
  analytics: false,
  dataProcessing: false,
  decidedAt: '',
}

export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=([^;]*)`),
  )
  return match ? decodeURIComponent(match[1]) : null
}

export function setCookie(
  name: string,
  value: string,
  options: { days?: number; path?: string; sameSite?: 'Lax' | 'Strict' | 'None'; secure?: boolean } = {},
): void {
  if (typeof document === 'undefined') return
  const days = options.days ?? 365
  const path = options.path ?? '/'
  const sameSite = options.sameSite ?? 'Lax'
  const secure =
    options.secure ?? (typeof location !== 'undefined' && location.protocol === 'https:')
  const maxAge = Math.max(0, Math.floor(days * 86400))
  let cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; SameSite=${sameSite}`
  if (secure) cookie += '; Secure'
  document.cookie = cookie
}

export function deleteCookie(name: string, path = '/'): void {
  if (typeof document === 'undefined') return
  document.cookie = `${encodeURIComponent(name)}=; Path=${path}; Max-Age=0; SameSite=Lax`
}

export function readConsent(): CookieConsentState | null {
  try {
    const raw = getCookie(CONSENT_COOKIE)
    if (!raw) {
      const ls = localStorage.getItem(CONSENT_COOKIE)
      if (!ls) return null
      return normalizeConsent(JSON.parse(ls))
    }
    return normalizeConsent(JSON.parse(raw))
  } catch {
    return null
  }
}

function normalizeConsent(raw: unknown): CookieConsentState | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<CookieConsentState>
  if (data.version !== CONSENT_VERSION) return null
  return {
    version: CONSENT_VERSION,
    essential: true,
    functional: Boolean(data.functional),
    analytics: Boolean(data.analytics),
    dataProcessing: Boolean(data.dataProcessing),
    decidedAt: typeof data.decidedAt === 'string' ? data.decidedAt : new Date().toISOString(),
  }
}

export function saveConsent(partial: Omit<CookieConsentState, 'version' | 'essential' | 'decidedAt'> & {
  decidedAt?: string
}): CookieConsentState {
  const next: CookieConsentState = {
    version: CONSENT_VERSION,
    essential: true,
    functional: Boolean(partial.functional),
    analytics: Boolean(partial.analytics),
    dataProcessing: Boolean(partial.dataProcessing),
    decidedAt: partial.decidedAt || new Date().toISOString(),
  }
  const serialized = JSON.stringify(next)
  setCookie(CONSENT_COOKIE, serialized, { days: 365, sameSite: 'Lax' })
  try {
    localStorage.setItem(CONSENT_COOKIE, serialized)
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nodefex:consent', { detail: next }))
  }
  return next
}

export function acceptAllConsent(): CookieConsentState {
  return saveConsent({
    functional: true,
    analytics: true,
    dataProcessing: true,
  })
}

export function acceptEssentialOnly(): CookieConsentState {
  return saveConsent({
    functional: false,
    analytics: false,
    dataProcessing: false,
  })
}

export function hasDecidedConsent(): boolean {
  return readConsent() != null
}

export function canUseFunctionalCookies(): boolean {
  return Boolean(readConsent()?.functional)
}

export function canUseAnalyticsCookies(): boolean {
  return Boolean(readConsent()?.analytics)
}

/** Solo escribe cookies no esenciales si hay consentimiento funcional. */
export function setOptionalCookie(
  name: string,
  value: string,
  options?: { days?: number },
): boolean {
  if (!canUseFunctionalCookies()) return false
  setCookie(name, value, { days: options?.days ?? 180, sameSite: 'Lax' })
  return true
}

export function clearOptionalCookies(names: string[]): void {
  for (const name of names) deleteCookie(name)
}

export { DEFAULT_ESSENTIAL }
