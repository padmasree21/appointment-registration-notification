/**
 * Real-time updates over WebSockets (the `ws` package, attached to the same
 * HTTP server as the API, path /ws).
 *
 * Every open display / doctor page keeps one socket. When the queue changes
 * the server pushes { type, data } to every socket and each page refreshes
 * its view. Messages only say THAT something changed; pages then re-read the
 * state over REST, so a missed message can never leave a screen wrong.
 */
import { WebSocketServer } from 'ws'

let wss = null

export function attachWebSocket(server) {
    wss = new WebSocketServer({ server, path: '/ws' })

    wss.on('connection', (socket) => {
        socket.isAlive = true
        socket.on('pong', () => { socket.isAlive = true })
        socket.send(JSON.stringify({ type: 'hello', data: { screens: wss.clients.size } }))
    })

    // Heartbeat: drop sockets whose browser went away without closing
    const timer = setInterval(() => {
        for (const socket of wss.clients) {
            if (!socket.isAlive) socket.terminate()
            else {
                socket.isAlive = false
                socket.ping()
            }
        }
    }, 30000)
    wss.on('close', () => clearInterval(timer))
    return wss
}

export function broadcast(type, data) {
    if (!wss) return
    const message = JSON.stringify({ type, data })
    for (const socket of wss.clients) {
        if (socket.readyState === socket.OPEN) socket.send(message)
    }
}

export const clientCount = () => (wss ? wss.clients.size : 0)
