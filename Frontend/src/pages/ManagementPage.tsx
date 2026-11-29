import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  Apple,
  HeartPulse,
  LayoutDashboard,
  LogIn,
  Moon,
  Pencil,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ContactSupport } from '../components/ContactSupport'
import { PageBackground } from '../components/PageBackground'
import { TipCard } from '../components/ui/TipCard'
import { AppNavBar } from '../components/ui/AppNavBar'
import { useAssessment } from '../context/AssessmentContext'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import {
  cachePendingGuestResult,
  clearPendingGuestResult,
  getPendingGuestResult,
  useCloudSave,
} from '../hooks/useCloudSave'
import { setCloudSaveConsent } from '../lib/cloudSaveConsent'
import './ManagementPage.css'

export function ManagementPage() {
  const { t } = useLanguage()
  const {
    answers,
    setAnswersBulk,
    resetAssessment,
    activeRecord,
    setActiveRecord,
    setEditingRecord,
    resultSavedState,
    setResultSavedState,
  } = useAssessment()
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { status, setStatus, save, begin } = useCloudSave()
  const savedForUserRef = useRef<string | null>(null)

  const [cachedPending] = useState(() => {
    const p = getPendingGuestResult()
    return p && (p.kind === 'management' || p.preDiagnosed || p.answers?.diagnosedT2dm === 'yes')
      ? p
      : null
  })

  useEffect(() => {
    if (answers.diagnosedT2dm !== 'yes' && cachedPending) {
      setAnswersBulk(cachedPending.answers)
    }
  }, [answers.diagnosedT2dm, cachedPending, setAnswersBulk])

  const activeAnswers =
    answers.diagnosedT2dm === 'yes' ? answers : (cachedPending?.answers ?? answers)
  const onset = activeAnswers.ageAtDiagnosis ?? cachedPending?.ageAtDiagnosis ?? null

  const persist = useCallback(async () => {
    if (!user || activeAnswers.diagnosedT2dm !== 'yes') return
    const outcome = await save({
      userId: user.id,
      riskScore: null,
      riskTier: null,
      preDiagnosed: true,
      ageOfOnset: onset,
      answers: activeAnswers,
    })
    if (outcome.ok) {
      if (outcome.record) setActiveRecord(outcome.record)
      setResultSavedState('saved')
      clearPendingGuestResult()
    }
  }, [user, activeAnswers, onset, save, setActiveRecord, setResultSavedState])

  useEffect(() => {
    if (authLoading) return
    if (activeAnswers.diagnosedT2dm !== 'yes') return

    if (resultSavedState === 'updated') {
      setStatus('updated')
      return
    }
    if (resultSavedState === 'saved') {
      setStatus('saved')
      return
    }

    if (!user) {
      begin(false)
      return
    }

    if (savedForUserRef.current === user.id) return
    savedForUserRef.current = user.id
    void persist()
  }, [
    authLoading,
    activeAnswers.diagnosedT2dm,
    user,
    resultSavedState,
    begin,
    persist,
    setStatus,
  ])

  if (activeAnswers.diagnosedT2dm !== 'yes') {
    return <Navigate to="/assessment" replace />
  }

  const tips = [
    { icon: Apple, title: t.mgmtTipDietTitle, text: t.mgmtTipDietText },
    { icon: Activity, title: t.mgmtTipActivityTitle, text: t.mgmtTipActivityText },
    { icon: HeartPulse, title: t.mgmtTipCareTitle, text: t.mgmtTipCareText },
    { icon: Moon, title: t.mgmtTipLifestyleTitle, text: t.mgmtTipLifestyleText },
  ]

  function onEditOnset() {
    setAnswersBulk(activeAnswers)
    if (user && activeRecord) {
      setEditingRecord(activeRecord)
    } else {
      setEditingRecord(null)
    }
    navigate('/assessment?mode=onset&from=management')
  }

  return (
    <PageBackground>
      <div className="mgmt">
        <AppNavBar
          showHome={true}
          right={
            user ? (
              <>
                <Link to="/dashboard" className="app-nav__link">
                  {t.dashboardNav}
                </Link>
                <Link to="/account" className="app-nav__link">
                  {t.accountNav}
                </Link>
              </>
            ) : (
              <Link
                to="/login?redirect=/management"
                className="app-nav__link"
                onClick={() => {
                  setCloudSaveConsent('yes')
                  cachePendingGuestResult(activeAnswers, null, null, null, {
                    kind: 'management',
                    preDiagnosed: true,
                    ageAtDiagnosis: onset,
                  })
                }}
              >
                {t.accessSignIn}
              </Link>
            )
          }
        />
        <motion.main
          className="mgmt__card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <p className="mgmt__badge">{t.mgmtBadge}</p>
          <h1>{t.mgmtTitle}</h1>
          <p className="mgmt__lead">{t.mgmtLead}</p>
          {onset != null ? (
            <p className="mgmt__onset">
              {t.mgmtOnsetLabel}: <strong>{onset}</strong>
            </p>
          ) : null}

          <ul className="mgmt__tips">
            {tips.map(({ icon, title, text }) => (
              <TipCard key={title} icon={icon} title={title} text={text} />
            ))}
          </ul>

          <p className="mgmt__disclaimer">{t.mgmtDisclaimer}</p>
          <ContactSupport />

          {status === 'saving' ? (
            <p className="mgmt__save" role="status">
              {t.savingResult}
            </p>
          ) : null}
          {status === 'updated' ? (
            <div className="mgmt__save mgmt__save--ok" role="status">
              <span>{t.saveUpdatedSuccess}</span>
              <Link to="/dashboard" className="mgmt__save-dash-link">
                <LayoutDashboard size={15} aria-hidden />
                {t.viewInDashboard}
              </Link>
            </div>
          ) : null}
          {status === 'saved' ? (
            <div className="mgmt__save mgmt__save--ok" role="status">
              <span>{t.guestSaveSuccess || t.saveSuccess}</span>
              <Link to="/dashboard" className="mgmt__save-dash-link">
                <LayoutDashboard size={15} aria-hidden />
                {t.viewInDashboard}
              </Link>
            </div>
          ) : null}
          {status === 'guest' ? (
            <div className="mgmt__guest-card">
              <div className="mgmt__guest-icon" aria-hidden>
                <ShieldCheck size={24} />
              </div>
              <div className="mgmt__guest-info">
                <h3>{t.guestSaveTitle}</h3>
                <p>{t.guestSaveManagementDesc}</p>
              </div>
              <div className="mgmt__guest-actions">
                <Link
                  to="/login?redirect=/management"
                  className="mgmt__guest-btn mgmt__guest-btn--primary"
                  onClick={() => {
                    setCloudSaveConsent('yes')
                    cachePendingGuestResult(activeAnswers, null, null, null, {
                      kind: 'management',
                      preDiagnosed: true,
                      ageAtDiagnosis: onset,
                    })
                  }}
                >
                  <LogIn size={17} aria-hidden />
                  {t.guestSaveLogin}
                </Link>
                <Link
                  to="/register?redirect=/management"
                  className="mgmt__guest-btn mgmt__guest-btn--secondary"
                  onClick={() => {
                    setCloudSaveConsent('yes')
                    cachePendingGuestResult(activeAnswers, null, null, null, {
                      kind: 'management',
                      preDiagnosed: true,
                      ageAtDiagnosis: onset,
                    })
                  }}
                >
                  <UserPlus size={17} aria-hidden />
                  {t.guestSaveRegister}
                </Link>
              </div>
            </div>
          ) : null}

          <div className="mgmt__actions">
            <button type="button" className="btn btn--primary" onClick={onEditOnset}>
              <Pencil size={17} aria-hidden />
              {t.mgmtEditOnset}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                resetAssessment()
                navigate('/assessment')
              }}
            >
              {t.mgmtRestart}
            </button>
            <Link to="/" className="btn btn--ghost">
              {t.backHome}
            </Link>
          </div>
        </motion.main>
      </div>
    </PageBackground>
  )
}
