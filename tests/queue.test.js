import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextAppointmentNo, validateRegistration, currentAppointment, nextWaiting, displayState, dayKey, averageConsultMinutes, waitEstimates, DEFAULT_CONSULT_MINUTES } from '../server/queue.js'

const day = new Date(2026, 11, 12, 10, 0)

test('appointment numbers start at A-001 and count up per day', () => {
    assert.equal(nextAppointmentNo([], day).appointmentNo, 'A-001')
    const rows = [{ day: dayKey(day), appointmentNo: 'A-001' }, { day: dayKey(day), appointmentNo: 'A-002' }]
    assert.deepEqual(nextAppointmentNo(rows, day), { appointmentNo: 'A-003', sequence: 3 })
})

test('numbers never repeat after a delete', () => {
    const rows = [{ day: dayKey(day), appointmentNo: 'A-001' }, { day: dayKey(day), appointmentNo: 'A-005' }]
    assert.equal(nextAppointmentNo(rows, day).appointmentNo, 'A-006', 'gap in the middle')
    assert.equal(nextAppointmentNo(rows, day, 9).appointmentNo, 'A-010', 'newest was deleted: counter wins')
})

test('numbering restarts on a new day', () => {
    const rows = [{ day: '2026-12-11', appointmentNo: 'A-040' }]
    assert.equal(nextAppointmentNo(rows, day).appointmentNo, 'A-001')
})

test('registration validation cleans name and mobile', () => {
    assert.deepEqual(validateRegistration({ name: '  Diya   Rao ', mobile: '98765 43210' }).value, { name: 'Diya Rao', mobile: '9876543210' })
    assert.equal(validateRegistration({ name: 'Kabir', mobile: '+91 91234 56789' }).value.mobile, '9123456789')
    assert.equal(validateRegistration({ name: 'Meera', mobile: '08123456789' }).value.mobile, '8123456789')
})

test('registration validation rejects bad input', () => {
    const { errors } = validateRegistration({ name: 'D', mobile: '12345' })
    assert.ok(errors.name)
    assert.ok(errors.mobile)
    assert.ok(validateRegistration({ name: 'Diya', mobile: '5876543210' }).errors.mobile, 'Indian mobiles start with 6-9')
    assert.ok(validateRegistration({ name: '<script>', mobile: '9876543210' }).errors.name)
    assert.ok(validateRegistration({}).errors)
})

test('current = most recently called; next = earliest waiting', () => {
    const rows = [
        { id: 1, status: 'Called', calledAt: '2026-12-12T10:00:00Z', registeredAt: '2026-12-12T09:00:00Z' },
        { id: 2, status: 'Called', calledAt: '2026-12-12T10:05:00Z', registeredAt: '2026-12-12T09:01:00Z' },
        { id: 3, status: 'Waiting', registeredAt: '2026-12-12T09:03:00Z' },
        { id: 4, status: 'Waiting', registeredAt: '2026-12-12T09:02:00Z' },
    ]
    assert.equal(currentAppointment(rows).id, 2)
    assert.equal(nextWaiting(rows).id, 4)
    assert.equal(currentAppointment([]), null)
    const s = displayState(rows)
    assert.deepEqual(s.upNext.map((r) => r.id), [4, 3])
    assert.deepEqual(s.counts, { Waiting: 2, Called: 2, Completed: 0 })
})

test('typical consultation = median of recent visits, default before any data', () => {
    assert.equal(averageConsultMinutes([]), DEFAULT_CONSULT_MINUTES)
    const visit = (id, startMin, lengthMin) => ({
        id, status: 'Completed',
        calledAt: new Date(Date.UTC(2026, 11, 12, 10, startMin)).toISOString(),
        completedAt: new Date(Date.UTC(2026, 11, 12, 10, startMin + lengthMin)).toISOString(),
    })
    // 6, 10, 12 -> median 10; the 90-minute visit is an outlier but still counts (<= 2h)
    assert.equal(averageConsultMinutes([visit(1, 0, 6), visit(2, 10, 10), visit(3, 25, 12)]), 10)
    assert.equal(averageConsultMinutes([visit(1, 0, 6), visit(2, 10, 10), visit(3, 25, 90)]), 10, 'median ignores one long visit')
    assert.equal(averageConsultMinutes([visit(1, 0, 0)]), DEFAULT_CONSULT_MINUTES, 'a 0-minute visit is ignored')
})

test('wait estimates count the patient with the doctor and everyone ahead', () => {
    const rows = [
        { id: 'c', status: 'Called', calledAt: '2026-12-12T10:00:00Z', registeredAt: '2026-12-12T09:00:00Z' },
        { id: 'w2', status: 'Waiting', registeredAt: '2026-12-12T09:05:00Z' },
        { id: 'w1', status: 'Waiting', registeredAt: '2026-12-12T09:02:00Z' },
    ]
    const est = waitEstimates(rows)
    assert.deepEqual(est.w1, { ahead: 1, minutes: DEFAULT_CONSULT_MINUTES })
    assert.deepEqual(est.w2, { ahead: 2, minutes: 2 * DEFAULT_CONSULT_MINUTES })
    assert.deepEqual(waitEstimates([{ id: 'x', status: 'Waiting', registeredAt: '2026-12-12T09:00:00Z' }]).x, { ahead: 0, minutes: 0 })
})
