// Oturum gerektirmeyen hesap ekranlarının (parola sıfırlama, e-posta doğrulama) ortak kartı.
// Giriş ekranıyla aynı görünüm (LoginPage.css).
import { useEffect } from 'react'
import { Building2 } from 'lucide-react'
import '../LoginPage.css'

export default function AccountCard({ title, subtitle, documentTitle, children }) {
  useEffect(() => {
    document.title = `${documentTitle ?? title} · Smart Office`
  }, [documentTitle, title])

  return (
    <div className="login-page">
      <main className="login-main">
        <section className="login-card" aria-labelledby="account-title">
          <header className="login-brand">
            <span className="login-logo" aria-hidden="true">
              <Building2 size={20} />
            </span>
            <span className="login-brand__text">
              <span className="login-product">Smart Office</span>
              <span className="login-tagline">Akıllı ofis yönetim sistemi</span>
            </span>
          </header>
          <h1 id="account-title" className="login-title">{title}</h1>
          {subtitle && <p className="login-subtitle">{subtitle}</p>}
          {children}
        </section>
      </main>
      <footer className="login-footer">© {new Date().getFullYear()} Smart Office</footer>
    </div>
  )
}
