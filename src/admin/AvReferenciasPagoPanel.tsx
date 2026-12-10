import { useEffect, useState, type FormEvent } from 'react'
import { formatCop } from '../api/administradores'
import {
  createAvReferenciaPago,
  deleteAvReferenciaPago,
  listAvReferenciasPago,
  syncAvReferenciaPago,
  updateAvReferenciaPago,
  type AvReferenciaPago,
} from '../api/pagos'
import { SITE_URL } from '../config'
import { useAuth } from '../contexts/AuthContext'
import {
  AlertCircle,
  Copy,
  CreditCard,
  ExternalLink,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from '../icons'

function formatFecha(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))
}

function estadoLabel(estado: string): string {
  if (estado === 'pagado') return 'Pagado'
  if (estado === 'cancelado') return 'Cancelado'
  return 'Pendiente'
}

export function AvReferenciasPagoPanel({ readOnly = false }: { readOnly?: boolean }) {
  const { user } = useAuth()
  const [referencias, setReferencias] = useState<AvReferenciaPago[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)
  const [deletingId, setDeletingId] = useState('')
  const [syncingId, setSyncingId] = useState('')
  const [copiedId, setCopiedId] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [concepto, setConcepto] = useState('')
  const [valor, setValor] = useState('')
  const [clienteNombre, setClienteNombre] = useState('')
  const [clienteEmail, setClienteEmail] = useState('')
  const [clienteTelefono, setClienteTelefono] = useState('')
  const [notas, setNotas] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [createdLink, setCreatedLink] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!user) return
      setLoading(true)
      setError('')
      try {
        const token = await user.getIdToken()
        const data = await listAvReferenciasPago(token)
        if (!cancelled) setReferencias(data)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las referencias')
          setReferencias([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [user, refreshTick])

  function openCreate() {
    setConcepto('')
    setValor('')
    setClienteNombre('')
    setClienteEmail('')
    setClienteTelefono('')
    setNotas('')
    setFormError('')
    setCreatedLink('')
    setModalOpen(true)
  }

  function publicUrl(codigo: string) {
    return `${SITE_URL}/pagos?ref=${encodeURIComponent(codigo)}`
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    if (!user || submitting) return
    const valorNum = Math.round(Number(String(valor).replace(/[^\d.]/g, '')))
    if (!concepto.trim()) {
      setFormError('Indica el concepto del pago.')
      return
    }
    if (!Number.isFinite(valorNum) || valorNum < 10) {
      setFormError('El valor debe ser al menos $10 COP.')
      return
    }

    setSubmitting(true)
    setFormError('')
    try {
      const token = await user.getIdToken()
      const created = await createAvReferenciaPago(token, {
        concepto: concepto.trim(),
        valor: valorNum,
        clienteNombre: clienteNombre.trim() || undefined,
        clienteEmail: clienteEmail.trim() || undefined,
        clienteTelefono: clienteTelefono.trim() || undefined,
        notas: notas.trim() || undefined,
      })
      setReferencias((current) => [created, ...current])
      setCreatedLink(publicUrl(created.codigo))
      setConcepto('')
      setValor('')
      setClienteNombre('')
      setClienteEmail('')
      setClienteTelefono('')
      setNotas('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo crear la referencia')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(''), 1800)
    } catch {
      setError('No se pudo copiar al portapapeles')
    }
  }

  async function handleCancel(ref: AvReferenciaPago) {
    if (!user || readOnly) return
    const ok = window.confirm(`¿Cancelar la referencia ${ref.codigo}? Ya no podrá pagarse.`)
    if (!ok) return
    try {
      const token = await user.getIdToken()
      const updated = await updateAvReferenciaPago(token, ref.id, { estado: 'cancelado' })
      setReferencias((current) => current.map((item) => (item.id === ref.id ? updated : item)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cancelar')
    }
  }

  async function handleDelete(ref: AvReferenciaPago) {
    if (!user || readOnly || deletingId) return
    const ok = window.confirm(`¿Eliminar la referencia ${ref.codigo}?`)
    if (!ok) return
    setDeletingId(ref.id)
    try {
      const token = await user.getIdToken()
      await deleteAvReferenciaPago(token, ref.id)
      setReferencias((current) => current.filter((item) => item.id !== ref.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar')
    } finally {
      setDeletingId('')
    }
  }

  async function handleSync(ref: AvReferenciaPago) {
    if (!user || syncingId) return
    setSyncingId(ref.id)
    setError('')
    try {
      const token = await user.getIdToken()
      const result = await syncAvReferenciaPago(token, ref.id)
      setReferencias((current) =>
        current.map((item) => (item.id === ref.id ? result.referencia : item)),
      )
      if (!result.synced && result.referencia.estado !== 'pagado') {
        setError(
          result.reason === 'wompi_not_found'
            ? `Aún no hay un pago APPROVED en Wompi para ${ref.codigo}.`
            : `No se actualizó ${ref.codigo}${result.reason ? ` (${result.reason})` : ''}.`,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo sincronizar con Wompi')
    } finally {
      setSyncingId('')
    }
  }

  return (
    <div className="av-referencias-pago">
      <div className="av-ingresos-toolbar">
        <div>
          <h3>Tus referencias</h3>
          <p className="section-note">
            Cada referencia genera un código y un enlace para{' '}
            <a href={`${SITE_URL}/pagos`} target="_blank" rel="noreferrer">
              nodefex.com/pagos
            </a>
            . Al aprobarse el pago en Wompi, el cliente recibe constancia.
          </p>
        </div>
        <div className="av-ingresos-toolbar-actions">
          <button
            type="button"
            className="btn-secondary contable-refresh"
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={loading}
          >
            <RefreshCw size={16} strokeWidth={2} aria-hidden className={loading ? 'spin' : undefined} />
            Actualizar
          </button>
          {!readOnly ? (
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={16} strokeWidth={2} aria-hidden />
              Nueva referencia
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="proyectos-status">
          <LoaderCircle className="spin" size={22} strokeWidth={2} aria-hidden />
          Cargando referencias...
        </div>
      ) : null}

      {!loading && error ? (
        <div className="proyectos-status proyectos-status-error" role="alert">
          <AlertCircle size={18} strokeWidth={2} aria-hidden />
          {error}
        </div>
      ) : null}

      {!loading && !error && referencias.length === 0 ? (
        <div className="proyectos-empty">
          <CreditCard size={28} strokeWidth={1.75} aria-hidden />
          <p>Aún no hay referencias de pago.</p>
          {!readOnly ? (
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={16} strokeWidth={2} aria-hidden />
              Crear primera referencia
            </button>
          ) : null}
        </div>
      ) : null}

      {!loading && !error && referencias.length > 0 ? (
        <div className="pagos-table-wrap">
          <table className="pagos-table">
            <thead>
              <tr>
                <th>Referencia</th>
                <th>Concepto</th>
                <th>Cliente</th>
                <th>Valor</th>
                <th>Estado</th>
                <th>Creada</th>
                <th aria-label="Acciones">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {referencias.map((ref) => (
                <tr key={ref.id}>
                  <td>
                    <strong className="av-ref-code">{ref.codigo}</strong>
                    {ref.wompiTransactionId ? (
                      <div className="section-note">Tx: {ref.wompiTransactionId}</div>
                    ) : null}
                  </td>
                  <td>
                    <div>{ref.concepto}</div>
                    {ref.notas ? <div className="section-note">{ref.notas}</div> : null}
                  </td>
                  <td>
                    {ref.clienteNombre || '—'}
                    {ref.clienteEmail ? (
                      <div className="section-note">{ref.clienteEmail}</div>
                    ) : null}
                  </td>
                  <td>{formatCop(ref.valor)}</td>
                  <td>
                    <span className={`pagos-estado-pill is-${ref.estado}`}>
                      {estadoLabel(ref.estado)}
                    </span>
                    {ref.pagadoEn ? (
                      <div className="section-note">{formatFecha(ref.pagadoEn)}</div>
                    ) : null}
                  </td>
                  <td>{formatFecha(ref.creadoEn)}</td>
                  <td>
                    <div className="av-table-actions">
                      <button
                        type="button"
                        className="btn-secondary av-btn-action"
                        title="Copiar enlace de pago"
                        onClick={() => void handleCopy(publicUrl(ref.codigo), `link-${ref.id}`)}
                      >
                        <Copy size={14} strokeWidth={2} aria-hidden />
                        {copiedId === `link-${ref.id}` ? 'OK' : 'Link'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary av-btn-action"
                        title="Copiar código"
                        onClick={() => void handleCopy(ref.codigo, `code-${ref.id}`)}
                      >
                        <Copy size={14} strokeWidth={2} aria-hidden />
                        {copiedId === `code-${ref.id}` ? 'OK' : 'Código'}
                      </button>
                      <a
                        className="btn-secondary av-btn-action"
                        href={publicUrl(ref.codigo)}
                        target="_blank"
                        rel="noreferrer"
                        title="Abrir portal de pagos"
                      >
                        <ExternalLink size={14} strokeWidth={2} aria-hidden />
                      </a>
                      {ref.estado === 'pendiente' ? (
                        <button
                          type="button"
                          className="btn-secondary av-btn-action"
                          disabled={syncingId === ref.id}
                          onClick={() => void handleSync(ref)}
                          title="Consultar Wompi y actualizar estado"
                        >
                          {syncingId === ref.id ? (
                            <LoaderCircle className="spin" size={14} strokeWidth={2} aria-hidden />
                          ) : (
                            <RefreshCw size={14} strokeWidth={2} aria-hidden />
                          )}
                          Sync
                        </button>
                      ) : null}
                      {!readOnly && ref.estado === 'pendiente' ? (
                        <button
                          type="button"
                          className="btn-secondary av-btn-action"
                          onClick={() => void handleCancel(ref)}
                        >
                          Cancelar
                        </button>
                      ) : null}
                      {!readOnly && ref.estado !== 'pagado' ? (
                        <button
                          type="button"
                          className="btn-secondary av-btn-action av-btn-danger"
                          disabled={deletingId === ref.id}
                          onClick={() => void handleDelete(ref)}
                        >
                          {deletingId === ref.id ? (
                            <LoaderCircle className="spin" size={14} strokeWidth={2} aria-hidden />
                          ) : (
                            <Trash2 size={14} strokeWidth={2} aria-hidden />
                          )}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {modalOpen ? (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="av-ref-pago-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="av-ref-pago-title">Nueva referencia de pago</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                aria-label="Cerrar"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            {createdLink ? (
              <div className="av-ref-created-success">
                <p>
                  <strong>Referencia creada.</strong> Comparte este enlace o el código con el
                  cliente:
                </p>
                <code className="av-ref-code-block">{createdLink}</code>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleCopy(createdLink, 'created-link')}
                  >
                    <Copy size={14} strokeWidth={2} />
                    {copiedId === 'created-link' ? 'Copiado' : 'Copiar enlace'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setModalOpen(false)}
                  >
                    Listo
                  </button>
                </div>
              </div>
            ) : (
              <form className="modal-form" onSubmit={(e) => void handleCreate(e)} noValidate>
                <label className="login-field" htmlFor="av-ref-concepto">
                  Concepto
                  <input
                    id="av-ref-concepto"
                    type="text"
                    value={concepto}
                    onChange={(e) => setConcepto(e.target.value)}
                    placeholder="Ej. Anticipo producción evento marzo"
                    required
                    maxLength={400}
                    disabled={submitting}
                  />
                </label>

                <label className="login-field" htmlFor="av-ref-valor">
                  Valor (COP)
                  <input
                    id="av-ref-valor"
                    type="number"
                    min={10}
                    step={1}
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    placeholder="500000"
                    required
                    disabled={submitting}
                  />
                </label>

                <div className="sitio-web-grid-2">
                  <label className="login-field" htmlFor="av-ref-cliente">
                    Cliente (opcional)
                    <input
                      id="av-ref-cliente"
                      type="text"
                      value={clienteNombre}
                      onChange={(e) => setClienteNombre(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                  <label className="login-field" htmlFor="av-ref-tel">
                    Teléfono (opcional)
                    <input
                      id="av-ref-tel"
                      type="text"
                      value={clienteTelefono}
                      onChange={(e) => setClienteTelefono(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                </div>

                <label className="login-field" htmlFor="av-ref-email">
                  Correo del cliente (opcional)
                  <input
                    id="av-ref-email"
                    type="email"
                    value={clienteEmail}
                    onChange={(e) => setClienteEmail(e.target.value)}
                    disabled={submitting}
                  />
                </label>

                <label className="login-field" htmlFor="av-ref-notas">
                  Notas internas (opcional)
                  <textarea
                    id="av-ref-notas"
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    rows={2}
                    disabled={submitting}
                  />
                </label>

                {formError ? (
                  <p className="proyectos-status proyectos-status-error" role="alert">
                    <AlertCircle size={16} strokeWidth={2} aria-hidden />
                    {formError}
                  </p>
                ) : null}

                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setModalOpen(false)}
                    disabled={submitting}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn-primary" disabled={submitting}>
                    {submitting ? (
                      <>
                        <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                        Creando...
                      </>
                    ) : (
                      'Crear referencia'
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
