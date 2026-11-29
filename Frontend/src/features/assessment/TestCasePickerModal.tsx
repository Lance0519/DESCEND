import { useEffect, useMemo, useState } from 'react'
import { FlaskConical, Play, Search, SkipForward, X } from 'lucide-react'
import {
  TEST_CASE_PRESETS,
  type TestCaseCategory,
  type TestCasePreset,
} from '../../data/testCasePresets'
import { useLanguage } from '../../context/LanguageContext'
import './TestCasePickerModal.css'

export type PresetLoadMode = 'review' | 'survey'

interface TestCasePickerModalProps {
  open: boolean
  activePresetId: string | null
  onClose: () => void
  onSelect: (preset: TestCasePreset, mode: PresetLoadMode) => void
}

type FilterOption = 'all' | TestCaseCategory

export function TestCasePickerModal({
  open,
  activePresetId,
  onClose,
  onSelect,
}: TestCasePickerModalProps) {
  const { t, language } = useLanguage()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<FilterOption>('all')

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TEST_CASE_PRESETS.filter((preset) => {
      if (category !== 'all' && preset.category !== category) return false
      if (!q) return true
      const haystack = [
        preset.id,
        preset.titleEn,
        preset.titleTl,
        preset.summaryEn,
        preset.summaryTl,
        preset.category,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [query, category])

  if (!open) return null

  const filters: Array<{ value: FilterOption; label: string }> = [
    { value: 'all', label: t.testCasesFilterAll },
    { value: 'boundary', label: t.testCasesFilterBoundary },
    { value: 'family', label: t.testCasesFilterFamily },
    { value: 'baseline', label: t.testCasesFilterBaseline },
    { value: 'comparison', label: t.testCasesFilterComparison },
    { value: 'diagnosed', label: t.testCasesFilterDiagnosed },
  ]

  return (
    <div
      className="tc-modal__backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tc-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="tc-modal__panel">
        <header className="tc-modal__header">
          <div className="tc-modal__heading">
            <FlaskConical size={22} aria-hidden />
            <div>
              <h2 id="tc-modal-title">{t.testCasesTitle}</h2>
              <p>{t.testCasesSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="tc-modal__close"
            onClick={onClose}
            aria-label={t.testCasesClose}
          >
            <X size={20} aria-hidden />
          </button>
        </header>

        <div className="tc-modal__controls">
          <label className="tc-modal__search">
            <Search size={16} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.testCasesSearchPlaceholder}
              autoFocus
            />
          </label>
          <div className="tc-modal__filters" role="tablist">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={category === f.value}
                className={
                  category === f.value
                    ? 'tc-modal__filter tc-modal__filter--active'
                    : 'tc-modal__filter'
                }
                onClick={() => setCategory(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="tc-modal__list">
          {filtered.length === 0 ? (
            <p className="tc-modal__empty">{t.testCasesEmpty}</p>
          ) : (
            filtered.map((preset) => {
              const title = language === 'tl' ? preset.titleTl : preset.titleEn
              const summary = language === 'tl' ? preset.summaryTl : preset.summaryEn
              const isDiagnosed = preset.answers.diagnosedT2dm === 'yes'
              const isActive = activePresetId === preset.id

              return (
                <article
                  key={preset.id}
                  className={isActive ? 'tc-modal__item tc-modal__item--active' : 'tc-modal__item'}
                >
                  <div className="tc-modal__item-head">
                    <span className="tc-modal__badge">{preset.id}</span>
                    <h3>{title}</h3>
                  </div>
                  <p className="tc-modal__summary">{summary}</p>
                  <div className="tc-modal__item-actions">
                    <button
                      type="button"
                      className="tc-modal__btn tc-modal__btn--primary"
                      onClick={() => onSelect(preset, 'review')}
                    >
                      <SkipForward size={15} aria-hidden />
                      {isDiagnosed ? t.testCasesLoadOnset : t.testCasesLoadReview}
                    </button>
                    {!isDiagnosed ? (
                      <button
                        type="button"
                        className="tc-modal__btn tc-modal__btn--ghost"
                        onClick={() => onSelect(preset, 'survey')}
                      >
                        <Play size={15} aria-hidden />
                        {t.testCasesLoadSurvey}
                      </button>
                    ) : null}
                  </div>
                </article>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
