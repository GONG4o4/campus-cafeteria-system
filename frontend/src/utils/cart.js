export const MAX_ITEM_QUANTITY = 100

export function clampQuantity(quantity) {
  const number = Math.floor(Number(quantity))

  if (!Number.isFinite(number) || number < 1) {
    return 1
  }

  return Math.min(MAX_ITEM_QUANTITY, number)
}

export function getCartQuantity(cart, menuItemId) {
  const entry = cart.find((item) => item.menu_item_id === menuItemId)
  return entry ? entry.quantity : 0
}

export function getAddableQuantity(cart, menuItemIds, requested) {
  let addable = Math.max(0, Math.floor(Number(requested)) || 0)

  for (const id of menuItemIds) {
    addable = Math.min(addable, MAX_ITEM_QUANTITY - getCartQuantity(cart, id))
  }

  return Math.max(0, addable)
}

function withCount(count, name) {
  return count === 1 ? name : `${count} × ${name}`
}

export function planAddToCart(cart, meal, drink, requested) {
  const ids = drink ? [meal.menu_item_id, drink.menu_item_id] : [meal.menu_item_id]
  const added = getAddableQuantity(cart, ids, requested)

  if (added === 0) {
    const full = [meal, drink]
      .filter((item) => item && getCartQuantity(cart, item.menu_item_id) >= MAX_ITEM_QUANTITY)
      .map((item) => item.name)

    return {
      added,
      error: true,
      message: `Your cart already has the maximum of ${MAX_ITEM_QUANTITY} ${full.join(' and ')}, so nothing was added.`,
    }
  }

  let message = drink
    ? `${withCount(added, meal.name)} with ${withCount(added, drink.name)} added to your cart.`
    : `${withCount(added, meal.name)} added to your cart.`

  if (added < requested) {
    message += ` You can have up to ${MAX_ITEM_QUANTITY} of each item, so only ${added} of the ${requested} you chose ${added === 1 ? 'was' : 'were'} added.`
  }

  return { added, error: false, message }
}

export function getSubtotal(item) {
  const priceInCents = Math.round(Number(item.price) * 100)
  const subtotalInCents = priceInCents * item.quantity

  return subtotalInCents / 100
}

export function getCartTotal(cart) {
  let totalInCents = 0

  for (const item of cart) {
    totalInCents += Math.round(getSubtotal(item) * 100)
  }

  return totalInCents / 100
}

export function parseSavedCart(text, owner) {
  let saved

  try {
    saved = JSON.parse(text)
  } catch {
    return []
  }

  if (!saved || saved.owner !== owner || !Array.isArray(saved.items)) {
    return []
  }

  return saved.items.filter((item) => {
    return (
      item &&
      Number.isSafeInteger(item.menu_item_id) &&
      item.menu_item_id > 0 &&
      Number.isSafeInteger(item.quantity) &&
      item.quantity > 0 &&
      Number.isFinite(Number(item.price))
    )
  })
}

export function getCheckoutItems(cart) {
  return cart.map((item) => ({
    menu_item_id: item.menu_item_id,
    quantity: item.quantity,
  }))
}

export function reconcileCartWithMenu(cart, menuItems) {
  if (!Array.isArray(menuItems)) {
    return { nextCart: cart, changed: false, priceChangedNames: [], unavailableNames: [] }
  }

  const byId = new Map(menuItems.map((item) => [item.menu_item_id, item]))
  const priceChangedNames = []
  const unavailableNames = []
  let changed = false

  const nextCart = cart.map((entry) => {
    const live = byId.get(entry.menu_item_id)
    if (!live || live.is_available !== true) {
      unavailableNames.push(live?.name || entry.name)
      return entry
    }

    const oldCents = Math.round(Number(entry.price) * 100)
    const newCents = Math.round(Number(live.price) * 100)

    if (oldCents !== newCents || entry.name !== live.name) {
      changed = true
      if (oldCents !== newCents) {
        priceChangedNames.push(live.name)
      }
      return { ...entry, name: live.name, price: live.price }
    }

    return entry
  })

  return { nextCart, changed, priceChangedNames, unavailableNames }
}

export function parsePendingCheckoutOrder(text, owner) {
  if (!owner || !text) return null

  try {
    const saved = JSON.parse(text)
    if (
      saved &&
      saved.owner === owner &&
      Number.isSafeInteger(saved.orderId) &&
      saved.orderId > 0
    ) {
      return saved.orderId
    }
  } catch {
    return null
  }

  return null
}
