import { describe, it, expect, vi, beforeEach } from 'vitest'
import dns from 'dns'

vi.mock('dns', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const util = require('util')
  const lookup: any = vi.fn()
  // dns.lookup has a custom util.promisify implementation in Node (resolves
  // {address, family}) - plain mock functions don't get that for free, so
  // this test double has to provide it or promisify(dns.lookup) silently
  // resolves with the wrong shape.
  lookup[util.promisify.custom] = (hostname: string) =>
    new Promise((resolve, reject) => {
      lookup(hostname, (err: Error | null, address?: string, family?: number) => {
        if (err) reject(err)
        else resolve({ address, family })
      })
    })
  return { default: { lookup } }
})

const mockedLookup = dns.lookup as unknown as ReturnType<typeof vi.fn>

async function importFresh() {
  vi.resetModules()
  return import('./urlGuard')
}

describe('urlGuard.assertSafeJiraUrl', () => {
  beforeEach(() => {
    mockedLookup.mockReset()
  })

  it('rejects non-atlassian.net hosts even when publicly routable', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    await expect(assertSafeJiraUrl('https://evil.com')).rejects.toBeInstanceOf(UnsafeJiraUrlError)
  })

  it('rejects raw IP literals used to bypass hostname allowlisting', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    await expect(assertSafeJiraUrl('https://169.254.169.254')).rejects.toBeInstanceOf(UnsafeJiraUrlError)
  })

  it('rejects internal RFC1918 hostnames disguised in the URL', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    await expect(assertSafeJiraUrl('https://10.0.0.5')).rejects.toBeInstanceOf(UnsafeJiraUrlError)
  })

  it('rejects plain http:// even for an atlassian.net host', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    await expect(assertSafeJiraUrl('http://acmecorp.atlassian.net')).rejects.toBeInstanceOf(UnsafeJiraUrlError)
  })

  it('rejects an atlassian.net host that resolves to a private/loopback address (DNS rebinding)', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    mockedLookup.mockImplementation((_host: string, cb: any) => cb(null, '127.0.0.1', 4))
    await expect(assertSafeJiraUrl('https://acmecorp.atlassian.net')).rejects.toBeInstanceOf(UnsafeJiraUrlError)
  })

  it('accepts a valid atlassian.net host that resolves publicly', async () => {
    const { assertSafeJiraUrl } = await importFresh()
    mockedLookup.mockImplementation((_host: string, cb: any) => cb(null, '104.192.140.1', 4))
    const result = await assertSafeJiraUrl('https://acmecorp.atlassian.net')
    expect(result.baseUrl).toBe('https://acmecorp.atlassian.net')
    expect(result.resolvedIp).toBe('104.192.140.1')
  })

  it('rejects URLs with embedded credentials', async () => {
    const { assertSafeJiraUrl, UnsafeJiraUrlError } = await importFresh()
    // secretlint-disable-next-line
    await expect(assertSafeJiraUrl('https://user:pass@acmecorp.atlassian.net')).rejects.toBeInstanceOf(
      UnsafeJiraUrlError
    )
  })
})
