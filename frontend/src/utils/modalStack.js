const stack = []
let listening = false

function handleGlobalKeyDown(event) {
  if (event.key !== 'Escape' || stack.length === 0) return
  const top = stack[stack.length - 1]
  if (top && typeof top.onClose === 'function') {
    event.preventDefault()
    event.stopPropagation()
    top.onClose()
  }
}

function syncListener() {
  if (stack.length > 0 && !listening) {
    window.addEventListener('keydown', handleGlobalKeyDown, true)
    listening = true
  } else if (stack.length === 0 && listening) {
    window.removeEventListener('keydown', handleGlobalKeyDown, true)
    listening = false
  }
}

export function registerModal(id, onClose) {
  const entry = { id, onClose }
  stack.push(entry)
  syncListener()

  return () => {
    const idx = stack.lastIndexOf(entry)
    if (idx !== -1) {
      stack.splice(idx, 1)
    }
    syncListener()
  }
}
