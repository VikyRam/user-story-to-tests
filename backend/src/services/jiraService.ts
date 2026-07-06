/**
 * Jira Service Module
 * Handles all Jira API interactions including projects and user stories
 */

import axios, { AxiosError, AxiosInstance } from 'axios'
import { jiraConfig } from '../config/jiraConfig'
import { createSafeJiraClient, UnsafeJiraUrlError } from '../security/urlGuard'

/**
 * Helper function to extract text from various Jira field formats
 * Handles: plain text, objects with value/content, ADF (Atlassian Document Format), etc.
 */
function extractTextFromField(field: any, fieldName: string = 'field'): string | undefined {
  if (!field) {
    console.log(`[Extract] ${fieldName} is empty/null`)
    return undefined
  }
  
  console.log(`[Extract] ${fieldName} raw value type:`, typeof field, 'is array:', Array.isArray(field))
  
  // Handle plain string
  if (typeof field === 'string') {
    const trimmed = field.trim()
    console.log(`[Extract] ${fieldName} is string, trimmed length:`, trimmed.length)
    return trimmed || undefined
  }
  
  // Handle objects
  if (typeof field === 'object') {
    console.log(`[Extract] ${fieldName} is object, keys:`, Object.keys(field))
    
    // Check for common value properties
    if (field.value && typeof field.value === 'string') {
      const trimmed = field.value.trim()
      console.log(`[Extract] ${fieldName} found .value (string), length:`, trimmed.length)
      return trimmed || undefined
    }
    
    if (field.content && typeof field.content === 'string') {
      const trimmed = field.content.trim()
      console.log(`[Extract] ${fieldName} found .content (string), length:`, trimmed.length)
      return trimmed || undefined
    }
    
    if (field.text && typeof field.text === 'string') {
      const trimmed = field.text.trim()
      console.log(`[Extract] ${fieldName} found .text (string), length:`, trimmed.length)
      return trimmed || undefined
    }
    
    // Handle Atlassian Document Format (ADF)
    if (field.version && field.type === 'doc' && Array.isArray(field.content)) {
      console.log(`[Extract] ${fieldName} detected ADF format, parsing...`)
      const textParts: string[] = []
      const extractADFText = (node: any, depth: number = 0): void => {
        if (node.text) {
          textParts.push(node.text)
          console.log(`[Extract] ADF text found at depth ${depth}, length:`, node.text.length)
        }
        if (Array.isArray(node.content)) {
          node.content.forEach((child: any) => extractADFText(child, depth + 1))
        }
      }
      field.content.forEach((node: any) => extractADFText(node))
      const extracted = textParts.join('\n').trim()
      console.log(`[Extract] ${fieldName} ADF extraction result length:`, extracted.length)
      return extracted || undefined
    }
    
    // Handle rich text with marks/content array
    if (Array.isArray(field.content)) {
      console.log(`[Extract] ${fieldName} found .content array with ${field.content.length} items`)
      const textParts: string[] = []
      field.content.forEach((item: any, idx: number) => {
        if (item.text && typeof item.text === 'string') {
          textParts.push(item.text)
          console.log(`[Extract] Item ${idx} text length:`, item.text.length)
        }
      })
      const extracted = textParts.join('\n').trim()
      console.log(`[Extract] ${fieldName} rich text extraction result length:`, extracted.length)
      return extracted || undefined
    }
    
    // Try to convert object to JSON string as last resort
    try {
      const jsonStr = JSON.stringify(field)
      console.log(`[Extract] ${fieldName} converted to JSON, length:`, jsonStr.length)
      if (jsonStr && jsonStr.length > 0) {
        return jsonStr
      }
    } catch (e) {
      console.log(`[Extract] ${fieldName} could not convert to JSON`)
    }
  }
  
  console.log(`[Extract] ${fieldName} returned undefined`)
  return undefined
}

/**
 * Type definitions for Jira API responses
 */
export interface JiraProject {
  key: string
  id: string
  name: string
  projectTypeKey: string
}

export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: {
      name: string
    }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
    customfield_10056?: string | null  // Acceptance Criteria (Primary)
    customfield_10016?: string | null  // Acceptance Criteria (Secondary)
    customfield_10020?: string | null  // Story Points
    acceptanceCriteria?: string | null  // Extracted acceptance criteria
    [key: string]: any  // Allow other custom fields
  }
}

export interface EnhancedJiraUserStory extends JiraUserStory {
  fields: JiraUserStory['fields'] & {
    acceptanceCriteria?: string
  }
}

