import { useState } from 'react'
import { fetchPromptTemplate, savePromptTemplate, resetPromptTemplate, fetchPromptTemplateAudit, PromptTemplateAuditEntry } from '../api'

/**
 * Lets a user view/edit the shared AI prompt template ("ICEPOT template").
 * There's no per-user auth in this app yet, so saving here is a shared,
 * unauthenticated write - it changes what every user gets. The confirm()
 * dialogs on save/reset exist specifically because of that, and every write
 * is recorded in an audit trail (viewable below) as an accountability
 * measure rather than an access control - it doesn't stop anyone from
 * writing, it just makes changes traceable after the fact.
 */
export function PromptTemplateEditor() {
  const [isOpen, setIsOpen] = useState(false)
  const [template, setTemplate] = useState('')
  const [originalTemplate, setOriginalTemplate] = useState('')
  const [isDefault, setIsDefault] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [auditEntries, setAuditEntries] = useState<PromptTemplateAuditEntry[]>([])
  const [isHistoryLoading, setIsHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [expandedEntry, setExpandedEntry] = useState<number | null>(null)

  const handleOpen = async () => {
    setIsOpen(true)
    setIsLoading(true)
    setLoadError(null)
    setWarning(null)
    setStatusMessage(null)
    try {
      const state = await fetchPromptTemplate()
      setTemplate(state.template)
      setOriginalTemplate(state.template)
      setIsDefault(state.isDefault)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load template')
    } finally {
      setIsLoading(false)
    }
  }

  const handleClose = () => {
    setIsOpen(false)
    setWarning(null)
    setStatusMessage(null)
  }

  const handleSave = async () => {
    if (template.trim() === '') {
      setStatusMessage('Template cannot be empty.')
      return
    }

    const confirmed = window.confirm(
      'Save changes to the AI prompt template?\n\n' +
      'This template is shared - every user of this app will get your saved version when generating test cases.'
    )
    if (!confirmed) return

    setIsSaving(true)
    setStatusMessage(null)
    setWarning(null)
    try {
      const state = await savePromptTemplate(template)
      setOriginalTemplate(state.template)
      setIsDefault(state.isDefault)
      setWarning(state.warning || null)
      setStatusMessage('Template saved.')
    } catch (err) {
      setStatusMessage(err instanceof Error ? `Failed to save: ${err.message}` : 'Failed to save template')
    } finally {
      setIsSaving(false)
    }
  }

  const handleReset = async () => {
    const confirmed = window.confirm(
      'Reset the AI prompt template to the built-in default?\n\n' +
      'This is shared - it affects every user of this app.'
    )
    if (!confirmed) return

    setIsSaving(true)
    setStatusMessage(null)
    setWarning(null)
    try {
      const state = await resetPromptTemplate()
      setTemplate(state.template)
      setOriginalTemplate(state.template)
      setIsDefault(state.isDefault)
      setStatusMessage('Template reset to default.')
    } catch (err) {
      setStatusMessage(err instanceof Error ? `Failed to reset: ${err.message}` : 'Failed to reset template')
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancelEdits = () => {
    setTemplate(originalTemplate)
    setStatusMessage(null)
    setWarning(null)
  }

  const hasUnsavedChanges = template !== originalTemplate

  const handleToggleHistory = async () => {
    const next = !isHistoryOpen
    setIsHistoryOpen(next)
    setExpandedEntry(null)
    if (next) {
      setIsHistoryLoading(true)
      setHistoryError(null)
      try {
        setAuditEntries(await fetchPromptTemplateAudit())
      } catch (err) {
        setHistoryError(err instanceof Error ? err.message : 'Failed to load history')
      } finally {
        setIsHistoryLoading(false)
      }
    }
  }

  if (!isOpen) {
    return (
      <div style={styles.toggleRow}>
        <button type="button" onClick={handleOpen} style={styles.toggleLink}>
          ✏️ Edit AI Prompt Template{!isDefault ? ' (customized)' : ''}
        </button>
      </div>
    )
  }

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>AI Prompt Template (ICEPOT) · {isDefault ? 'Default' : 'Customized'}</span>
        <button type="button" onClick={handleClose} style={styles.closeBtn}>✕ Close</button>
      </div>

      {isLoading ? (
        <p style={styles.hint}>Loading template...</p>
      ) : loadError ? (
        <p style={styles.errorText}>{loadError}</p>
      ) : (
        <>
          <p style={styles.hint}>
            This is the instruction template that controls how the AI generates test cases.
            Changes are shared — every user of this app gets your saved version.
          </p>
          <textarea
            value={template}
            onChange={(e) => { setTemplate(e.target.value); setStatusMessage(null); setWarning(null) }}
            style={styles.textarea}
            rows={12}
            disabled={isSaving}
          />
          <div style={styles.actionsRow}>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !hasUnsavedChanges}
              style={{ ...styles.btn, ...styles.btnPrimary, ...(isSaving || !hasUnsavedChanges ? styles.btnDisabled : {}) }}
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={handleCancelEdits}
              disabled={isSaving || !hasUnsavedChanges}
              style={{ ...styles.btn, ...styles.btnSecondary, ...(isSaving || !hasUnsavedChanges ? styles.btnDisabled : {}) }}
            >
              Cancel Edits
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={isSaving}
              style={{ ...styles.btn, ...styles.btnDanger, ...(isSaving ? styles.btnDisabled : {}) }}
            >
              Reset to Default
            </button>
          </div>
          {warning && <p style={styles.warningBanner}>⚠️ {warning}</p>}
          {statusMessage && <p style={styles.statusText}>{statusMessage}</p>}

          <button type="button" onClick={handleToggleHistory} style={styles.historyToggle}>
            {isHistoryOpen ? '▾' : '▸'} View change history
          </button>

          {isHistoryOpen && (
            <div style={styles.historyPanel}>
              {isHistoryLoading ? (
                <p style={styles.hint}>Loading history...</p>
              ) : historyError ? (
                <p style={styles.errorText}>{historyError}</p>
              ) : auditEntries.length === 0 ? (
                <p style={styles.hint}>No changes recorded yet.</p>
              ) : (
                auditEntries.map((entry, i) => (
                  <div key={i} style={styles.historyEntry}>
                    <button
                      type="button"
                      onClick={() => setExpandedEntry(expandedEntry === i ? null : i)}
                      style={styles.historyEntryHeader}
                    >
                      <span>{expandedEntry === i ? '▾' : '▸'} {entry.action === 'save' ? 'Saved' : 'Reset'} · {new Date(entry.timestamp).toLocaleString()} · from {entry.ip}</span>
                      {entry.safetyWarningTriggered && <span style={styles.historyWarningTag}>safety marker missing</span>}
                    </button>
                    {expandedEntry === i && (
                      <div style={styles.historyDiff}>
                        <div style={styles.historyDiffCol}>
                          <div style={styles.historyDiffLabel}>Before</div>
                          <pre style={styles.historyDiffText}>{entry.previousTemplate}</pre>
                        </div>
                        <div style={styles.historyDiffCol}>
                          <div style={styles.historyDiffLabel}>After</div>
                          <pre style={styles.historyDiffText}>{entry.newTemplate}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

const styles: { [key: string]: React.CSSProperties } = {
  toggleRow: { margin: '4px 0 16px' },
  toggleLink: {
    background: 'none',
    border: 'none',
    color: '#3498db',
    cursor: 'pointer',
    fontSize: '13px',
    padding: 0,
    textDecoration: 'underline'
  },
  panel: {
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    padding: '16px',
    margin: '4px 0 16px',
    backgroundColor: '#f8f9fa'
  },
  panelHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '8px'
  },
  panelTitle: { fontWeight: 600, fontSize: '13px', color: '#2c3e50' },
  closeBtn: { background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: '12px' },
  hint: { fontSize: '12px', color: '#666', marginBottom: '10px' },
  errorText: { fontSize: '12px', color: '#dc2626' },
  textarea: {
    width: '100%',
    fontFamily: 'monospace',
    fontSize: '12px',
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ccc',
    resize: 'vertical',
    boxSizing: 'border-box'
  },
  actionsRow: { display: 'flex', gap: '10px', marginTop: '10px' },
  btn: {
    padding: '8px 16px',
    borderRadius: '6px',
    border: 'none',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer'
  },
  btnDisabled: { opacity: 0.5, cursor: 'not-allowed' },
  btnPrimary: { backgroundColor: '#3498db', color: '#fff' },
  btnSecondary: { backgroundColor: '#e2e8f0', color: '#2c3e50' },
  btnDanger: { backgroundColor: '#fff', color: '#dc2626', border: '1px solid #dc2626' },
  warningBanner: {
    marginTop: '10px',
    padding: '10px',
    backgroundColor: '#fffbeb',
    border: '1px solid #fde68a',
    borderRadius: '6px',
    color: '#b45309',
    fontSize: '12px'
  },
  statusText: { marginTop: '8px', fontSize: '12px', color: '#16a34a' },
  historyToggle: {
    background: 'none',
    border: 'none',
    color: '#3498db',
    cursor: 'pointer',
    fontSize: '12px',
    padding: 0,
    marginTop: '14px'
  },
  historyPanel: {
    marginTop: '8px',
    border: '1px solid #e2e8f0',
    borderRadius: '6px',
    backgroundColor: '#fff',
    overflow: 'hidden'
  },
  historyEntry: { borderBottom: '1px solid #f1f5f9' },
  historyEntryHeader: {
    width: '100%',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '8px 10px',
    fontSize: '11.5px',
    color: '#334155',
    textAlign: 'left'
  },
  historyWarningTag: {
    fontSize: '9.5px',
    fontWeight: 700,
    textTransform: 'uppercase',
    color: '#b45309',
    backgroundColor: '#fffbeb',
    border: '1px solid #fde68a',
    borderRadius: '10px',
    padding: '2px 8px',
    whiteSpace: 'nowrap'
  },
  historyDiff: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '8px',
    padding: '0 10px 10px'
  },
  historyDiffCol: { minWidth: 0 },
  historyDiffLabel: { fontSize: '10px', fontWeight: 700, color: '#94a3b8', marginBottom: '4px', textTransform: 'uppercase' },
  historyDiffText: {
    fontSize: '10.5px',
    fontFamily: 'monospace',
    backgroundColor: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '4px',
    padding: '8px',
    maxHeight: '180px',
    overflow: 'auto',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    margin: 0
  }
}
