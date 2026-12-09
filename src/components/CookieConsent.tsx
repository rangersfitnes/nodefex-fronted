import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  acceptAllConsent,
  acceptEssentialOnly,
  clearOptionalCookies,
  hasDecidedConsent,
  readConsent,
  saveConsent,
  type CookieConsentState,
} from '../utils/cookies'
import { Shield, X } from '../icons'

const OPTIONAL_COOKIE_NAMES = ['nodefex_pref_ref', 'nodefex_ui']

type Props = {
  /** Ancla a privacidad en landing (#legal) o ruta absoluta. */
  privacyHref?: string
}

export function CookieConsent({ privacyHref = '/#legal' }: Props) {
  const location = useLocation()
  const isAdmin = location.pathname.startsWith('/admin')
  const [visible, setVisible] = useState(false)
  const [openPrefs, setOpenPrefs] = useState(false)
  const [functional, setFunctional] = useState(false)
  const [analytics, setAnalytics] = useState(false)
  const [dataProcessing, setDataProcessing] = useState(true)

  useEffect(() => {
    if (isAdmin) {
      setVisible(false)
      return
    }
    if (!hasDecidedConsent()) {
      setVisible(true)
      return
    }
    const current = readConsent()
    if (current) {
      setFunctional(current.functional)
      setAnalytics(current.analytics)
      setDataProcessing(current.dataProcessing)
    }
  }, [isAdmin])

  function applyAndClose(next: CookieConsentState) {
    if (!next.functional && !next.analytics) {
      clearOptionalCookies(OPTIONAL_COOKIE_NAMES)
    }
    setVisible(false)
    setOpenPrefs(false)
  }

  function handleAcceptAll() {
    applyAndClose(acceptAllConsent())
  }

  function handleEssential() {
    applyAndClose(acceptEssentialOnly())
  }

  function handleSavePrefs() {
    applyAndClose(
      saveConsent({
        functional,
        analytics,
        dataProcessing,
      }),
    )
  }

  if (!visible) {
    if (isAdmin) return null
    return (
      <button
        type="button"
        className="nf-cookie-reopen"
        onClick={() => {
          const current = readConsent()
          if (current) {
            setFunctional(current.functional)
            setAnalytics(current.analytics)
            setDataProcessing(current.dataProcessing)
          }
          setOpenPrefs(true)
          setVisible(true)
        }}
        aria-label="Administrar cookies y datos"
      >
        Cookies
      </button>
    )
  }

  return (
    <div className="nf-cookie-banner" role="dialog" aria-modal="false" aria-labelledby="nf-cookie-title">
      <div className="nf-cookie-banner-inner">
        <div className="nf-cookie-banner-copy">
          <div className="nf-cookie-banner-title-row">
            <Shield size={18} strokeWidth={2} aria-hidden />
            <h2 id="nf-cookie-title">Cookies y tratamiento de datos</h2>
          </div>
          <p>
            Usamos cookies esenciales para seguridad y el flujo de pagos. Con tu permiso también
            podemos usar cookies funcionales/analíticas y tratar datos personales (por ejemplo
            correo de recibo) conforme a la{' '}
            {privacyHref.startsWith('/') ? (
              <Link to={privacyHref}>política de privacidad</Link>
            ) : (
              <a href={privacyHref}>política de privacidad</a>
            )}{' '}
            y la Ley 1581 de 2012 (Colombia).
          </p>
        </div>

        {openPrefs ? (
          <div className="nf-cookie-prefs">
            <label className="nf-cookie-pref">
              <input type="checkbox" checked disabled readOnly />
              <span>
                <strong>Esenciales</strong>
                <small>Sesión, seguridad y preferencia de consentimiento. Siempre activas.</small>
              </span>
            </label>
            <label className="nf-cookie-pref">
              <input
                type="checkbox"
                checked={functional}
                onChange={(e) => setFunctional(e.target.checked)}
              />
              <span>
                <strong>Funcionales</strong>
                <small>Recordar preferencias de interfaz y referencias de pago recientes.</small>
              </span>
            </label>
            <label className="nf-cookie-pref">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />
              <span>
                <strong>Analíticas</strong>
                <small>Medición agregada para mejorar el sitio (sin vender datos).</small>
              </span>
            </label>
            <label className="nf-cookie-pref">
              <input
                type="checkbox"
                checked={dataProcessing}
                onChange={(e) => setDataProcessing(e.target.checked)}
              />
              <span>
                <strong>Tratamiento de datos</strong>
                <small>
                  Autoriza el uso de datos de contacto para soporte, pagos y constancias.
                </small>
              </span>
            </label>
            <div className="nf-cookie-actions">
              <button type="button" className="btn-secondary" onClick={handleEssential}>
                Solo esenciales
              </button>
              <button type="button" className="btn-primary" onClick={handleSavePrefs}>
                Guardar preferencias
              </button>
            </div>
          </div>
        ) : (
          <div className="nf-cookie-actions">
            <button type="button" className="btn-secondary" onClick={() => setOpenPrefs(true)}>
              Configurar
            </button>
            <button type="button" className="btn-secondary" onClick={handleEssential}>
              Solo esenciales
            </button>
            <button type="button" className="btn-primary" onClick={handleAcceptAll}>
              Aceptar todo
            </button>
          </div>
        )}

        <button
          type="button"
          className="nf-cookie-dismiss"
          aria-label="Cerrar y dejar solo esenciales"
          onClick={handleEssential}
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}
