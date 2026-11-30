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

// Reads a cart saved by useCart. Returns [] when the saved cart is broken
// or belongs to a different signed-in user than `owner`.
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