export interface ProjectResponse {
  values: JiraProject[]
  isLast: boolean
  startAt: number
  maxResults: number
  total: number
}

export interface UserStoryResponse {
  issues: JiraUserStory[]
  startAt: number
  maxResults: number
  total: number
  isLast: boolean
}

/**
 * Custom error class for Jira-specific errors
 */
export class JiraError extends Error {
  constructor(
    public statusCode: number,
    public jiraErrorMessage: string,
    message: string
  ) {
    super(message)
    this.name = 'JiraError'
  }
}

/**
 * Jira Service Class
 * Manages all Jira API interactions
 */
class JiraService {
  private apiClient = axios.create()

  constructor() {
    // Configure axios instance with auth header
    // Auth header and host will be read dynamically
    this.apiClient.defaults.headers.common['Accept'] = 'application/json'
  }

  /**
   * Get the current Jira host
   */
  private getHost(): string {
    return jiraConfig.getHost()
  }

  /**
   * Get the current auth header
   */
  private getAuthHeader(): string {
    return jiraConfig.getAuthHeader()
  }

  /**
   * Fetch all projects from Jira using Agile API (boards)
   * Falls back to standard REST API if Agile API fails
   */
  async getProjects(): Promise<JiraProject[]> {
    try {
      if (!jiraConfig.isConfigured()) {
        throw new JiraError(
          400,
          'JIRA_NOT_CONFIGURED',
          'Jira is not properly configured. Check JIRA_HOST, JIRA_EMAIL, and JIRA_API_TOKEN in .env'
        )
      }

      console.log('[JIRA] Fetching projects...')

      try {
        // Try Agile API first (boards are projects)
        console.log('[JIRA] Attempting Agile API call to /rest/agile/1.0/board')
        const agileResponse = await this.apiClient.get(
          `${this.getHost()}/rest/agile/1.0/board`,
          {
            headers: {
              'Authorization': this.getAuthHeader()
            },
            params: {
              maxResults: 50,
              startAt: 0
            },
            timeout: 10000
          }
        )

        const boards = agileResponse.data.values || agileResponse.data || []
        console.log('[JIRA] Agile API boards extracted:', boards.length)
        console.log('[JIRA] Agile API Response:', {
          status: agileResponse.status,
          boardCount: Array.isArray(boards) ? boards.length : 0,
          boards: Array.isArray(boards) ? boards.map((b: any) => ({ id: b.id, name: b.name, type: b.type })) : 'NOT_AN_ARRAY'
        })

        if (Array.isArray(boards) && boards.length > 0) {
          console.log(`[JIRA] Successfully fetched ${boards.length} boards from Agile API`)
          return boards.map((b: any) => ({
            key: `BOARD_${b.id}`,
            id: String(b.id),
            name: b.name,
            projectTypeKey: 'software'
          }))
        } else {
          console.log('[JIRA] Agile API returned no boards (trying to fetch board 5 for testing)')
          // Try to fetch board 5 directly for debugging
          try {
            const board5Response = await this.apiClient.get(
              `${this.getHost()}/rest/agile/1.0/board/5`,
              {
                headers: {
                  'Authorization': this.getAuthHeader()
                },
                timeout: 10000
              }
            )
            console.log('[JIRA] Board 5 exists:', { id: board5Response.data.id, name: board5Response.data.name })
            return [{
              key: `BOARD_${board5Response.data.id}`,
              id: String(board5Response.data.id),
              name: board5Response.data.name,
              projectTypeKey: 'software'
            }]
          } catch (boardErr: any) {
            console.log('[JIRA] Board 5 fetch error:', { status: boardErr.response?.status, message: boardErr.message })
          }
        }
      } catch (e: any) {
        console.error('[JIRA] Agile API failed:', {
          status: e.response?.status,
          statusText: e.response?.statusText,
          message: e.message,
          data: e.response?.data
        })
        console.log('[JIRA] Falling back to REST API...')
      }

      try {
        // Try v2 API
        const response = await this.apiClient.get(
          `${this.getHost()}/rest/api/2/project`,
          {
            headers: {
              'Authorization': this.getAuthHeader()
            },
            timeout: 10000
          }
        )

        const projects = Array.isArray(response.data) ? response.data : response.data.values || []
        
        console.log('[JIRA] v2 API Response:', {
          status: response.status,
          projectCount: projects.length,
          projects: projects.map((p: any) => ({ key: p.key, name: p.name }))
        })

        if (projects.length > 0) {
          return projects.map((p: any) => ({
            key: p.key,
            id: p.id,
            name: p.name,
            projectTypeKey: p.projectTypeKey || 'software'
          }))
        }
      } catch (e) {
        console.warn('[JIRA] v2 API failed, trying v3 API...')
      }

      // Fallback: Try v3 API (Cloud instances)
      const response = await this.apiClient.get<ProjectResponse>(
        `${this.getHost()}/rest/api/3/project/search`,
        {
          headers: {
            'Authorization': this.getAuthHeader()
          },
          params: {
            maxResults: 100,
            startAt: 0,
            expand: 'lead,description'
          },
          timeout: 10000
        }
      )

      console.log('[JIRA] v3 API Response:', {
        status: response.status,
        projectCount: response.data.values?.length || 0,
        total: response.data.total
      })

      const projects = response.data.values || []
      console.log(`[JIRA] Successfully fetched ${projects.length} projects`)
      return projects
    } catch (error) {
      return this.handleError(error, 'Failed to fetch Jira projects')
    }
  }

