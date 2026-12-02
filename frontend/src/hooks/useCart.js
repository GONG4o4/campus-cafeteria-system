import { useCallback, useEffect, useState } from 'react'
import { MAX_ITEM_QUANTITY, getCartTotal, getCheckoutItems, parseSavedCart } from '../utils/cart'

const CART_KEY = 'cart'
const MAX_QUANTITY = MAX_ITEM_QUANTITY

function getCartOwner() {
  try {
    return JSON.parse(localStorage.getItem('user'))?.user_id ?? null
  } catch {
    return null
  }
}

function loadCart() {
  try {
    return parseSavedCart(sessionStorage.getItem(CART_KEY), getCartOwner()).map((item) => ({
      ...item,
      quantity: Math.min(MAX_QUANTITY, item.quantity),
    }))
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
      return
    }
  }, [cart])

  function addItem(item, quantity = 1) {
    if (!item.is_available || !Number.isSafeInteger(quantity) || quantity < 1) {
      return
    }

    setCart((previous) => {
      const existing = previous.find((entry) => {
        return entry.menu_item_id === item.menu_item_id
      })

      if (existing) {
        return previous.map((entry) => {
          if (entry.menu_item_id === item.menu_item_id) {
            return { ...entry, quantity: Math.min(MAX_QUANTITY, entry.quantity + quantity) }
          }

          return entry
        })
      }

      return [...previous, { ...item, quantity: Math.min(MAX_QUANTITY, quantity) }]
    })
  }

  function changeQuantity(id, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      return
    }

    const nextQuantity = Math.min(MAX_QUANTITY, quantity)

    setCart((previous) => {
      return previous.map((item) => {
        if (item.menu_item_id === id) {
          return { ...item, quantity: nextQuantity }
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
