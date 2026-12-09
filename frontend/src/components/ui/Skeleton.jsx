import './Skeleton.css'

export function SkeletonBlock({ className = '', index = 0 }) {
  return (
    <span
      className={`queu-skel${className ? ` ${className}` : ''}`}
      style={{ '--skel-i': index }}
      aria-hidden="true"
    />
  )
}

export default function Skeleton({
  variant = 'lines',
  count,
  label = 'Loading...',
  className = '',
}) {
  const defaultCounts = {
    cards: 6,
    rows: 4,
    stats: 4,
    lines: 3,
  }
  const total = count ?? defaultCounts[variant] ?? 3
  const items = Array.from({ length: total }, (_, index) => index)

  return (
    <div
      className={`queu-skel-wrap${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="queu-sr-only">{label}</span>

      {variant === 'cards' && (
        <div className="queu-skel-cards" aria-hidden="true">
          {items.map((index) => (
            <div key={index} className="queu-skel-card">
              <SkeletonBlock className="queu-skel-card-media" index={index} />
              <SkeletonBlock className="queu-skel-card-badge" index={index} />
              <SkeletonBlock className="queu-skel-card-title" index={index} />
              <SkeletonBlock className="queu-skel-card-line" index={index} />
              <SkeletonBlock className="queu-skel-card-line queu-skel-card-line--short" index={index} />
              <div className="queu-skel-card-footer">
                <SkeletonBlock className="queu-skel-card-price" index={index} />
                <SkeletonBlock className="queu-skel-card-cta" index={index} />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === 'rows' && (
        <div className="queu-skel-rows" aria-hidden="true">
          {items.map((index) => (
            <div key={index} className="queu-skel-row">
              <SkeletonBlock className="queu-skel-row-avatar" index={index} />
              <div className="queu-skel-row-body">
                <SkeletonBlock className="queu-skel-row-title" index={index} />
                <SkeletonBlock className="queu-skel-row-sub" index={index} />
              </div>
              <SkeletonBlock className="queu-skel-row-pill" index={index} />
            </div>
          ))}
        </div>
      )}

      {variant === 'stats' && (
        <div className="queu-skel-stats" aria-hidden="true">
          {items.map((index) => (
            <div key={index} className="queu-skel-stat">
              <SkeletonBlock className="queu-skel-stat-eyebrow" index={index} />
              <SkeletonBlock className="queu-skel-stat-value" index={index} />
              <SkeletonBlock className="queu-skel-stat-sub" index={index} />
            </div>
          ))}
        </div>
      )}

      {variant === 'lines' && (
        <div className="queu-skel-lines" aria-hidden="true">
          {items.map((index) => {
            const widthClass =
              index === items.length - 1
                ? 'queu-skel-line--short'
                : index % 2 === 1
                  ? 'queu-skel-line--wide'
                  : 'queu-skel-line--mid'
            return <SkeletonBlock key={index} className={`queu-skel-line ${widthClass}`} index={index} />
          })}
        </div>
      )}
    </div>
  )
}
