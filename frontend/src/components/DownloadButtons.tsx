import { GenerateResponse, TestCase } from '../types'
import * as XLSX from 'xlsx'

interface DownloadButtonsProps {
  results: GenerateResponse
  storyTitle: string
}

/**
 * Test case content ultimately originates from Jira issue text run through an
 * LLM, so it's untrusted by the time it reaches export. Spreadsheet apps
 * (Excel, Google Sheets, LibreOffice) treat a cell that starts with
 * =, +, -, or @ as a formula on open - a classic CSV/Excel injection vector.
 * Prefixing with a leading apostrophe forces the value to be read as literal
 * text. See OWASP's CSV Injection guidance.
 */
function sanitizeForSpreadsheet(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`
  }
  return value
}

/**
 * Standard layout: one row per test case, steps combined into a single cell.
 * Easiest to review by eye, matches the on-screen results table.
 */
const STANDARD_HEADERS = ['Test Case ID', 'Title', 'Category', 'Priority', 'Expected Result', 'Steps', 'Test Data']

function buildStandardRows(cases: TestCase[]): string[][] {
  return cases.map((testCase) => [
    testCase.id,
    sanitizeForSpreadsheet(testCase.title),
    testCase.category,
    testCase.priority,
    sanitizeForSpreadsheet(testCase.expectedResult),
    sanitizeForSpreadsheet(testCase.steps.join(' | ')),
    sanitizeForSpreadsheet(testCase.testData || 'N/A')
  ])
}

/**
 * Jira Xray's Test Case Importer expects one row per manual test STEP, with
 * rows for the same test grouped by a shared Test Case Identifier (TCID) -
 * see https://docs.getxray.app/display/XRAY/Importing+Manual+Tests+using+Test+Case+Importer.
 * Our data model has one testData/expectedResult per test case rather than
 * per step, so those are repeated on every step row (Test Data) or attached
 * to the final step only (Expected Result, since it represents the outcome
 * after completing all actions).
 */
const XRAY_HEADERS = ['TCID', 'Test Summary', 'Test Type', 'Priority', 'Labels', 'Action', 'Data', 'Expected Result']

function buildXrayRows(cases: TestCase[]): string[][] {
  const rows: string[][] = []
  cases.forEach((testCase: TestCase) => {
    const steps = testCase.steps.length > 0 ? testCase.steps : ['']
    steps.forEach((step, index) => {
      const isLastStep = index === steps.length - 1
      rows.push([
        testCase.id,
        sanitizeForSpreadsheet(testCase.title),
        'Manual',
        testCase.priority,
        testCase.category,
        sanitizeForSpreadsheet(step),
        sanitizeForSpreadsheet(testCase.testData || ''),
        isLastStep ? sanitizeForSpreadsheet(testCase.expectedResult) : ''
      ])
    })
  })
  return rows
}

function downloadTextFile(content: string, mimeType: string, filename: string): void {
  const dataUri = new Blob([content], { type: mimeType })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(dataUri)
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}

function toCsv(headers: string[], rows: string[][]): string {
  let csv = headers.join(',') + '\n'
  rows.forEach((row) => {
    csv += row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',') + '\n'
  })
  return csv
}

function writeXlsx(headers: string[], rows: string[][], colWidths: number[], filename: string): void {
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Test Cases')
  worksheet['!cols'] = colWidths.map((wch) => ({ wch }))
  XLSX.writeFile(workbook, filename)
}

export function DownloadButtons({ results, storyTitle }: DownloadButtonsProps) {
  const generateFileName = (suffix: string, format: string): string => {
    const timestamp = new Date().toISOString().split('T')[0]
    const sanitizedTitle = storyTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()
    return `${sanitizedTitle}_${suffix}_${timestamp}.${format}`
  }

  const downloadJSON = () => {
    downloadTextFile(JSON.stringify(results, null, 2), 'application/json', generateFileName('testcases', 'json'))
  }

  const downloadStandardCSV = () => {
    const csv = toCsv(STANDARD_HEADERS, buildStandardRows(results.cases))
    downloadTextFile(csv, 'text/csv;charset=utf-8;', generateFileName('testcases', 'csv'))
  }

  const downloadStandardExcel = () => {
    writeXlsx(
      STANDARD_HEADERS,
      buildStandardRows(results.cases),
      [12, 30, 12, 10, 35, 45, 25],
      generateFileName('testcases', 'xlsx')
    )
  }

  const downloadXrayCSV = () => {
    const csv = toCsv(XRAY_HEADERS, buildXrayRows(results.cases))
    downloadTextFile(csv, 'text/csv;charset=utf-8;', generateFileName('xray_testcases', 'csv'))
  }

  const downloadXrayExcel = () => {
    writeXlsx(
      XRAY_HEADERS,
      buildXrayRows(results.cases),
      [12, 30, 12, 10, 12, 40, 25, 35],
      generateFileName('xray_testcases', 'xlsx')
    )
  }

  return (
    <div style={styles.downloadContainer}>
      <h3 style={styles.downloadTitle}>📥 Export Test Cases</h3>
      <div style={styles.buttonGroup}>
        <button
          onClick={downloadJSON}
          style={{ ...styles.downloadBtn, ...styles.jsonBtn }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#2980b9'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#3498db'}
        >
          📄 JSON
        </button>
        <button
          onClick={downloadStandardCSV}
          style={{ ...styles.downloadBtn, ...styles.csvBtn }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#229954'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#27ae60'}
        >
          📊 CSV
        </button>
        <button
          onClick={downloadStandardExcel}
          style={{ ...styles.downloadBtn, ...styles.excelBtn }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#e67e22'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#f39c12'}
        >
          📑 Excel
        </button>
        <button
          onClick={downloadXrayCSV}
          style={{ ...styles.downloadBtn, ...styles.xrayBtn }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#5e3ba5'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#7048bf'}
        >
          🧬 Xray CSV
        </button>
        <button
          onClick={downloadXrayExcel}
          style={{ ...styles.downloadBtn, ...styles.xrayBtn }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#5e3ba5'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#7048bf'}
        >
          🧬 Xray Excel
        </button>
      </div>
      <p style={styles.downloadHint}>
        CSV / Excel: one row per test case, for review. Xray CSV / Xray Excel: one row per step, for importing into Jira Xray's Test Case Importer.
      </p>
    </div>
  )
}

const styles: { [key: string]: React.CSSProperties } = {
  downloadContainer: {
    marginTop: '30px',
    padding: '25px',
    backgroundColor: '#f8f9fa',
    borderRadius: '8px',
    borderTop: '3px solid #3498db',
    textAlign: 'center',
  },
  downloadTitle: {
    marginBottom: '15px',
    color: '#2c3e50',
    fontSize: '18px',
    fontWeight: '600',
  },
  buttonGroup: {
    display: 'flex',
    gap: '12px',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  downloadBtn: {
    padding: '12px 24px',
    borderRadius: '6px',
    border: 'none',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '14px',
    transition: 'all 0.3s ease',
    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
  },
  jsonBtn: {
    backgroundColor: '#3498db',
    color: 'white',
  },
  csvBtn: {
    backgroundColor: '#27ae60',
    color: 'white',
  },
  excelBtn: {
    backgroundColor: '#f39c12',
    color: 'white',
  },
  xrayBtn: {
    backgroundColor: '#7048bf',
    color: 'white',
  },
  downloadHint: {
    marginTop: '12px',
    color: '#666',
    fontSize: '12px',
    fontStyle: 'italic',
  },
}
