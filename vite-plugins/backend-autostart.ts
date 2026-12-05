import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'

const LOG_PREFIX = '[backend]'
const START_TIMEOUT_ENV = 'CF_TRACKER_BACKEND_START_TIMEOUT'
const DEFAULT_START_TIMEOUT_SECONDS = 60
const MANAGER_FILE = 'backend_manager.py'
const VENV_PYTHON_RELATIVE = join('venv', 'Scripts', 'python.exe')
const PID_FILE = 'backend.pid'
const STOP_TIMEOUT_MS = 5_000
const START_TIMEOUT_GRACE_MS = 10_000

type ManagerResult = {
  readonly running: boolean | undefined
  readonly healthy: boolean | undefined
  readonly pid: number | null
  readonly started: boolean | undefined
  readonly stopped: boolean | undefined
}

function log(message: string): void {
  console.log(`${LOG_PREFIX} ${message}`)
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key]
  return typeof value === 'boolean' ? value : undefined
}

function readPid(record: Record<string, unknown>): number | null {
  const value = record['pid']
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

function parseManagerResult(output: string): ManagerResult | null {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    if (line === undefined || !line.startsWith('{') || !line.endsWith('}')) {
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch (error) {
      log(`ignoring non-JSON output (${describeError(error)})`)
      continue
    }
    if (!isRecord(parsed)) {
      continue
    }
    return {
      running: readBoolean(parsed, 'running'),
      healthy: readBoolean(parsed, 'healthy'),
      pid: readPid(parsed),
      started: readBoolean(parsed, 'started'),
      stopped: readBoolean(parsed, 'stopped'),
    }
  }
  return null
}

function summarizeOutput(output: string): string {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0)
  const text = lines.slice(-3).join(' | ')
  return text.length > 400 ? `${text.slice(0, 397)}...` : text
}

function resolveStartTimeoutSeconds(): number {
  const raw = process.env[START_TIMEOUT_ENV]
  if (raw === undefined) {
    return DEFAULT_START_TIMEOUT_SECONDS
  }
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    log(`ignoring invalid ${START_TIMEOUT_ENV}=${raw}; using ${DEFAULT_START_TIMEOUT_SECONDS}s`)
    return DEFAULT_START_TIMEOUT_SECONDS
  }
  return parsed
}

export function backendAutostart(): Plugin {
  let root = ''
  let exitHandlerRegistered = false
  let signalHandlersRegistered = false

  const runManager = (args: readonly string[], timeoutMs: number): SpawnSyncReturns<string> => {
    const venvPython = join(root, VENV_PYTHON_RELATIVE)
    const interpreter = existsSync(venvPython) ? venvPython : 'python'
    return spawnSync(interpreter, [join(root, MANAGER_FILE), ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
    })
  }

  const startBackend = (): void => {
    if (root === '') {
      log('project root is unknown - skipping backend autostart')
      return
    }
    const timeoutSeconds = resolveStartTimeoutSeconds()
    log('starting FastAPI backend...')
    try {
      const outcome = runManager(
        ['start', '--json', '--timeout', String(timeoutSeconds)],
        timeoutSeconds * 1000 + START_TIMEOUT_GRACE_MS,
      )
      if (outcome.error) {
        log(`could not run backend_manager.py start (${describeError(outcome.error)})`)
        log('backend did not become healthy - the UI will show a retrying state')
        process.exitCode = 1
        return
      }
      const output = `${outcome.stdout}\n${outcome.stderr}`
      const result = parseManagerResult(output)
      if (result === null) {
        log('unknown result from backend_manager.py - continuing without it')
        log(summarizeOutput(output))
        process.exitCode = 1
        return
      }
      if (outcome.status !== 0 && result.healthy !== true) {
        log(`backend_manager.py start exited with code ${outcome.status ?? 'unknown'}`)
      }
      if (result.healthy === true) {
        if (result.started === true) {
          log(`backend ready (pid ${result.pid ?? 'unknown'})`)
        } else {
          log(`backend already running (pid ${result.pid ?? 'unknown'})`)
        }
        return
      }
      log('backend did not become healthy - the UI will show a retrying state')
      log(summarizeOutput(output))
      process.exitCode = 1
    } catch (error) {
      log(`failed to start the backend (${describeError(error)})`)
      log('backend did not become healthy - the UI will show a retrying state')
      process.exitCode = 1
    }
  }

  const stopBackend = (): void => {
    if (root === '') {
      log('project root is unknown - skipping backend stop')
      return
    }
    try {
      const outcome = runManager(['stop', '--json'], STOP_TIMEOUT_MS)
      if (outcome.error) {
        log(`could not run backend_manager.py stop (${describeError(outcome.error)})`)
        return
      }
      const output = `${outcome.stdout}\n${outcome.stderr}`
      const result = parseManagerResult(output)
      if (result === null) {
        log('unknown result while stopping the backend')
        log(summarizeOutput(output))
        return
      }
      if (result.stopped === true) {
        log(result.pid === null ? 'backend stopped' : `backend stopped (pid ${result.pid})`)
      } else if (result.running === false) {
        log('backend was not running')
      } else {
        log('backend stop requested')
      }
    } catch (error) {
      log(`failed to stop the backend (${describeError(error)})`)
    }
  }

  const registerExitHandler = (): void => {
    if (exitHandlerRegistered) {
      return
    }
    exitHandlerRegistered = true
    process.on('exit', () => {
      try {
        if (root === '' || !existsSync(join(root, PID_FILE))) {
          return
        }
        const outcome = runManager(['stop', '--json'], STOP_TIMEOUT_MS)
        if (outcome.error) {
          log(`exit cleanup could not stop the backend (${describeError(outcome.error)})`)
          return
        }
        const result = parseManagerResult(`${outcome.stdout}\n${outcome.stderr}`)
        if (result?.stopped === true) {
          log('backend stopped on exit')
        } else {
          log('backend was not stopped on exit (it may have refused to kill the recorded PID)')
        }
      } catch (error) {
        log(`exit cleanup failed (${describeError(error)})`)
      }
    })
  }

  const registerSignalHandlers = (): void => {
    if (signalHandlersRegistered) {
      return
    }
    signalHandlersRegistered = true
    // Node only runs the "exit" event for a handled signal; a bare Ctrl+C kills the
    // process without it, so the backend is stopped here before the process dies.
    process.once('SIGINT', () => {
      stopBackend()
      process.exit(130)
    })
    process.once('SIGBREAK', () => {
      stopBackend()
      process.exit(149)
    })
  }

  return {
    name: 'cf-tracker-backend-autostart',
    apply: 'serve',
    configResolved(config: ResolvedConfig): void {
      try {
        root = resolve(config.root)
      } catch (error) {
        log(`could not resolve the project root (${describeError(error)})`)
      }
    },
    configureServer(): void {
      registerExitHandler()
      registerSignalHandlers()
      startBackend()
    },
    configurePreviewServer(): void {
      registerExitHandler()
      startBackend()
    },
    closeServer(context): void {
      if (context.reason !== 'close') {
        log('dev server is restarting - the backend keeps running')
        return
      }
      stopBackend()
    },
  }
}
