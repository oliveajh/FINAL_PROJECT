import { useState, type ChangeEvent } from 'react'
import type { AppState } from '../domain/models'
import { createAppBackup, readAppBackup } from '../storage/app-backup'
import type { AppStateSaveResult } from '../storage/app-state'

interface BackupRestorePanelProps {
  state: AppState
  canExportCurrent: boolean
  onRestore: (state: AppState) => AppStateSaveResult
  onReset: () => AppStateSaveResult
}

export function BackupRestorePanel({
  state,
  canExportCurrent,
  onRestore,
  onReset,
}: BackupRestorePanelProps) {
  const [backupState, setBackupState] = useState<AppState | null>(null)
  const [backupName, setBackupName] = useState('')
  const [restoreConfirmed, setRestoreConfirmed] = useState(false)
  const [resetPending, setResetPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [messageIsError, setMessageIsError] = useState(false)
  const [isOpen, setIsOpen] = useState(!canExportCurrent)

  async function selectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setBackupState(null)
    setBackupName('')
    setRestoreConfirmed(false)
    setMessage(null)
    setMessageIsError(false)
    if (file.size > 10 * 1024 * 1024) {
      showError('Backup files must be smaller than 10 MB.')
      return
    }

    try {
      const result = readAppBackup(await file.text())
      if (result.status === 'error') {
        showError(result.message)
        return
      }

      setBackupState(result.state)
      setBackupName(file.name)
      setMessage('Backup validated. Review the preview before replacing local data.')
    } catch (error) {
      showError(error instanceof Error ? `Backup file could not be read: ${error.message}` : 'Backup file could not be read.')
    }
  }

  function downloadBackup() {
    try {
      const blob = new Blob([createAppBackup(state)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `near-me-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setMessage('Backup download started.')
      setMessageIsError(false)
    } catch (error) {
      showError(error instanceof Error ? `Backup could not be created: ${error.message}` : 'Backup could not be created.')
    }
  }

  function restoreBackup() {
    if (!backupState || !restoreConfirmed) return
    const result = onRestore(backupState)
    if (!result.success) {
      showError(result.message)
      return
    }
    setBackupState(null)
    setBackupName('')
    setRestoreConfirmed(false)
    setMessage('Backup restored.')
    setMessageIsError(false)
  }

  function resetAppData() {
    const result = onReset()
    if (!result.success) {
      showError(result.message)
      return
    }
    setResetPending(false)
    setBackupState(null)
    setBackupName('')
    setRestoreConfirmed(false)
    setMessage('App data was reset.')
    setMessageIsError(false)
  }

  function showError(text: string) {
    setMessage(text)
    setMessageIsError(true)
  }

  return (
    <details className="backup-tools" onToggle={(event) => setIsOpen(event.currentTarget.open)} open={isOpen}>
      <summary>Backup and restore</summary>
      <div className="backup-tools-content">
        <p>Backups include saved app data and exclude API secrets and OAuth tokens.</p>
        <button
          className="secondary-button"
          disabled={!canExportCurrent}
          onClick={downloadBackup}
          type="button"
        >
          Download current backup
        </button>
        {!canExportCurrent && <p className="field-note">Saved data could not be loaded, so the current backup is unavailable.</p>}

        <label className="backup-file-label" htmlFor="backup-file">
          Import a backup file
          <input accept=".json,application/json" id="backup-file" onChange={(event) => void selectBackup(event)} type="file" />
        </label>

        {backupState && (
          <section aria-labelledby="backup-preview-heading" className="backup-preview">
            <h2 id="backup-preview-heading">Backup preview</h2>
            <p>File: {backupName}</p>
            <ul>
              <li>{backupState.savedSearches.length} saved searches</li>
              <li>{backupState.savedActivities.length} saved activities</li>
              <li>{backupState.lists.length} lists</li>
              <li>{backupState.plans.length} live plans</li>
              <li>{backupState.demoPlanning?.plans.length ?? 0} Demo plans</li>
            </ul>
            <button className="secondary-button" disabled={!canExportCurrent} onClick={downloadBackup} type="button">
              Download current data first
            </button>
            <label className="filter-checkbox">
              <input
                checked={restoreConfirmed}
                onChange={(event) => setRestoreConfirmed(event.target.checked)}
                type="checkbox"
              />
              I understand this will replace current local data
            </label>
            <button className="primary-button" disabled={!restoreConfirmed} onClick={restoreBackup} type="button">
              Replace local data
            </button>
          </section>
        )}

        {resetPending ? (
          <div className="backup-reset-confirmation" role="group" aria-label="Confirm app data reset">
            <p>This replaces saved app data with fresh defaults.</p>
            <button className="secondary-button" onClick={() => setResetPending(false)} type="button">Cancel reset</button>
            <button className="danger-button" onClick={resetAppData} type="button">Confirm reset</button>
          </div>
        ) : (
          <button className="danger-button" onClick={() => setResetPending(true)} type="button">Reset app data</button>
        )}

        {message && (
          <p className={messageIsError ? 'inline-error' : 'inline-status'} role={messageIsError ? 'alert' : 'status'}>
            {message}
          </p>
        )}
      </div>
    </details>
  )
}
