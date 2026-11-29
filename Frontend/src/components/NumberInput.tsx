import './NumberInput.css'

interface NumberInputProps {
  id: string
  value: number | ''
  onChange: (value: number | '') => void
  onSubmit?: () => void
  min?: number
  max?: number
  step?: number
  unit?: string
  label?: string
  placeholder?: string
  autoFocus?: boolean
  error?: string | null
}

export function NumberInput({
  id,
  value,
  onChange,
  onSubmit,
  min,
  max,
  step = 1,
  unit,
  label,
  placeholder,
  autoFocus = false,
  error,
}: NumberInputProps) {
  const describedBy = error ? `${id}-error` : undefined
  const computedPlaceholder =
    placeholder ?? (min != null && max != null ? `${min}–${max}` : undefined)

  return (
    <label className="number-input" htmlFor={id}>
      {label ? <span className="number-input__label">{label}</span> : null}
      <div className="number-input__row">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value === '' ? '' : value}
          placeholder={computedPlaceholder}
          autoFocus={autoFocus}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={error ? 'number-input__field--error' : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onSubmit) {
              e.preventDefault()
              onSubmit()
            }
          }}
          onChange={(e) => {
            const raw = e.target.value
            if (raw === '') {
              onChange('')
              return
            }
            const n = Number(raw)
            if (!Number.isNaN(n)) onChange(n)
          }}
        />
        {unit ? <span className="number-input__unit">{unit}</span> : null}
      </div>
      {error ? (
        <p id={describedBy} className="number-input__error" role="alert">
          {error}
        </p>
      ) : null}
    </label>
  )
}
