import { useState } from 'react'
import { UtensilsCrossed } from 'lucide-react'

export default function MealImage({ src, alt, small = false }) {
  const [loadedSrc, setLoadedSrc] = useState('')
  const [failedSrc, setFailedSrc] = useState('')

  let status = 'loading'

  if (!src) {
    status = 'missing'
  } else if (failedSrc === src) {
    status = 'failed'
  } else if (loadedSrc === src) {
    status = 'loaded'
  }

  let boxClass = 'meal-image'

  if (small) {
    boxClass += ' meal-image--small'
  }

  if (status === 'loading') {
    boxClass += ' meal-image--loading'
  }

  let placeholderText = 'No photo yet'

  if (status === 'loading') {
    placeholderText = 'Loading photo...'
  } else if (status === 'failed') {
    placeholderText = 'Photo unavailable'
  }

  return (
    <div className={boxClass}>
      {status !== 'loaded' && (
        <div className="meal-image-placeholder" aria-hidden="true">
          <span className="meal-image-icon">
            <UtensilsCrossed size={small ? 20 : 28} strokeWidth={1.6} aria-hidden="true" />
          </span>
          {!small && <span>{placeholderText}</span>}
        </div>
      )}

      {src && status !== 'failed' && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className={status === 'loaded' ? 'meal-image-photo meal-image-photo--loaded' : 'meal-image-photo'}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  )
}
