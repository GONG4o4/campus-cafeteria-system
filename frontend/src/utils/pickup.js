export const PICKUP_LOCATION = 'the campus cafeteria pickup counter'

export function getPickupReminderLines() {
  return [
    {
      title: 'Where to pick up',
      text: `Collect your order at ${PICKUP_LOCATION}.`,
    },
    {
      title: 'One shared queue',
      text: 'Your order joins the same queue as every other customer. You get your queue number only after your order and payment are confirmed.',
    },
    {
      title: 'When to collect',
      text: 'Wait until your order status shows Ready, then bring your queue number to the counter.',
    },
    {
      title: 'Already near the cafeteria?',
      text: 'You can still order here as normal. Being close to the cafeteria does not change your place in the queue.',
    },
    {
      title: 'Collect on time',
      text: 'Orders that are not collected may be recorded as a no-show. See the pickup and no-show policy below.',
    },
  ]
}

export function formatPickupClock(time) {
  if (typeof time !== 'string') return ''

  const [hour, minute] = time.split(':').map(Number)

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return ''

  const suffix = hour >= 12 ? 'PM' : 'AM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12

  return `${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function isPickupTimeAvailable(slots, time) {
  if (!Array.isArray(slots) || !time) return false

  return slots.some((slot) => slot.time === time && slot.full !== true)
}

export function getPickupLabel(pickupType, scheduledAt) {
  if (pickupType !== 'scheduled' || typeof scheduledAt !== 'string') {
    return 'ASAP'
  }

  const time = scheduledAt.slice(11, 16)
  const [hour, minute] = time.split(':').map(Number)

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    return 'Scheduled'
  }

  const suffix = hour >= 12 ? 'PM' : 'AM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12

  return `Today at ${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function getPickupConfirmationLines(queueNumber) {
  let showNumber = 'your queue number'

  if (Number.isInteger(queueNumber) && queueNumber > 0) {
    showNumber = `queue number #${queueNumber}`
  }

  return [
    `Pick up at ${PICKUP_LOCATION}.`,
    `Wait until your order status shows Ready, then show ${showNumber} at the counter.`,
    'Orders that are not collected may be recorded as a no-show.',
  ]
}
