import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { formatCop } from '../api/administradores'
import {
  confirmarPagoReferencia,
  iniciarPagoReferencia,
  lookupPagosReferencia,
  openWompiWebCheckout,
  type AvReferenciaPagoConstancia,
  type PagosPublicReferencia,
} from '../api/pagos'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  CreditCard,
  Hexagon,
  LoaderCircle,
  Lock,
  Search,
  Shield,
} from '../icons'
import {
  canUseFunctionalCookies,
  getCookie,
  setOptionalCookie,
} from '../utils/cookies'

const PENDING_KEY = 'nodefex_pagos_pending_ref'
const PREF_REF_COOKIE = 'nodefex_pref_ref'

function normalizeCodigoInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function writePending(codigo: string) {
  try {
    sessionStorage.setItem(PENDING_KEY, codigo)
  } catch {
    /* ignore */
  }
  setOptionalCookie(PREF_REF_COOKIE, codigo, { days: 7 })
}

function readPending(): string | null {
  try {
    const fromSession = sessionStorage.getItem(PENDING_KEY)
    if (fromSession) return fromSession
  } catch {
    /* ignore */
  }
  if (canUseFunctionalCookies()) {
    return getCookie(PREF_REF_COOKIE)
  }
  return null
}

function clearPending() {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    /* ignore */
  }
}

function formatFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso))
}

function estadoLabel(estado: string): string {
  if (estado === 'pagado') return 'Pagado'
  if (estado === 'cancelado') return 'Cancelado'
  return 'Pendiente de pago'
}

