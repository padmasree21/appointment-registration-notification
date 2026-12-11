/**
 * Registration / Doctor interface.
 *  - register a patient (name + mobile) -> POST /api/v1/queue/register
 *  - list appointments                  -> GET  /api/v1/appointments      (KeshavSoft generated)
 *  - call / call next                   -> POST /api/v1/queue/:id/call, /call-next
 *  - change status / delete             -> PUT / DELETE /api/v1/appointments/:id (generated)
 */
import { render, el, api, time, statusClass, connectLive, bindFromJson, waitText } from './shared.js'

const state = { rows: [], estimates: {}, avgConsultMinutes: null, filter: 'All', search: '' }
const FILTERS = ['All', 'Waiting', 'Called', 'Completed']

// ---------- registration form (rendered from a JSON spec) ----------

const formSpec = {
    tagName: 'form',
    classList: 'stack',
    attributes: { id: 'register-form', novalidate: true, autocomplete: 'off' },
    children: [
        {
            tagName: 'label', classList: 'field', children: [
                el('span', 'field-label', 'Patient name'),
                { tagName: 'input', attributes: { name: 'name', required: true, minlength: '2', maxlength: '60', placeholder: 'e.g. Diya Rao' } },
                el('small', 'field-error', '', { attributes: { 'data-error-for': 'name' } }),
            ],
        },
        {
            tagName: 'label', classList: 'field', children: [
                el('span', 'field-label', 'Mobile number'),
                { tagName: 'input', attributes: { name: 'mobile', required: true, inputmode: 'tel', maxlength: '16', placeholder: '10-digit mobile' } },
                el('small', 'field-error', '', { attributes: { 'data-error-for': 'mobile' } }),
            ],
        },
        el('button', 'btn btn-primary', 'Register & generate number', { attributes: { type: 'submit' } }),
        el('div', 'notice', '', { attributes: { id: 'register-result', role: 'status', 'aria-live': 'polite' } }),
    ],
}

function setFieldErrors(form, fields = {}) {
    form.querySelectorAll('[data-error-for]').forEach((small) => {
        const msg = fields[small.dataset.errorFor] || ''
        small.textContent = msg
        form.elements[small.dataset.errorFor].classList.toggle('invalid', !!msg)
    })
}

async function onRegister(e) {
    e.preventDefault()
    const form = e.target
    const button = form.querySelector('button[type=submit]')
    const result = document.getElementById('register-result')
    setFieldErrors(form)
    button.disabled = true
    try {
        const created = await api('/api/v1/queue/register', {
            method: 'POST',
            body: { name: form.elements.name.value, mobile: form.elements.mobile.value },
        })
        render('register-result', {
            tagName: 'div', classList: 'ticket', children: [
                el('span', 'ticket-label', 'Appointment number'),
                el('strong', 'ticket-no', created.appointmentNo),
                el('span', 'ticket-name', `${created.name} · ${created.mobile}`),
                el('span', 'ticket-wait', created.ahead === 0
                    ? 'Next in line'
                    : `${created.ahead} ahead · estimated wait ${waitText(created.estimatedWaitMinutes)}`),
            ],
        })
        form.reset()
        form.elements.name.focus()
        await loadRows()
    } catch (err) {
        setFieldErrors(form, err.fields)
        result.textContent = err.message
    } finally {
        button.disabled = false
    }
}

// ---------- current + stats ----------

function renderNowServing() {
    const current = state.rows
        .filter((r) => r.status === 'Called')
        .sort((a, b) => String(b.calledAt).localeCompare(String(a.calledAt)))[0]
    const waiting = state.rows.filter((r) => r.status === 'Waiting').length

    render('now-serving', {
        tagName: 'div', classList: 'now', children: [
            {
                tagName: 'div', children: [
                    el('span', 'eyebrow', 'Now serving'),
                    current
                        ? { tagName: 'div', classList: 'now-main', children: [el('strong', 'now-no', current.appointmentNo), el('span', 'now-name', current.name)] }
                        : el('p', 'muted', 'No one has been called yet'),
                    state.avgConsultMinutes
                        ? el('small', 'muted', `Typical consultation today: ${state.avgConsultMinutes} min`)
                        : el('span', ''),
                ],
            },
            el('button', 'btn btn-call', waiting ? `Call next (${waiting} waiting)` : 'No one waiting', {
                attributes: { type: 'button', 'data-action': 'call-next', disabled: !waiting },
            }),
        ],
    })

    render('stats', {
        tagName: 'div', classList: 'chips', children: FILTERS.map((f) => {
            const count = f === 'All' ? state.rows.length : state.rows.filter((r) => r.status === f).length
            return {
                tagName: 'button',
                classList: `chip ${state.filter === f ? 'active' : ''}`,
                attributes: { type: 'button', 'data-action': 'filter', 'data-filter': f, 'aria-pressed': String(state.filter === f) },
                children: [el('span', '', f), el('span', 'chip-count', count)],
            }
        }),
    })
}

// ---------- appointments table ----------

function statusSelect(row) {
    return {
        tagName: 'select',
        classList: statusClass(row.status),
        attributes: { 'data-action': 'status', 'data-id': row.id, 'aria-label': `Status of ${row.appointmentNo}` },
        children: ['Waiting', 'Called', 'Completed'].map((s) => ({
            tagName: 'option', textContent: s, attributes: { value: s, selected: s === row.status },
        })),
    }
}

