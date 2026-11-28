import { spawn } from 'node:child_process'

const commands = [
  [
    '--env-file-if-exists=.env.local',
    '--env-file-if-exists=.env.server.local',
    'server/ai/start.ts',
  ],
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort'],
]

const processes = commands.map((args) =>
  spawn(process.execPath, args, { stdio: 'inherit' }),
)
let stopping = false

function stop(code: number) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of processes) child.kill()
}

for (const child of processes) {
  child.once('error', () => stop(1))
  child.once('exit', (code) => stop(code ?? 1))
}
process.once('SIGINT', () => stop(130))
process.once('SIGTERM', () => stop(143))
