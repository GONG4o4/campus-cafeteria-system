import { useCallback, useEffect, useState } from 'react'
import { getCartTotal, getCheckoutItems, parseSavedCart } from '../utils/cart'

// The cart is kept in sessionStorage so it survives a page reload and the
// trip to HitPay and back. It is tied to the signed-in user and is cleared
// when the tab closes, on log out, and after a payment goes through.
const CART_KEY = 'cart'

function getCartOwner() {
  try {
    return JSON.parse(localStorage.getItem('user'))?.user_id ?? null
  } catch {
    return null
  }
}

function loadCart() {
  try {
    return parseSavedCart(sessionStorage.getItem(CART_KEY), getCartOwner())
  } catch {
    return []
  }
}

export function useCart() {
  const [cart, setCart] = useState(loadCart)

  useEffect(() => {
    try {
      if (cart.length === 0) {
        sessionStorage.removeItem(CART_KEY)
      } else {
        sessionStorage.setItem(CART_KEY, JSON.stringify({ owner: getCartOwner(), items: cart }))
      }
    } catch {
      // Storage is blocked (private mode): the cart still works until a reload.
    }
  }, [cart])

  function addItem(item) {
    if (!item.is_available) {
      return
    }

    setCart((previous) => {
      const existing = previous.find((entry) => {
        return entry.menu_item_id === item.menu_item_id
      })

      if (existing) {
        return previous.map((entry) => {
          if (entry.menu_item_id === item.menu_item_id) {
            return { ...entry, quantity: entry.quantity + 1 }
          }

          return entry
        })
      }

      return [...previous, { ...item, quantity: 1 }]
    })
  }

  function changeQuantity(id, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      return
    }

    setCart((previous) => {
      return previous.map((item) => {
        if (item.menu_item_id === id) {
          return { ...item, quantity }
        }

        return item
      })
    })
  }

  function removeItem(id) {
    setCart((previous) => {
      return previous.filter((item) => item.menu_item_id !== id)
    })
  }

  // Stable, so App can call it from effects.
  const clearCart = useCallback(() => {
    setCart([])
  }, [])

  function removeOrderedItems(selections) {
    setCart((previous) => {
      return previous.map((item) => {
        const orderedItem = selections.find((selection) => {
          return selection.menu_item_id === item.menu_item_id
        })

        if (orderedItem) {
          return { ...item, quantity: item.quantity - orderedItem.quantity }
        }

        return item
      }).filter((item) => item.quantity > 0)
    })
  }

  return {
    cart,
    addItem,
    changeQuantity,
    removeItem,
    clearCart,
    removeOrderedItems,
    itemCount: cart.reduce((count, item) => count + item.quantity, 0),
    total: getCartTotal(cart),
    checkoutItems: getCheckoutItems(cart),
  }
}
