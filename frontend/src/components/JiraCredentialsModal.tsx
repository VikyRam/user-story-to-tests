import { useState } from 'react'
import { testJiraCredentials } from '../api'
import '../styles/CredentialsModal.css'

interface JiraCredentialsModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (credentials: any) => void
  isLoading?: boolean
}

interface TestResult {
  success: boolean
  error?: string
  projectCount?: number
  message?: string
}

export function JiraCredentialsModal({ isOpen, onClose, onSuccess, isLoading = false }: JiraCredentialsModalProps) {
  const [credentials, setCredentials] = useState({
    jiraUrl: '',
    jiraEmail: '',
    jiraApiToken: ''
  })
  const [testResult, setTestResult] = useState<TestResult | null>(null)
  const [isTesting, setIsTesting] = useState(false)
  const [hasTestedSuccessfully, setHasTestedSuccessfully] = useState(false)

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setCredentials(prev => ({
      ...prev,
      [name]: value
    }))
    setTestResult(null)
    setHasTestedSuccessfully(false)
  }

  const handleTestCredentials = async () => {
    if (!credentials.jiraUrl || !credentials.jiraEmail || !credentials.jiraApiToken) {
      setTestResult({
        success: false,
        error: 'Please fill in all credential fields',
        message: 'All fields are required'
      })
      return
    }

    // Validate URL format
    const urlTrimmed = credentials.jiraUrl.trim()
    if (!urlTrimmed.includes('.')) {
      setTestResult({
        success: false,
        error: 'Invalid Jira URL format. Example: https://mycompany.atlassian.net',
        message: 'Invalid URL format'
      })
      return
    }

    setIsTesting(true)
    try {
      console.log('[Modal] Testing credentials...')
      const result = await testJiraCredentials(credentials)
      console.log('[Modal] Test result:', result)
      setTestResult(result)
      if (result.success) {
        setHasTestedSuccessfully(true)
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error'
      console.error('[Modal] Test error:', errorMsg)
      setTestResult({
        success: false,
        error: errorMsg,
        message: 'Failed to test credentials'
      })
    } finally {
      setIsTesting(false)
    }
  }

  const handleSaveCredentials = () => {
    if (!hasTestedSuccessfully) {
      setTestResult({
        success: false,
        error: 'Please test credentials first',
        message: 'You must test the credentials before saving'
      })
      return
    }

    onSuccess(credentials)
    resetModal()
  }

  const resetModal = () => {
    setCredentials({
      jiraUrl: '',
      jiraEmail: '',
      jiraApiToken: ''
    })
    setTestResult(null)
    setHasTestedSuccessfully(false)
    onClose()
  }

  if (!isOpen) return null

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <div className="modal-header">
          <h2>Jira Credentials</h2>
          <button className="modal-close" onClick={resetModal} disabled={isLoading}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="form-group">
            <label htmlFor="jiraUrl">Jira Instance URL</label>
            <input
              id="jiraUrl"
              type="text"
              name="jiraUrl"
              placeholder="https://your-domain.atlassian.net"
              value={credentials.jiraUrl}
              onChange={handleInputChange}
              disabled={isLoading || isTesting}
            />
            <small>e.g., https://mycompany.atlassian.net</small>
          </div>

          <div className="form-group">
            <label htmlFor="jiraEmail">Jira Email</label>
            <input
              id="jiraEmail"
              type="email"
              name="jiraEmail"
              placeholder="your-email@example.com"
              value={credentials.jiraEmail}
              onChange={handleInputChange}
              disabled={isLoading || isTesting}
            />
          </div>

          <div className="form-group">
            <label htmlFor="jiraApiToken">Jira API Token</label>
            <input
              id="jiraApiToken"
              type="password"
              name="jiraApiToken"
              placeholder="API Token"
              value={credentials.jiraApiToken}
              onChange={handleInputChange}
              disabled={isLoading || isTesting}
            />
            <small>
              <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noopener noreferrer">
                Get API Token
              </a>
            </small>
          </div>

          {testResult && (
            <div className={`test-result ${testResult.success ? 'success' : 'error'}`}>
              <div className="result-icon">
                {testResult.success ? '✓' : '✕'}
              </div>
              <div className="result-content">
                <p className="result-message">{testResult.message}</p>
                {testResult.error && <p className="result-error">{testResult.error}</p>}
                {testResult.projectCount !== undefined && (
                  <p className="result-info">Found {testResult.projectCount} project(s)</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            className="btn btn-secondary"
            onClick={resetModal}
            disabled={isLoading || isTesting}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={handleTestCredentials}
            disabled={isLoading || isTesting || !credentials.jiraUrl || !credentials.jiraEmail || !credentials.jiraApiToken}
          >
            {isTesting ? 'Testing...' : 'Test Credentials'}
          </button>
          <button
            className="btn btn-success"
            onClick={handleSaveCredentials}
            disabled={isLoading || isTesting || !hasTestedSuccessfully}
          >
            {isLoading ? 'Saving...' : 'Save & Use'}
          </button>
        </div>
      </div>
    </div>
  )
}
