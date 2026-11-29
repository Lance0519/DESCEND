import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Info, LogIn } from 'lucide-react'
import { AuthNavBar } from '../components/AuthNavBar'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { isGoogleSignInEnabled } from '../utils/googleAuth'
import { PageBackground } from '../components/PageBackground'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { getPendingGuestRedirectPath } from '../hooks/useCloudSave'
import { authErrorMessage } from '../lib/authErrors'
import { setCloudSaveConsent } from '../lib/cloudSaveConsent'
import './AuthForm.css'

export function LoginPage() {
  const { t } = useLanguage()
  const { user, loading: authLoading, signIn, configured } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const rawRedirect = searchParams.get('redirect')
  const pendingPath = getPendingGuestRedirectPath()
  const redirectTarget = rawRedirect || pendingPath || '/dashboard'
  const isSavingResult =
    rawRedirect === '/results' || rawRedirect === '/management' || Boolean(pendingPath)
  const isExistingNotice = searchParams.get('existing') === '1'
  const initialEmail = searchParams.get('email') || ''

  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const showGoogle = configured && isGoogleSignInEnabled()

  useEffect(() => {
    if (initialEmail) {
      passwordRef.current?.focus()
    }
  }, [initialEmail])

  if (!authLoading && user) {
    return <Navigate to={redirectTarget} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (!configured) throw new Error('Supabase is not configured. You can continue as guest.')
      if (isSavingResult) {
        setCloudSaveConsent('yes')
      }
      await signIn(email.trim(), password)
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      setError(authErrorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  const backTo =
    rawRedirect === '/results' || rawRedirect === '/management' ? rawRedirect : '/access'

  const registerLink =
    redirectTarget !== '/dashboard'
      ? `/register?redirect=${encodeURIComponent(redirectTarget)}`
      : '/register'

  const bannerMessage = isExistingNotice
    ? isSavingResult
      ? t.loginExistingAccountBanner
      : t.loginExistingPlainBanner
    : isSavingResult
      ? t.loginToSaveBanner
      : null

  return (
    <PageBackground>
      <div className="auth-form-page">
        <AuthNavBar backTo={backTo} />
        <form className="auth-form" onSubmit={(e) => void onSubmit(e)}>
          <h1>
            <LogIn size={22} aria-hidden /> {t.accessSignIn}
          </h1>
          {bannerMessage ? (
            <div className="auth-form__banner" role="status">
              <Info size={18} aria-hidden />
              <span>{bannerMessage}</span>
            </div>
          ) : null}
          <label>
            {t.email}
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            {t.password}
            <div className="auth-form__password-wrap">
              <input
                ref={passwordRef}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-form__password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </label>
          {error ? (
            <p className="auth-form__error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={busy}>
            {busy ? t.signingIn : t.signInSubmit}
          </button>
          {showGoogle ? (
            <>
              <div className="auth-form__divider">
                <span>{t.authDividerOr}</span>
              </div>
              <GoogleSignInButton
                onBeforeClick={() => {
                  if (isSavingResult) setCloudSaveConsent('yes')
                }}
              />
            </>
          ) : null}
          <p className="auth-form__links">
            <Link to="/forgot-password">{t.forgotPassword}</Link>
            <Link to={registerLink}>{t.accessRegister}</Link>
          </p>
        </form>
      </div>
    </PageBackground>
  )
}
