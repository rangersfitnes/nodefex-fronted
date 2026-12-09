import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { formatCop } from '../api/administradores'
import {
  createAvCuentaCobro,
  createAvVenta,
  deleteAvCuentaCobro,
  deleteAvVenta,
  listAvClientes,
  listAvCotizaciones,
  listAvCrmVendedores,
  listAvCuentasCobro,
  listAvMetodosPago,
  listAvVentas,
  saveAvMetodosPago,
  type AvCliente,
  type AvCotizacion,
  type AvCrmVendedor,
  type AvCuentaCobro,
  type AvMetodoPago,
  type AvVenta,
} from '../api/audiovisual'
import { useAuth } from '../contexts/AuthContext'
import {
  AlertCircle,
  Banknote,
  CreditCard,
  Download,
  FileText,
  LoaderCircle,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  X,
} from '../icons'
import { downloadAvCuentaCobroPdf, numeroEnLetrasCop } from './avCuentaCobroPdf'
import { AvReferenciasPagoPanel } from './AvReferenciasPagoPanel'

function formatFecha(iso: string | null): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`)
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      dateStyle: 'medium',
      timeStyle: iso.includes('T') ? 'short' : undefined,
    }).format(d)
  } catch {
    return iso
  }
}

function clienteLabel(cliente: AvCliente): string {
  const parts = [
    cliente.nombre || 'Sin nombre',
    cliente.documento ? `Doc. ${cliente.documento}` : null,
    cliente.telefono || null,
  ].filter(Boolean)
  return parts.join(' · ')
}

function cotizacionLabel(cotizacion: AvCotizacion): string {
  return `${cotizacion.numero || cotizacion.id} · ${cotizacion.clienteNombre || 'Cliente'} · ${formatCop(cotizacion.subtotal)}`
}

function vendedorLabel(vendedor: AvCrmVendedor): string {
  const rol = vendedor.rol === 'vendedor' ? 'Vendedor' : 'Admin'
  return `${vendedor.nombre || 'Sin nombre'} · C.C. ${vendedor.cedula || '—'} · ${rol}`
}

function metodoPagoVentaLabel(
  tipo: AvVenta['metodoPagoTipo'],
  cuenta: string | null,
  fallback: string | null,
): string {
  if (tipo === 'efectivo') return 'Efectivo'
  if (tipo === 'cuenta_bancaria') {
    return cuenta ? `Transferencia · ${cuenta}` : 'Transferencia a cuenta bancaria'
  }
  return fallback || '—'
}

type VentasSubtab = 'ventas' | 'cuentas_cobro' | 'metodos_pago' | 'referencias_pago'

export function AvVentasPanel({ readOnly = false }: { readOnly?: boolean }) {
  const { user, administrador } = useAuth()
  const [subtab, setSubtab] = useState<VentasSubtab>('ventas')

  // Datos base
  const [ventas, setVentas] = useState<AvVenta[]>([])
  const [clientes, setClientes] = useState<AvCliente[]>([])
  const [cotizaciones, setCotizaciones] = useState<AvCotizacion[]>([])
  const [vendedores, setVendedores] = useState<AvCrmVendedor[]>([])
  const [cuentasCobro, setCuentasCobro] = useState<AvCuentaCobro[]>([])
  const [metodosPago, setMetodosPago] = useState<AvMetodoPago[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  // Estados de eliminación / descarga
  const [deletingId, setDeletingId] = useState('')
  const [deletingCuentaId, setDeletingCuentaId] = useState('')
  const [downloadingPdfId, setDownloadingPdfId] = useState('')

  // Modal Nueva Venta
  const [modalOpen, setModalOpen] = useState(false)
  const [clienteId, setClienteId] = useState('')
  const [cotizacionId, setCotizacionId] = useState('')
  const [vendedorUid, setVendedorUid] = useState('')
  const [metodoPagoTipo, setMetodoPagoTipo] = useState<'efectivo' | 'cuenta_bancaria' | ''>('')
  const [metodoPagoCuenta, setMetodoPagoCuenta] = useState('')
  const [notas, setNotas] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Modal Nueva Cuenta de Cobro
  const [modalCuentaOpen, setModalCuentaOpen] = useState(false)
  const [cuentaCotizacionId, setCuentaCotizacionId] = useState('')
  const [cuentaConcepto, setCuentaConcepto] = useState('')
  const [cuentaFecha, setCuentaFecha] = useState(() => new Date().toISOString().slice(0, 10))
  const [cuentaFechaVencimiento, setCuentaFechaVencimiento] = useState('')
  const [cuentaMetodosSeleccionados, setCuentaMetodosSeleccionados] = useState<string[]>([])
  const [cuentaNotas, setCuentaNotas] = useState('')
  const [cuentaSubmitting, setCuentaSubmitting] = useState(false)
  const [cuentaFormError, setCuentaFormError] = useState('')

  // Modal Métodos de Pago (crear / editar)
  const [modalMetodoOpen, setModalMetodoOpen] = useState(false)
  const [metodoEditingId, setMetodoEditingId] = useState<string | null>(null)
  const [metodoBanco, setMetodoBanco] = useState('')
  const [metodoTipoCuenta, setMetodoTipoCuenta] = useState('Ahorros')
  const [metodoNumero, setMetodoNumero] = useState('')
  const [metodoTitular, setMetodoTitular] = useState('')
  const [metodoDocumento, setMetodoDocumento] = useState('')
  const [metodoInstrucciones, setMetodoInstrucciones] = useState('')
  const [metodoActivo, setMetodoActivo] = useState(true)
  const [metodoSubmitting, setMetodoSubmitting] = useState(false)
  const [metodoFormError, setMetodoFormError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!user) return
      setLoading(true)
      setError('')
      try {
        const token = await user.getIdToken()
        const [
          ventasData,
          clientesData,
          cotizacionesData,
          vendedoresData,
          cuentasData,
          metodosData,
        ] = await Promise.all([
          listAvVentas(token),
          listAvClientes(token),
          listAvCotizaciones(token),
          listAvCrmVendedores(token).catch(() => [] as AvCrmVendedor[]),
          listAvCuentasCobro(token).catch(() => [] as AvCuentaCobro[]),
          listAvMetodosPago(token).catch(() => [] as AvMetodoPago[]),
        ])
        if (cancelled) return
        setVentas(ventasData)
        setClientes(clientesData)
        setCotizaciones(cotizacionesData)
        setCuentasCobro(cuentasData)
        setMetodosPago(metodosData)
        setVendedores(
          vendedoresData.filter(
            (item) =>
              (item.rol === 'vendedor' || item.rol === 'admin') &&
              Boolean(item.nombre) &&
              Boolean(item.cedula),
          ),
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los datos de ventas')
          setVentas([])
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

  // Helpers para modal de Venta
  const clienteSeleccionado = useMemo(
    () => clientes.find((item) => item.id === clienteId) || null,
    [clientes, clienteId],
  )

  const cotizacionesFiltradas = useMemo(() => {
    if (!clienteSeleccionado) return cotizaciones
    const doc = String(clienteSeleccionado.documento || '').replace(/\D/g, '')
    const nombre = String(clienteSeleccionado.nombre || '').trim().toLowerCase()
    return cotizaciones.filter((item) => {
      if (item.clienteId && item.clienteId === clienteSeleccionado.id) return true
      if (item.clienteId) return false
      const itemDoc = String(item.clienteDocumento || '').replace(/\D/g, '')
      const itemNombre = String(item.clienteNombre || '').trim().toLowerCase()
      if (doc && itemDoc && doc === itemDoc) return true
      if (nombre && itemNombre && itemNombre === nombre) return true
      return false
    })
  }, [cotizaciones, clienteSeleccionado])

  const cotizacionSeleccionada = useMemo(
    () => cotizaciones.find((item) => item.id === cotizacionId) || null,
    [cotizaciones, cotizacionId],
  )

  const vendedorSeleccionado = useMemo(
    () => vendedores.find((item) => item.uid === vendedorUid) || null,
    [vendedores, vendedorUid],
  )

  // Cotización seleccionada en modal de Cuenta de Cobro
  const cotizacionCuentaSeleccionada = useMemo(
    () => cotizaciones.find((c) => c.id === cuentaCotizacionId) || null,
    [cotizaciones, cuentaCotizacionId],
  )

  // ==========================================
  // MANEJO DE VENTAS
  // ==========================================
  function openCreate() {
    setClienteId('')
    setCotizacionId('')
    setVendedorUid(
      administrador?.uid &&
        (administrador.rol === 'admin' || administrador.rol === 'vendedor') &&
        administrador.nombre &&
        administrador.cedula
        ? administrador.uid
        : '',
    )
    setMetodoPagoTipo('')
    setMetodoPagoCuenta('')
    setNotas('')
    setFormError('')
    setModalOpen(true)
  }

  function closeModal() {
    if (submitting) return
    setModalOpen(false)
    setFormError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || submitting) return

    if (!clienteId) {
      setFormError('Selecciona un cliente.')
      return
    }
    if (!cotizacionId) {
      setFormError('Selecciona una cotización.')
      return
    }
    if (!vendedorUid) {
      setFormError('Selecciona el vendedor por número de cédula.')
      return
    }
    if (!vendedorSeleccionado?.cedula) {
      setFormError('El vendedor debe tener cédula registrada.')
      return
    }
    if (metodoPagoTipo !== 'efectivo' && metodoPagoTipo !== 'cuenta_bancaria') {
      setFormError('Indica si el pago fue en efectivo o por transferencia.')
      return
    }
    if (metodoPagoTipo === 'cuenta_bancaria' && !metodoPagoCuenta.trim()) {
      setFormError('Indica la cuenta bancaria de la transferencia.')
      return
    }

    setSubmitting(true)
    setFormError('')
    try {
      const token = await user.getIdToken()
      const created = await createAvVenta(token, {
        clienteId,
        cotizacionId,
        vendedorUid,
        metodoPagoTipo,
        metodoPagoCuenta:
          metodoPagoTipo === 'cuenta_bancaria' ? metodoPagoCuenta.trim() : undefined,
        notas: notas.trim() || undefined,
      })
      setVentas((current) => [created, ...current])
      setModalOpen(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la venta')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(venta: AvVenta) {
    if (!user || readOnly || deletingId) return
    const ok = window.confirm(
      `¿Eliminar la venta ${venta.cotizacionNumero || ''} de «${venta.clienteNombre || 'cliente'}»?`,
    )
    if (!ok) return
    setDeletingId(venta.id)
    try {
      const token = await user.getIdToken()
      await deleteAvVenta(token, venta.id)
      setVentas((current) => current.filter((item) => item.id !== venta.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la venta')
    } finally {
      setDeletingId('')
    }
  }

  // ==========================================
  // MANEJO DE CUENTAS DE COBRO
  // ==========================================
  function openCreateCuentaCobro(cotIdPrevia?: string) {
    const targetCot = cotIdPrevia
      ? cotizaciones.find((c) => c.id === cotIdPrevia) || null
      : cotizaciones[0] || null

    setCuentaCotizacionId(targetCot ? targetCot.id : '')
    setCuentaConcepto(
      targetCot
        ? `Prestación de servicios audiovisuales y producción según cotización ${targetCot.numero || targetCot.id}.`
        : '',
    )
    setCuentaFecha(new Date().toISOString().slice(0, 10))
    setCuentaFechaVencimiento('')
    // Por defecto seleccionar todos los métodos de pago activos
    setCuentaMetodosSeleccionados(
      metodosPago.filter((mp) => mp.activo).map((mp) => mp.id),
    )
    setCuentaNotas('')
    setCuentaFormError('')
    setModalCuentaOpen(true)
  }

  function handleSelectCotizacionCuenta(cotId: string) {
    setCuentaCotizacionId(cotId)
    const cot = cotizaciones.find((c) => c.id === cotId)
    if (cot) {
      setCuentaConcepto(
        `Prestación de servicios audiovisuales y producción según cotización ${cot.numero || cot.id}.`,
      )
    }
  }

  function toggleMetodoSeleccionado(id: string) {
    setCuentaMetodosSeleccionados((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  async function handleCreateCuentaCobro(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || cuentaSubmitting) return

    if (!cuentaCotizacionId) {
      setCuentaFormError('Selecciona una cotización.')
      return
    }

    setCuentaSubmitting(true)
    setCuentaFormError('')
    try {
      const token = await user.getIdToken()
      // Filtrar métodos seleccionados
      const metodosParaDocumento = metodosPago.filter((mp) =>
        cuentaMetodosSeleccionados.includes(mp.id),
      )

      const created = await createAvCuentaCobro(token, {
        cotizacionId: cuentaCotizacionId,
        concepto: cuentaConcepto.trim() || undefined,
        fecha: cuentaFecha || undefined,
        fechaVencimiento: cuentaFechaVencimiento || undefined,
        metodosPago: metodosParaDocumento,
        notas: cuentaNotas.trim() || undefined,
      })

      setCuentasCobro((current) => [created, ...current])
      setModalCuentaOpen(false)

      // Descargar de inmediato el PDF
      try {
        await downloadAvCuentaCobroPdf(created)
      } catch {
        /* Se puede descargar luego desde la tabla */
      }
    } catch (err) {
      setCuentaFormError(
        err instanceof Error ? err.message : 'No se pudo generar la cuenta de cobro',
      )
    } finally {
      setCuentaSubmitting(false)
    }
  }

  async function handleDownloadPdf(cuenta: AvCuentaCobro) {
    setDownloadingPdfId(cuenta.id)
    try {
      await downloadAvCuentaCobroPdf(cuenta)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo descargar el PDF de la cuenta de cobro',
      )
    } finally {
      setDownloadingPdfId('')
    }
  }

  async function handleDeleteCuenta(cuenta: AvCuentaCobro) {
    if (!user || readOnly || deletingCuentaId) return
    const ok = window.confirm(
      `¿Eliminar la cuenta de cobro ${cuenta.numero || ''} de «${cuenta.clienteNombre || 'cliente'}»?`,
    )
    if (!ok) return

    setDeletingCuentaId(cuenta.id)
    try {
      const token = await user.getIdToken()
      await deleteAvCuentaCobro(token, cuenta.id)
      setCuentasCobro((current) => current.filter((item) => item.id !== cuenta.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la cuenta de cobro')
    } finally {
      setDeletingCuentaId('')
    }
  }

  // ==========================================
  // MANEJO DE MÉTODOS DE PAGO
  // ==========================================
  function openAddMetodo(template?: { banco: string; tipo: string }) {
    setMetodoEditingId(null)
    setMetodoBanco(template?.banco || '')
    setMetodoTipoCuenta(template?.tipo || 'Ahorros')
    setMetodoNumero('')
    setMetodoTitular(administrador?.nombre || 'El Genio')
    setMetodoDocumento(administrador?.cedula || '')
    setMetodoInstrucciones('')
    setMetodoActivo(true)
    setMetodoFormError('')
    setModalMetodoOpen(true)
  }

  function openEditMetodo(metodo: AvMetodoPago) {
    setMetodoEditingId(metodo.id)
    setMetodoBanco(metodo.banco)
    setMetodoTipoCuenta(metodo.tipoCuenta)
    setMetodoNumero(metodo.numero)
    setMetodoTitular(metodo.titular || '')
    setMetodoDocumento(metodo.documento || '')
    setMetodoInstrucciones(metodo.instrucciones || '')
    setMetodoActivo(metodo.activo !== false)
    setMetodoFormError('')
    setModalMetodoOpen(true)
  }

  async function handleSaveMetodoPago(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || metodoSubmitting) return

    const bancoTrim = metodoBanco.trim()
    const numeroTrim = metodoNumero.trim()
    if (!bancoTrim) {
      setMetodoFormError('Ingresa el nombre del banco o billetera digital.')
      return
    }
    if (!numeroTrim) {
      setMetodoFormError('Ingresa el número de cuenta o celular.')
      return
    }

    setMetodoSubmitting(true)
    setMetodoFormError('')
    try {
      const token = await user.getIdToken()
      const itemPayload: AvMetodoPago = {
        id: metodoEditingId || `mp_${Date.now()}`,
        banco: bancoTrim,
        tipoCuenta: metodoTipoCuenta.trim() || 'Ahorros',
        numero: numeroTrim,
        titular: metodoTitular.trim(),
        documento: metodoDocumento.trim(),
        instrucciones: metodoInstrucciones.trim() || null,
        activo: metodoActivo,
      }

      const nextList = metodoEditingId
        ? metodosPago.map((m) => (m.id === metodoEditingId ? itemPayload : m))
        : [...metodosPago, itemPayload]

      const saved = await saveAvMetodosPago(token, nextList)
      setMetodosPago(saved)
      setModalMetodoOpen(false)
    } catch (err) {
      setMetodoFormError(
        err instanceof Error ? err.message : 'No se pudo guardar el método de pago',
      )
    } finally {
      setMetodoSubmitting(false)
    }
  }

  async function handleToggleMetodoActivo(metodo: AvMetodoPago) {
    if (!user || readOnly) return
    try {
      const token = await user.getIdToken()
      const nextList = metodosPago.map((m) =>
        m.id === metodo.id ? { ...m, activo: !m.activo } : m,
      )
      const saved = await saveAvMetodosPago(token, nextList)
      setMetodosPago(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado')
    }
  }

  async function handleDeleteMetodo(metodo: AvMetodoPago) {
    if (!user || readOnly) return
    const ok = window.confirm(
      `¿Eliminar el método de pago «${metodo.banco} - ${metodo.numero}»?`,
    )
    if (!ok) return
    try {
      const token = await user.getIdToken()
      const nextList = metodosPago.filter((m) => m.id !== metodo.id)
      const saved = await saveAvMetodosPago(token, nextList)
      setMetodosPago(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el método de pago')
    }
  }

  return (
    <div className="av-ventas" role="tabpanel" aria-label="Ventas">
      {/* Navegación por subpestañas */}
      <div
        className="contable-tabs contable-period-tabs av-ventas-subtabs"
        role="tablist"
        aria-label="Subsecciones de ventas"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'ventas'}
          className={subtab === 'ventas' ? 'is-active' : undefined}
          onClick={() => setSubtab('ventas')}
        >
          <Receipt size={16} strokeWidth={2} aria-hidden />
          Registro de ventas
          <span className="av-badge-count">{ventas.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'cuentas_cobro'}
          className={subtab === 'cuentas_cobro' ? 'is-active' : undefined}
          onClick={() => setSubtab('cuentas_cobro')}
        >
          <FileText size={16} strokeWidth={2} aria-hidden />
          Cuentas de cobro
          <span className="av-badge-count">{cuentasCobro.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'metodos_pago'}
          className={subtab === 'metodos_pago' ? 'is-active' : undefined}
          onClick={() => setSubtab('metodos_pago')}
        >
          <Banknote size={16} strokeWidth={2} aria-hidden />
          Métodos de pago
          <span className="av-badge-count">
            {metodosPago.filter((m) => m.activo).length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'referencias_pago'}
          className={subtab === 'referencias_pago' ? 'is-active' : undefined}
          onClick={() => setSubtab('referencias_pago')}
        >
          <CreditCard size={16} strokeWidth={2} aria-hidden />
          Referencias Wompi
        </button>
      </div>

      {/* SUBPESTAÑA 1: REGISTRO DE VENTAS */}
      {subtab === 'ventas' ? (
        <>
          <div className="av-ingresos-toolbar">
            <div>
              <h3>Ventas registradas</h3>
              <p className="section-note">
                Registra ventas ligando cliente, cotización, vendedor y forma de pago. El valor se
                suma automáticamente a Finanzas → Ingresos.
              </p>
            </div>
            <div className="av-ingresos-toolbar-actions">
              <button
                type="button"
                className="btn-secondary contable-refresh"
                onClick={() => setRefreshTick((n) => n + 1)}
                disabled={loading}
                aria-label="Actualizar"
              >
                <RefreshCw
                  size={16}
                  strokeWidth={2}
                  aria-hidden
                  className={loading ? 'spin' : undefined}
                />
                Actualizar
              </button>
              {!readOnly ? (
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Nueva venta
                </button>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="proyectos-status">
              <LoaderCircle className="spin" size={22} strokeWidth={2} aria-hidden />
              Cargando ventas...
            </div>
          ) : null}

          {!loading && error ? (
            <div className="proyectos-status proyectos-status-error" role="alert">
              <AlertCircle size={18} strokeWidth={2} aria-hidden />
              {error}
            </div>
          ) : null}

          {!loading && !error && ventas.length === 0 ? (
            <div className="proyectos-empty">
              <Receipt size={28} strokeWidth={1.75} aria-hidden />
              <p>Aún no hay ventas registradas.</p>
              {!readOnly ? (
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Nueva venta
                </button>
              ) : null}
            </div>
          ) : null}

          {!loading && !error && ventas.length > 0 ? (
            <div className="pagos-table-wrap">
              <table className="pagos-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Cliente</th>
                    <th>Cotización</th>
                    <th>Vendedor</th>
                    <th>Pago</th>
                    <th>Valor</th>
                    <th aria-label="Acciones" />
                  </tr>
                </thead>
                <tbody>
                  {ventas.map((venta) => (
                    <tr key={venta.id}>
                      <td>{formatFecha(venta.creadoEn)}</td>
                      <td>
                        <strong>{venta.clienteNombre || '—'}</strong>
                        {venta.clienteDocumento ? (
                          <div className="section-note">Doc. {venta.clienteDocumento}</div>
                        ) : null}
                      </td>
                      <td>{venta.cotizacionNumero || '—'}</td>
                      <td>
                        <strong>{venta.vendedorNombre || '—'}</strong>
                        <div className="section-note">C.C. {venta.vendedorCedula || '—'}</div>
                      </td>
                      <td>
                        {metodoPagoVentaLabel(
                          venta.metodoPagoTipo,
                          venta.metodoPagoCuenta,
                          venta.metodoPago,
                        )}
                      </td>
                      <td>{formatCop(venta.cotizacionSubtotal)}</td>
                      <td>
                        {!readOnly ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={deletingId === venta.id}
                            onClick={() => void handleDelete(venta)}
                          >
                            {deletingId === venta.id ? (
                              <LoaderCircle
                                className="spin"
                                size={14}
                                strokeWidth={2}
                                aria-hidden
                              />
                            ) : (
                              <Trash2 size={14} strokeWidth={2} aria-hidden />
                            )}
                            Eliminar
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {/* SUBPESTAÑA 2: CUENTAS DE COBRO */}
      {subtab === 'cuentas_cobro' ? (
        <>
          <div className="av-ingresos-toolbar">
            <div>
              <h3>Cuentas de cobro</h3>
              <p className="section-note">
                Genera cuentas de cobro formales para clientes a partir de cotizaciones de El Genio.
                Incluye desglose de servicios, cálculo en letras, métodos de pago autorizados y descarga en PDF.
              </p>
            </div>
            <div className="av-ingresos-toolbar-actions">
              <button
                type="button"
                className="btn-secondary contable-refresh"
                onClick={() => setRefreshTick((n) => n + 1)}
                disabled={loading}
                aria-label="Actualizar"
              >
                <RefreshCw
                  size={16}
                  strokeWidth={2}
                  aria-hidden
                  className={loading ? 'spin' : undefined}
                />
                Actualizar
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSubtab('metodos_pago')}
              >
                <Banknote size={16} strokeWidth={2} aria-hidden />
                Métodos de pago ({metodosPago.filter((m) => m.activo).length})
              </button>
              {!readOnly ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => openCreateCuentaCobro()}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Generar cuenta de cobro
                </button>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="proyectos-status">
              <LoaderCircle className="spin" size={22} strokeWidth={2} aria-hidden />
              Cargando cuentas de cobro...
            </div>
          ) : null}

          {!loading && error ? (
            <div className="proyectos-status proyectos-status-error" role="alert">
              <AlertCircle size={18} strokeWidth={2} aria-hidden />
              {error}
            </div>
          ) : null}

          {!loading && !error && cuentasCobro.length === 0 ? (
            <div className="proyectos-empty">
              <FileText size={28} strokeWidth={1.75} aria-hidden />
              <p>Aún no se han generado cuentas de cobro.</p>
              <p className="section-note">
                Selecciona una cotización existente para crear una cuenta de cobro lista para descargar en PDF.
              </p>
              {!readOnly ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => openCreateCuentaCobro()}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Generar cuenta de cobro
                </button>
              ) : null}
            </div>
          ) : null}

          {!loading && !error && cuentasCobro.length > 0 ? (
            <div className="pagos-table-wrap">
              <table className="pagos-table">
                <thead>
                  <tr>
                    <th>N° Cuenta</th>
                    <th>Fecha emisión</th>
                    <th>Cliente</th>
                    <th>Cotización</th>
                    <th>Métodos de pago</th>
                    <th>Total</th>
                    <th aria-label="Acciones">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {cuentasCobro.map((cuenta) => (
                    <tr key={cuenta.id}>
                      <td>
                        <strong>{cuenta.numero || '—'}</strong>
                      </td>
                      <td>{formatFecha(cuenta.fecha || cuenta.creadoEn)}</td>
                      <td>
                        <strong>{cuenta.clienteNombre || '—'}</strong>
                        {cuenta.clienteDocumento ? (
                          <div className="section-note">Doc. {cuenta.clienteDocumento}</div>
                        ) : null}
                      </td>
                      <td>
                        <span className="av-badge-simple">
                          {cuenta.cotizacionNumero || 'Cotización'}
                        </span>
                      </td>
                      <td>
                        <div className="av-metodos-chips">
                          {cuenta.metodosPago && cuenta.metodosPago.length > 0 ? (
                            cuenta.metodosPago.map((mp, i) => (
                              <span key={i} className="av-chip-mini">
                                {mp.banco}
                              </span>
                            ))
                          ) : (
                            <span className="section-note">Sin métodos</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <strong>{formatCop(cuenta.total || cuenta.subtotal)}</strong>
                      </td>
                      <td>
                        <div className="av-table-actions">
                          <button
                            type="button"
                            className="btn-secondary av-btn-action"
                            disabled={downloadingPdfId === cuenta.id}
                            onClick={() => void handleDownloadPdf(cuenta)}
                            title="Descargar PDF de la cuenta de cobro"
                          >
                            {downloadingPdfId === cuenta.id ? (
                              <LoaderCircle
                                className="spin"
                                size={14}
                                strokeWidth={2}
                                aria-hidden
                              />
                            ) : (
                              <Download size={14} strokeWidth={2} aria-hidden />
                            )}
                            PDF
                          </button>
                          {!readOnly ? (
                            <button
                              type="button"
                              className="btn-secondary av-btn-action av-btn-danger"
                              disabled={deletingCuentaId === cuenta.id}
                              onClick={() => void handleDeleteCuenta(cuenta)}
                              title="Eliminar cuenta de cobro"
                            >
                              {deletingCuentaId === cuenta.id ? (
                                <LoaderCircle
                                  className="spin"
                                  size={14}
                                  strokeWidth={2}
                                  aria-hidden
                                />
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
        </>
      ) : null}

      {/* SUBPESTAÑA 4: REFERENCIAS DE PAGO WOMPI */}
      {subtab === 'referencias_pago' ? <AvReferenciasPagoPanel readOnly={readOnly} /> : null}

      {/* SUBPESTAÑA 3: MÉTODOS DE PAGO */}
      {subtab === 'metodos_pago' ? (
        <>
          <div className="av-ingresos-toolbar">
            <div>
              <h3>Métodos de pago para cuentas de cobro</h3>
              <p className="section-note">
                Establece las cuentas bancarias, billeteras digitales y formas de consignación que
                aparecerán impresas en tus cuentas de cobro para que tus clientes realicen los pagos.
              </p>
            </div>
            <div className="av-ingresos-toolbar-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSubtab('cuentas_cobro')}
              >
                <FileText size={16} strokeWidth={2} aria-hidden />
                Ver cuentas de cobro
              </button>
              {!readOnly ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => openAddMetodo()}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Agregar método de pago
                </button>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="proyectos-status">
              <LoaderCircle className="spin" size={22} strokeWidth={2} aria-hidden />
              Cargando métodos de pago...
            </div>
          ) : null}

          {!loading && metodosPago.length === 0 ? (
            <div className="proyectos-empty">
              <Banknote size={28} strokeWidth={1.75} aria-hidden />
              <p>Aún no has configurado métodos de pago.</p>
              <p className="section-note">
                Agrega al menos una cuenta (ej. Bancolombia, Nequi, Daviplata) para que aparezca en el PDF de tus cuentas de cobro.
              </p>
              <div className="av-quick-templates">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openAddMetodo({ banco: 'Bancolombia', tipo: 'Ahorros' })}
                >
                  <Plus size={14} strokeWidth={2} /> + Bancolombia
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openAddMetodo({ banco: 'Nequi', tipo: 'Billetera digital' })}
                >
                  <Plus size={14} strokeWidth={2} /> + Nequi
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openAddMetodo({ banco: 'Daviplata', tipo: 'Billetera digital' })}
                >
                  <Plus size={14} strokeWidth={2} /> + Daviplata
                </button>
              </div>
            </div>
          ) : null}

          {!loading && metodosPago.length > 0 ? (
            <div className="av-metodos-grid">
              {metodosPago.map((metodo) => (
                <div
                  key={metodo.id}
                  className={`av-metodo-card ${metodo.activo ? 'is-active' : 'is-inactive'}`}
                >
                  <div className="av-metodo-card-head">
                    <div>
                      <h4 className="av-metodo-title">{metodo.banco}</h4>
                      <span className="av-metodo-badge-type">{metodo.tipoCuenta}</span>
                    </div>
                    <button
                      type="button"
                      className={`av-status-pill ${metodo.activo ? 'is-on' : 'is-off'}`}
                      onClick={() => void handleToggleMetodoActivo(metodo)}
                      disabled={readOnly}
                      title={metodo.activo ? 'Activo en cuentas de cobro' : 'Inactivo (pausado)'}
                    >
                      {metodo.activo ? 'Activo' : 'Inactivo'}
                    </button>
                  </div>

                  <div className="av-metodo-body">
                    <div className="av-metodo-numero-row">
                      <span className="av-metodo-numero-label">Número:</span>
                      <strong className="av-metodo-numero-val">{metodo.numero}</strong>
                    </div>

                    {metodo.titular ? (
                      <p className="av-metodo-detail">
                        <span>Titular:</span> {metodo.titular}
                      </p>
                    ) : null}

                    {metodo.documento ? (
                      <p className="av-metodo-detail">
                        <span>Doc:</span> {metodo.documento}
                      </p>
                    ) : null}

                    {metodo.instrucciones ? (
                      <p className="av-metodo-instructions">{metodo.instrucciones}</p>
                    ) : null}
                  </div>

                  {!readOnly ? (
                    <div className="av-metodo-card-footer">
                      <button
                        type="button"
                        className="btn-secondary av-btn-action"
                        onClick={() => openEditMetodo(metodo)}
                      >
                        <Pencil size={13} strokeWidth={2} />
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn-secondary av-btn-action av-btn-danger"
                        onClick={() => void handleDeleteMetodo(metodo)}
                      >
                        <Trash2 size={13} strokeWidth={2} />
                        Eliminar
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {/* ========================================================= */}
      {/* MODAL 1: NUEVA VENTA                                      */}
      {/* ========================================================= */}
      {modalOpen ? (
        <div className="modal-overlay" role="presentation" onClick={closeModal}>
          <div
            className="modal-panel modal-panel-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="av-venta-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="av-venta-modal-title">Nueva venta</h2>
              <button
                type="button"
                className="modal-close"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Cerrar"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <form className="modal-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
              <label className="login-field" htmlFor="av-venta-cliente">
                Cliente
                <select
                  id="av-venta-cliente"
                  value={clienteId}
                  onChange={(event) => {
                    setClienteId(event.target.value)
                    setCotizacionId('')
                  }}
                  required
                  disabled={submitting || clientes.length === 0}
                >
                  <option value="">Selecciona un cliente</option>
                  {clientes.map((cliente) => (
                    <option key={cliente.id} value={cliente.id}>
                      {clienteLabel(cliente)}
                    </option>
                  ))}
                </select>
              </label>

              {clienteSeleccionado ? (
                <div className="av-venta-cliente-info" aria-live="polite">
                  <p>
                    <strong>{clienteSeleccionado.nombre}</strong>
                  </p>
                  <p className="section-note">
                    {[
                      clienteSeleccionado.documento
                        ? `Documento ${clienteSeleccionado.documento}`
                        : null,
                      clienteSeleccionado.telefono,
                      clienteSeleccionado.correo,
                      clienteSeleccionado.ciudad,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              ) : null}

              <label className="login-field" htmlFor="av-venta-cotizacion">
                Cotización
                <select
                  id="av-venta-cotizacion"
                  value={cotizacionId}
                  onChange={(event) => setCotizacionId(event.target.value)}
                  required
                  disabled={submitting || !clienteId || cotizacionesFiltradas.length === 0}
                >
                  <option value="">
                    {!clienteId
                      ? 'Primero selecciona un cliente'
                      : cotizacionesFiltradas.length === 0
                        ? 'No hay cotizaciones para este cliente'
                        : 'Selecciona una cotización'}
                  </option>
                  {cotizacionesFiltradas.map((cotizacion) => (
                    <option key={cotizacion.id} value={cotizacion.id}>
                      {cotizacionLabel(cotizacion)}
                    </option>
                  ))}
                </select>
              </label>

              {cotizacionSeleccionada ? (
                <p className="section-note">
                  Subtotal {formatCop(cotizacionSeleccionada.subtotal)}
                  {cotizacionSeleccionada.resumen
                    ? ` · ${cotizacionSeleccionada.resumen.slice(0, 160)}`
                    : ''}
                </p>
              ) : null}

              <label className="login-field" htmlFor="av-venta-vendedor">
                Vendedor (C.C.)
                <select
                  id="av-venta-vendedor"
                  value={vendedorUid}
                  onChange={(event) => setVendedorUid(event.target.value)}
                  required
                  disabled={submitting || vendedores.length === 0}
                >
                  <option value="">
                    {vendedores.length === 0
                      ? 'No hay vendedores/admins con nombre y cédula'
                      : 'Selecciona por cédula'}
                  </option>
                  {vendedores.map((vendedor) => (
                    <option key={vendedor.uid} value={vendedor.uid}>
                      {vendedorLabel(vendedor)}
                    </option>
                  ))}
                </select>
              </label>

              <fieldset className="av-fieldset">
                <legend>Forma de pago</legend>
                <div className="av-radio-group">
                  <label className="av-radio-label">
                    <input
                      type="radio"
                      name="metodoPagoTipo"
                      value="efectivo"
                      checked={metodoPagoTipo === 'efectivo'}
                      onChange={() => {
                        setMetodoPagoTipo('efectivo')
                        setMetodoPagoCuenta('')
                      }}
                      disabled={submitting}
                    />
                    Efectivo
                  </label>
                  <label className="av-radio-label">
                    <input
                      type="radio"
                      name="metodoPagoTipo"
                      value="cuenta_bancaria"
                      checked={metodoPagoTipo === 'cuenta_bancaria'}
                      onChange={() => setMetodoPagoTipo('cuenta_bancaria')}
                      disabled={submitting}
                    />
                    Transferencia a cuenta bancaria
                  </label>
                </div>

                {metodoPagoTipo === 'cuenta_bancaria' ? (
                  <label className="login-field" htmlFor="av-venta-cuenta">
                    Cuenta bancaria
                    <input
                      id="av-venta-cuenta"
                      type="text"
                      value={metodoPagoCuenta}
                      onChange={(event) => setMetodoPagoCuenta(event.target.value)}
                      placeholder="Ej. Bancolombia Ahorros ...-1234"
                      required
                      disabled={submitting}
                    />
                  </label>
                ) : null}
              </fieldset>

              <label className="login-field" htmlFor="av-venta-notas">
                Notas (opcional)
                <textarea
                  id="av-venta-notas"
                  value={notas}
                  onChange={(event) => setNotas(event.target.value)}
                  placeholder="Detalles sobre entrega, comprobante, etc."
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
                  onClick={closeModal}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? (
                    <>
                      <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                      Guardando...
                    </>
                  ) : (
                    'Registrar venta'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ========================================================= */}
      {/* MODAL 2: GENERAR CUENTA DE COBRO                          */}
      {/* ========================================================= */}
      {modalCuentaOpen ? (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={() => !cuentaSubmitting && setModalCuentaOpen(false)}
        >
          <div
            className="modal-panel modal-panel-wide av-modal-cuenta"
            role="dialog"
            aria-modal="true"
            aria-labelledby="av-cuenta-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="av-cuenta-modal-title">Generar cuenta de cobro</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setModalCuentaOpen(false)}
                disabled={cuentaSubmitting}
                aria-label="Cerrar"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <form
              className="modal-form"
              onSubmit={(event) => void handleCreateCuentaCobro(event)}
              noValidate
            >
              <label className="login-field" htmlFor="av-cuenta-cotizacion">
                Cotización base para el cobro
                <select
                  id="av-cuenta-cotizacion"
                  value={cuentaCotizacionId}
                  onChange={(event) => handleSelectCotizacionCuenta(event.target.value)}
                  required
                  disabled={cuentaSubmitting || cotizaciones.length === 0}
                >
                  <option value="">Selecciona una cotización</option>
                  {cotizaciones.map((cot) => (
                    <option key={cot.id} value={cot.id}>
                      {cot.numero || cot.id} · {cot.clienteNombre || 'Cliente'} ·{' '}
                      {formatCop(cot.subtotal)}
                    </option>
                  ))}
                </select>
              </label>

              {/* Vista previa de los servicios y cliente de la cotización seleccionada */}
              {cotizacionCuentaSeleccionada ? (
                <div className="av-cuenta-preview-card">
                  <div className="av-cuenta-preview-header">
                    <div>
                      <p className="dashboard-eyebrow">Cliente facturado</p>
                      <h4>{cotizacionCuentaSeleccionada.clienteNombre}</h4>
                      <p className="section-note">
                        {[
                          cotizacionCuentaSeleccionada.clienteDocumento
                            ? `Doc. ${cotizacionCuentaSeleccionada.clienteDocumento}`
                            : null,
                          cotizacionCuentaSeleccionada.clienteTelefono,
                          cotizacionCuentaSeleccionada.clienteCorreo,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="av-cuenta-preview-total">
                      <span className="av-cuenta-preview-total-label">Total a cobrar:</span>
                      <strong>{formatCop(cotizacionCuentaSeleccionada.subtotal)}</strong>
                      <span className="av-cuenta-preview-total-letras">
                        {numeroEnLetrasCop(cotizacionCuentaSeleccionada.subtotal)}
                      </span>
                    </div>
                  </div>

                  <div className="av-cuenta-items-list">
                    <p className="dashboard-eyebrow">
                      Servicios incluidos ({cotizacionCuentaSeleccionada.items?.length || 0})
                    </p>
                    <ul>
                      {(cotizacionCuentaSeleccionada.items || []).map((it, idx) => (
                        <li key={idx}>
                          <span>
                            {it.referencia ? `[${it.referencia}] ` : ''}
                            {it.concepto} × {it.unidades || 1}
                          </span>
                          <strong>{formatCop(it.valor)}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}

              <label className="login-field" htmlFor="av-cuenta-concepto">
                Concepto formal del cobro
                <textarea
                  id="av-cuenta-concepto"
                  value={cuentaConcepto}
                  onChange={(event) => setCuentaConcepto(event.target.value)}
                  placeholder="Por concepto de prestación de servicios audiovisuales según cotización..."
                  rows={2}
                  disabled={cuentaSubmitting}
                />
              </label>

              <div className="sitio-web-grid-2">
                <label className="login-field" htmlFor="av-cuenta-fecha">
                  Fecha de expedición
                  <input
                    id="av-cuenta-fecha"
                    type="date"
                    value={cuentaFecha}
                    onChange={(event) => setCuentaFecha(event.target.value)}
                    disabled={cuentaSubmitting}
                  />
                </label>
                <label className="login-field" htmlFor="av-cuenta-vencimiento">
                  Fecha de vencimiento (opcional)
                  <input
                    id="av-cuenta-vencimiento"
                    type="date"
                    value={cuentaFechaVencimiento}
                    onChange={(event) => setCuentaFechaVencimiento(event.target.value)}
                    disabled={cuentaSubmitting}
                  />
                </label>
              </div>

              {/* Selector de Métodos de Pago para imprimir en el documento */}
              <fieldset className="av-fieldset">
                <legend>Métodos de pago a incluir en la cuenta de cobro</legend>
                <p className="section-note" style={{ marginBottom: '0.5rem' }}>
                  Marca las cuentas donde el cliente podrá consignar. Aparecerán destacadas en el PDF.
                </p>

                {metodosPago.length === 0 ? (
                  <div className="av-empty-notice">
                    <p>No tienes métodos de pago guardados aún.</p>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => openAddMetodo()}
                    >
                      <Plus size={14} /> Configurar una cuenta bancaria
                    </button>
                  </div>
                ) : (
                  <div className="av-metodos-checkbox-list">
                    {metodosPago.map((mp) => {
                      const checked = cuentaMetodosSeleccionados.includes(mp.id)
                      return (
                        <label
                          key={mp.id}
                          className={`av-metodo-check-card ${checked ? 'is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMetodoSeleccionado(mp.id)}
                            disabled={cuentaSubmitting}
                          />
                          <div className="av-metodo-check-content">
                            <strong>
                              {mp.banco} · {mp.tipoCuenta}
                            </strong>
                            <span>N° {mp.numero}</span>
                            {mp.titular ? (
                              <small>
                                Titular: {mp.titular} {mp.documento ? `(${mp.documento})` : ''}
                              </small>
                            ) : null}
                          </div>
                        </label>
                      )
                    })}
                  </div>
                )}
              </fieldset>

              <label className="login-field" htmlFor="av-cuenta-notas">
                Notas / observaciones adicionales (opcional)
                <textarea
                  id="av-cuenta-notas"
                  value={cuentaNotas}
                  onChange={(event) => setCuentaNotas(event.target.value)}
                  placeholder="Ej. Enviar soporte de pago al correo pagos@elgenio.co o al WhatsApp de contacto."
                  rows={2}
                  disabled={cuentaSubmitting}
                />
              </label>

              {cuentaFormError ? (
                <p className="proyectos-status proyectos-status-error" role="alert">
                  <AlertCircle size={16} strokeWidth={2} aria-hidden />
                  {cuentaFormError}
                </p>
              ) : null}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalCuentaOpen(false)}
                  disabled={cuentaSubmitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={cuentaSubmitting || !cuentaCotizacionId}
                >
                  {cuentaSubmitting ? (
                    <>
                      <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                      Generando PDF...
                    </>
                  ) : (
                    <>
                      <Download size={16} strokeWidth={2} aria-hidden />
                      Generar y descargar PDF
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ========================================================= */}
      {/* MODAL 3: AGREGAR / EDITAR MÉTODO DE PAGO                  */}
      {/* ========================================================= */}
      {modalMetodoOpen ? (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={() => !metodoSubmitting && setModalMetodoOpen(false)}
        >
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="av-metodo-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="av-metodo-modal-title">
                {metodoEditingId ? 'Editar método de pago' : 'Nuevo método de pago'}
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setModalMetodoOpen(false)}
                disabled={metodoSubmitting}
                aria-label="Cerrar"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <form
              className="modal-form"
              onSubmit={(event) => void handleSaveMetodoPago(event)}
              noValidate
            >
              {!metodoEditingId ? (
                <div className="av-quick-templates">
                  <span className="section-note">Relleno rápido:</span>
                  <button
                    type="button"
                    className="av-chip-mini"
                    onClick={() => {
                      setMetodoBanco('Bancolombia')
                      setMetodoTipoCuenta('Ahorros')
                    }}
                  >
                    Bancolombia
                  </button>
                  <button
                    type="button"
                    className="av-chip-mini"
                    onClick={() => {
                      setMetodoBanco('Nequi')
                      setMetodoTipoCuenta('Billetera digital')
                    }}
                  >
                    Nequi
                  </button>
                  <button
                    type="button"
                    className="av-chip-mini"
                    onClick={() => {
                      setMetodoBanco('Daviplata')
                      setMetodoTipoCuenta('Billetera digital')
                    }}
                  >
                    Daviplata
                  </button>
                  <button
                    type="button"
                    className="av-chip-mini"
                    onClick={() => {
                      setMetodoBanco('Banco de Bogotá')
                      setMetodoTipoCuenta('Ahorros')
                    }}
                  >
                    Banco de Bogotá
                  </button>
                </div>
              ) : null}

              <div className="sitio-web-grid-2">
                <label className="login-field" htmlFor="av-metodo-banco">
                  Banco o entidad
                  <input
                    id="av-metodo-banco"
                    type="text"
                    value={metodoBanco}
                    onChange={(event) => setMetodoBanco(event.target.value)}
                    placeholder="Ej. Bancolombia, Nequi, Daviplata"
                    required
                    disabled={metodoSubmitting}
                  />
                </label>

                <label className="login-field" htmlFor="av-metodo-tipo">
                  Tipo de cuenta
                  <select
                    id="av-metodo-tipo"
                    value={metodoTipoCuenta}
                    onChange={(event) => setMetodoTipoCuenta(event.target.value)}
                    disabled={metodoSubmitting}
                  >
                    <option value="Ahorros">Cuenta de Ahorros</option>
                    <option value="Corriente">Cuenta Corriente</option>
                    <option value="Billetera digital">Billetera digital (Nequi / Daviplata)</option>
                    <option value="Otro">Otro medio</option>
                  </select>
                </label>
              </div>

              <label className="login-field" htmlFor="av-metodo-num">
                Número de cuenta o celular
                <input
                  id="av-metodo-num"
                  type="text"
                  value={metodoNumero}
                  onChange={(event) => setMetodoNumero(event.target.value)}
                  placeholder="Ej. 123-456789-01 o 300 123 4567"
                  required
                  disabled={metodoSubmitting}
                />
              </label>

              <div className="sitio-web-grid-2">
                <label className="login-field" htmlFor="av-metodo-titular">
                  Nombre del titular
                  <input
                    id="av-metodo-titular"
                    type="text"
                    value={metodoTitular}
                    onChange={(event) => setMetodoTitular(event.target.value)}
                    placeholder="Nombre completo o razón social"
                    disabled={metodoSubmitting}
                  />
                </label>

                <label className="login-field" htmlFor="av-metodo-doc">
                  Cédula o NIT del titular
                  <input
                    id="av-metodo-doc"
                    type="text"
                    value={metodoDocumento}
                    onChange={(event) => setMetodoDocumento(event.target.value)}
                    placeholder="Ej. C.C. 1.234.567.890 o NIT"
                    disabled={metodoSubmitting}
                  />
                </label>
              </div>

              <label className="login-field" htmlFor="av-metodo-instr">
                Instrucciones adicionales (opcional)
                <input
                  id="av-metodo-instr"
                  type="text"
                  value={metodoInstrucciones}
                  onChange={(event) => setMetodoInstrucciones(event.target.value)}
                  placeholder="Ej. Llave Bre-B / Enviar comprobante al WhatsApp"
                  disabled={metodoSubmitting}
                />
              </label>

              <label className="av-checkbox-label">
                <input
                  type="checkbox"
                  checked={metodoActivo}
                  onChange={(event) => setMetodoActivo(event.target.checked)}
                  disabled={metodoSubmitting}
                />
                Método activo (aparecerá disponible para cuentas de cobro)
              </label>

              {metodoFormError ? (
                <p className="proyectos-status proyectos-status-error" role="alert">
                  <AlertCircle size={16} strokeWidth={2} aria-hidden />
                  {metodoFormError}
                </p>
              ) : null}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalMetodoOpen(false)}
                  disabled={metodoSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={metodoSubmitting}>
                  {metodoSubmitting ? (
                    <>
                      <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden />
                      Guardando...
                    </>
                  ) : (
                    'Guardar método'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  )
}
