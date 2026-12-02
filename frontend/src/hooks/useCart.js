import { useCallback, useEffect, useState } from 'react'
import {
  MAX_ITEM_QUANTITY,
  getCartTotal,
  getCheckoutItems,
  parsePendingCheckoutOrder,
  parseSavedCart,
  reconcileCartWithMenu,
} from '../utils/cart'

const CART_KEY = 'cart'
const PENDING_ORDER_KEY = 'pending_checkout_order'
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
    try {
      sessionStorage.removeItem(PENDING_ORDER_KEY)
    } catch {
      return
    }
  }, [])

  const syncCartWithMenu = useCallback((menuItems) => {
    setCart((previous) => {
      const { nextCart, changed } = reconcileCartWithMenu(previous, menuItems)
      return changed ? nextCart : previous
    })
  }, [])

  const rememberCheckoutOrder = useCallback((orderId) => {
    if (!Number.isSafeInteger(orderId) || orderId < 1) return
    try {
      sessionStorage.setItem(
        PENDING_ORDER_KEY,
        JSON.stringify({ owner: getCartOwner(), orderId }),
      )
    } catch {
      return
    }
  }, [])

  const getPendingCheckoutOrderId = useCallback(() => {
    try {
      return parsePendingCheckoutOrder(sessionStorage.getItem(PENDING_ORDER_KEY), getCartOwner())
    } catch {
      return null
    }
  }, [])

  const clearPendingCheckoutOrder = useCallback(() => {
    try {
      sessionStorage.removeItem(PENDING_ORDER_KEY)
    } catch {
      return
    }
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
    syncCartWithMenu,
    rememberCheckoutOrder,
    getPendingCheckoutOrderId,
    clearPendingCheckoutOrder,
    removeOrderedItems,
    itemCount: cart.reduce((count, item) => count + item.quantity, 0),
    total: getCartTotal(cart),
    checkoutItems: getCheckoutItems(cart),
  }
}
