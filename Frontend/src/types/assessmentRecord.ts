import type { AssessmentAnswers } from './assessment'
import type { PredictionResult } from './prediction'

export type AssessmentSourceTable = 'assessments' | 'patient_survey_records'

export interface AssessmentRecord {
  id: string
  user_id: string
  created_at: string
  risk_score: number | null
  risk_tier: string | null
  pre_diagnosed: boolean
  label: string | null
  notes: string | null
  /** Writable base table used for update/delete. */
  sourceTable: AssessmentSourceTable | null
  /** Numeric/uuid id in the writable base table. */
  sourceId: string | null
  /** Optional hydrated details fetched on demand for viewing/editing. */
  answers?: AssessmentAnswers | null
  result?: PredictionResult | null
  age_of_onset?: number | null
}
