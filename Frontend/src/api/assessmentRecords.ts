import { getSupabase } from '../lib/supabaseClient'
import { computeBmi, type AssessmentAnswers } from '../types/assessment'
import type { AssessmentRecord, AssessmentSourceTable } from '../types/assessmentRecord'
import type { PredictionResult, RiskBand } from '../types/prediction'

const TABLE_CANDIDATES = [
  'assessment_records',
  'AssessmentRecord',
  'patient_survey_records',
  'assessments',
] as const

type CandidateTable = (typeof TABLE_CANDIDATES)[number]

function asBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value === 1
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    return normalized === 'true' || normalized === 'yes' || normalized === '1'
  }
  return false
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value.trim()
  return null
}

function nestedObject(value: unknown): Record<string, unknown> {
  if (!value) return {}
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function resolveSource(
  displayId: string,
  table: CandidateTable,
): { sourceTable: AssessmentSourceTable | null; sourceId: string | null } {
  if (table === 'assessments') {
    return { sourceTable: 'assessments', sourceId: displayId || null }
  }
  if (table === 'patient_survey_records') {
    return { sourceTable: 'patient_survey_records', sourceId: displayId || null }
  }

  if (displayId.startsWith('psr-')) {
    return { sourceTable: 'patient_survey_records', sourceId: displayId.slice(4) }
  }
  if (displayId.startsWith('asm-')) {
    return { sourceTable: 'assessments', sourceId: displayId.slice(4) }
  }
  return { sourceTable: null, sourceId: null }
}

/**
 * Hydrate an `AssessmentAnswers` object from either a direct frontend answers JSON
 * or a mapped backend payload (`personalInfo`, `familyHistory`, `lifestyle`, `labs`, `diagnosisAges`),
 * falling back to typed columns when present.
 */
export function normalizeStoredAnswers(
  rawAnswers: unknown,
  rowFallback?: Record<string, unknown>,
): AssessmentAnswers | null {
  const obj = nestedObject(rawAnswers)
  const out: AssessmentAnswers = {}

  // Case 1: Direct frontend AssessmentAnswers shape
  const directKeys: Array<keyof AssessmentAnswers> = [
    'sex',
    'age',
    'heightCm',
    'weightKg',
    'hypertension',
    'diagnosedT2dm',
    'ageAtDiagnosis',
    'fastingGlucoseMgDl',
    'hba1cPercent',
    'fastingGlucoseSkipped',
    'hba1cSkipped',
    'physicalActivityLevel',
    'exerciseFrequency',
    'exerciseDurationMin',
    'sugaryDrinkFrequency',
    'fastFoodFrequency',
    'smokingStatus',
    'alcoholConsumption',
    'sleepDurationHours',
    'fatherT2dm',
    'fatherAgeAtDx',
    'motherT2dm',
    'motherAgeAtDx',
    'siblingT2dm',
    'siblingAgeAtDx',
    'maternalGrandfatherT2dm',
    'maternalGrandfatherAgeAtDx',
    'maternalGrandmotherT2dm',
    'maternalGrandmotherAgeAtDx',
    'maternalAuntsUnclesT2dm',
    'maternalUnclesWithT2dm',
    'maternalAuntsWithT2dm',
    'maternalAuntsUnclesEarliestAgeAtDx',
    'paternalGrandfatherT2dm',
    'paternalGrandfatherAgeAtDx',
    'paternalGrandmotherT2dm',
    'paternalGrandmotherAgeAtDx',
    'paternalAuntsUnclesT2dm',
    'paternalUnclesWithT2dm',
    'paternalAuntsWithT2dm',
    'paternalAuntsUnclesEarliestAgeAtDx',
  ]

  let foundDirect = false
  for (const key of directKeys) {
    if (obj[key] !== undefined) {
      ;(out as Record<string, unknown>)[key] = obj[key]
      foundDirect = true
    }
  }

  // Case 2: Mapped backend payload shape (personalInfo / familyHistory / lifestyle / labs / diagnosisAges)
  if (!foundDirect && (obj.personalInfo || obj.familyHistory || obj.lifestyle || obj.labs)) {
    const personal = nestedObject(obj.personalInfo)
    const family = nestedObject(obj.familyHistory)
    const lifestyle = nestedObject(obj.lifestyle)
    const labs = nestedObject(obj.labs)
    const ages = nestedObject(obj.diagnosisAges)

    const sex = asString(personal.sex)
    if (sex === 'male' || sex === 'female') out.sex = sex
    const age = asNumber(personal.age)
    if (age != null) out.age = age
    const heightCm = asNumber(personal.heightCm)
    if (heightCm != null) out.heightCm = heightCm
    const weightKg = asNumber(personal.weightKg)
    if (weightKg != null) out.weightKg = weightKg

    const hyp = asString(personal.diagnosedHypertension ?? personal.hypertension)
    if (hyp === 'yes' || hyp === 'no') out.hypertension = hyp

    const dx = asString(personal.diagnosedT2dm)
    if (dx === 'yes' || dx === 'no') out.diagnosedT2dm = dx
    const selfAge = asNumber(ages.self ?? personal.ageAtDiagnosis)
    if (selfAge != null) out.ageAtDiagnosis = selfAge

    const fbg = asNumber(labs.fastingGlucoseMgDl)
    if (fbg != null) {
      out.fastingGlucoseMgDl = fbg
      out.fastingGlucoseSkipped = false
    } else if ('fastingGlucoseMgDl' in labs) {
      out.fastingGlucoseMgDl = null
      out.fastingGlucoseSkipped = true
    }

    const hba1c = asNumber(labs.hba1cPercent)
    if (hba1c != null) {
      out.hba1cPercent = hba1c
      out.hba1cSkipped = false
    } else if ('hba1cPercent' in labs) {
      out.hba1cPercent = null
      out.hba1cSkipped = true
    }

    const lifestyleKeys: Array<keyof AssessmentAnswers> = [
      'physicalActivityLevel',
      'exerciseFrequency',
      'exerciseDurationMin',
      'sugaryDrinkFrequency',
      'fastFoodFrequency',
      'smokingStatus',
      'alcoholConsumption',
      'sleepDurationHours',
    ]
    for (const k of lifestyleKeys) {
      const val = asString(lifestyle[k])
      if (val) (out as Record<string, unknown>)[k] = val
    }

    const mapFam = (v: unknown) => {
      const s = asString(v)
      return s === 'yes' || s === 'no' || s === 'unknown' ? s : undefined
    }
    if (mapFam(family.father)) out.fatherT2dm = mapFam(family.father)
    if (asNumber(ages.father) != null) out.fatherAgeAtDx = asNumber(ages.father)!
    if (mapFam(family.mother)) out.motherT2dm = mapFam(family.mother)
    if (asNumber(ages.mother) != null) out.motherAgeAtDx = asNumber(ages.mother)!

    const sibCount = asNumber(family.siblingsCount)
    const sibDx = asNumber(family.siblingsDiabetesCount)
    if (sibDx != null && sibDx > 0) out.siblingT2dm = 'yes'
    else if (sibCount === 0) out.siblingT2dm = 'no_siblings'
    else if (sibCount != null) out.siblingT2dm = 'no'
    if (asNumber(ages.sibling) != null) out.siblingAgeAtDx = asNumber(ages.sibling)!

    if (mapFam(family.maternalGrandfather)) out.maternalGrandfatherT2dm = mapFam(family.maternalGrandfather)
    if (asNumber(ages.maternalGrandfather) != null) out.maternalGrandfatherAgeAtDx = asNumber(ages.maternalGrandfather)!
    if (mapFam(family.maternalGrandmother)) out.maternalGrandmotherT2dm = mapFam(family.maternalGrandmother)
    if (asNumber(ages.maternalGrandmother) != null) out.maternalGrandmotherAgeAtDx = asNumber(ages.maternalGrandmother)!
    if (mapFam(family.paternalGrandfather)) out.paternalGrandfatherT2dm = mapFam(family.paternalGrandfather)
    if (asNumber(ages.paternalGrandfather) != null) out.paternalGrandfatherAgeAtDx = asNumber(ages.paternalGrandfather)!
    if (mapFam(family.paternalGrandmother)) out.paternalGrandmotherT2dm = mapFam(family.paternalGrandmother)
    if (asNumber(ages.paternalGrandmother) != null) out.paternalGrandmotherAgeAtDx = asNumber(ages.paternalGrandmother)!

    const matAuDx = asNumber(family.maternalAuntsUnclesDiabetesCount)
    if (matAuDx != null && matAuDx > 0) {
      out.maternalAuntsUnclesT2dm = 'yes'
      out.maternalAuntsWithT2dm = matAuDx
      out.maternalUnclesWithT2dm = 0
    } else if (matAuDx === 0) {
      out.maternalAuntsUnclesT2dm = 'no'
    }
    if (asNumber(ages.maternalAuntsUnclesEarliest) != null) {
      out.maternalAuntsUnclesEarliestAgeAtDx = asNumber(ages.maternalAuntsUnclesEarliest)!
    }

    const patAuDx = asNumber(family.paternalAuntsUnclesDiabetesCount)
    if (patAuDx != null && patAuDx > 0) {
      out.paternalAuntsUnclesT2dm = 'yes'
      out.paternalAuntsWithT2dm = patAuDx
      out.paternalUnclesWithT2dm = 0
    } else if (patAuDx === 0) {
      out.paternalAuntsUnclesT2dm = 'no'
    }
    if (asNumber(ages.paternalAuntsUnclesEarliest) != null) {
      out.paternalAuntsUnclesEarliestAgeAtDx = asNumber(ages.paternalAuntsUnclesEarliest)!
    }
  }

  // Case 3: Fill any missing fields from typed columns on the row
  if (rowFallback) {
    if (out.diagnosedT2dm == null && rowFallback.diagnosed_t2dm != null) {
      out.diagnosedT2dm = asBoolean(rowFallback.diagnosed_t2dm) ? 'yes' : 'no'
    }
    const rowOnset = asNumber(rowFallback.age_of_onset)
    if (out.ageAtDiagnosis == null && rowOnset != null) {
      out.ageAtDiagnosis = rowOnset
    }
    const rowAge = asNumber(rowFallback.age)
    if (out.age == null && rowAge != null) out.age = rowAge
    const rowHeight = asNumber(rowFallback.height_cm)
    if (out.heightCm == null && rowHeight != null) out.heightCm = rowHeight
    const rowWeight = asNumber(rowFallback.weight_kg)
    if (out.weightKg == null && rowWeight != null) out.weightKg = rowWeight
    if (out.hypertension == null && typeof rowFallback.hypertension === 'boolean') {
      out.hypertension = rowFallback.hypertension ? 'yes' : 'no'
    }
    const rowFbg = asNumber(rowFallback.fasting_glucose_mg_dl)
    if (out.fastingGlucoseMgDl == null && rowFbg != null) {
      out.fastingGlucoseMgDl = rowFbg
      out.fastingGlucoseSkipped = false
    }
    const rowHba1c = asNumber(rowFallback.hba1c_percent)
    if (out.hba1cPercent == null && rowHba1c != null) {
      out.hba1cPercent = rowHba1c
      out.hba1cSkipped = false
    }
  }

  return Object.keys(out).length > 0 ? out : null
}

function normalizeStoredResult(rawResult: unknown): PredictionResult | null {
  const obj = nestedObject(rawResult)
  const percentage = asNumber(obj.percentage ?? obj.risk_score ?? obj.risk_percentage)
  const riskBand = asString(obj.riskBand ?? obj.risk_band ?? obj.risk_tier)
  if (percentage == null || !riskBand) return null
  const validBand: RiskBand =
    riskBand === 'High' || riskBand === 'Moderate' || riskBand === 'Low' ? riskBand : 'Low'
  const probability = asNumber(obj.probability) ?? Math.min(Math.max(percentage / 100, 0), 1)
  const soft = nestedObject(obj.softAdjustment)
  const contributions = Array.isArray(soft.contributions)
    ? (soft.contributions as PredictionResult['softAdjustment']['contributions'])
    : []

  return {
    percentage,
    probability,
    riskBand: validBand,
    bmi: asNumber(obj.bmi),
    source: obj.source === 'mock' ? 'mock' : 'api',
    softAdjustment: {
      lifestyle: asNumber(soft.lifestyle) ?? 0,
      blood: asNumber(soft.blood) ?? 0,
      earlyOnset: asNumber(soft.earlyOnset) ?? 0,
      base: asNumber(soft.base) ?? probability,
      net: asNumber(soft.net) ?? 0,
      contributions,
    },
    predictions: Array.isArray(obj.predictions)
      ? (obj.predictions as PredictionResult['predictions'])
      : undefined,
    scenarioProbabilities:
      (obj.scenarioProbabilities as PredictionResult['scenarioProbabilities']) ?? null,
    futureGenerations: obj.futureGenerations as PredictionResult['futureGenerations'],
    familyLineage: (obj.familyLineage as PredictionResult['familyLineage']) ?? null,
    predictionScopeNote: asString(obj.predictionScopeNote) ?? undefined,
    chartData: (obj.chartData as Record<string, number> | undefined) ?? undefined,
  }
}

export function mapAssessmentRecord(
  row: Record<string, unknown>,
  table: CandidateTable = 'assessment_records',
): AssessmentRecord {
  const result = nestedObject(row.result ?? row.result_json)
  const displayId = String(row.id ?? '')
  const { sourceTable, sourceId } = resolveSource(displayId, table)
  const label =
    asString(row.label) ??
    asString(result.dashboardLabel) ??
    asString(result.label)
  const notes =
    asString(row.notes) ??
    asString(result.dashboardNotes) ??
    asString(result.notes)

  return {
    id: displayId,
    user_id: String(row.user_id ?? ''),
    created_at: String(row.created_at ?? ''),
    risk_score: asNumber(
      row.risk_score ?? row.risk_percentage ?? row.percentage ?? result.percentage ?? result.risk_score,
    ),
    risk_tier: asString(
      row.risk_tier ?? row.risk_band ?? result.riskBand ?? result.risk_band ?? result.risk_tier,
    ),
    pre_diagnosed: asBoolean(
      row.pre_diagnosed ?? row.diagnosed_t2dm ?? row.diagnosedT2dm ?? result.diagnosed,
    ),
    label,
    notes,
    sourceTable,
    sourceId,
    age_of_onset: asNumber(row.age_of_onset),
  }
}

/**
 * Fetch every survey row for the signed-in Supabase user from AssessmentRecord
 * (with fallbacks to the project's existing survey tables), newest first.
 */
export async function fetchAssessmentRecords(userId: string): Promise<AssessmentRecord[]> {
  const supabase = getSupabase()
  if (!supabase) {
    throw new Error('Supabase is not configured')
  }

  const collected: AssessmentRecord[] = []
  const seen = new Set<string>()
  let lastError: string | null = null
  let anyTableAvailable = false

  for (const table of TABLE_CANDIDATES) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) {
      lastError = error.message
      continue
    }

    anyTableAvailable = true
    for (const raw of data ?? []) {
      const record = mapAssessmentRecord(raw as Record<string, unknown>, table)
      const key = record.id || `${record.created_at}|${record.risk_score}|${record.pre_diagnosed}`
      if (seen.has(key)) continue
      seen.add(key)
      collected.push(record)
    }

    if (table === 'assessment_records' || table === 'AssessmentRecord') {
      break
    }
  }

  if (!anyTableAvailable && lastError) {
    throw new Error(lastError)
  }

  collected.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || 0)
  return collected
}

