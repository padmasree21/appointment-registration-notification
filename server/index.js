import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { attachWebSocket } from './events.js'

const port = Number(process.env.PORT) || 3000

const server = serve({ fetch: createApp().fetch, port }, () => {
    console.log(`Registration / doctor desk -> http://localhost:${port}/`)
    console.log(`Display screen             -> http://localhost:${port}/display`)
})

// Live updates share the same port: ws://localhost:<port>/ws
attachWebSocket(server)
