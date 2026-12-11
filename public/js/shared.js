/**
 * Shared browser helpers for both interfaces.
 *
 * Events are wired declaratively with KeshavSoft's dom-primitive-bindings
 * (see desk.bindings.json / display.bindings.json).
 *
 * All dynamic UI is described as JSON specs and turned into DOM by
 * KeshavSoft's @keshavsoft/json-to-dom (which uses @keshavsoft/json-to-tag to
 * build elements and spec-to-dom to mount them). Values go in as textContent /
 * attributes, never as HTML strings.
 */
import jsonToDom from '@keshavsoft/json-to-dom'
import { bindEvents } from 'dom-primitive-bindings'

/** Replace the contents of #targetId with the element described by `spec`. */
export function render(targetId, spec) {
    return jsonToDom({ jsonSpec: spec, targetHtmlId: targetId })
}

/** Small spec helper: el('span', 'badge', 'Waiting') */
export function el(tagName, classList, textContent, extra = {}) {
    const spec = { tagName, ...extra }
    if (classList) spec.classList = classList
    if (textContent !== undefined && textContent !== null) spec.textContent = String(textContent)
    return spec
}

/**
 * Wire user events from a bindings JSON file with KeshavSoft's
 * dom-primitive-bindings: one listener per event type on the container,
 * matched by CSS selector, dispatched to a named action(event, element).
 * The pages re-render often, so delegation means nothing needs re-binding.
 */
export async function bindFromJson(containerId, bindingsUrl, actions) {
    const bindings = await (await fetch(bindingsUrl)).json()
    return bindEvents(containerId, bindings, actions)
}

export async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { fields: data.fields })
    return data
}

export const time = (iso) =>
    iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'

/** 0 -> "Next", 16 -> "~16 min", 75 -> "~1 h 15 min" */
export function waitText(minutes) {
    if (minutes == null) return ''
    if (minutes <= 0) return 'Next'
    if (minutes < 60) return `~${minutes} min`
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m ? `~${h} h ${m} min` : `~${h} h`
}

export const statusClass = (status) => `status status-${String(status).toLowerCase()}`

/**
 * Live updates over a WebSocket (ws://<host>/ws).
 * Reconnects automatically with back-off after a server restart or network
 * drop; `onStatus` lets the page show a Live / Reconnecting indicator.
 * On every (re)connect the page reloads its state, so nothing is missed.
 */
export function connectLive({ onChange, onStatus }) {
    let delay = 500
    function open() {
        const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
        socket.addEventListener('message', (e) => {
            let msg
            try { msg = JSON.parse(e.data) } catch { return }
            if (msg.type === 'hello') {
                delay = 500
                onStatus?.(true)
            }
            onChange?.(msg)
        })
        socket.addEventListener('close', () => {
            onStatus?.(false)
            setTimeout(open, delay)
            delay = Math.min(delay * 2, 8000)
        })
    }
    open()
}