/**
 * Fetch full saved answers and result JSON for a specific record from its writable table.
 */
export async function fetchAssessmentRecordDetails(
  userId: string,
  record: AssessmentRecord,
): Promise<{
  answers: AssessmentAnswers | null
  result: PredictionResult | null
  ageOfOnset: number | null
}> {
  const supabase = getSupabase()
  if (!supabase || !record.sourceTable || !record.sourceId) {
    return { answers: record.answers ?? null, result: record.result ?? null, ageOfOnset: record.age_of_onset ?? null }
  }

  const { data, error } = await supabase
    .from(record.sourceTable)
    .select('*')
    .eq('id', record.sourceId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error || !data) {
    return { answers: record.answers ?? null, result: record.result ?? null, ageOfOnset: record.age_of_onset ?? null }
  }

  const row = data as Record<string, unknown>
  const rawAnswers = record.sourceTable === 'assessments' ? row.answers : row.answers_json
  const rawResult = record.sourceTable === 'assessments' ? row.result : row.result_json
  const answers = normalizeStoredAnswers(rawAnswers, row)
  const result = normalizeStoredResult(rawResult)
  const ageOfOnset = asNumber(row.age_of_onset) ?? answers?.ageAtDiagnosis ?? null

  return { answers, result, ageOfOnset }
}

