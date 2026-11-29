import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { clearPendingGuestResult } from '../hooks/useCloudSave'
import { clearDraft, loadDraft, saveDraft } from '../lib/draftStorage'
import type { AnswerKey, AssessmentAnswers } from '../types/assessment'
import type { AssessmentRecord } from '../types/assessmentRecord'
import type { PredictionResult } from '../types/prediction'

export type ResultSavedState = 'unsaved' | 'saved' | 'updated'

/** Remove stale conditional follow-up answers when a parent answer changes away from `'yes'`. */
function pruneDependentAnswers(
  next: AssessmentAnswers,
  key: AnswerKey,
  value: unknown,
): AssessmentAnswers {
  if (key === 'diagnosedT2dm' && value !== 'yes') {
    delete next.ageAtDiagnosis
  } else if (key === 'fatherT2dm' && value !== 'yes') {
    delete next.fatherAgeAtDx
  } else if (key === 'motherT2dm' && value !== 'yes') {
    delete next.motherAgeAtDx
  } else if (key === 'siblingT2dm' && value !== 'yes') {
    delete next.siblingAgeAtDx
  } else if (key === 'maternalGrandfatherT2dm' && value !== 'yes') {
    delete next.maternalGrandfatherAgeAtDx
  } else if (key === 'maternalGrandmotherT2dm' && value !== 'yes') {
    delete next.maternalGrandmotherAgeAtDx
  } else if (key === 'paternalGrandfatherT2dm' && value !== 'yes') {
    delete next.paternalGrandfatherAgeAtDx
  } else if (key === 'paternalGrandmotherT2dm' && value !== 'yes') {
    delete next.paternalGrandmotherAgeAtDx
  } else if (key === 'maternalAuntsUnclesT2dm' && value !== 'yes') {
    delete next.maternalUnclesWithT2dm
    delete next.maternalAuntsWithT2dm
    delete next.maternalAuntsUnclesEarliestAgeAtDx
  } else if (key === 'paternalAuntsUnclesT2dm' && value !== 'yes') {
    delete next.paternalUnclesWithT2dm
    delete next.paternalAuntsWithT2dm
    delete next.paternalAuntsUnclesEarliestAgeAtDx
  } else if (
    (key === 'maternalUnclesWithT2dm' || key === 'maternalAuntsWithT2dm') &&
    (next.maternalUnclesWithT2dm ?? 0) + (next.maternalAuntsWithT2dm ?? 0) <= 0
  ) {
    delete next.maternalAuntsUnclesEarliestAgeAtDx
  } else if (
    (key === 'paternalUnclesWithT2dm' || key === 'paternalAuntsWithT2dm') &&
    (next.paternalUnclesWithT2dm ?? 0) + (next.paternalAuntsWithT2dm ?? 0) <= 0
  ) {
    delete next.paternalAuntsUnclesEarliestAgeAtDx
  }
  return next
}

interface AssessmentContextValue {
  answers: AssessmentAnswers
  setAnswer: <K extends AnswerKey>(key: K, value: AssessmentAnswers[K]) => void
  setAnswersBulk: (next: AssessmentAnswers) => void
  resetAssessment: () => void
  result: PredictionResult | null
  setResult: (result: PredictionResult | null) => void
  questionIndex: number
  setQuestionIndex: (i: number) => void
  hasDraft: boolean
  clearSavedDraft: () => void
  persistDraftNow: (language: 'en' | 'tl') => void
  /** The saved dashboard record currently associated with the active result (if any). */
  activeRecord: AssessmentRecord | null
  setActiveRecord: (record: AssessmentRecord | null) => void
  /** The existing dashboard record being edited right now (updates in place on submit). */
  editingRecord: AssessmentRecord | null
  setEditingRecord: (record: AssessmentRecord | null) => void
  /** Tracks whether the current result was already persisted or just updated. */
  resultSavedState: ResultSavedState
  setResultSavedState: (state: ResultSavedState) => void
  /** Hydrate an existing saved record to edit its survey answers. */
  loadRecordForEditing: (record: AssessmentRecord, loadedAnswers: AssessmentAnswers) => void
  /** Hydrate an existing saved record to view its full report without re-inserting. */
  loadRecordForViewing: (
    record: AssessmentRecord,
    loadedAnswers: AssessmentAnswers,
    loadedResult: PredictionResult,
  ) => void
}

