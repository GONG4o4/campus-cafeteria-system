import { describeRating } from '../../utils/ratings'

export default function StarRating({ name, label, value, onChange, disabled = false }) {
  return (
    <fieldset className="star-rating" disabled={disabled}>
      <legend>{label}</legend>

      <div className="star-rating-options">
        {[1, 2, 3, 4, 5].map((star) => (
          <label
            key={star}
            className={star <= value ? 'star-rating-star star-rating-star--on' : 'star-rating-star'}
          >
            <input
              type="radio"
              name={name}
              value={star}
              checked={value === star}
              onChange={() => onChange(star)}
            />
            <span aria-hidden="true">{star <= value ? '★' : '☆'}</span>
            <span className="sr-only">{describeRating(star)}</span>
          </label>
        ))}
      </div>

      <p className="star-rating-text" aria-hidden="true">
        {value > 0 ? describeRating(value) : 'No stars chosen'}
      </p>
    </fieldset>
  )
}