function renderTable() {
    const q = state.search.trim().toLowerCase()
    const rows = state.rows
        .filter((r) => state.filter === 'All' || r.status === state.filter)
        .filter((r) => !q || `${r.appointmentNo} ${r.name} ${r.mobile}`.toLowerCase().includes(q))
        .sort((a, b) => String(a.registeredAt).localeCompare(String(b.registeredAt)))

    if (!rows.length) {
        render('table', el('p', 'empty', state.rows.length ? 'No appointments match this filter.' : 'No appointments yet. Register the first patient on the left.'))
        return
    }

    render('table', {
        tagName: 'table', classList: 'table', children: [
            {
                tagName: 'thead', children: [{
                    tagName: 'tr', children: ['No.', 'Patient', 'Registered', 'Status', ''].map((h) => el('th', '', h)),
                }],
            },
            {
                tagName: 'tbody', children: rows.map((r) => ({
                    tagName: 'tr', classList: r.status === 'Called' ? 'row-called' : '', children: [
                        { tagName: 'td', children: [el('strong', 'no', r.appointmentNo)] },
                        { tagName: 'td', children: [el('div', 'name', r.name), el('small', 'muted', r.mobile)] },
                        { tagName: 'td', children: [
                            el('span', '', time(r.registeredAt)),
                            r.calledAt
                                ? el('small', 'muted block', `called ${time(r.calledAt)}`)
                                : state.estimates[r.id]
                                    ? el('small', 'wait block', `wait ${waitText(state.estimates[r.id].minutes)}`)
                                    : el('span', ''),
                        ] },
                        { tagName: 'td', children: [statusSelect(r)] },
                        {
                            tagName: 'td', children: [{ tagName: 'div', classList: 'actions', children: [
                                el('button', 'btn btn-sm btn-call', r.status === 'Waiting' ? 'Call' : 'Recall', {
                                    attributes: { type: 'button', 'data-action': 'call', 'data-id': r.id },
                                }),
                                el('button', 'btn btn-sm btn-ghost', 'Done', {
                                    attributes: { type: 'button', 'data-action': 'complete', 'data-id': r.id, disabled: r.status === 'Completed' },
                                }),
                                el('button', 'btn btn-sm btn-danger', 'Delete', {
                                    attributes: { type: 'button', 'data-action': 'delete', 'data-id': r.id, 'aria-label': `Delete ${r.appointmentNo}` },
                                }),
                            ] }],
                        },
                    ],
                })),
            },
        ],
    })
}

function renderAll() {
    renderNowServing()
    renderTable()
}

async function loadRows() {
    try {
        // List comes from the generated CRUD route; estimates from the queue route
        const [rows, queue] = await Promise.all([api('/api/v1/appointments'), api('/api/v1/queue/display')])
        state.rows = rows
        state.estimates = queue.estimates
        state.avgConsultMinutes = queue.avgConsultMinutes
        renderAll()
    } catch (err) {
        render('table', el('p', 'error', `Could not load appointments: ${err.message}`))
    }
}

// ---------- actions ----------
// Which DOM event runs which action is declared in desk.bindings.json and
// wired by KeshavSoft dom-primitive-bindings. Each action gets (event, element).

function toast(message, tone = 'ok') {
    const host = document.getElementById('toast')
    host.textContent = message
    host.className = `toast show ${tone}`
    clearTimeout(toast.timer)
    toast.timer = setTimeout(() => (host.className = 'toast'), 2600)
}

/** Run a server call, show any error, then reload the list. */
async function run(fn) {
    try {
        await fn()
    } catch (err) {
        toast(err.message, 'bad')
    }
    await loadRows()
}

const rowFor = (element) => state.rows.find((r) => String(r.id) === element.dataset.id)

const actions = {
    register: (event) => onRegister(event),

    filter: (event, button) => {
        state.filter = button.dataset.filter
        renderAll()
    },

    search: (event, input) => {
        state.search = input.value
        renderTable()
    },

    callNext: () => run(async () => {
        const called = await api('/api/v1/queue/call-next', { method: 'POST' })
        toast(`Calling ${called.appointmentNo}`)
    }),

    call: (event, button) => run(async () => {
        const called = await api(`/api/v1/queue/${button.dataset.id}/call`, { method: 'POST' })
        toast(`Calling ${called.appointmentNo}`)
    }),

    complete: (event, button) => run(() => api(`/api/v1/appointments/${button.dataset.id}`, {
        method: 'PUT',
        body: { status: 'Completed', completedAt: new Date().toISOString() },
    })),

    remove: (event, button) => {
        const row = rowFor(button)
        if (row && confirm(`Delete ${row.appointmentNo} (${row.name})?`)) {
            run(() => api(`/api/v1/appointments/${row.id}`, { method: 'DELETE' }))
        }
    },

    changeStatus: (event, select) => {
        const { id } = select.dataset
        const status = select.value
        run(() => status === 'Called'
            ? api(`/api/v1/queue/${id}/call`, { method: 'POST' }) // calling has its own rules
            : api(`/api/v1/appointments/${id}`, {
                method: 'PUT',
                body: status === 'Completed' ? { status, completedAt: new Date().toISOString() } : { status, completedAt: null },
            }))
    },
}

// ---------- start ----------

render('register', formSpec)
await bindFromJson('app', '/js/desk.bindings.json', actions)

connectLive({
    onChange: () => loadRows(),
    onStatus: (ok) => {
        const dot = document.getElementById('live')
        dot.className = `live ${ok ? 'on' : 'off'}`
        dot.textContent = ok ? 'Live' : 'Reconnecting…'
    },
})
loadRows()
