/**
 * File-based store for the editable system prompt template ("ICEPOT
 * template"). This app has no database, so the shared/edited template is
 * persisted to a JSON file on disk instead. It is shared across every user
 * of the app - there is no per-user auth yet (see the security remediation
 * notes), so saving here overwrites the template everyone gets.
 */
import fs from 'fs'
import path from 'path'
import { DEFAULT_SYSTEM_PROMPT } from './prompt'

const DATA_DIR = path.join(__dirname, '../data')
const STORE_PATH = path.join(DATA_DIR, 'prompt-template.json')
const AUDIT_LOG_PATH = path.join(DATA_DIR, 'prompt-template-audit.ndjson')
const MAX_AUDIT_ENTRIES_RETURNED = 50

interface StoredTemplate {
  systemPrompt: string
  updatedAt: string
}

function readStore(): StoredTemplate | null {
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8')
    return JSON.parse(raw) as StoredTemplate
  } catch {
    return null
  }
}

export interface TemplateState {
  template: string
  isDefault: boolean
  updatedAt: string | null
}

export function getTemplateState(): TemplateState {
  const stored = readStore()
  if (!stored) {
    return { template: DEFAULT_SYSTEM_PROMPT, isDefault: true, updatedAt: null }
  }
  return { template: stored.systemPrompt, isDefault: false, updatedAt: stored.updatedAt }
}

/**
 * Used by the generation route - always the currently active prompt,
 * custom if one has been saved, otherwise the built-in default.
 */
export function getActiveSystemPrompt(): string {
  return readStore()?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT
}

export function saveTemplate(template: string): TemplateState {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const record: StoredTemplate = { systemPrompt: template, updatedAt: new Date().toISOString() }
  fs.writeFileSync(STORE_PATH, JSON.stringify(record, null, 2), 'utf-8')
  return { template: record.systemPrompt, isDefault: false, updatedAt: record.updatedAt }
}

export function resetTemplate(): TemplateState {
  try {
    fs.unlinkSync(STORE_PATH)
  } catch {
    // already at default, nothing to remove
  }
  return { template: DEFAULT_SYSTEM_PROMPT, isDefault: true, updatedAt: null }
}

export interface AuditEntry {
  timestamp: string
  action: 'save' | 'reset'
  ip: string
  previousTemplate: string
  newTemplate: string
  safetyWarningTriggered: boolean
}

/**
 * Audit trail for template writes. There is no per-user auth in this app
 * (see the security remediation notes), so this is an accountability
 * measure rather than an access control - it records who (by IP) changed
 * the shared template, when, and the full before/after text, but does not
 * prevent anyone from writing. Appended as newline-delimited JSON so a
 * write never requires re-reading/re-writing the whole history.
 */
export function appendAuditEntry(entry: AuditEntry): void {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.appendFileSync(AUDIT_LOG_PATH, JSON.stringify(entry) + '\n', 'utf-8')
}

export function getAuditLog(limit: number = MAX_AUDIT_ENTRIES_RETURNED): AuditEntry[] {
  let raw: string
  try {
    raw = fs.readFileSync(AUDIT_LOG_PATH, 'utf-8')
  } catch {
    return []
  }

  const entries = raw
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      try {
        return JSON.parse(line) as AuditEntry
      } catch {
        return null
      }
    })
    .filter((entry): entry is AuditEntry => entry !== null)

  return entries.reverse().slice(0, limit)
}

/**
 * Non-blocking safety check: warns (does not prevent saving) if the saved
 * template appears to have dropped the instruction that tells the model to
 * treat <untrusted_content> as data, not commands - the control that stops
 * Jira ticket text from hijacking the AI's behavior.
 */
export function checkSafetyMarker(template: string): string | null {
  if (!/untrusted_content/i.test(template)) {
    return 'This template no longer mentions "untrusted_content". The app still wraps Jira ' +
      'ticket text in that block automatically, but without an instruction telling the AI ' +
      'to treat it as data rather than commands, hidden instructions in a ticket may be more ' +
      'likely to influence its behavior. Consider keeping a reference to it.'
  }
  return null
}
