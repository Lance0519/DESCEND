import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Check, ClipboardList, FlaskConical, Lock, Pencil, X } from 'lucide-react'
import { ChoiceButtons } from '../components/ChoiceButtons'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { NumberInput } from '../components/NumberInput'
import { PageBackground } from '../components/PageBackground'
import { ProgressBar } from '../components/ProgressBar'
import { QuestionCard } from '../components/QuestionCard'
import { ReviewSummary } from '../components/ReviewSummary'
import { SkipButton } from '../components/SkipButton'
import { SpeakButton } from '../components/SpeakButton'
import { AppNavBar } from '../components/ui/AppNavBar'
import { useAssessment } from '../context/AssessmentContext'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useAssessmentFlow } from '../hooks/useAssessmentFlow'
import { cachePendingGuestResult, clearPendingGuestResult } from '../hooks/useCloudSave'
import { useSpeech } from '../hooks/useSpeech'
import { clearDraft } from '../lib/draftStorage'
import { buildReviewGroups, firstMissingIndex } from '../lib/answerSummary'
import { getVisibleQuestions } from '../data/questions'
import {
  isStrictNumberField,
  validateAnswersForSubmit,
  validateNumberField,
  type NumberFieldError,
} from '../lib/assessmentValidation'
import { computeBmi, type AnswerKey, type AssessmentAnswers } from '../types/assessment'
import {
  persistAssessmentRecord,
  updateAssessmentRecordSurvey,
} from '../api/assessmentRecords'
import {
  PredictApiError,
  estimateAssessment,
  mapDiagnosedPayload,
  predictAssessment,
} from '../api/client'
import { mapPayload } from '../api/mapPayload'
import { mockScore } from '../utils/mockScore'
import { DiagnosisGate } from '../features/assessment/DiagnosisGate'
import { OnsetGate } from '../features/assessment/OnsetGate'
import { ResumeModal } from '../features/assessment/ResumeModal'
import {
  TestCasePickerModal,
  type PresetLoadMode,
} from '../features/assessment/TestCasePickerModal'
import { findTestCasePreset, type TestCasePreset } from '../data/testCasePresets'
import { isTestCasesUnlocked, lockTestCases } from '../lib/testCaseAuth'
import './AssessmentPage.css'

type DiagnosisGateMode = 'diagnosis' | 'onset' | 'survey' | 'review'

function initialGate(
  answers: AssessmentAnswers,
  requestedMode: string | null,
  hasEditingRecord: boolean,
  editingPreDiagnosed: boolean,
): DiagnosisGateMode {
  if (hasEditingRecord) {
    if (editingPreDiagnosed || answers.diagnosedT2dm === 'yes') return 'onset'
    return 'review'
  }
  if (requestedMode === 'onset') return 'onset'
  if (requestedMode === 'review' && Object.keys(answers).length > 0) return 'review'
  if (answers.diagnosedT2dm === 'no') return 'survey'
  if (answers.diagnosedT2dm === 'yes') return 'onset'
  return 'diagnosis'
}

function AssessmentToolbar({
  onHomeClick,
  onOpenTestCases,
  testCasesUnlocked,
}: {
  onHomeClick: () => void
  onOpenTestCases: () => void
  testCasesUnlocked: boolean
}) {
  const { t } = useLanguage()
  const { user } = useAuth()

  return (
    <AppNavBar
      showHome={true}
      onHomeClick={onHomeClick}
      right={
        <>
          <button
            type="button"
            className="app-nav__link app-nav__btn"
            onClick={onOpenTestCases}
            title={testCasesUnlocked ? t.testCasesTitle : t.testCasesLockTitle}
          >
            {testCasesUnlocked ? (
              <FlaskConical size={15} aria-hidden />
            ) : (
              <Lock size={14} aria-hidden />
            )}
            {t.testCasesBtn}
          </button>
          {user ? (
            <>
              <Link to="/dashboard" className="app-nav__link">
                {t.dashboardNav}
              </Link>
              <Link to="/account" className="app-nav__link">
                {t.accountNav}
              </Link>
            </>
          ) : (
            <Link to="/login?redirect=/assessment" className="app-nav__link">
              {t.accessSignIn}
            </Link>
          )}
        </>
      }
    />
  )
}