  /**
   * Fetch a specific board by ID
   */
  async getBoard(boardId: string): Promise<JiraProject> {
    try {
      if (!jiraConfig.isConfigured()) {
        throw new JiraError(
          400,
          'JIRA_NOT_CONFIGURED',
          'Jira is not properly configured. Check JIRA_HOST, JIRA_EMAIL, and JIRA_API_TOKEN in .env'
        )
      }

      console.log(`[JIRA] Fetching board ${boardId}...`)

      const response = await this.apiClient.get(
        `${this.getHost()}/rest/agile/1.0/board/${boardId}`,
        {
          headers: {
            'Authorization': this.getAuthHeader()
          },
          timeout: 10000
        }
      )

      const board = response.data
      console.log(`[JIRA] Board ${boardId} details:`, {
        id: board.id,
        name: board.name,
        type: board.type
      })

      return {
        key: `BOARD_${board.id}`,
        id: String(board.id),
        name: board.name,
        projectTypeKey: 'software'
      }
    } catch (error) {
      return this.handleError(error, `Failed to fetch board ${boardId}`)
    }
  }

  /**
   * Fetch user stories for a specific Jira project/board
   * Uses Agile API for board-based access, falls back to JQL
   */
  async getUserStories(projectKey: string): Promise<JiraUserStory[]> {
    try {
      if (!jiraConfig.isConfigured()) {
        throw new JiraError(
          400,
          'JIRA_NOT_CONFIGURED',
          'Jira is not properly configured. Check JIRA_HOST, JIRA_EMAIL, and JIRA_API_TOKEN in .env'
        )
      }

      if (!projectKey || projectKey.trim() === '') {
        throw new JiraError(
          400,
          'INVALID_PROJECT_KEY',
          'Project key is required'
        )
      }

      console.log(`[JIRA] Fetching user stories for project: ${projectKey}`)

      // Check if this is a board key (BOARD_X format)
      if (projectKey.startsWith('BOARD_')) {
        const boardId = projectKey.replace('BOARD_', '')
        return this.getStoriesFromBoard(boardId, projectKey.replace('BOARD_', ''))
      }

      // Try board-based fetching first (Agile API - recommended)
      try {
        // Get boards and try to find one for this project
        const boardsResponse = await this.apiClient.get(
          `${this.getHost()}/rest/agile/1.0/board`,
          {
            headers: {
              'Authorization': this.getAuthHeader()
            },
            params: {
              projectKey: projectKey,
              maxResults: 10
            },
            timeout: 10000
          }
        )
        
        const boards = boardsResponse.data.values || []
        if (boards.length > 0) {
          console.log(`[JIRA] Found board(s) for project ${projectKey}, using board ${boards[0].id}`)
          return await this.getStoriesFromBoard(String(boards[0].id), projectKey)
        }
      } catch (e) {
        console.log(`[JIRA] Board lookup failed for ${projectKey}`)
      }

      // Otherwise try standard project-based fetching
      try {
        return await this.getStoriesFromProject(projectKey)
      } catch (e) {
        console.warn(`[JIRA] Project-based fetch failed for ${projectKey}, trying board-based fetch...`)
        // Try to get all boards and find one matching this project key
        return await this.getStoriesFromAllBoards()
      }
    } catch (error) {
      return this.handleError(error, `Failed to fetch user stories for project ${projectKey}`)
    }
  }

