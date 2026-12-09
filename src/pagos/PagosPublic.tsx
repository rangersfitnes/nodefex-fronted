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
  Check,
  Copy,
  CreditCard,
  Hexagon,
  LoaderCircle,
  Search,
} from '../icons'

const PENDING_KEY = 'nodefex_pagos_pending_ref'

function normalizeCodigoInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function writePending(codigo: string) {
  try {
    sessionStorage.setItem(PENDING_KEY, codigo)
  } catch {
    /* ignore */
  }
}

function readPending(): string | null {
  try {
    return sessionStorage.getItem(PENDING_KEY)
  } catch {
    return null
  }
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
      'CONSTANCIA DE PAGO — EL GENIO / NODEFEX',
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
    if (!initial) return
    setCodigoInput(initial)
    void (async () => {
      await loadReferencia(initial)
      if (txFromUrl || readPending()) {
        await confirmReturn(initial, txFromUrl || undefined)
      }
    })()
    // Solo al montar / cambiar query
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refFromUrl, txFromUrl])

  async function handleLookup(event: FormEvent) {
    event.preventDefault()
    await loadReferencia(codigoInput)
  }

  async function handlePay(event: FormEvent) {
    event.preventDefault()
    if (!referencia || paying) return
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
        setStatusMessage(
          result.mensaje || 'Pago registrado. Aquí tienes tu constancia.',
        )
        return
      }

      if (!result.checkout) {
        throw new Error('No se recibió información de checkout de Wompi')
      }

      writePending(result.checkout.reference)
      setStatusMessage('Redirigiendo a Wompi para completar el pago...')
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
      <header className="pagos-public-header">
        <Link to="/" className="pagos-public-brand">
          <span className="login-mark" aria-hidden>
            <Hexagon size={22} strokeWidth={2.25} />
          </span>
          <span>
            <strong>Nodefex</strong>
            <small>Pagos El Genio</small>
          </span>
        </Link>
        <a className="btn-secondary" href="https://www.nodefex.com" rel="noreferrer">
          Ir al sitio
          <ArrowRight size={16} strokeWidth={2} aria-hidden />
        </a>
      </header>

      <main className="pagos-public-main">
        <section className="pagos-public-hero">
          <p className="dashboard-eyebrow">
            <CreditCard size={14} strokeWidth={2} aria-hidden />
            Portal de pagos
          </p>
          <h1>Paga con tu referencia</h1>
          <p>
            Ingresa el código que te compartió El Genio, revisa el concepto y el valor, y completa
            el pago seguro con Wompi. Al finalizar verás tu constancia con la referencia del pago
            exitoso.
          </p>
        </section>

        <section className="pagos-public-card" aria-label="Consultar referencia">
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
                  <h2>{referencia.codigo}</h2>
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
                  <button type="submit" className="btn-primary" disabled={paying}>
                    {paying ? (
                      <>
                        <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                        Abriendo Wompi...
                      </>
                    ) : (
                      <>
                        <CreditCard size={16} strokeWidth={2} aria-hidden />
                        Pagar con Wompi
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
                </form>
              ) : null}

              {isPaid && (constancia || referencia.constancia) ? (
                <div className="pagos-constancia" role="status">
                  <div className="pagos-constancia-head">
                    <h3>Constancia de pago exitoso</h3>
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
      </main>
    </div>
  )
}
