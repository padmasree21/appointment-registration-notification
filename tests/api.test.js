/**
 * End-to-end through the HTTP layer with Hono's in-process app.request():
 * the custom queue routes + the KeshavSoft-generated CRUD routes + the real
 * JSON file. The data file is backed up and restored around the tests.
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const dataFile = new URL('../generated/data/appointments.json', import.meta.url)
const countersFile = new URL('../generated/data/counters.json', import.meta.url)
let backup = null
let countersBackup = null
let app

before(async () => {
    execFileSync(process.execPath, ['scripts/generate-api.js', '--if-missing'])
    backup = fs.existsSync(dataFile) ? fs.readFileSync(dataFile, 'utf8') : null
    countersBackup = fs.existsSync(countersFile) ? fs.readFileSync(countersFile, 'utf8') : null
    fs.writeFileSync(dataFile, '[]\n')
    fs.rmSync(countersFile, { force: true })
    app = (await import('../server/app.js')).createApp()
})
after(() => {
    if (backup !== null) fs.writeFileSync(dataFile, backup)
    if (countersBackup !== null) fs.writeFileSync(countersFile, countersBackup)
    else fs.rmSync(countersFile, { force: true })
})

const req = async (method, path, body) => {
    const res = await app.request(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: res.status, body: await res.json() }
}

test('register creates a Waiting appointment with a number, saved in the JSON file', async () => {
    const { status, body } = await req('POST', '/api/v1/queue/register', { name: 'Diya Rao', mobile: '9876543210' })
    assert.equal(status, 201)
    assert.equal(body.appointmentNo, 'A-001')
    assert.equal(body.status, 'Waiting')
    assert.equal(body.ahead, 0)
    assert.equal(body.estimatedWaitMinutes, 0)
    const onDisk = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
    assert.equal(onDisk.length, 1)
    assert.equal(onDisk[0].name, 'Diya Rao')
})

test('invalid registration is rejected with field errors', async () => {
    const { status, body } = await req('POST', '/api/v1/queue/register', { name: '', mobile: 'abc' })
    assert.equal(status, 422)
    assert.ok(body.fields.name && body.fields.mobile)
})

test('simultaneous registrations get unique numbers', async () => {
    const results = await Promise.all(['Kabir Khan', 'Meera Nair', 'Arjun Das'].map((name, i) =>
        req('POST', '/api/v1/queue/register', { name, mobile: `987654321${i}` })))
    const numbers = results.map((r) => r.body.appointmentNo).sort()
    assert.deepEqual(numbers, ['A-002', 'A-003', 'A-004'])
})

test('calling: only one appointment is Called; the previous one is Completed', async () => {
    const first = await req('POST', '/api/v1/queue/call-next')
    assert.equal(first.body.appointmentNo, 'A-001')
    assert.equal(first.body.status, 'Called')

    const list = (await req('GET', '/api/v1/appointments')).body
    const third = list.find((r) => r.appointmentNo === 'A-003')
    const second = await req('POST', `/api/v1/queue/${third.id}/call`)
    assert.equal(second.body.status, 'Called')

    const after = (await req('GET', '/api/v1/appointments')).body
    assert.equal(after.filter((r) => r.status === 'Called').length, 1)
    assert.equal(after.find((r) => r.appointmentNo === 'A-001').status, 'Completed')

    const display = (await req('GET', '/api/v1/queue/display')).body
    assert.equal(display.current.appointmentNo, 'A-003')
    assert.deepEqual(display.upNext.map((r) => r.appointmentNo), ['A-002', 'A-004'])
    assert.deepEqual(display.upNext.map((r) => r.estimatedWaitMinutes), [display.avgConsultMinutes, 2 * display.avgConsultMinutes])
})

test('status updates go through the generated CRUD route and are validated', async () => {
    const row = (await req('GET', '/api/v1/appointments')).body.find((r) => r.appointmentNo === 'A-002')
    assert.equal((await req('PUT', `/api/v1/appointments/${row.id}`, { status: 'Lost' })).status, 422)
    assert.equal((await req('PUT', `/api/v1/appointments/${row.id}`, { status: 'Called' })).status, 422, 'calling must use the queue route')
    const done = await req('PUT', `/api/v1/appointments/${row.id}`, { status: 'Completed' })
    assert.equal(done.status, 200)
    assert.equal(done.body.status, 'Completed')
})

test('delete works and unknown ids give 404', async () => {
    const row = (await req('GET', '/api/v1/appointments')).body.find((r) => r.appointmentNo === 'A-004')
    assert.equal((await req('DELETE', `/api/v1/appointments/${row.id}`)).status, 200)
    assert.equal((await req('GET', `/api/v1/appointments/${row.id}`)).status, 404)
    assert.equal((await req('POST', '/api/v1/queue/nope/call')).status, 404)
})

test('a deleted number is not reused', async () => {
    const { body } = await req('POST', '/api/v1/queue/register', { name: 'Sana Iyer', mobile: '9000000001' })
    assert.equal(body.appointmentNo, 'A-005')
})
