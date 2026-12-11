/**
 * Registration / Doctor interface.
 *  - register a patient (name + mobile) -> POST /api/v1/queue/register
 *  - list appointments                  -> GET  /api/v1/appointments      (KeshavSoft generated)
 *  - call / call next                   -> POST /api/v1/queue/:id/call, /call-next
 *  - change status / delete             -> PUT / DELETE /api/v1/appointments/:id (generated)
 */
import { render, el, api, time, statusClass, connectLive } from './shared.js'

const state = { rows: [], filter: 'All', search: '' }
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
                        { tagName: 'td', children: [el('span', '', time(r.registeredAt)), r.calledAt ? el('small', 'muted block', `called ${time(r.calledAt)}`) : el('span', '')] },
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
        state.rows = await api('/api/v1/appointments')
        renderAll()
    } catch (err) {
        render('table', el('p', 'error', `Could not load appointments: ${err.message}`))
    }
}

// ---------- actions (one delegated listener) ----------

function toast(message, tone = 'ok') {
    const host = document.getElementById('toast')
    host.textContent = message
    host.className = `toast show ${tone}`
    clearTimeout(toast.timer)
    toast.timer = setTimeout(() => (host.className = 'toast'), 2600)
}

async function run(action, fn) {
    try {
        await fn()
        await loadRows()
    } catch (err) {
        toast(err.message, 'bad')
        await loadRows()
    }
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]')
    if (!btn || btn.tagName === 'SELECT') return
    const { action, id } = btn.dataset
    const row = state.rows.find((r) => String(r.id) === id)

    if (action === 'filter') {
        state.filter = btn.dataset.filter
        renderAll()
    } else if (action === 'call-next') {
        run(action, async () => toast(`Calling ${(await api('/api/v1/queue/call-next', { method: 'POST' })).appointmentNo}`))
    } else if (action === 'call') {
        run(action, async () => toast(`Calling ${(await api(`/api/v1/queue/${id}/call`, { method: 'POST' })).appointmentNo}`))
    } else if (action === 'complete') {
        run(action, () => api(`/api/v1/appointments/${id}`, { method: 'PUT', body: { status: 'Completed', completedAt: new Date().toISOString() } }))
    } else if (action === 'delete' && row && confirm(`Delete ${row.appointmentNo} (${row.name})?`)) {
        run(action, () => api(`/api/v1/appointments/${id}`, { method: 'DELETE' }))
    }
})

document.addEventListener('change', (e) => {
    const select = e.target.closest('select[data-action=status]')
    if (!select) return
    const id = select.dataset.id
    const status = select.value
    run('status', () =>
        status === 'Called'
            ? api(`/api/v1/queue/${id}/call`, { method: 'POST' })
            : api(`/api/v1/appointments/${id}`, {
                method: 'PUT',
                body: status === 'Completed' ? { status, completedAt: new Date().toISOString() } : { status, completedAt: null },
            })
    )
})

// ---------- start ----------

render('register', formSpec)
document.getElementById('register-form').addEventListener('submit', onRegister)
document.getElementById('search').addEventListener('input', (e) => {
    state.search = e.target.value
    renderTable()
})

connectLive({
    onChange: () => loadRows(),
    onStatus: (ok) => {
        const dot = document.getElementById('live')
        dot.className = `live ${ok ? 'on' : 'off'}`
        dot.textContent = ok ? 'Live' : 'Reconnecting…'
    },
})
loadRows()
