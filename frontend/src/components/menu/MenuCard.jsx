import { Heart, Star } from 'lucide-react'
import Button from '../ui/Button'
import MealImage from './MealImage'
import { formatMoney } from '../../utils/orders'
import { getCategoryLabel } from '../../utils/menu'
import { formatAverage, formatRatingCount } from '../../utils/ratings'

function MenuCardRating({ rating }) {
  if (rating === undefined) return null

  if (rating === null) {
    return <p className="menu-card-rating menu-card-rating--none">No ratings yet</p>
  }

  return (
    <p className="menu-card-rating">
      <span aria-hidden="true">★ </span>
      <strong>{formatAverage(rating.average)}</strong>
      <span className="sr-only"> out of 5 stars</span>
      {' '}({formatRatingCount(rating.count)})
    </p>
  )
}

export default function MenuCard({ item, onAdd, onOpen, isBestSeller = false, rating }) {
  const isFeatured = item.is_featured === true

  let cardClass = 'menu-card'

  if (!item.is_available) {
    cardClass += ' menu-card--unavailable'
  }

  return (
    <article className={cardClass}>
      <MealImage src={item.image_url || ''} alt={`Photo of ${item.name}`} />
      <div className="menu-card-tags">
        <span className="meal-availability">
          {item.is_available ? 'Available' : 'Unavailable'}
        </span>
        {isFeatured && (
          <span className="featured-badge">
            <Heart size={12} strokeWidth={2.2} aria-hidden="true" />
            Featured
          </span>
        )}
        {isBestSeller && (
          <span className="best-seller-badge">
            <Star size={12} strokeWidth={2.2} aria-hidden="true" />
            Best Seller
          </span>
        )}
      </div>
      <span className="menu-card-category">{getCategoryLabel(item.category)}</span>
      <h2>
        {onOpen ? (
          <button
            type="button"
            className="menu-card-open"
            aria-haspopup="dialog"
            onClick={() => onOpen(item)}
          >
            {item.name}
            <span className="sr-only">, view details</span>
          </button>
        ) : (
          item.name
        )}
      </h2>
      <MenuCardRating rating={rating} />
      <p>{item.description || 'No description available.'}</p>

      <div className="menu-card-footer">
        <strong>{formatMoney(item.price)}</strong>
        <span className="menu-card-leader" aria-hidden="true" />
        <Button
          disabled={!item.is_available}
          onClick={() => onAdd(item)}
        >
          {item.is_available ? 'Add to cart' : 'Unavailable'}
        </Button>
      </div>
    </article>
  )
}

export function MenuCardSkeleton() {
  return (
    <div className="menu-card menu-card-skeleton" aria-hidden="true">
      <div className="skeleton-block skeleton-image" />
      <div className="skeleton-block skeleton-badge" />
      <div className="skeleton-block skeleton-title" />
      <div className="skeleton-block skeleton-text" />
      <div className="skeleton-block skeleton-text skeleton-text--short" />
      <div className="skeleton-block skeleton-button" />
    </div>
  )
}
