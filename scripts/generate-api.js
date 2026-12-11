/**
 * Generates the appointments CRUD API from input/api.json using KeshavSoft's
 * json-api-builder-create-endpoints (stage 06 of the JSON API Builder pipeline).
 *
 *   input/api.json                -> which resource, which endpoints
 *   input/data/appointments.json  -> seed data file
 *   generated/api/v1/appointments -> Hono routes + one handler file per operation
 *
 * The generator copies the seed data over the target file every time it runs,
 * so we keep any existing appointments and put them back afterwards.
 *
 * Usage:
 *   node scripts/generate-api.js              regenerate (keeps saved data)
 *   node scripts/generate-api.js --if-missing only generate when generated/ is absent
 *   node scripts/generate-api.js --reset-data regenerate and reset data to the seed
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEndpoints } from 'json-api-builder-create-endpoints'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = path.join(root, 'generated')
const dataFile = path.join(outputRoot, 'data', 'appointments.json')
const routesFile = path.join(outputRoot, 'api', 'v1', 'appointments', 'end-points.js')

const args = new Set(process.argv.slice(2))

if (args.has('--if-missing') && fs.existsSync(routesFile)) {
    // Code is already generated (it is committed); just make sure the data file exists
    if (!fs.existsSync(dataFile)) {
        fs.mkdirSync(path.dirname(dataFile), { recursive: true })
        fs.copyFileSync(path.join(root, 'input', 'data', 'appointments.json'), dataFile)
    }
    process.exit(0)
}

const savedData = !args.has('--reset-data') && fs.existsSync(dataFile) ? fs.readFileSync(dataFile, 'utf8') : null

const { generated } = createEndpoints({ clientRoot: root, outputRoot })

if (savedData !== null) fs.writeFileSync(dataFile, savedData)

console.log('KeshavSoft json-api-builder-create-endpoints generated:')
generated.forEach((file) => console.log('  ' + path.relative(root, file)))
console.log(`Data file: ${path.relative(root, dataFile)}${savedData !== null ? ' (existing data kept)' : ''}`)