export interface PersistAssessmentResult {
  ok: boolean
  record: AssessmentRecord | null
}

export async function persistAssessmentRecord(input: {
  userId: string
  riskScore: number | null
  riskTier: string | null
  preDiagnosed: boolean
  ageOfOnset?: number | null
  answers?: unknown
  result?: unknown
  label?: string | null
  notes?: string | null
}): Promise<PersistAssessmentResult> {
  const supabase = getSupabase()
  if (!supabase) return { ok: false, record: null }

  try {
    // Prefer writable `assessments` table directly so full answers & result JSON are preserved
    // and we immediately get back the inserted record ID for seamless editing.
    const assessmentRow: Record<string, unknown> = {
      user_id: input.userId,
      percentage: input.riskScore,
      risk_band: input.riskTier,
      diagnosed_t2dm: input.preDiagnosed,
      age_of_onset: input.ageOfOnset ?? null,
      answers: input.answers ?? {},
      result: input.result ?? {},
      label: input.label ?? null,
      notes: input.notes ?? null,
    }

    const { data: insertedAsm, error: assessmentError } = await supabase
      .from('assessments')
      .insert(assessmentRow)
      .select('*')
      .single()

    if (!assessmentError) {
      const rec = insertedAsm
        ? mapAssessmentRecord(insertedAsm as Record<string, unknown>, 'assessments')
        : null
      return { ok: true, record: rec }
    }

    // Fallback when label/notes or age_of_onset columns are not migrated on `assessments` yet.
    const { data: minimalAsm, error: minimalError } = await supabase
      .from('assessments')
      .insert({
        user_id: input.userId,
        percentage: input.riskScore,
        risk_band: input.riskTier,
        answers: input.answers ?? {},
        result: input.result ?? {},
      })
      .select('*')
      .single()

    if (!minimalError) {
      const rec = minimalAsm
        ? mapAssessmentRecord(minimalAsm as Record<string, unknown>, 'assessments')
        : null
      return { ok: true, record: rec }
    }

    // Fallback to `patient_survey_records` (respects diagnosed_t2dm + age_of_onset constraint).
    const { data: insertedPsr, error: surveyError } = await supabase
      .from('patient_survey_records')
      .insert({
        user_id: input.userId,
        diagnosed_t2dm: input.preDiagnosed,
        age_of_onset: input.preDiagnosed ? (input.ageOfOnset ?? 18) : null,
        risk_percentage: input.riskScore,
        risk_band: input.riskTier,
        answers_json: input.answers ?? {},
        result_json: input.result ?? {},
        label: input.label ?? null,
        notes: input.notes ?? null,
      })
      .select('*')
      .single()

    if (!surveyError) {
      const rec = insertedPsr
        ? mapAssessmentRecord(insertedPsr as Record<string, unknown>, 'patient_survey_records')
        : null
      return { ok: true, record: rec }
    }

    // Legacy fallbacks if custom writable tables exist.
    const dedicated = {
      user_id: input.userId,
      risk_score: input.riskScore,
      risk_tier: input.riskTier,
      pre_diagnosed: input.preDiagnosed,
      label: input.label ?? null,
      notes: input.notes ?? null,
    }
    const { error: viewError } = await supabase.from('assessment_records').insert(dedicated)
    if (!viewError) return { ok: true, record: null }

    const { error: namedError } = await supabase.from('AssessmentRecord').insert(dedicated)
    return { ok: !namedError, record: null }
  } catch {
    return { ok: false, record: null }
  }
}