  /**
   * Fetch stories from a specific Agile board with ENHANCED fields including acceptance criteria
   * Uses the agile API endpoint with *all fields to capture custom fields
   */
  private async getStoriesFromBoard(boardId: string, projectKey?: string): Promise<JiraUserStory[]> {
    console.log(`[JIRA] Fetching stories from board: ${boardId}`)
    console.log(`[JIRA] Using host: ${this.getHost()}`)

    try {
      // Build params object - Request ALL fields including custom fields
      // NOTE: Agile API board endpoint doesn't accept jql parameter
      const params: any = {
        maxResults: 100,
        startAt: 0,
        fields: '*all'  // Fetch ALL fields including custom fields
      }

      console.log('[JIRA] Request params:', params)

      const response = await this.apiClient.get(
        `${this.getHost()}/rest/agile/1.0/board/${boardId}/issue`,
        {
          headers: {
            'Authorization': this.getAuthHeader()
          },
          params,
          timeout: 15000
        }
      )

      const issues = response.data.issues || []
      console.log(`[JIRA] Successfully fetched ${issues.length} stories from board ${boardId}`)

      // Map issues with acceptance criteria extraction
      return issues.map((issue: any) => {
        // Try to extract acceptance criteria from common custom fields
        let acceptanceCriteria: string | undefined = undefined
        
        console.log(`\n[JIRA BOARD] Processing issue ${issue.key}...`)
        
        // Check common acceptance criteria field IDs (in priority order)
        if (issue.fields.customfield_10056) {
          console.log(`[JIRA BOARD] Issue ${issue.key} - Found customfield_10056`)
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10056, `customfield_10056 for ${issue.key}`)
          console.log(`[JIRA BOARD] Issue ${issue.key} - Extracted acceptance criteria length:`, acceptanceCriteria?.length || 0)
        } else if (issue.fields.customfield_10016) {
          console.log(`[JIRA BOARD] Issue ${issue.key} - Found customfield_10016`)
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10016, `customfield_10016 for ${issue.key}`)
        } else if (issue.fields.customfield_10020) {
          console.log(`[JIRA BOARD] Issue ${issue.key} - Found customfield_10020`)
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10020, `customfield_10020 for ${issue.key}`)
        } else if (issue.fields.customfield_10025) {
          console.log(`[JIRA BOARD] Issue ${issue.key} - Found customfield_10025`)
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10025, `customfield_10025 for ${issue.key}`)
        } else {
          // Look for any field with "acceptance" in the name or description
          for (const [key, value] of Object.entries(issue.fields)) {
            if (key.toLowerCase().includes('acceptance')) {
              console.log(`[JIRA BOARD] Issue ${issue.key} - Found field:`, key)
              acceptanceCriteria = extractTextFromField(value, `${key} for ${issue.key}`)
              if (acceptanceCriteria) break
            }
          }
        }

        console.log(`[JIRA] Issue ${issue.key} - Final acceptance criteria found:`, !!acceptanceCriteria, `(${acceptanceCriteria?.length || 0} chars)`)

