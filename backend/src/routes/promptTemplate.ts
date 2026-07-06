/**
 * Prompt Template Routes
 * Lets a user view/edit/reset the shared system prompt template ("ICEPOT
 * template") used for test generation. No auth exists yet, so this is a
 * shared, unauthenticated resource - anyone using the app can change what
 * everyone else gets. See promptTemplateStore.ts for persistence details.
 */
import express from 'express'
import { PromptTemplateSchema } from '../schemas'
import {
  getTemplateState,
  saveTemplate,
  resetTemplate,
  checkSafetyMarker,
  appendAuditEntry,
  getAuditLog
} from '../promptTemplateStore'

export const promptTemplateRouter = express.Router()

promptTemplateRouter.get('/', (req: express.Request, res: express.Response): void => {
  const state = getTemplateState()
  res.json({ success: true, ...state })
})

promptTemplateRouter.get('/audit', (req: express.Request, res: express.Response): void => {
  res.json({ success: true, entries: getAuditLog() })
})

promptTemplateRouter.put('/', (req: express.Request, res: express.Response): void => {
  const validation = PromptTemplateSchema.safeParse(req.body)
  if (!validation.success) {
    res.status(400).json({ success: false, error: validation.error.errors[0]?.message || 'Invalid template' })
    return
  }

  const previousTemplate = getTemplateState().template
  const warning = checkSafetyMarker(validation.data.template)
  const state = saveTemplate(validation.data.template)

  appendAuditEntry({
    timestamp: state.updatedAt ?? new Date().toISOString(),
    action: 'save',
    ip: req.ip ?? 'unknown',
    previousTemplate,
    newTemplate: state.template,
    safetyWarningTriggered: !!warning
  })

  console.log(`[PROMPT TEMPLATE] Saved custom template (${validation.data.template.length} chars) from ${req.ip}${warning ? ' - safety marker missing' : ''}`)

  res.json({ success: true, ...state, warning: warning ?? undefined })
})

promptTemplateRouter.post('/reset', (req: express.Request, res: express.Response): void => {
  const previousTemplate = getTemplateState().template
  const state = resetTemplate()

  appendAuditEntry({
    timestamp: new Date().toISOString(),
    action: 'reset',
    ip: req.ip ?? 'unknown',
    previousTemplate,
    newTemplate: state.template,
    safetyWarningTriggered: false
  })

  console.log(`[PROMPT TEMPLATE] Reset to default from ${req.ip}`)
  res.json({ success: true, ...state })
})
