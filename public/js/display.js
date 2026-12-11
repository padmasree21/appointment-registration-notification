/**
 * Display interface (waiting-room screen).
 *  - shows the currently called appointment, up next and recently completed
 *  - updates instantly through Server-Sent Events
 *  - plays a chime and announces the number when a NEW appointment is called
 *  - after a browser refresh it reloads the current state from the server
 *  - any number of display screens can be open at once
 */
import { render, el, api, time, statusClass, connectLive, bindFromJson, waitText } from './shared.js'

let lastCallKey = null // id + calledAt of the call we last announced
let soundOn = false
let firstLoad = true

// ---------- sound ----------

let audioCtx = null
function chime() {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)()
    const t = audioCtx.currentTime
    // Two-tone "ding-dong"
    ;[[880, 0], [660, 0.32]].forEach(([freq, start]) => {
        const osc = audioCtx.createOscillator()
        const gain = audioCtx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.0001, t + start)
        gain.gain.exponentialRampToValueAtTime(0.35, t + start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + start + 0.9)
        osc.connect(gain).connect(audioCtx.destination)
        osc.start(t + start)
        osc.stop(t + start + 1)
    })
}

function announce(appt) {
    if (!('speechSynthesis' in window)) return
    // "A-007" -> "A, 7" reads naturally
    const spoken = appt.appointmentNo.replace(/^([A-Z])-0*(\d+)$/, '$1, $2')
    const u = new SpeechSynthesisUtterance(`Appointment number ${spoken}. ${appt.name}, please proceed to the doctor.`)
    u.rate = 0.9
    speechSynthesis.cancel()
    setTimeout(() => speechSynthesis.speak(u), 1100) // after the chime
}

function notify(appt) {
    if (!soundOn) return
    try {
        chime()
        announce(appt)
    } catch (err) {
        console.warn('Sound failed', err)
    }
}

// ---------- rendering ----------

function listCard(title, rows, emptyText, withStatus) {
    return {
        tagName: 'section', classList: 'd-card', children: [
            el('h2', 'd-card-title', title),
            rows.length
                ? {
                    tagName: 'ul', classList: 'd-list', children: rows.map((r) => ({
                        tagName: 'li', children: [
                            el('strong', 'd-list-no', r.appointmentNo),
                            el('span', 'd-list-name', r.name),
                            withStatus ? el('span', statusClass(r.status), r.status) : el('span', 'd-wait', waitText(r.estimatedWaitMinutes)),
                        ],
                    })),
                }
                : el('p', 'muted', emptyText),
        ],
    }
}

function renderState(s) {
    const c = s.current
    render('current', c
        ? {
            tagName: 'div', classList: 'd-current', attributes: { 'data-key': `${c.id}|${c.calledAt}` }, children: [
                el('span', 'd-eyebrow', 'Now calling'),
                el('div', 'd-number', c.appointmentNo),
                el('div', 'd-name', c.name),
                {
                    tagName: 'div', classList: 'd-meta', children: [
                        el('span', statusClass(c.status), c.status),
                        el('span', '', `Called at ${time(c.calledAt)}`),
                        c.callCount > 1 ? el('span', 'recall', `Call #${c.callCount}`) : el('span', ''),
                    ],
                },
                el('p', 'd-hint', 'Please proceed to the doctor’s room'),
            ],
        }
        : {
            tagName: 'div', classList: 'd-current idle', children: [
                el('span', 'd-eyebrow', 'Now calling'),
                el('div', 'd-number', '—'),
                el('div', 'd-name', 'Please wait for your number'),
            ],
        })

    render('side', {
        tagName: 'div', classList: 'd-side', children: [
            listCard('Up next', s.upNext, 'No one waiting', false),
            el('p', 'd-footnote', `Waiting times are estimates based on today’s typical consultation (${s.avgConsultMinutes} min).`),
            listCard('Recently completed', s.recent, 'Nothing yet', true),
        ],
    })

    render('counts', {
        tagName: 'div', classList: 'd-counts', children: Object.entries(s.counts).map(([k, v]) =>
            ({ tagName: 'span', children: [el('strong', '', v), el('span', '', ` ${k}`)] })),
    })

    // Flash + sound only when a different call appears (not on first load / refresh)
    const key = c ? `${c.id}|${c.calledAt}` : null
    if (key && key !== lastCallKey && !firstLoad) {
        const box = document.querySelector('.d-current')
        box?.classList.add('flash')
        notify(c)
    }
    lastCallKey = key
    firstLoad = false
}

async function refresh() {
    try {
        renderState(await api('/api/v1/queue/display'))
    } catch (err) {
        render('current', el('div', 'd-current idle', `Cannot reach server: ${err.message}`))
    }
}

// ---------- controls ----------

const soundBtn = document.getElementById('sound')

// Browsers only allow audio after a user gesture, so sound is opt-in per screen.
// Wired through display.bindings.json (KeshavSoft dom-primitive-bindings).
function toggleSound() {
    soundOn = !soundOn
    if (soundOn) {
        chime()
        try { localStorage.setItem('display-sound', 'on') } catch { /* ignore */ }
    } else {
        try { localStorage.removeItem('display-sound') } catch { /* ignore */ }
    }
    soundBtn.textContent = soundOn ? '🔔 Sound on' : '🔕 Enable sound'
    soundBtn.classList.toggle('on', soundOn)
    soundBtn.classList.remove('pulse')
}
await bindFromJson('app', '/js/display.bindings.json', { toggleSound })
// Remind the operator to re-enable sound after a refresh
try {
    if (localStorage.getItem('display-sound') === 'on') soundBtn.classList.add('pulse')
} catch { /* ignore */ }

function tick() {
    document.getElementById('clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
tick()
setInterval(tick, 10000)

connectLive({
    onChange: refresh,
    onStatus: (ok) => {
        const dot = document.getElementById('live')
        dot.className = `live ${ok ? 'on' : 'off'}`
        dot.textContent = ok ? 'Live' : 'Reconnecting…'
    },
})
refresh()