        return {
          key: issue.key,
          id: issue.id,
          fields: {
            summary: issue.fields.summary,
            description: issue.fields.description,
            status: {
              name: issue.fields.status?.name || 'Unknown'
            },
            reporter: issue.fields.reporter?.displayName || undefined,
            assignee: issue.fields.assignee?.displayName || undefined,
            issuetype: issue.fields.issuetype?.name || undefined,
            priority: issue.fields.priority?.name || undefined,
            created: issue.fields.created || undefined,
            updated: issue.fields.updated || undefined,
            labels: issue.fields.labels || undefined,
            customfield_10056: issue.fields.customfield_10056,  // Include original field
            customfield_10016: issue.fields.customfield_10016,  // Include original field
            acceptanceCriteria: acceptanceCriteria  // Extracted and prioritized AC
          }
        }
      })
    } catch (err: any) {
      console.error(`[JIRA] Error fetching from board ${boardId}:`, {
        status: err.response?.status,
        message: err.message,
        url: err.config?.url,
        method: err.config?.method
      })
      throw err
    }
  }

  /**
   * Fetch stories from a project using JQL - WITH acceptance criteria
   */
  private async getStoriesFromProject(projectKey: string): Promise<JiraUserStory[]> {
    console.log(`[JIRA] Fetching stories from project: ${projectKey}`)

    const jql = `project = "${projectKey}" ORDER BY created DESC`

    const response = await this.apiClient.post<UserStoryResponse>(
      `${this.getHost()}/rest/api/3/search/jql`,
      {
        jql,
        fields: ['*all'],  // Fetch ALL fields including custom fields
        maxResults: 100,
        startAt: 0
      },
      {
        headers: {
          'Authorization': this.getAuthHeader(),
          'Content-Type': 'application/json'
        },
        timeout: 15000
      }
    )

    const issues = response.data.issues || []
    console.log(
      `[JIRA] Successfully fetched ${issues.length} stories from project ${projectKey}`
    )
    
    return issues.map((issue: any) => {
      // Extract acceptance criteria
      let acceptanceCriteria: string | undefined = undefined
      
      console.log(`\n[JIRA PROJECT] Processing issue ${issue.key}...`)
      
      // Check common acceptance criteria field IDs (in priority order)
      if (issue.fields.customfield_10056) {
        console.log(`[JIRA PROJECT] Issue ${issue.key} - Found customfield_10056`)
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10056, `customfield_10056 for ${issue.key}`)
        console.log(`[JIRA PROJECT] Issue ${issue.key} - Extracted acceptance criteria length:`, acceptanceCriteria?.length || 0)
      } else if (issue.fields.customfield_10016) {
        console.log(`[JIRA PROJECT] Issue ${issue.key} - Found customfield_10016`)
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10016, `customfield_10016 for ${issue.key}`)
      } else if (issue.fields.customfield_10020) {
        console.log(`[JIRA PROJECT] Issue ${issue.key} - Found customfield_10020`)
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10020, `customfield_10020 for ${issue.key}`)
      } else if (issue.fields.customfield_10025) {
        console.log(`[JIRA PROJECT] Issue ${issue.key} - Found customfield_10025`)
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10025, `customfield_10025 for ${issue.key}`)
      } else {
        // Look for any field with "acceptance" in the name
        for (const [key, value] of Object.entries(issue.fields)) {
          if (key.toLowerCase().includes('acceptance')) {
            console.log(`[JIRA PROJECT] Issue ${issue.key} - Found field:`, key)
            acceptanceCriteria = extractTextFromField(value, `${key} for ${issue.key}`)
            if (acceptanceCriteria) break
          }
        }
      }

      return {
        key: issue.key,
        id: issue.id,
        fields: {
          summary: issue.fields.summary,
          description: issue.fields.description,
          status: {
            name: issue.fields.status?.name || 'Unknown'
          },
          reporter: issue.fields.reporter?.displayName || undefined,
          assignee: issue.fields.assignee?.displayName || undefined,
          issuetype: issue.fields.issuetype?.name || undefined,
          priority: issue.fields.priority?.name || undefined,
          created: issue.fields.created || undefined,
          updated: issue.fields.updated || undefined,
          labels: issue.fields.labels || undefined,
          customfield_10056: issue.fields.customfield_10056,  // Include original field
          customfield_10016: issue.fields.customfield_10016,  // Include original field
          acceptanceCriteria: acceptanceCriteria  // Extracted and prioritized AC
        }
      }
    })
  }

  /**
   * Fetch stories from all accessible boards (fallback)
   */
  private async getStoriesFromAllBoards(): Promise<JiraUserStory[]> {
    console.log('[JIRA] Fetching stories from all available boards...')

    try {
      const boardsResponse = await this.apiClient.get(
        `${this.getHost()}/rest/agile/1.0/board`,
        {
          headers: {
            'Authorization': this.getAuthHeader()
          },
          params: {
            maxResults: 50,
            startAt: 0
          },
          timeout: 10000
        }
      )

      const boards = boardsResponse.data.values || []
      let allStories: JiraUserStory[] = []

      for (const board of boards) {
        try {
          const stories = await this.getStoriesFromBoard(String(board.id), board.name)
          allStories = allStories.concat(stories)
        } catch (e) {
          console.warn(`[JIRA] Could not fetch stories from board ${board.id}`)
        }
      }

      return allStories
    } catch (e) {
      console.warn('[JIRA] Could not fetch from any boards')
      return []
    }
  }

  /**
   * Unified error handling for Jira API calls
   */
  private handleError(error: unknown, defaultMessage: string): never {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError

      // Extract Jira error response
      const jiraErrorResponse = axiosError.response?.data as any
      const jiraErrorMessage = jiraErrorResponse?.errorMessages?.[0] ||
                               jiraErrorResponse?.message ||
                               axiosError.message

      const statusCode = axiosError.response?.status || 500

      console.error('[JIRA ERROR]', {
        status: statusCode,
        message: jiraErrorMessage,
        endpoint: axiosError.config?.url
      })

      throw new JiraError(statusCode, jiraErrorMessage, defaultMessage)
    }

    console.error('[JIRA ERROR] Unexpected error:', error)
    throw new Error(defaultMessage)
  }
}