export async function updateAssessmentRecord(
  userId: string,
  record: AssessmentRecord,
  patch: { label?: string | null; notes?: string | null },
): Promise<boolean> {
  const supabase = getSupabase()
  if (!supabase || !record.sourceTable || !record.sourceId) return false

  const nextLabel = patch.label !== undefined ? patch.label?.trim() || null : undefined
  const nextNotes = patch.notes !== undefined ? patch.notes?.trim() || null : undefined
  if (nextLabel === undefined && nextNotes === undefined) return true

  const columnPayload: Record<string, string | null> = {}
  if (nextLabel !== undefined) columnPayload.label = nextLabel
  if (nextNotes !== undefined) columnPayload.notes = nextNotes

  const { error } = await supabase
    .from(record.sourceTable)
    .update(columnPayload)
    .eq('id', record.sourceId)
    .eq('user_id', userId)

  if (!error) return true

  // Fallback when label/notes columns are not migrated yet: merge into JSON result.
  const jsonColumn = record.sourceTable === 'assessments' ? 'result' : 'result_json'
  const { data, error: readError } = await supabase
    .from(record.sourceTable)
    .select(jsonColumn)
    .eq('id', record.sourceId)
    .eq('user_id', userId)
    .maybeSingle()

  if (readError || !data) return false

  const current = nestedObject((data as Record<string, unknown>)[jsonColumn])
  const merged = {
    ...current,
    ...(nextLabel !== undefined ? { dashboardLabel: nextLabel } : {}),
    ...(nextNotes !== undefined ? { dashboardNotes: nextNotes } : {}),
  }

  const { error: jsonError } = await supabase
    .from(record.sourceTable)
    .update({ [jsonColumn]: merged })
    .eq('id', record.sourceId)
    .eq('user_id', userId)

  return !jsonError
}