const AssessmentContext = createContext<AssessmentContextValue | null>(null)

export function AssessmentProvider({ children }: { children: ReactNode }) {
  const initial = loadDraft()
  const [answers, setAnswers] = useState<AssessmentAnswers>(initial?.answers ?? {})
  const [questionIndex, setQuestionIndex] = useState(initial?.questionIndex ?? 0)
  const [result, setResult] = useState<PredictionResult | null>(null)
  const [hasDraft, setHasDraft] = useState(Boolean(initial && Object.keys(initial.answers).length > 0))
  const [activeRecord, setActiveRecord] = useState<AssessmentRecord | null>(null)
  const [editingRecord, setEditingRecord] = useState<AssessmentRecord | null>(null)
  const [resultSavedState, setResultSavedState] = useState<ResultSavedState>('unsaved')

  const setAnswer = useCallback(<K extends AnswerKey>(key: K, value: AssessmentAnswers[K]) => {
    setAnswers((prev) => {
      const next: AssessmentAnswers = { ...prev, [key]: value }
      return pruneDependentAnswers(next, key, value)
    })
    setHasDraft(true)
  }, [])

  const setAnswersBulk = useCallback((next: AssessmentAnswers) => {
    setAnswers(next)
    setHasDraft(Object.keys(next).length > 0)
  }, [])

  const clearSavedDraft = useCallback(() => {
    clearDraft()
    setHasDraft(false)
  }, [])

  const resetAssessment = useCallback(() => {
    setAnswers({})
    setResult(null)
    setQuestionIndex(0)
    setActiveRecord(null)
    setEditingRecord(null)
    setResultSavedState('unsaved')
    clearDraft()
    clearPendingGuestResult()
    setHasDraft(false)
  }, [])

  const loadRecordForEditing = useCallback(
    (record: AssessmentRecord, loadedAnswers: AssessmentAnswers) => {
      setAnswers(loadedAnswers)
      setQuestionIndex(0)
      setEditingRecord(record)
      setActiveRecord(record)
      setResultSavedState('unsaved')
      setHasDraft(false)
    },
    [],
  )

  const loadRecordForViewing = useCallback(
    (
      record: AssessmentRecord,
      loadedAnswers: AssessmentAnswers,
      loadedResult: PredictionResult,
    ) => {
      setAnswers(loadedAnswers)
      setResult(loadedResult)
      setActiveRecord(record)
      setEditingRecord(null)
      setResultSavedState('saved')
      setHasDraft(false)
    },
    [],
  )

  const persistDraftNow = useCallback(
    (language: 'en' | 'tl') => {
      if (editingRecord || Object.keys(answers).length === 0) return
      saveDraft({ answers, questionIndex, language, updatedAt: Date.now() })
      setHasDraft(true)
    },
    [answers, questionIndex, editingRecord],
  )

  useEffect(() => {
    if (editingRecord || Object.keys(answers).length === 0) return
    const lang = (localStorage.getItem('descend-language-v1') as 'en' | 'tl') || 'tl'
    saveDraft({ answers, questionIndex, language: lang, updatedAt: Date.now() })
  }, [answers, questionIndex, editingRecord])

  const value = useMemo(
    () => ({
      answers,
      setAnswer,
      setAnswersBulk,
      resetAssessment,
      result,
      setResult,
      questionIndex,
      setQuestionIndex,
      hasDraft,
      clearSavedDraft,
      persistDraftNow,
      activeRecord,
      setActiveRecord,
      editingRecord,
      setEditingRecord,
      resultSavedState,
      setResultSavedState,
      loadRecordForEditing,
      loadRecordForViewing,
    }),
    [
      answers,
      setAnswer,
      setAnswersBulk,
      resetAssessment,
      result,
      questionIndex,
      hasDraft,
      clearSavedDraft,
      persistDraftNow,
      activeRecord,
      editingRecord,
      resultSavedState,
      loadRecordForEditing,
      loadRecordForViewing,
    ],
  )

  return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAssessment() {
  const ctx = useContext(AssessmentContext)
  if (!ctx) throw new Error('useAssessment must be used within AssessmentProvider')
  return ctx
}
