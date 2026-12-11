/**
 * Appointment queue rules. Plain functions with no I/O so they are easy to
 * test and to explain: the server reads/writes the JSON file through the
 * KeshavSoft-generated CRUD endpoints and uses these to decide what to write.
 */

export const STATUSES = ['Waiting', 'Called', 'Completed']

/** Local calendar date as YYYY-MM-DD (appointment numbers restart every day). */
export function dayKey(date = new Date()) {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

/**
 * Next appointment number for the given day: A-001, A-002, ...
 * `lastIssued` is the last number handed out today (kept in counters.json),
 * so deleting an appointment - even the newest one - never lets its number be
 * issued again. The highest number still in the file is a safety net in case
 * the counter file is missing.
 */
export function nextAppointmentNo(rows, date = new Date(), lastIssued = 0) {
    const today = dayKey(date)
    const highestInFile = rows
        .filter((r) => r.day === today)
        .map((r) => Number(String(r.appointmentNo).replace(/\D/g, '')) || 0)
        .reduce((a, b) => Math.max(a, b), 0)
    const next = Math.max(highestInFile, Number(lastIssued) || 0) + 1
    return { appointmentNo: `A-${String(next).padStart(3, '0')}`, sequence: next }
}

/** Validate and clean registration input. Returns { value } or { errors }. */
export function validateRegistration(body = {}) {
    const errors = {}
    const name = String(body.name ?? '').trim().replace(/\s+/g, ' ')
    // Accept "98765 43210", "+91 9876543210", "09876543210" -> keep the last 10 digits
    const digits = String(body.mobile ?? '').replace(/\D/g, '')
    const mobile = digits.length > 10 && /^(91|0)/.test(digits) ? digits.slice(-10) : digits

    if (name.length < 2) errors.name = 'Name must have at least 2 characters'
    else if (name.length > 60) errors.name = 'Name must be 60 characters or fewer'
    else if (!/^[\p{L} .'-]+$/u.test(name)) errors.name = 'Name can only contain letters, spaces, . \' and -'

    if (!/^[6-9]\d{9}$/.test(mobile)) errors.mobile = 'Enter a valid 10-digit mobile number'

    return Object.keys(errors).length ? { errors } : { value: { name, mobile } }
}

/** The appointment on screen: the most recently called one that is still "Called". */
export function currentAppointment(rows) {
    return rows
        .filter((r) => r.status === 'Called' && r.calledAt)
        .sort((a, b) => String(b.calledAt).localeCompare(String(a.calledAt)))[0] ?? null
}

/** First waiting appointment in registration order. */
export function nextWaiting(rows) {
    return rows
        .filter((r) => r.status === 'Waiting')
        .sort((a, b) => String(a.registeredAt).localeCompare(String(b.registeredAt)))[0] ?? null
}

/** Everything the display screen needs in one object. */
export function displayState(rows) {
    const byRegistration = [...rows].sort((a, b) => String(a.registeredAt).localeCompare(String(b.registeredAt)))
    return {
        current: currentAppointment(rows),
        upNext: byRegistration.filter((r) => r.status === 'Waiting').slice(0, 4),
        recent: rows
            .filter((r) => r.status === 'Completed' && r.calledAt)
            .sort((a, b) => String(b.calledAt).localeCompare(String(a.calledAt)))
            .slice(0, 4),
        counts: Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])),
    }
}
