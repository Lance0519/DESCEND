import { LoaderCircle } from 'lucide-react'
import { PageBackground } from '../PageBackground'
import { useLanguage } from '../../context/LanguageContext'

export function SessionLoader() {
  const { t } = useLanguage()

  return (
    <PageBackground>
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
        }}
      >
        <div
          role="status"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.9rem 1.25rem',
            borderRadius: '14px',
            background: 'var(--surface-card)',
            border: '1px solid var(--surface-card-border)',
            boxShadow: 'var(--surface-card-shadow)',
            color: 'var(--color-primary-dark)',
            fontWeight: 600,
            fontSize: '15px',
          }}
        >
          <LoaderCircle
            size={20}
            aria-hidden
            style={{ animation: 'spin 0.9s linear infinite' }}
          />
          <span>{t.checkingSession}</span>
        </div>
      </div>
    </PageBackground>
  )
}
