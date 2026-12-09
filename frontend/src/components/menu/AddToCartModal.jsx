import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Minus, Plus, X } from 'lucide-react'
import Button from '../ui/Button'
import MealImage from './MealImage'
import { formatMoney } from '../../utils/orders'
import { registerModal } from '../../utils/modalStack'
import './AddToCartModal.css'

const MAX_QUANTITY = 100

function clampQuantity(text) {
  const number = Math.floor(Number(text))

  if (!Number.isFinite(number) || number < 1) {
    return 1
  }

  return Math.min(MAX_QUANTITY, number)
}

export default function AddToCartModal({ item, drinks = [], onConfirm, onClose }) {
  const [quantityText, setQuantityText] = useState('1')
  const [drinkId, setDrinkId] = useState(null)
  const dialogRef = useRef(null)

  const quantity = clampQuantity(quantityText)
  const itemIsDrink = (item.category || 'rice_meals') === 'drinks'
  const drinkChoices = itemIsDrink
    ? []
    : drinks.filter((drink) => drink.menu_item_id !== item.menu_item_id)
  const drink = drinkChoices.find((choice) => choice.menu_item_id === drinkId) || null

  const mealCents = Math.round(Number(item.price) * 100) * quantity
  const drinkCents = drink ? Math.round(Number(drink.price) * 100) * quantity : 0
  const total = (mealCents + drinkCents) / 100

  useEffect(() => {
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow

    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const unregister = registerModal('add-to-cart-modal', onClose)

    return () => {
      unregister()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
  }, [onClose])

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key === 'Tab') {
      const focusable = dialogRef.current.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )

      if (focusable.length === 0) {
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  function changeQuantity(next) {
    setQuantityText(String(clampQuantity(next)))
  }

  function handleSubmit(event) {
    event.preventDefault()
    onConfirm({ quantity, drink })
  }

  return createPortal(
    <div
      className="add-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <form
        ref={dialogRef}
        className="add-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-modal-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onSubmit={handleSubmit}
      >
        <button type="button" className="add-modal-close" aria-label="Close" onClick={onClose}>
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <header className="add-modal-header">
          <div className="add-modal-photo">
            <MealImage src={item.image_url || ''} alt={`Photo of ${item.name}`} small />
          </div>
          <div>
            <p className="add-modal-eyebrow">Add to cart</p>
            <h2 id="add-modal-title">{item.name}</h2>
            <p className="add-modal-price">{formatMoney(item.price)} each</p>
          </div>
        </header>

        <section className="add-modal-section" aria-labelledby="add-modal-qty-label">
          <h3 id="add-modal-qty-label">How many orders?</h3>
          <div className="add-modal-stepper" role="group" aria-label={`Quantity for ${item.name}`}>
            <button
              type="button"
              aria-label="Decrease quantity"
              disabled={quantity <= 1}
              onClick={() => changeQuantity(quantity - 1)}
            >
              <Minus size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max={MAX_QUANTITY}
              step="1"
              aria-label={`${item.name} quantity`}
              value={quantityText}
              onChange={(event) => setQuantityText(event.target.value)}
              onBlur={() => setQuantityText(String(quantity))}
            />
            <button
              type="button"
              aria-label="Increase quantity"
              disabled={quantity >= MAX_QUANTITY}
              onClick={() => changeQuantity(quantity + 1)}
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        </section>

        {drinkChoices.length > 0 && (
          <fieldset className="add-modal-section add-modal-drinks">
            <legend>
              Add a drink <span>Optional</span>
            </legend>
            <p className="add-modal-hint">One drink is added for each meal you order.</p>

            <div className="add-modal-drink-list">
              <label className={`add-modal-drink ${drink === null ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="add-modal-drink"
                  checked={drink === null}
                  onChange={() => setDrinkId(null)}
                />
                <span className="add-modal-drink-name">No drink</span>
                <span className="add-modal-check" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
              </label>

              {drinkChoices.map((choice) => (
                <label
                  key={choice.menu_item_id}
                  className={`add-modal-drink ${drink?.menu_item_id === choice.menu_item_id ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="add-modal-drink"
                    checked={drink?.menu_item_id === choice.menu_item_id}
                    onChange={() => setDrinkId(choice.menu_item_id)}
                  />
                  <span className="add-modal-drink-name">{choice.name}</span>
                  <span className="add-modal-drink-price">+{formatMoney(choice.price)}</span>
                  <span className="add-modal-check" aria-hidden="true">
                    <Check size={14} strokeWidth={3} />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <footer className="add-modal-footer">
          <p className="add-modal-total">
            <span>Total</span>
            <strong>{formatMoney(total)}</strong>
          </p>
          <div className="add-modal-actions">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Add to cart</Button>
          </div>
        </footer>
      </form>
    </div>,
    document.body,
  )
}