export function PagosPublic() {
  const [searchParams] = useSearchParams()
  const refFromUrl = searchParams.get('ref') || searchParams.get('referencia') || ''
  const txFromUrl =
    searchParams.get('id') ||
    searchParams.get('transaction_id') ||
    searchParams.get('transactionId') ||
    ''

  const [codigoInput, setCodigoInput] = useState(() => normalizeCodigoInput(refFromUrl))
  const [email, setEmail] = useState('')
  const [dataAuth, setDataAuth] = useState(false)
  const [referencia, setReferencia] = useState<PagosPublicReferencia | null>(null)
  const [constancia, setConstancia] = useState<AvReferenciaPagoConstancia | null>(null)
  const [loading, setLoading] = useState(false)
  const [paying, setPaying] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [copied, setCopied] = useState(false)

  const isPaid = referencia?.estado === 'pagado' || Boolean(constancia)

  const constanciaTexto = useMemo(() => {
    if (!constancia && !referencia) return ''
    const c = constancia
    const r = referencia
    const lines = [
      'CONSTANCIA DE PAGO — NODEFEX TECHNOLOGY',
      `Referencia: ${c?.referenciaPago || r?.codigo || '—'}`,
      `Transacción Wompi: ${c?.transaccionWompi || r?.wompiTransactionId || '—'}`,
      `Concepto: ${c?.concepto || r?.concepto || '—'}`,
      `Valor: ${formatCop(c?.valor || r?.valor || 0)}`,
      `Estado: ${estadoLabel(c?.estado || r?.estado || 'pagado')}`,
      r?.pagadoEn ? `Fecha: ${formatFecha(r.pagadoEn)}` : null,
      c?.mensaje || null,
    ].filter(Boolean)
    return lines.join('\n')
  }, [constancia, referencia])

  async function loadReferencia(codigo: string) {
    const normalized = normalizeCodigoInput(codigo)
    if (!normalized) {
      setError('Ingresa la referencia de pago (ej. GP7K2M9XAB)')
      return
    }
    setLoading(true)
    setError('')
    setStatusMessage('')
    try {
      const data = await lookupPagosReferencia(normalized)
      setReferencia(data)
      setCodigoInput(data.codigo)
      if (data.estado === 'pagado') {
        setConstancia(data.constancia)
        setStatusMessage('Esta referencia ya fue pagada. Aquí tienes tu constancia.')
      } else {
        setConstancia(null)
      }
    } catch (err) {
      setReferencia(null)
      setConstancia(null)
      setError(err instanceof Error ? err.message : 'No se encontró la referencia')
    } finally {
      setLoading(false)
    }
  }

  async function confirmReturn(codigo: string, transactionId?: string) {
    setConfirming(true)
    setError('')
    try {
      const result = await confirmarPagoReferencia({
        codigo,
        transactionId: transactionId || undefined,
      })
      setReferencia(result.referencia)
      setConstancia(result.constancia)
      if (result.estado === 'pagado') {
        clearPending()
        setStatusMessage('Pago confirmado. Guarda tu constancia.')
      } else {
        setStatusMessage(
          `Estado Wompi: ${result.wompiStatus || result.estado}. Si acabas de pagar, espera unos segundos y vuelve a confirmar.`,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo confirmar el pago')
    } finally {
      setConfirming(false)
    }
  }

  useEffect(() => {
    const initial = normalizeCodigoInput(refFromUrl || readPending() || '')
    const txId = txFromUrl.trim()

    void (async () => {
      // Wompi a veces redirige solo con ?id= (sin ref). Confirmar por transacción.
      if (txId) {
        setConfirming(true)
        setError('')
        try {
          let lastEstado = ''
          for (let attempt = 0; attempt < 4; attempt += 1) {
            const result = await confirmarPagoReferencia({
              codigo: initial || undefined,
              transactionId: txId,
            })
            setReferencia(result.referencia)
            setCodigoInput(result.referencia.codigo)
            setConstancia(result.constancia)
            lastEstado = result.estado
            if (result.estado === 'pagado') {
              clearPending()
              setStatusMessage('Pago confirmado. Guarda tu constancia.')
              break
            }
            // Wompi puede demorar en pasar de PENDING → APPROVED
            await new Promise((r) => window.setTimeout(r, 1500))
          }
          if (lastEstado && lastEstado !== 'pagado') {
            setStatusMessage(
              `Estado Wompi: ${lastEstado}. Si acabas de pagar, usa “Ya pagué — confirmar”.`,
            )
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'No se pudo confirmar el pago')
          if (initial) await loadReferencia(initial)
        } finally {
          setConfirming(false)
        }
        return
      }

      if (!initial) return
      setCodigoInput(initial)
      await loadReferencia(initial)
      if (readPending()) {
        await confirmReturn(initial)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refFromUrl, txFromUrl])

  async function handleLookup(event: FormEvent) {
    event.preventDefault()
    await loadReferencia(codigoInput)
  }

  async function handlePay(event: FormEvent) {
    event.preventDefault()
    if (!referencia || paying) return
    if (!dataAuth) {
      setError('Debes autorizar el tratamiento de datos personales para continuar con el pago.')
      return
    }
    setPaying(true)
    setError('')
    setStatusMessage('')
    try {
      const result = await iniciarPagoReferencia({
        codigo: referencia.codigo,
        email: email.trim() || undefined,
      })

      if (result.alreadyPaid || result.mock) {
        setReferencia(result.referencia)
        setConstancia(result.constancia || result.referencia.constancia)
        clearPending()
        setStatusMessage(result.mensaje || 'Pago registrado. Aquí tienes tu constancia.')
        return
      }

      if (!result.checkout) {
        throw new Error('No se recibió información de checkout de Wompi')
      }

      writePending(result.checkout.reference)
      setStatusMessage('Conexión segura con Wompi. Completa el pago en la pasarela.')
      openWompiWebCheckout({
        ...result.checkout,
        customerEmail: email.trim() || result.checkout.customerEmail,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el pago')
    } finally {
      setPaying(false)
    }
  }

  async function handleCopyConstancia() {
    if (!constanciaTexto) return
    try {
      await navigator.clipboard.writeText(constanciaTexto)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('No se pudo copiar la constancia')
    }
  }

  return (
    <div className="pagos-public-page">
      <div className="pagos-public-bg" aria-hidden />

      <header className="pagos-public-header">
        <Link to="/" className="pagos-public-brand">
          <span className="pagos-public-mark" aria-hidden>
            <Hexagon size={22} strokeWidth={2.25} />
          </span>
          <span>
            <strong>Nodefex</strong>
            <small>Portal de pagos seguro</small>
          </span>
        </Link>
        <div className="pagos-public-header-meta">
          <span className="pagos-secure-chip">
            <Lock size={13} strokeWidth={2.25} aria-hidden />
            Conexión segura
          </span>
          <Link className="btn-secondary pagos-header-link" to="/">
            Sitio Nodefex
            <ArrowRight size={15} strokeWidth={2} aria-hidden />
          </Link>
        </div>
      </header>

      <main className="pagos-public-main">
        <section className="pagos-public-hero">
          <p className="pagos-kicker">
            <Shield size={14} strokeWidth={2.25} aria-hidden />
            Pagos protegidos con Wompi
          </p>
          <h1>Paga con tu referencia</h1>
          <p className="pagos-hero-lead">
            Consulta el concepto y el valor, autoriza el tratamiento de tus datos y completa el
            pago en la pasarela certificada. Al finalizar recibirás una constancia con la
            referencia del pago exitoso.
          </p>
          <ul className="pagos-trust-row" aria-label="Garantías de seguridad">
            <li>
              <BadgeCheck size={16} strokeWidth={2} aria-hidden />
              Pasarela Wompi
            </li>
            <li>
              <Lock size={16} strokeWidth={2} aria-hidden />
              Datos cifrados en tránsito
            </li>
            <li>
              <Shield size={16} strokeWidth={2} aria-hidden />
              Constancia verificable
            </li>
          </ul>
        </section>

        <section className="pagos-public-card" aria-label="Consultar referencia">
          <div className="pagos-card-head">
            <div>
              <h2>Consultar referencia</h2>
              <p>Ingresa el código que te compartió Nodefex / El Genio.</p>
            </div>
            <CreditCard size={22} strokeWidth={1.75} aria-hidden className="pagos-card-icon" />
          </div>

          <form className="pagos-lookup-form" onSubmit={(e) => void handleLookup(e)}>
            <label className="login-field" htmlFor="pagos-ref">
              Referencia de pago
              <input
                id="pagos-ref"
                type="text"
                value={codigoInput}
                onChange={(e) => setCodigoInput(normalizeCodigoInput(e.target.value))}
                placeholder="Ej. GP7K2M9XAB"
                autoComplete="off"
                spellCheck={false}
                disabled={loading || paying}
                maxLength={24}
              />
            </label>
            <button type="submit" className="btn-primary" disabled={loading || paying}>
              {loading ? (
                <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
              ) : (
                <Search size={16} strokeWidth={2} aria-hidden />
              )}
              Consultar
            </button>
          </form>

          {error ? (
            <p className="proyectos-status proyectos-status-error" role="alert">
              <AlertCircle size={16} strokeWidth={2} aria-hidden />
              {error}
            </p>
          ) : null}

          {statusMessage ? (
            <p className="pagos-status-ok" role="status">
              <Check size={16} strokeWidth={2} aria-hidden />
              {statusMessage}
            </p>
          ) : null}

          {referencia ? (
            <div className={`pagos-ref-detail ${isPaid ? 'is-paid' : ''}`}>
              <div className="pagos-ref-detail-head">
                <div>
                  <p className="dashboard-eyebrow">Referencia</p>
                  <h3 className="pagos-ref-code">{referencia.codigo}</h3>
                </div>
                <span className={`pagos-estado-pill is-${referencia.estado}`}>
                  {estadoLabel(referencia.estado)}
                </span>
              </div>

              <dl className="pagos-ref-meta">
                <div>
                  <dt>Concepto</dt>
                  <dd>{referencia.concepto || '—'}</dd>
                </div>
                <div>
                  <dt>Valor a pagar</dt>
                  <dd className="pagos-ref-valor">{formatCop(referencia.valor)}</dd>
                </div>
                {referencia.clienteNombre ? (
                  <div>
                    <dt>Cliente</dt>
                    <dd>{referencia.clienteNombre}</dd>
                  </div>
                ) : null}
              </dl>

              {!isPaid ? (
                <form className="pagos-pay-form" onSubmit={(e) => void handlePay(e)}>
                  <label className="login-field" htmlFor="pagos-email">
                    Correo para el recibo Wompi (opcional)
                    <input
                      id="pagos-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      disabled={paying}
                    />
                  </label>

                  <label className="pagos-data-auth">
                    <input
                      type="checkbox"
                      checked={dataAuth}
                      onChange={(e) => setDataAuth(e.target.checked)}
                      disabled={paying}
                      required
                    />
                    <span>
                      Autorizo a <strong>Nodefex Technology</strong> el tratamiento de mis datos
                      personales (incluido el correo, si lo indico) para procesar este pago,
                      emitir constancia y soporte asociado, de acuerdo con la{' '}
                      <Link to="/#legal">política de privacidad</Link> y la Ley 1581 de 2012.
                    </span>
                  </label>

                  <div className="pagos-pay-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={paying || !dataAuth}
                    >
                      {paying ? (
                        <>
                          <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                          Abriendo Wompi...
                        </>
                      ) : (
                        <>
                          <Lock size={16} strokeWidth={2} aria-hidden />
                          Pagar de forma segura
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={confirming}
                      onClick={() => void confirmReturn(referencia.codigo)}
                    >
                      {confirming ? (
                        <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                      ) : (
                        <Check size={16} strokeWidth={2} aria-hidden />
                      )}
                      Ya pagué — confirmar
                    </button>
                  </div>
                </form>
              ) : null}

              {isPaid && (constancia || referencia.constancia) ? (
                <div className="pagos-constancia" role="status">
                  <div className="pagos-constancia-head">
                    <div>
                      <p className="pagos-constancia-badge">
                        <BadgeCheck size={14} strokeWidth={2} aria-hidden />
                        Pago aprobado
                      </p>
                      <h3>Constancia de pago exitoso</h3>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleCopyConstancia()}
                    >
                      <Copy size={14} strokeWidth={2} aria-hidden />
                      {copied ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <ul className="pagos-constancia-list">
                    <li>
                      <span>N° constancia</span>
                      <strong>
                        {(constancia || referencia.constancia)?.numero ||
                          `CONST-${referencia.codigo}`}
                      </strong>
                    </li>
                    <li>
                      <span>Referencia de pago</span>
                      <strong>{referencia.codigo}</strong>
                    </li>
                    <li>
                      <span>ID transacción Wompi</span>
                      <strong>
                        {(constancia || referencia.constancia)?.transaccionWompi ||
                          referencia.wompiTransactionId ||
                          '—'}
                      </strong>
                    </li>
                    <li>
                      <span>Concepto</span>
                      <strong>{referencia.concepto || '—'}</strong>
                    </li>
                    <li>
                      <span>Valor pagado</span>
                      <strong>{formatCop(referencia.valor)}</strong>
                    </li>
                    <li>
                      <span>Fecha</span>
                      <strong>{formatFecha(referencia.pagadoEn)}</strong>
                    </li>
                  </ul>
                  <p className="section-note">
                    {(constancia || referencia.constancia)?.mensaje ||
                      'Conserva esta información como soporte de tu pago.'}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <footer className="pagos-public-footer">
          <p>
            Los pagos son procesados por <strong>Wompi</strong>. Nodefex no almacena datos de
            tarjetas. Al continuar aceptas el tratamiento de datos descrito en nuestra{' '}
            <Link to="/#legal">política de privacidad</Link>.
          </p>
          <p className="pagos-public-footer-copy">
            © {new Date().getFullYear()} Nodefex Technology · Colombia
          </p>
        </footer>
      </main>
    </div>
  )
}
