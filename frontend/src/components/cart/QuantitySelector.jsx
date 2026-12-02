import { Minus, Plus } from 'lucide-react'
import Button from '../ui/Button'
import { MAX_ITEM_QUANTITY } from '../../utils/cart'

export default function QuantitySelector({ name, quantity, onChange, max = MAX_ITEM_QUANTITY }) {
  return (
    <div
      className="quantity-selector"
      role="group"
      aria-label={`Quantity for ${name}`}
    >
      <Button
        variant="secondary"
        aria-label={`Decrease ${name} quantity`}
        disabled={quantity <= 1}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus size={16} strokeWidth={2.2} aria-hidden="true" />
      </Button>
      <input
        type="number"
        min="1"
        max={max}
        step="1"
        aria-label={`${name} quantity`}
        value={quantity}
        onChange={(event) => {
          const typed = Number(event.target.value)
          onChange(typed > max ? max : typed)
        }}
      />
      <Button
        variant="secondary"
        aria-label={`Increase ${name} quantity`}
        disabled={quantity >= max}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
      </Button>
    </div>
  )
}