// Export singleton instance
export const jiraService = new JiraService()

/**
 * Test custom Jira credentials
 * Returns success/failure with project count
 */
export async function testJiraCredentials(
  jiraUrl: string,
  jiraEmail: string,
  jiraApiToken: string
): Promise<{ success: boolean; error?: string; projectCount: number; message: string }> {
  let testClient: AxiosInstance
  let normalizedUrl: string
  try {
    const safe = await createSafeJiraClient(jiraUrl)
    testClient = safe.client
    normalizedUrl = safe.baseUrl
  } catch (err: any) {
    const message = err instanceof UnsafeJiraUrlError ? err.message : 'Invalid Jira URL'
    console.warn('[JIRA TEST] Rejected unsafe Jira URL:', message)
    return {
      success: false,
      error: message,
      projectCount: 0,
      message: `Failed to authenticate: ${message}`
    }
  }

  try {
    console.log('[JIRA TEST] Testing credentials:', {
      url: normalizedUrl,
      hasEmail: !!jiraEmail,
      hasToken: !!jiraApiToken
    })

    const authHeader = `Basic ${Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64')}`

    console.log('[JIRA TEST] Auth header created, making API request...')

    // Test with v2 API first
    try {
      console.log(`[JIRA TEST] Trying v2 API: ${normalizedUrl}/rest/api/2/project`)
      const response = await testClient.get(`${normalizedUrl}/rest/api/2/project`, {
        headers: {
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        timeout: 10000
      })

      const projects = Array.isArray(response.data) ? response.data : response.data.values || []
      console.log('[JIRA TEST] v2 API success:', { projectCount: projects.length })

      return {
        success: true,
        projectCount: projects.length,
        message: `Successfully authenticated! Found ${projects.length} project(s)`
      }
    } catch (e: any) {
      console.log('[JIRA TEST] v2 API failed:', {
        status: e.response?.status,
        statusText: e.response?.statusText,
        message: e.message
      })
      console.log('[JIRA TEST] v2 API failed, trying v3 API...')

      // Try v3 API
      try {
        console.log(`[JIRA TEST] Trying v3 API: ${normalizedUrl}/rest/api/3/project/search`)
        const response = await testClient.get(`${normalizedUrl}/rest/api/3/project/search`, {
          headers: {
            'Authorization': authHeader,
            'Accept': 'application/json'
          },
          timeout: 10000
        })

        const projects = response.data.values || []
        console.log('[JIRA TEST] v3 API success:', { projectCount: projects.length })

        return {
          success: true,
          projectCount: projects.length,
          message: `Successfully authenticated! Found ${projects.length} project(s)`
        }
      } catch (v3Error: any) {
        console.error('[JIRA TEST] Both APIs failed:', {
          v2Status: e.response?.status,
          v3Status: v3Error.response?.status,
          message: v3Error.message
        })
        throw v3Error // Throw v3 error as it's the more modern API
      }
    }
  } catch (error: any) {
    console.error('[JIRA TEST] Credential test failed:', {
      status: error.response?.status,
      statusText: error.response?.statusText,
      message: error.message,
      code: error.code
    })

    let errorMessage = error.message || 'Connection failed'
    
    if (error.response?.status === 401) {
      errorMessage = 'Authentication failed: Invalid email or API token. Check your credentials.'
    } else if (error.response?.status === 404) {
      errorMessage = 'Jira instance not found: Check the URL. Example: https://mycompany.atlassian.net'
    } else if (error.response?.status === 403) {
      errorMessage = 'Access forbidden: Your API token may not have sufficient permissions.'
    } else if (error.code === 'ECONNREFUSED') {
      errorMessage = 'Connection refused: Cannot reach the Jira server. Check the URL and your network.'
    } else if (error.code === 'ENOTFOUND') {
      errorMessage = 'Domain not found: The Jira URL appears to be invalid.'
    } else if (error.message?.includes('timeout')) {
      errorMessage = 'Connection timeout: The Jira server took too long to respond.'
    }

    return {
      success: false,
      error: errorMessage,
      projectCount: 0,
      message: `Failed to authenticate: ${errorMessage}`
    }
  }
}

/**
 * Fetch projects with custom credentials
 */
export async function fetchProjectsWithCredentials(
  jiraUrl: string,
  jiraEmail: string,
  jiraApiToken: string
): Promise<JiraProject[]> {
  const { client: testClient, baseUrl: safeJiraUrl } = await createSafeJiraClient(jiraUrl)
  try {
    const authHeader = `Basic ${Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64')}`

    console.log('[JIRA CUSTOM] Fetching projects with custom credentials from:', safeJiraUrl)

    // Use v3 API (Cloud instances only support v3 API)
    try {
      const response = await testClient.get(`${safeJiraUrl}/rest/api/3/project/search`, {
        headers: {
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        params: {
          maxResults: 100,
          expand: 'lead,description'
        },
        timeout: 10000
      })

      console.log('[JIRA CUSTOM] v3 API success:', {
        projectCount: response.data.values?.length || 0,
        total: response.data.total
      })

      const projects = response.data.values || []
      return projects.map((p: any) => ({
        key: p.key,
        id: p.id,
        name: p.name,
        projectTypeKey: p.projectTypeKey || 'software',
        description: p.description || ''
      }))
    } catch (e: any) {
      console.log('[JIRA CUSTOM] v3 API failed, trying v2 API as fallback...')
      
      // Fallback to v2 API (also served by Jira Cloud)
      try {
        const response = await testClient.get(`${safeJiraUrl}/rest/api/2/project`, {
          headers: {
            'Authorization': authHeader,
            'Accept': 'application/json'
          },
          timeout: 10000
        })

        const projects = Array.isArray(response.data) ? response.data : response.data.values || []
        return projects.map((p: any) => ({
          key: p.key,
          id: p.id,
          name: p.name,
          projectTypeKey: p.projectTypeKey || 'software',
          description: p.description || ''
        }))
      } catch (v2Error: any) {
        console.error('[JIRA CUSTOM] Both v3 and v2 APIs failed:', v2Error.message)
        throw e
      }
    }
  } catch (error: any) {
    console.error('[JIRA CUSTOM] Error fetching projects:', error.message)
    throw new Error(`Failed to fetch projects: ${error.message}`)
  }
}

/**
 * Fetch stories with custom credentials
 */
export async function fetchStoriesWithCredentials(
  projectKey: string,
  jiraUrl: string,
  jiraEmail: string,
  jiraApiToken: string
): Promise<JiraUserStory[]> {
  const { client: testClient, baseUrl: safeJiraUrl } = await createSafeJiraClient(jiraUrl)
  try {
    const authHeader = `Basic ${Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64')}`

    console.log('[JIRA CUSTOM] Fetching stories for', projectKey)

    // Handle board-based keys
    if (projectKey.startsWith('BOARD_')) {
      const boardId = projectKey.replace('BOARD_', '')
      const response = await testClient.get(
        `${safeJiraUrl}/rest/agile/1.0/board/${boardId}/issue`,
        {
          headers: {
            'Authorization': authHeader
          },
          params: {
            maxResults: 100,
            fields: '*all'  // Fetch ALL fields including custom fields
          },
          timeout: 10000
        }
      )

      const issues = response.data.issues || []
      return issues.map((issue: any) => {
        // Extract acceptance criteria
        let acceptanceCriteria: string | undefined = undefined
        if (issue.fields.customfield_10056) {
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10056, `customfield_10056 for ${issue.key}`)
        } else if (issue.fields.customfield_10016) {
          acceptanceCriteria = extractTextFromField(issue.fields.customfield_10016, `customfield_10016 for ${issue.key}`)
        }
        return {
          key: issue.key,
          id: issue.id,
          fields: {
            summary: issue.fields.summary,
            description: issue.fields.description,
            status: {
              name: issue.fields.status?.name || 'Unknown'
            },
            reporter: issue.fields.reporter?.displayName || undefined,
            assignee: issue.fields.assignee?.displayName || undefined,
            issuetype: issue.fields.issuetype?.name || undefined,
            priority: issue.fields.priority?.name || undefined,
            created: issue.fields.created || undefined,
            updated: issue.fields.updated || undefined,
            labels: issue.fields.labels || undefined,
            customfield_10056: issue.fields.customfield_10056,
            customfield_10016: issue.fields.customfield_10016,
            acceptanceCriteria: acceptanceCriteria
          }
        }
      })
    }

    // First, try to fetch boards for this project to get board ID
    try {
      const boardsResponse = await testClient.get(
        `${safeJiraUrl}/rest/agile/1.0/board`,
        {
          headers: {
            'Authorization': authHeader
          },
          params: {
            projectKey: projectKey,
            maxResults: 10
          },
          timeout: 10000
        }
      )

      const boards = boardsResponse.data.values || []
      if (boards.length > 0) {
        // Use the first board to fetch issues
        const boardId = boards[0].id
        console.log(`[JIRA CUSTOM] Found board ${boardId} for project ${projectKey}`)

        const issuesResponse = await testClient.get(
          `${safeJiraUrl}/rest/agile/1.0/board/${boardId}/issue`,
          {
            headers: {
              'Authorization': authHeader
            },
            params: {
              maxResults: 100,
              fields: '*all'  // Fetch ALL fields including custom fields
            },
            timeout: 10000
          }
        )

        const issues = issuesResponse.data.issues || []
        console.log(`[JIRA CUSTOM] Fetched ${issues.length} stories from Agile API`)
        return issues.map((issue: any) => {
          // Extract acceptance criteria
          let acceptanceCriteria: string | undefined = undefined
          if (issue.fields.customfield_10056) {
            acceptanceCriteria = extractTextFromField(issue.fields.customfield_10056, `customfield_10056 for ${issue.key}`)
          } else if (issue.fields.customfield_10016) {
            acceptanceCriteria = extractTextFromField(issue.fields.customfield_10016, `customfield_10016 for ${issue.key}`)
          }
          return {
            key: issue.key,
            id: issue.id,
            fields: {
              summary: issue.fields.summary,
              description: issue.fields.description,
              status: {
                name: issue.fields.status?.name || 'Unknown'
              },
              reporter: issue.fields.reporter?.displayName || undefined,
              assignee: issue.fields.assignee?.displayName || undefined,
              issuetype: issue.fields.issuetype?.name || undefined,
              priority: issue.fields.priority?.name || undefined,
              created: issue.fields.created || undefined,
              updated: issue.fields.updated || undefined,
              labels: issue.fields.labels || undefined,
              customfield_10056: issue.fields.customfield_10056,
              customfield_10016: issue.fields.customfield_10016,
              acceptanceCriteria: acceptanceCriteria
            }
          }
        })
      }
    } catch (boardError: any) {
      console.log('[JIRA CUSTOM] Board API failed, trying REST API fallback...')
    }

    // Fallback: Standard project-based query using REST API v3
    console.log(`[JIRA CUSTOM] Falling back to REST API for project ${projectKey}`)
    const response = await testClient.post(
      `${safeJiraUrl}/rest/api/3/search/jql`,
      {
        jql: `project = "${projectKey}" ORDER BY created DESC`,
        fields: ['*all'],
        maxResults: 100,
        startAt: 0
      },
      {
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    )

    const issues = response.data.issues || []
    console.log(`[JIRA CUSTOM] Fetched ${issues.length} stories from REST API`)
    return issues.map((issue: any) => {
      // Extract acceptance criteria
      let acceptanceCriteria: string | undefined = undefined
      if (issue.fields.customfield_10056) {
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10056, `customfield_10056 for ${issue.key}`)
      } else if (issue.fields.customfield_10016) {
        acceptanceCriteria = extractTextFromField(issue.fields.customfield_10016, `customfield_10016 for ${issue.key}`)
      }
      return {
        key: issue.key,
        id: issue.id,
        fields: {
          summary: issue.fields.summary,
          description: issue.fields.description,
          status: {
            name: issue.fields.status?.name || 'Unknown'
          },
          reporter: issue.fields.reporter?.displayName || undefined,
          assignee: issue.fields.assignee?.displayName || undefined,
          issuetype: issue.fields.issuetype?.name || undefined,
          priority: issue.fields.priority?.name || undefined,
          created: issue.fields.created || undefined,
          updated: issue.fields.updated || undefined,
          labels: issue.fields.labels || undefined,
          customfield_10056: issue.fields.customfield_10056,
          customfield_10016: issue.fields.customfield_10016,
          acceptanceCriteria: acceptanceCriteria
        }
      }
    })
  } catch (error: any) {
    console.error('[JIRA CUSTOM] Error fetching stories:', error.message)
    throw new Error(`Failed to fetch stories: ${error.message}`)
  }
}
