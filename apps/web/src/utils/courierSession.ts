const KEY = 'courier-token'
const TTL_MS = 3 * 60 * 60 * 1000
type Session = { token: string; expiresAt: number }
let memorySession: Session | null = null
let initialized = false
let pendingScanOrderId: string | undefined

export function getCourierToken(): string | null {
	if (typeof window === 'undefined') return null
	// Storage only bootstraps this tab. Once set/clear runs, an old readable
	// value must not override it when storage writes or removals have failed.
	if (!initialized) {
		initialized = true
		try {
			const raw = sessionStorage.getItem(KEY)
			if (raw) {
				const parsed: unknown = raw.startsWith('{')
					? JSON.parse(raw)
					: { token: raw, expiresAt: Date.now() + TTL_MS }
				if (parsed && typeof parsed === 'object' && 'token' in parsed && 'expiresAt' in parsed &&
					typeof parsed.token === 'string' && typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt)) {
					memorySession = { token: parsed.token, expiresAt: parsed.expiresAt }
				}
			}
		} catch {
			// Keep authentication usable when private browsing blocks storage.
		}
	}
	if (!memorySession || memorySession.expiresAt <= Date.now()) {
		clearCourierToken()
		return null
	}
	return memorySession.token
}

export function setCourierToken(token: string, orderId?: string): void {
	initialized = true
	pendingScanOrderId = orderId
	memorySession = { token, expiresAt: Date.now() + TTL_MS }
	try { sessionStorage.setItem(KEY, JSON.stringify(memorySession)) } catch { /* memory fallback */ }
}

export function clearCourierToken(): void {
	initialized = true
	memorySession = null
	pendingScanOrderId = undefined
	try { sessionStorage.removeItem(KEY) } catch { /* storage may be unavailable */ }
}

/** Only a completed courier login can resume a scan, once, in this tab. */
export function consumePendingCourierScan(orderId: string): boolean {
	const matches = pendingScanOrderId === orderId
	pendingScanOrderId = undefined
	return matches
}
