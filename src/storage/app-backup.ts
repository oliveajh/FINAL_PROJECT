import type { AppState } from '../domain/models.ts'
import { dateTime, isRecord } from '../domain/validation.ts'
import { validateAppStateValue } from './app-state.ts'

const backupFormat = 'near-me-app-backup'
const backupVersion = 1
const credentialKey = /(token|secret|api.?key)/i

export type AppBackupReadResult =
  | { status: 'ready'; state: AppState }
  | { status: 'error'; kind: 'corrupt' | 'unsupported'; message: string }

export function createAppBackup(state: AppState, exportedAt = new Date().toISOString()): string {
  const safeState = stripCredentials(state)
  const validated = validateAppStateValue(safeState)
  if (validated.status === 'error') {
    throw new Error('App data could not be validated for backup.')
  }

  return JSON.stringify({
    format: backupFormat,
    backupVersion,
    exportedAt,
    appState: validated.state,
  }, null, 2)
}

export function readAppBackup(serialized: string): AppBackupReadResult {
  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { status: 'error', kind: 'corrupt', message: 'The backup file is not valid JSON.' }
    }
    throw error
  }

  if (!isRecord(value) || value.format !== backupFormat ||
    typeof value.backupVersion !== 'number' || typeof value.exportedAt !== 'string' ||
    !dateTime(value.exportedAt) || !('appState' in value)) {
    return { status: 'error', kind: 'corrupt', message: 'The file is not a valid Near Me backup.' }
  }

  if (value.backupVersion !== backupVersion) {
    return { status: 'error', kind: 'unsupported', message: 'This backup version is not supported.' }
  }

  const validated = validateAppStateValue(stripCredentials(value.appState))
  if (validated.status === 'error') {
    return {
      status: 'error',
      kind: validated.kind === 'unsupported' ? 'unsupported' : 'corrupt',
      message: `The backup could not be validated. ${validated.message}`,
    }
  }

  return { status: 'ready', state: validated.state }
}

function stripCredentials(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripCredentials)
  }
  if (!isRecord(value)) {
    return value
  }

  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !credentialKey.test(key))
    .map(([key, child]) => [key, stripCredentials(child)]))
}
