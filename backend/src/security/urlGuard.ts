/**
 * SSRF guard for user-supplied Jira URLs.
 *
 * Custom-credential endpoints let a caller pass an arbitrary jiraUrl. Without
 * this guard that URL is handed straight to axios, so a caller could target
 * internal services or cloud metadata endpoints (e.g. 169.254.169.254).
 *
 * Mitigation is two-layered:
 *  1. Hostname must literally be a Jira Cloud host (*.atlassian.net) - an
 *     attacker cannot make Atlassian's own DNS resolve to an internal IP.
 *  2. The hostname is still resolved and the resolved IP is validated as
 *     public/routable, then pinned for the actual request via a custom DNS
 *     `lookup`, so a second resolution at connect time (DNS rebinding)
 *     can't substitute a different address after the check passes.
 * Redirects are disabled entirely rather than re-validated per hop.
 */

import axios, { AxiosInstance } from 'axios'
import dns from 'dns'
import { promisify } from 'util'

const dnsLookup = promisify(dns.lookup)

const JIRA_CLOUD_HOST_PATTERN = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+atlassian\.net$/i

export class UnsafeJiraUrlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsafeJiraUrlError'
  }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true
  const [a, b] = parts
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a >= 224) return true // multicast + reserved
  return false
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase()
  if (lower === '::' || lower === '::1') return true // unspecified / loopback
  if (lower.startsWith('::ffff:')) {
    const embedded = lower.slice('::ffff:'.length)
    if (embedded.includes('.')) return isPrivateOrReservedIpv4(embedded)
  }
  const firstHextet = lower.split(':')[0]
  const firstHextetNum = parseInt(firstHextet || '0', 16)
  if ((firstHextetNum & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
  if ((firstHextetNum & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
  return false
}

function isPrivateOrReservedIp(ip: string, family: number): boolean {
  return family === 6 ? isPrivateOrReservedIpv6(ip) : isPrivateOrReservedIpv4(ip)
}

export interface SafeJiraUrl {
  hostname: string
  resolvedIp: string
  family: number
  baseUrl: string
}

export async function assertSafeJiraUrl(rawUrl: string): Promise<SafeJiraUrl> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new UnsafeJiraUrlError('Jira URL is required')
  }

  let normalized = rawUrl.trim()
  if (!normalized.match(/^https?:\/\//)) {
    normalized = `https://${normalized}`
  }

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new UnsafeJiraUrlError('Invalid Jira URL')
  }

  if (parsed.protocol !== 'https:') {
    throw new UnsafeJiraUrlError('Jira URL must use https://')
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeJiraUrlError('Jira URL must not contain embedded credentials')
  }

  if (parsed.port && parsed.port !== '443') {
    throw new UnsafeJiraUrlError('Jira URL must use the default https port')
  }

  const hostname = parsed.hostname.toLowerCase()
  if (!JIRA_CLOUD_HOST_PATTERN.test(hostname)) {
    throw new UnsafeJiraUrlError('Only Jira Cloud hosts (*.atlassian.net) are permitted')
  }

  let address: string
  let family: number
  try {
    const result = await dnsLookup(hostname)
    address = result.address
    family = result.family
  } catch {
    throw new UnsafeJiraUrlError('Could not resolve Jira host')
  }

  if (isPrivateOrReservedIp(address, family)) {
    throw new UnsafeJiraUrlError('Jira host resolves to a non-routable address')
  }

  const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '')

  return {
    hostname,
    resolvedIp: address,
    family,
    baseUrl: `https://${hostname}${pathname}`
  }
}

/**
 * Pins subsequent DNS resolution for a request to the address already
 * validated by assertSafeJiraUrl, so a rebind between check-time and
 * connect-time can't redirect the connection to an internal address.
 * Signature matches what axios's node adapter expects from `config.lookup`.
 */
function pinnedLookup(address: string, family: number) {
  return (_hostname: string, _options: unknown, callback: (err: Error | null, address?: string, family?: number) => void) => {
    callback(null, address, family)
  }
}

/**
 * Validates a user-supplied Jira URL and returns an axios instance whose
 * requests are pinned to the validated IP with redirects disabled, plus the
 * normalized base URL to build request paths from.
 */
export async function createSafeJiraClient(rawUrl: string): Promise<{ client: AxiosInstance; baseUrl: string }> {
  const { resolvedIp, family, baseUrl } = await assertSafeJiraUrl(rawUrl)

  const client = axios.create({
    // @ts-expect-error - `lookup` is supported by axios's node http adapter but not in its TS types
    lookup: pinnedLookup(resolvedIp, family),
    maxRedirects: 0,
    timeout: 15000
  })

  return { client, baseUrl }
}
