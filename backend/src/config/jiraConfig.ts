/**
 * Jira Configuration Module
 * Manages Jira API credentials and connection settings
 */

class JiraConfigManager {
  /**
   * Validate that all required Jira environment variables are set
   */
  private validateEnvironmentVariables(): void {
    const required = ['JIRA_HOST', 'JIRA_EMAIL', 'JIRA_API_TOKEN']
    const missing = required.filter(varName => !process.env[varName])

    if (missing.length > 0) {
      console.warn(
        `[JIRA] Missing environment variables: ${missing.join(', ')}. ` +
        `Jira integration will not work until these are configured in .env file`
      )
    }
  }

  /**
   * Generate Base64-encoded Authorization header
   * Format: Basic base64(email:apiToken)
   */
  private generateAuthHeader(): string {
    const email = process.env.JIRA_EMAIL || ''
    const apiToken = process.env.JIRA_API_TOKEN || ''
    const credentials = `${email}:${apiToken}`
    const encodedCredentials = Buffer.from(credentials).toString('base64')
    return `Basic ${encodedCredentials}`
  }

  /**
   * Get the Authorization header for API requests
   */
  getAuthHeader(): string {
    return this.generateAuthHeader()
  }

  /**
   * Get the Jira host URL
   */
  getHost(): string {
    return process.env.JIRA_HOST || ''
  }

  /**
   * Check if Jira is properly configured
   */
  isConfigured(): boolean {
    const host = process.env.JIRA_HOST
    const email = process.env.JIRA_EMAIL
    const token = process.env.JIRA_API_TOKEN
    
    console.log('[JIRA CONFIG DEBUG]', {
      JIRA_HOST: host ? 'SET' : 'MISSING',
      JIRA_EMAIL: email ? 'SET' : 'MISSING',
      JIRA_API_TOKEN: token ? 'SET' : 'MISSING',
      allSet: !!(host && email && token)
    })
    
    return !!(host && email && token)
  }
}

// Export singleton instance
export const jiraConfig = new JiraConfigManager()
