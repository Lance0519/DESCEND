import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Info, UserPlus } from 'lucide-react'
import { AuthNavBar } from '../components/AuthNavBar'
import { PageBackground } from '../components/PageBackground'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { getPendingGuestRedirectPath } from '../hooks/useCloudSave'
import { authErrorMessage } from '../lib/authErrors'
import { setCloudSaveConsent } from '../lib/cloudSaveConsent'
import './AuthForm.css'

function isExistingAccountError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message.toLowerCase() : ''
  return (
    raw.includes('already_registered') ||
    raw.includes('already registered') ||
    raw.includes('already been registered') ||
    raw.includes('user already exists')
  )
}

export function RegisterPage() {
  const { t } = useLanguage()
  const { user, loading: authLoading, signUp, configured } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const rawRedirect = searchParams.get('redirect')
  const pendingPath = getPendingGuestRedirectPath()
  const redirectTarget = rawRedirect || pendingPath || '/dashboard'
  const isSavingResult =
    rawRedirect === '/results' || rawRedirect === '/management' || Boolean(pendingPath)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [healthConsent, setHealthConsent] = useState(false)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const consentsReady = termsAccepted && healthConsent && ageConfirmed

  if (!authLoading && user) {
    return <Navigate to={redirectTarget} replace />
  }

  function buildLoginUrl(options?: { withEmail?: boolean; existing?: boolean }) {
    const params = new URLSearchParams()
    if (redirectTarget !== '/dashboard') params.set('redirect', redirectTarget)
    if (options?.withEmail && email.trim()) params.set('email', email.trim())
    if (options?.existing) params.set('existing', '1')
    const query = params.toString()
    return query ? `/login?${query}` : '/login'
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (password !== confirm) {
        setError(t.passwordMismatch)
        return
      }
      if (!consentsReady) {
        setError(t.consentRequired)
        return
      }
      if (!configured) throw new Error('Supabase is not configured')
      if (isSavingResult) {
        setCloudSaveConsent('yes')
      }
      const { needsEmailConfirm } = await signUp(email, password, displayName, {
        terms_accepted: true,
        health_consent_accepted: true,
        age_confirmed: true,
        consent_timestamp: new Date().toISOString(),
      })
      if (needsEmailConfirm) {
        setInfo(`${t.checkEmailTitle}. ${t.checkEmailText} ${t.checkEmailNext}`)
        return
      }
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      if (isExistingAccountError(err)) {
        if (isSavingResult) setCloudSaveConsent('yes')
        navigate(buildLoginUrl({ withEmail: true, existing: true }), { replace: true })
        return
      }
      setError(authErrorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  const backTo =
    rawRedirect === '/results' || rawRedirect === '/management' ? rawRedirect : '/access'

  const loginLink = buildLoginUrl()
  const postConfirmLoginLink = buildLoginUrl({ withEmail: true })

  return (
    <PageBackground>
      <div className="auth-form-page">
        <AuthNavBar backTo={backTo} />
        <div className="auth-form-stack">
          <aside className="auth-form-emergency" role="note">
            <strong>{t.registerEmergencyTitle}</strong>
            {t.registerEmergencyText}
          </aside>
          <form className="auth-form" onSubmit={(e) => void onSubmit(e)}>
            <h1>
              <UserPlus size={22} aria-hidden /> {t.accessRegister}
            </h1>
            {isSavingResult ? (
              <div className="auth-form__banner" role="status">
                <Info size={18} aria-hidden />
                <span>
                  {t.registerToSaveBanner}{' '}
                  <Link to={loginLink} className="auth-form__banner-link">
                    {t.registerAlreadyHaveAccountCta}
                  </Link>
                </span>
              </div>
            ) : null}
            <label>
              {t.displayName}
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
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
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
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
            <label>
              {t.confirmPassword}
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            {error ? (
              <p className="auth-form__error" role="alert">
                {error}
              </p>
            ) : null}
            {info ? (
              <>
                <p className="auth-form__ok">{info}</p>
                <Link to={postConfirmLoginLink} className="auth-form__submit-link">
                  {t.goToSignIn}
                </Link>
              </>
            ) : (
              <>
                <div className="auth-form__consents">
                  <label className="auth-form__check">
                    <input
                      type="checkbox"
                      required
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                    />
                    <span>
                      {t.consentTermsPrefix}
                      <Link to="/terms" target="_blank" rel="noopener noreferrer">
                        {t.consentTermsLink}
                      </Link>
                      {t.consentTermsMid}
                      <Link to="/privacy" target="_blank" rel="noopener noreferrer">
                        {t.consentPrivacyLink}
                      </Link>
                      {t.consentTermsSuffix}
                    </span>
                  </label>
                  <label className="auth-form__check">
                    <input
                      type="checkbox"
                      required
                      checked={healthConsent}
                      onChange={(e) => setHealthConsent(e.target.checked)}
                    />
                    <span>{t.consentHealth}</span>
                  </label>
                  <label className="auth-form__check">
                    <input
                      type="checkbox"
                      required
                      checked={ageConfirmed}
                      onChange={(e) => setAgeConfirmed(e.target.checked)}
                    />
                    <span>{t.consentAge}</span>
                  </label>
                </div>
                <p className="auth-form__medical">
                  <strong>{t.registerMedicalTitle}</strong> {t.registerMedicalText}
                </p>
                <button type="submit" disabled={busy || !consentsReady}>
                  {busy ? t.creatingAccount : t.registerSubmit}
                </button>
              </>
            )}
            <p className="auth-form__links">
              <Link to={loginLink}>{t.accessSignIn}</Link>
              <Link to="/access">{t.accessGuest}</Link>
            </p>
          </form>
        </div>
      </div>
    </PageBackground>
  )
}
