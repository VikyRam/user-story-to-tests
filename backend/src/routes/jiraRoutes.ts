/**
 * Jira Routes
 * Handles all Jira API endpoints
 */

import express from 'express'
import { jiraService, JiraError, fetchProjectsWithCredentials, fetchStoriesWithCredentials } from '../services/jiraService'
import { UnsafeJiraUrlError } from '../security/urlGuard'

export const jiraRouter = express.Router()

/**
 * GET /api/jira/projects
 * Fetch all Jira projects
 * Returns: Array of projects with key, name, id
 */
jiraRouter.get('/projects', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    console.log('[ROUTE] GET /api/jira/projects')
    
    const projects = await jiraService.getProjects()
    
    res.json({
      success: true,
      data: projects,
      count: projects.length,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    if (error instanceof JiraError) {
      console.error(`[JIRA ROUTE ERROR] ${error.statusCode}: ${error.jiraErrorMessage}`)
      res.status(error.statusCode).json({
        success: false,
        error: error.message,
        details: error.jiraErrorMessage
      })
    } else {
      console.error('[ROUTE ERROR]', error)
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }
})

/**
 * POST /api/jira/projects
 * Fetch all Jira projects with custom credentials
 * Body: { jiraUrl, jiraEmail, jiraApiToken }
 * Returns: Array of projects with key, name, id
 */
jiraRouter.post('/projects', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { jiraUrl, jiraEmail, jiraApiToken } = req.body

    if (!jiraUrl || !jiraEmail || !jiraApiToken) {
      res.status(400).json({
        success: false,
        error: 'jiraUrl, jiraEmail, and jiraApiToken are required'
      })
      return
    }

    console.log('[ROUTE] POST /api/jira/projects (with custom credentials)')
    
    const projects = await fetchProjectsWithCredentials(jiraUrl, jiraEmail, jiraApiToken)

    res.json({
      success: true,
      data: projects,
      count: projects.length,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    if (error instanceof UnsafeJiraUrlError) {
      console.warn('[JIRA ROUTE] Rejected unsafe Jira URL:', error.message)
      res.status(400).json({
        success: false,
        error: error.message
      })
      return
    }
    console.error('[ROUTE ERROR]', error)
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
})

/**
 * GET /api/jira/projects/:projectKey/stories
 * Fetch user stories for a specific Jira project
 * Parameters: projectKey (e.g., SCRUM)
 * Returns: Array of user stories with key, summary, description, status
 */
jiraRouter.get('/projects/:projectKey/stories', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { projectKey } = req.params

    if (!projectKey || projectKey.trim() === '') {
      res.status(400).json({
        success: false,
        error: 'Project key is required'
      })
      return
    }

    console.log(`[ROUTE] GET /api/jira/projects/${projectKey}/stories`)
    
    const stories = await jiraService.getUserStories(projectKey)
    
    res.json({
      success: true,
      projectKey,
      data: stories,
      count: stories.length,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    if (error instanceof JiraError) {
      console.error(`[JIRA ROUTE ERROR] ${error.statusCode}: ${error.jiraErrorMessage}`)
      res.status(error.statusCode).json({
        success: false,
        error: error.message,
        details: error.jiraErrorMessage
      })
    } else {
      console.error('[ROUTE ERROR]', error)
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }
})

/**
 * POST /api/jira/projects/:projectKey/stories
 * Fetch user stories with custom credentials
 * Parameters: projectKey (e.g., SCRUM)
 * Body: { jiraUrl, jiraEmail, jiraApiToken }
 * Returns: Array of user stories with key, summary, description, status
 */
jiraRouter.post('/projects/:projectKey/stories', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { projectKey } = req.params
    const { jiraUrl, jiraEmail, jiraApiToken } = req.body

    if (!projectKey || projectKey.trim() === '') {
      res.status(400).json({
        success: false,
        error: 'Project key is required'
      })
      return
    }

    if (!jiraUrl || !jiraEmail || !jiraApiToken) {
      res.status(400).json({
        success: false,
        error: 'jiraUrl, jiraEmail, and jiraApiToken are required'
      })
      return
    }

    console.log(`[ROUTE] POST /api/jira/projects/${projectKey}/stories (with custom credentials)`)
    
    const stories = await fetchStoriesWithCredentials(projectKey, jiraUrl, jiraEmail, jiraApiToken)

    res.json({
      success: true,
      projectKey,
      data: stories,
      count: stories.length,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    if (error instanceof UnsafeJiraUrlError) {
      console.warn('[JIRA ROUTE] Rejected unsafe Jira URL:', error.message)
      res.status(400).json({
        success: false,
        error: error.message
      })
      return
    }
    console.error('[ROUTE ERROR]', error)
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
})

/**
 * GET /api/jira/health
 * Check if Jira integration is configured
 * Returns: Configuration status
 */
jiraRouter.get('/health', (req: express.Request, res: express.Response): void => {
  const isConfigured = require('../config/jiraConfig').jiraConfig.isConfigured()
  
  res.json({
    success: true,
    jiraConfigured: isConfigured,
    message: isConfigured ? 'Jira is configured and ready' : 'Jira is not configured',
    timestamp: new Date().toISOString()
  })
})

/**
 * GET /api/jira/board/:boardId
 * Fetch a specific board and its details
 * Parameters: boardId (e.g., 5)
 * Returns: Board details with name and other info
 */
jiraRouter.get('/board/:boardId', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { boardId } = req.params

    if (!boardId || boardId.trim() === '') {
      res.status(400).json({
        success: false,
        error: 'Board ID is required'
      })
      return
    }

    console.log(`[ROUTE] GET /api/jira/board/${boardId}`)
    
    const board = await jiraService.getBoard(boardId)
    
    res.json({
      success: true,
      data: board,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    if (error instanceof JiraError) {
      console.error(`[JIRA ROUTE ERROR] ${error.statusCode}: ${error.jiraErrorMessage}`)
      res.status(error.statusCode).json({
        success: false,
        error: error.message,
        details: error.jiraErrorMessage
      })
    } else {
      console.error('[ROUTE ERROR]', error)
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }
})

/**
 * POST /api/jira/test-credentials
 * Test custom Jira credentials
 * Body: { jiraUrl, jiraEmail, jiraApiToken }
 * Returns: Connection status and project count
 */
jiraRouter.post('/test-credentials', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { jiraUrl, jiraEmail, jiraApiToken } = req.body

    // Detailed validation
    if (!jiraUrl) {
      res.status(400).json({
        success: false,
        error: 'jiraUrl is required (e.g., https://mycompany.atlassian.net)',
        projectCount: 0,
        message: 'Missing Jira URL'
      })
      return
    }

    if (!jiraEmail) {
      res.status(400).json({
        success: false,
        error: 'jiraEmail is required (your Atlassian account email)',
        projectCount: 0,
        message: 'Missing Jira email'
      })
      return
    }

    if (!jiraApiToken) {
      res.status(400).json({
        success: false,
        error: 'jiraApiToken is required (generate at https://id.atlassian.com/manage-profile/security/api-tokens)',
        projectCount: 0,
        message: 'Missing API token'
      })
      return
    }

    console.log('[ROUTE] POST /api/jira/test-credentials')
    console.log('[JIRA TEST] Testing credentials for:', jiraUrl)

    // Create test service with provided credentials
    const { testJiraCredentials } = require('../services/jiraService')
    const result = await testJiraCredentials(jiraUrl, jiraEmail, jiraApiToken)

    console.log('[JIRA TEST] Result:', result)

    res.json({
      success: result.success,
      error: result.error,
      projectCount: result.projectCount,
      message: result.message,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    console.error('[ROUTE ERROR] Unexpected error in test-credentials:', error)
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown server error',
      projectCount: 0,
      message: 'Server error while testing credentials'
    })
  }
})
