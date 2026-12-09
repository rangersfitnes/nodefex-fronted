import { Link, useNavigate } from 'react-router-dom'
import { SITE_URL } from '../config'
import { useAuth } from '../contexts/AuthContext'
import { ArrowRight, CreditCard, Hexagon, LogOut } from '../icons'
import { AvReferenciasPagoPanel } from './AvReferenciasPagoPanel'

export function ReferenciasPagoPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/admin', { replace: true })
  }

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div className="dashboard-brand">
          <span className="login-mark" aria-hidden>
            <Hexagon size={20} strokeWidth={2.25} />
          </span>
          <span>Nodefex Technology</span>
        </div>
        <div className="dashboard-user">
          <span className="dashboard-email">{user?.email}</span>
          <button type="button" className="dashboard-logout" onClick={() => void handleLogout()}>
            <LogOut size={16} strokeWidth={2} aria-hidden />
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="dashboard-main">
        <Link to="/admin/dashboard" className="back-link">
          <ArrowRight size={16} strokeWidth={2} className="back-link-icon" aria-hidden />
          Volver al dashboard
        </Link>

        <section className="dashboard-hero">
          <p className="dashboard-eyebrow">
            <CreditCard size={14} strokeWidth={2} aria-hidden />
            Pagos
          </p>
          <div className="dashboard-hero-row">
            <div>
              <h1>Referencias de pago</h1>
              <p className="dashboard-copy">
                Crea referencias con concepto y valor para que tus clientes paguen en{' '}
                <a href={`${SITE_URL}/pagos`} target="_blank" rel="noreferrer">
                  nodefex.com/pagos
                </a>{' '}
                con Wompi y reciban constancia del pago exitoso.
              </p>
            </div>
            <div className="hero-actions">
              <a className="btn-secondary" href={`${SITE_URL}/pagos`} target="_blank" rel="noreferrer">
                Abrir portal de pagos
                <ArrowRight size={16} strokeWidth={2} aria-hidden />
              </a>
            </div>
          </div>
        </section>

        <section className="usuarios-section" aria-label="Referencias de pago Wompi">
          <AvReferenciasPagoPanel />
        </section>
      </main>
    </div>
  )
}