export function AssessmentPage() {
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const {
    answers,
    setAnswer,
    setAnswersBulk,
    setResult,
    questionIndex,
    setQuestionIndex,
    hasDraft,
    resetAssessment,
    editingRecord,
    setEditingRecord,
    setActiveRecord,
    setResultSavedState,
  } = useAssessment()
  const flow = useAssessmentFlow(answers, questionIndex, setQuestionIndex)
  const { speak, cancel, speaking } = useSpeech(language)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const requestedMode = searchParams.get('mode')
  const cameFrom = searchParams.get('from')
  const urlPreset = useMemo(() => findTestCasePreset(searchParams.get('tc')), [searchParams])
  const [testCasesUnlocked, setTestCasesUnlocked] = useState(() => isTestCasesUnlocked())
  const allowedUrlPreset = testCasesUnlocked ? urlPreset : undefined

  const [submitting, setSubmitting] = useState(false)
  const [draftNumbers, setDraftNumbers] = useState<Record<string, number | ''>>({})
  const [showTestCases, setShowTestCases] = useState(() => Boolean(urlPreset && !isTestCasesUnlocked()))
  const [activePresetId, setActivePresetId] = useState<string | null>(
    () => allowedUrlPreset?.id ?? null,
  )
  const [showResume, setShowResume] = useState(
    () =>
      !allowedUrlPreset &&
      !editingRecord &&
      requestedMode !== 'review' &&
      requestedMode !== 'onset' &&
      hasDraft &&
      Object.keys(answers).length > 0,
  )
  const [predictError, setPredictError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [attemptedNext, setAttemptedNext] = useState(false)
  const [gate, setGate] = useState<DiagnosisGateMode>(() => {
    if (allowedUrlPreset) {
      return allowedUrlPreset.answers.diagnosedT2dm === 'yes' ? 'onset' : 'review'
    }
    return initialGate(
      answers,
      requestedMode,
      Boolean(editingRecord),
      Boolean(editingRecord?.pre_diagnosed),
    )
  })
  const [onsetAge, setOnsetAge] = useState<number | ''>(() => {
    if (allowedUrlPreset && typeof allowedUrlPreset.answers.ageAtDiagnosis === 'number') {
      return allowedUrlPreset.answers.ageAtDiagnosis
    }
    return typeof answers.ageAtDiagnosis === 'number' ? answers.ageAtDiagnosis : ''
  })
  const [gateSubmitting, setGateSubmitting] = useState(false)
  const [returnToReview, setReturnToReview] = useState(false)
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)
  const resumeIndexRef = useRef<number>(questionIndex)

  const appliedUrlPreset = useRef<string | null>(null)
  useEffect(() => {
    if (!allowedUrlPreset || appliedUrlPreset.current === allowedUrlPreset.id) return
    appliedUrlPreset.current = allowedUrlPreset.id
    setAnswersBulk({ ...allowedUrlPreset.answers })
    setEditingRecord(null)
    setActiveRecord(null)
    setResultSavedState('unsaved')
    setQuestionIndex(0)
  }, [
    allowedUrlPreset,
    setAnswersBulk,
    setEditingRecord,
    setActiveRecord,
    setResultSavedState,
    setQuestionIndex,
  ])

  const appliedUserPrefs = useRef(false)
  useEffect(() => {
    if (!user || appliedUserPrefs.current || editingRecord || allowedUrlPreset) return
    appliedUserPrefs.current = true
    if (answers.age == null && user.preferredAge != null) {
      setAnswer('age', user.preferredAge)
    }
    if (!answers.sex && (user.preferredSex === 'male' || user.preferredSex === 'female')) {
      setAnswer('sex', user.preferredSex)
    }
  }, [user, editingRecord, allowedUrlPreset, answers.age, answers.sex, setAnswer])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  }, [gate])

  const current = flow.current

  const currentDraft =
    current && (current.type === 'number' || current.type === 'optionalNumber')
      ? draftNumbers[current.id] !== undefined
        ? draftNumbers[current.id]
        : typeof answers[current.id as AnswerKey] === 'number'
          ? (answers[current.id as AnswerKey] as number)
          : ''
      : ''

  const optionLabel = (key: string) => (t.options as Record<string, string>)[key] ?? key
  const questionText = current ? t.questions[current.questionKey] : ''
  const sectionLabel = current ? t.section[current.section] : ''

  const speakText = useMemo(() => {
    if (!current) return ''
    const opts = current.options?.map((o) => optionLabel(String(o.labelKey))).join('. ') ?? ''
    return `${questionText}. ${opts}`
  }, [current, questionText, language]) // eslint-disable-line react-hooks/exhaustive-deps

  const reviewGroups = useMemo(
    () => buildReviewGroups(flow.visible, answers, t),
    [flow.visible, answers, t],
  )
  const reviewMissingIndex = useMemo(() => firstMissingIndex(reviewGroups), [reviewGroups])
  const answeredCount = useMemo(
    () => flow.visible.filter((q) => flow.isAnswered(q)).length,
    [flow],
  )

  function rangeMessage(min?: number, max?: number) {
    return t.fieldOutOfRange
      .replace('{min}', min != null ? String(min) : '—')
      .replace('{max}', max != null ? String(max) : '—')
  }

  function messageForFieldError(code: NumberFieldError, min?: number, max?: number) {
    if (code === 'required') return t.fieldRequired
    if (code === 'range') return rangeMessage(min, max)
    return null
  }

  function messageForPredictError(err: unknown): string {
    if (err instanceof PredictApiError) {
      if (err.code === 'network') return t.predictErrorNetwork
      if (err.code === 'config') return t.predictErrorConfig
      if (err.code === 'invalid') return t.predictErrorInvalid
      if (err.code === 'http') {
        return err.message && err.message !== 'http' ? err.message : t.predictErrorText
      }
    }
    if (err instanceof Error && err.message) return err.message
    return t.predictErrorText
  }

  function onHomeRequest() {
    if (editingRecord) {
      setEditingRecord(null)
      navigate('/')
      return
    }
    if (Object.keys(answers).length > 0) {
      setShowLeaveConfirm(true)
    } else {
      navigate('/')
    }
  }

  function cancelSavedEditing() {
    cancel()
    setEditingRecord(null)
    if (cameFrom === 'results') {
      navigate('/results')
    } else if (cameFrom === 'management') {
      navigate('/management')
    } else {
      navigate('/dashboard')
    }
  }

  const editingSavedBanner = editingRecord ? (
    <div className="assessment-page__saved-edit-banner" role="status">
      <div className="assessment-page__saved-edit-copy">
        <strong>
          <Pencil size={15} aria-hidden />
          {t.editingSavedBannerTitle}
          {editingRecord.label ? `: ${editingRecord.label}` : ''}
        </strong>
        <span>{t.editingSavedBannerHint}</span>
      </div>
      <button
        type="button"
        className="assessment-page__saved-edit-cancel"
        onClick={cancelSavedEditing}
        disabled={submitting || gateSubmitting}
      >
        <X size={15} aria-hidden />
        {t.editingSavedCancel}
      </button>
    </div>
  ) : null

  function handleLoadPreset(preset: TestCasePreset, mode: PresetLoadMode) {
    cancel()
    setAnswersBulk({ ...preset.answers })
    setEditingRecord(null)
    setActiveRecord(null)
    setResultSavedState('unsaved')
    setDraftNumbers({})
    setPredictError(null)
    setFieldError(null)
    setAttemptedNext(false)
    setShowResume(false)
    setReturnToReview(false)
    setQuestionIndex(0)
    resumeIndexRef.current = 0
    setActivePresetId(preset.id)
    setShowTestCases(false)

    if (preset.answers.diagnosedT2dm === 'yes') {
      setOnsetAge(typeof preset.answers.ageAtDiagnosis === 'number' ? preset.answers.ageAtDiagnosis : '')
      setGate('onset')
      return
    }
    setOnsetAge('')
    setGate(mode === 'survey' ? 'survey' : 'review')
  }

  const activePreset = activePresetId ? findTestCasePreset(activePresetId) : undefined

  const activePresetBanner = activePreset ? (
    <div className="assessment-page__preset-banner" role="status">
      <div className="assessment-page__preset-copy">
        <strong>
          <FlaskConical size={15} aria-hidden />
          {t.testCasesActiveBadge}: {activePreset.id} —{' '}
          {language === 'tl' ? activePreset.titleTl : activePreset.titleEn}
        </strong>
        <span>{language === 'tl' ? activePreset.summaryTl : activePreset.summaryEn}</span>
      </div>
      <button
        type="button"
        className="assessment-page__saved-edit-cancel"
        onClick={() => setShowTestCases(true)}
      >
        {t.testCasesSwitch}
      </button>
    </div>
  ) : null

  const toolbarElement = (
    <AssessmentToolbar
      onHomeClick={onHomeRequest}
      onOpenTestCases={() => setShowTestCases(true)}
      testCasesUnlocked={testCasesUnlocked}
    />
  )

  const testCaseModal = (
    <TestCasePickerModal
      open={showTestCases}
      unlocked={testCasesUnlocked}
      activePresetId={activePresetId}
      onClose={() => setShowTestCases(false)}
      onUnlocked={() => {
        setTestCasesUnlocked(true)
        if (urlPreset) {
          appliedUrlPreset.current = urlPreset.id
          handleLoadPreset(urlPreset, 'review')
        }
      }}
      onLock={() => {
        lockTestCases()
        setTestCasesUnlocked(false)
        setActivePresetId(null)
        setShowTestCases(false)
      }}
      onSelect={handleLoadPreset}
    />
  )

  if (showResume) {
    return (
      <>
        <ResumeModal
          toolbar={toolbarElement}
          onResume={() => {
            setShowResume(false)
            if (answers.diagnosedT2dm === 'yes' && answers.ageAtDiagnosis != null) {
              navigate('/management', { replace: true })
              return
            }
            setGate(initialGate(answers, null, false, false))
          }}
          onStartOver={() => {
            resetAssessment()
            setActivePresetId(null)
            setGate('diagnosis')
            setOnsetAge('')
            setShowResume(false)
          }}
        />
        {testCaseModal}
      </>
    )
  }

  if (gate === 'diagnosis') {
    return (
      <>
        <DiagnosisGate
          toolbar={toolbarElement}
          onYes={() => {
            setAnswer('diagnosedT2dm', 'yes')
            setGate('onset')
          }}
          onNo={() => {
            setAnswer('diagnosedT2dm', 'no')
            setAnswer('ageAtDiagnosis', undefined as never)
            setQuestionIndex(0)
            setGate('survey')
          }}
        />
        {testCaseModal}
      </>
    )
  }

  if (gate === 'onset') {
    return (
      <>
        <OnsetGate
          key={activePresetId ?? 'onset'}
          toolbar={toolbarElement}
          banner={
            <>
              {editingSavedBanner}
              {activePresetBanner}
            </>
          }
          submitLabel={editingRecord ? t.editingSavedOnsetConfirm : undefined}
          initialAge={onsetAge}
          submitting={gateSubmitting}
          onBack={() => {
            if (editingRecord || cameFrom === 'management') {
              cancelSavedEditing()
            } else {
              setGate('diagnosis')
            }
          }}
          onSubmit={async (age) => {
            setGateSubmitting(true)
            setOnsetAge(age)
            const diagnosedAnswers: AssessmentAnswers = {
              ...answers,
              diagnosedT2dm: 'yes',
              ageAtDiagnosis: age,
            }
            setAnswer('diagnosedT2dm', 'yes')
            setAnswer('ageAtDiagnosis', age)
            try {
              await estimateAssessment(mapDiagnosedPayload(age))
            } catch {
              // Local management path proceeds even if remote save fails
            }

            if (editingRecord && user) {
              const ok = await updateAssessmentRecordSurvey(user.id, editingRecord, {
                answers: diagnosedAnswers,
                result: null,
                riskScore: null,
                riskTier: null,
                preDiagnosed: true,
                ageOfOnset: age,
              })
              setActiveRecord({ ...editingRecord, age_of_onset: age })
              setEditingRecord(null)
              setResultSavedState(ok ? 'updated' : 'unsaved')
            } else if (user) {
              const saved = await persistAssessmentRecord({
                userId: user.id,
                riskScore: null,
                riskTier: null,
                preDiagnosed: true,
                ageOfOnset: age,
                answers: diagnosedAnswers,
              })
              if (saved.record) setActiveRecord(saved.record)
              setResultSavedState(saved.ok ? 'saved' : 'unsaved')
            } else {
              cachePendingGuestResult(diagnosedAnswers, null, null, null, {
                kind: 'management',
                preDiagnosed: true,
                ageAtDiagnosis: age,
              })
              setResultSavedState('unsaved')
            }

            clearDraft()
            navigate('/management', { replace: true })
            setGateSubmitting(false)
          }}
        />
        {testCaseModal}
      </>
    )
  }

  if (gate === 'review') {
    return (
      <PageBackground>
        <div className="assessment-page">
          <ProgressBar current={flow.total - 1} total={flow.total} label={t.progress} />
          {toolbarElement}
          <div className="assessment-page__content">
            {editingSavedBanner}
            {activePresetBanner}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <ReviewSummary
                groups={reviewGroups}
                missingIndex={reviewMissingIndex}
                onEdit={handleEditAnswer}
              />
            </motion.div>

            <div className="assessment-page__nav">
              <button
                type="button"
                className="btn btn--ghost"
                disabled={submitting}
                onClick={() => {
                  setReturnToReview(false)
                  const targetIdx =
                    reviewMissingIndex != null
                      ? reviewMissingIndex
                      : Math.min(Math.max(resumeIndexRef.current, 0), Math.max(flow.total - 1, 0))
                  setQuestionIndex(targetIdx)
                  setGate('survey')
                }}
              >
                {reviewMissingIndex != null ? t.reviewContinueSurvey : t.reviewBackToQuestions}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={submitting || reviewMissingIndex != null}
                onClick={() => void submitAssessment(answers)}
              >
                {submitting
                  ? t.loading
                  : editingRecord
                    ? t.editingSavedConfirm
                    : t.reviewConfirm}
              </button>
            </div>

            {predictError ? (
              <div className="assessment-page__predict-error" role="alert">
                <h3>{t.predictErrorTitle}</h3>
                <p>{predictError}</p>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={submitting}
                  onClick={() => void submitAssessment(answers)}
                >
                  {submitting ? t.loading : t.predictRetry}
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {showLeaveConfirm ? (
          <ConfirmDialog
            title={t.confirmLeaveTitle}
            text={t.confirmLeaveText}
            confirmLabel={t.confirmLeaveYes}
            cancelLabel={t.confirmLeaveNo}
            onCancel={() => setShowLeaveConfirm(false)}
            onConfirm={() => {
              setShowLeaveConfirm(false)
              navigate('/')
            }}
          />
        ) : null}
        {testCaseModal}
      </PageBackground>
    )
  }

  if (!current) {
    return (
      <PageBackground>
        <div className="assessment-page assessment-page--resume">
          <div className="resume-card" role="alert">
            <h2>{t.flowErrorTitle}</h2>
            <p>{t.flowErrorText}</p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                resetAssessment()
                navigate('/assessment', { replace: true })
              }}
            >
              {t.flowErrorRestart}
            </button>
            <Link to="/" className="btn btn--ghost btn--link">
              {t.backHome}
            </Link>
          </div>
        </div>
      </PageBackground>
    )
  }

  const storedValue =
    current.id === 'bmiConfirm'
      ? undefined
      : (answers[current.id as AnswerKey] as string | number | null | undefined)

  const optionalAnswered =
    current.id === 'fastingGlucoseMgDl'
      ? answers.fastingGlucoseSkipped === true ||
        currentDraft !== '' ||
        answers.fastingGlucoseMgDl != null
      : current.id === 'hba1cPercent'
        ? answers.hba1cSkipped === true || currentDraft !== '' || answers.hba1cPercent != null
        : false

  const numberErrorCode =
    (current.type === 'number' || current.type === 'optionalNumber') &&
    isStrictNumberField(String(current.id))
      ? validateNumberField(current, currentDraft)
      : null

  const canProceed =
    current.type === 'bmiConfirm'
      ? answers.heightCm != null && answers.weightKg != null
      : current.type === 'choice'
        ? flow.isAnswered(current)
        : current.type === 'optionalNumber'
          ? optionalAnswered && numberErrorCode === null
          : current.type === 'number'
            ? currentDraft !== '' && numberErrorCode === null
            : false

  function commitNumber(value: number | '', into?: AssessmentAnswers): AssessmentAnswers {
    const next = { ...(into ?? answers) }
    const key = current!.id as AnswerKey
    if (value === '') {
      if (current!.type === 'optionalNumber') {
        ;(next as Record<string, unknown>)[key] = undefined
        setAnswer(key, undefined as never)
      }
      return next
    }
    ;(next as Record<string, unknown>)[key] = value
    if (key === 'fastingGlucoseMgDl') next.fastingGlucoseSkipped = false
    if (key === 'hba1cPercent') next.hba1cSkipped = false
    setAnswer(key, value as never)
    if (key === 'fastingGlucoseMgDl') setAnswer('fastingGlucoseSkipped', false)
    if (key === 'hba1cPercent') setAnswer('hba1cSkipped', false)
    return next
  }

  function handleSkip() {
    cancel()
    if (current!.id === 'fastingGlucoseMgDl') {
      setAnswer('fastingGlucoseMgDl', null)
      setAnswer('fastingGlucoseSkipped', true)
    }
    if (current!.id === 'hba1cPercent') {
      setAnswer('hba1cPercent', null)
      setAnswer('hba1cSkipped', true)
    }
    setDraftNumbers((prev) => ({ ...prev, [current!.id]: '' }))
    setFieldError(null)
    setAttemptedNext(false)

    if (returnToReview) {
      setReturnToReview(false)
      setGate('review')
      return
    }

    if (flow.isLast) {
      setGate('review')
      return
    }

    flow.goNext()
  }

  async function handleNext() {
    setAttemptedNext(true)
    setPredictError(null)

    if (
      (current!.type === 'number' || current!.type === 'optionalNumber') &&
      isStrictNumberField(String(current!.id))
    ) {
      const code = validateNumberField(current!, currentDraft)
      if (code) {
        setFieldError(messageForFieldError(code, current!.min, current!.max))
        return
      }
      setFieldError(null)
    }

    let latest = answers
    if (current!.type === 'number' || current!.type === 'optionalNumber') {
      const skipped =
        (current!.id === 'fastingGlucoseMgDl' && answers.fastingGlucoseSkipped) ||
        (current!.id === 'hba1cPercent' && answers.hba1cSkipped)
      if (currentDraft !== '' && !skipped) latest = commitNumber(currentDraft)
    }

    cancel()
    setFieldError(null)
    setAttemptedNext(false)

    if (returnToReview) {
      const nextVisible = getVisibleQuestions(latest)
      const nextGroups = buildReviewGroups(nextVisible, latest, t)
      const nextFollowUp = nextVisible[flow.index + 1]
      const followUpRow = nextFollowUp
        ? nextGroups.flatMap((g) => g.rows).find((r) => r.id === String(nextFollowUp.id))
        : undefined
      if (nextFollowUp?.showIf && followUpRow?.state === 'missing') {
        setQuestionIndex(flow.index + 1)
        return
      }
      setReturnToReview(false)
      setGate('review')
      return
    }

    if (flow.isLast) {
      setGate('review')
      return
    }

    flow.goNext()
  }

  async function finalizeComputedResult(
    scoredAnswers: AssessmentAnswers,
    computedResult: Awaited<ReturnType<typeof predictAssessment>>,
  ) {
    setResult(computedResult)
    clearDraft()
    clearPendingGuestResult()

    if (editingRecord && user) {
      const ok = await updateAssessmentRecordSurvey(user.id, editingRecord, {
        answers: scoredAnswers,
        result: computedResult,
        riskScore: computedResult.percentage,
        riskTier: computedResult.riskBand,
        preDiagnosed: false,
      })
      if (ok) {
        setActiveRecord({
          ...editingRecord,
          risk_score: computedResult.percentage,
          risk_tier: computedResult.riskBand,
          pre_diagnosed: false,
          answers: scoredAnswers,
          result: computedResult,
        })
        setEditingRecord(null)
        setResultSavedState('updated')
      } else {
        setActiveRecord(null)
        setEditingRecord(null)
        setResultSavedState('unsaved')
      }
    } else {
      setActiveRecord(null)
      setEditingRecord(null)
      setResultSavedState('unsaved')
    }

    navigate('/results')
  }

  async function submitAssessment(latest: AssessmentAnswers) {
    setPredictError(null)

    if (!validateAnswersForSubmit(latest)) {
      setPredictError(t.submitIncomplete)
      return
    }

    const scoredAnswers: AssessmentAnswers = { ...latest, diagnosedT2dm: 'no' }

    setSubmitting(true)
    try {
      const payload = mapPayload(scoredAnswers)
      try {
        const apiResult = await predictAssessment(payload)
        await finalizeComputedResult(scoredAnswers, apiResult)
      } catch (err) {
        if (import.meta.env.DEV) {
          const localResult = mockScore(scoredAnswers)
          await finalizeComputedResult(scoredAnswers, localResult)
          return
        }
        setPredictError(messageForPredictError(err))
      }
    } catch (err) {
      setPredictError(messageForPredictError(err))
    } finally {
      setSubmitting(false)
    }
  }

  function handleEditAnswer(index: number) {
    cancel()
    setPredictError(null)
    setFieldError(null)
    setAttemptedNext(false)
    setReturnToReview(true)
    setQuestionIndex(index)
    setGate('survey')
  }

  function openMidSurveyReview() {
    cancel()
    setPredictError(null)
    setFieldError(null)
    setAttemptedNext(false)
    resumeIndexRef.current = flow.index
    setReturnToReview(false)
    setGate('review')
  }

  const bmi =
    answers.heightCm != null && answers.weightKg != null
      ? computeBmi(answers.heightCm, answers.weightKg)
      : null

  const shownFieldError =
    (current.type === 'number' || current.type === 'optionalNumber') &&
    isStrictNumberField(String(current.id)) &&
    (attemptedNext || fieldError)
      ? fieldError ?? messageForFieldError(numberErrorCode, current.min, current.max)
      : null

  const questionTooltip =
    current.tooltipKey && t.tooltips[current.tooltipKey]
      ? {
          title: t.tooltips[current.tooltipKey].title,
          body: t.tooltips[current.tooltipKey].body,
          triggerLabel: t.tooltips.whatDoesThisMean,
          closeLabel: t.tooltips.closeTooltip,
          buttonAriaLabel: t.tooltips.whatDoesThisMean,
        }
      : undefined

  return (
    <PageBackground>
      <div className="assessment-page">
        <ProgressBar current={flow.index} total={flow.total} label={t.progress} />
        {toolbarElement}
        <div className="assessment-page__content">
          {editingSavedBanner}
          {activePresetBanner}
          {!returnToReview && answeredCount > 0 ? (
            <div className="assessment-page__quick-bar">
              <button
                type="button"
                className="assessment-page__review-jump"
                onClick={openMidSurveyReview}
              >
                <ClipboardList size={16} aria-hidden />
                {t.reviewAnswersBtn
                  .replace('{answered}', String(answeredCount))
                  .replace('{total}', String(flow.total))}
              </button>
            </div>
          ) : null}

          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            {returnToReview ? (
              <div className="assessment-page__edit-banner">
                <Check size={16} aria-hidden />
                <span>{t.reviewEditingNotice}</span>
              </div>
            ) : null}

            <QuestionCard
              sectionLabel={sectionLabel}
              title={questionText}
              tooltip={questionTooltip}
              headerAction={
                <SpeakButton
                  speaking={speaking}
                  onSpeak={() => speak(speakText)}
                  onStop={cancel}
                  speakLabel={t.speak}
                  stopLabel={t.stopSpeak}
                />
              }
            >
              {current.type === 'choice' && current.options ? (
                <ChoiceButtons
                  name={current.id}
                  value={typeof storedValue === 'string' ? storedValue : undefined}
                  onChange={(value) => setAnswer(current.id as AnswerKey, value as never)}
                  options={current.options.map((o) => ({
                    value: String(o.value),
                    label: optionLabel(String(o.labelKey)),
                  }))}
                />
              ) : null}

              {(current.type === 'number' || current.type === 'optionalNumber') && (
                <NumberInput
                  id={current.id}
                  value={currentDraft}
                  min={current.min}
                  max={current.max}
                  step={current.step}
                  unit={current.unit}
                  autoFocus
                  error={shownFieldError}
                  onSubmit={() => {
                    if (canProceed && !submitting) void handleNext()
                  }}
                  onChange={(v) => {
                    setDraftNumbers((prev) => ({ ...prev, [current.id]: v }))
                    const code = validateNumberField(current, v)
                    setFieldError(messageForFieldError(code, current.min, current.max))
                    if (v === '') {
                      if (current.type === 'optionalNumber') {
                        commitNumber('')
                      }
                    } else if (code === null) {
                      commitNumber(v)
                    }
                  }}
                />
              )}

              {current.type === 'optionalNumber' ? (
                <SkipButton label={t.skip} onClick={handleSkip} />
              ) : null}

              {current.type === 'bmiConfirm' && bmi != null ? (
                <div className="bmi-confirm">
                  <p className="bmi-confirm__value">
                    {t.bmiLabel}: {bmi.toFixed(1)}
                  </p>
                  <p className="bmi-confirm__helper">{t.bmiHelper}</p>
                  <button
                    type="button"
                    className="bmi-confirm__edit-btn"
                    onClick={() => {
                      const heightIdx = flow.visible.findIndex((q) => q.id === 'heightCm')
                      if (heightIdx >= 0) setQuestionIndex(heightIdx)
                    }}
                  >
                    {t.bmiGoBack}
                  </button>
                </div>
              ) : null}

              {current.type === 'bmiConfirm' && bmi == null ? (
                <p className="assessment-page__inline-error" role="alert">
                  {t.submitIncomplete}
                </p>
              ) : null}
            </QuestionCard>
          </motion.div>

          <div className="assessment-page__nav">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={(flow.isFirst && !returnToReview && Boolean(editingRecord)) || submitting}
              onClick={() => {
                cancel()
                setPredictError(null)
                setFieldError(null)
                setAttemptedNext(false)
                if (returnToReview) {
                  setReturnToReview(false)
                  setGate('review')
                  return
                }
                if (flow.isFirst) {
                  setGate('diagnosis')
                  return
                }
                flow.goBack()
              }}
            >
              {returnToReview ? t.dashboardCancelEdit : t.back}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={submitting || !canProceed}
              onClick={() => void handleNext()}
            >
              {submitting
                ? t.loading
                : returnToReview
                  ? t.reviewSaveAndReturn
                  : flow.isLast
                    ? t.reviewTitle
                    : t.next}
            </button>
          </div>

          {predictError ? (
            <div className="assessment-page__predict-error" role="alert">
              <h3>{t.predictErrorTitle}</h3>
              <p>{predictError}</p>
              <button
                type="button"
                className="btn btn--primary"
                disabled={submitting}
                onClick={() => void handleNext()}
              >
                {submitting ? t.loading : t.predictRetry}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {showLeaveConfirm ? (
        <ConfirmDialog
          title={t.confirmLeaveTitle}
          text={t.confirmLeaveText}
          confirmLabel={t.confirmLeaveYes}
          cancelLabel={t.confirmLeaveNo}
          onCancel={() => setShowLeaveConfirm(false)}
          onConfirm={() => {
            setShowLeaveConfirm(false)
            navigate('/')
          }}
        />
      ) : null}
      {testCaseModal}
    </PageBackground>
  )
}