/**
 * Update an existing saved assessment's survey answers and recalculated score/result in place.
 */
export async function updateAssessmentRecordSurvey(
  userId: string,
  record: AssessmentRecord,
  update: {
    answers: AssessmentAnswers
    result: PredictionResult | null
    riskScore: number | null
    riskTier: string | null
    preDiagnosed: boolean
    ageOfOnset?: number | null
  },
): Promise<boolean> {
  const supabase = getSupabase()
  if (!supabase || !record.sourceTable || !record.sourceId) return false

  if (record.sourceTable === 'assessments') {
    const payload: Record<string, unknown> = {
      answers: update.answers,
      result: update.result ?? {},
      percentage: update.riskScore,
      risk_band: update.riskTier,
      diagnosed_t2dm: update.preDiagnosed,
      age_of_onset: update.preDiagnosed ? (update.ageOfOnset ?? null) : null,
    }
    const { error } = await supabase
      .from('assessments')
      .update(payload)
      .eq('id', record.sourceId)
      .eq('user_id', userId)

    if (!error) return true

    // Fallback when diagnosed_t2dm / age_of_onset columns aren't present on assessments
    const { error: fallbackError } = await supabase
      .from('assessments')
      .update({
        answers: update.answers,
        result: update.result ?? {},
        percentage: update.riskScore,
        risk_band: update.riskTier,
      })
      .eq('id', record.sourceId)
      .eq('user_id', userId)

    return !fallbackError
  }

  // patient_survey_records
  const bmi =
    update.answers.heightCm != null && update.answers.weightKg != null
      ? computeBmi(update.answers.heightCm, update.answers.weightKg)
      : (update.result?.bmi ?? null)

  const psrPayload: Record<string, unknown> = {
    diagnosed_t2dm: update.preDiagnosed,
    age_of_onset: update.preDiagnosed ? (update.ageOfOnset ?? 18) : null,
    age: update.answers.age ?? null,
    height_cm: update.answers.heightCm ?? null,
    weight_kg: update.answers.weightKg ?? null,
    hypertension:
      update.answers.hypertension === 'yes'
        ? true
        : update.answers.hypertension === 'no'
          ? false
          : null,
    fasting_glucose_mg_dl: update.answers.fastingGlucoseSkipped
      ? null
      : (update.answers.fastingGlucoseMgDl ?? null),
    hba1c_percent: update.answers.hba1cSkipped ? null : (update.answers.hba1cPercent ?? null),
    bmi,
    risk_percentage: update.riskScore,
    risk_probability: update.result?.probability ?? null,
    risk_band: update.riskTier,
    answers_json: update.answers,
    result_json: update.result ?? {},
  }

  const { error } = await supabase
    .from('patient_survey_records')
    .update(psrPayload)
    .eq('id', record.sourceId)
    .eq('user_id', userId)

  return !error
}

export async function deleteAssessmentRecord(
  userId: string,
  record: AssessmentRecord,
): Promise<boolean> {
  const supabase = getSupabase()
  if (!supabase || !record.sourceTable || !record.sourceId) return false

  const { error } = await supabase
    .from(record.sourceTable)
    .delete()
    .eq('id', record.sourceId)
    .eq('user_id', userId)

  return !error
}
