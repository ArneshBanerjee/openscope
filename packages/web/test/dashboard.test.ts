import { afterAll, expect, test, vi } from 'vitest'

const stored = new Map<string, string>([['openscope.workspace', 'initial']])
vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key), setItem: (key: string, value: string) => stored.set(key, value) })
vi.stubGlobal('window', { addEventListener: vi.fn() })
const { api, fmt, session } = await import('../src/lib.ts')

afterAll(() => vi.unstubAllGlobals())

test('money uses the currency minor unit and handles an unset workspace currency', () => {
  expect(fmt.money(4900, '')).toBe('$49.00')
  expect(fmt.money(4900, 'jpy')).toBe('¥4,900')
  expect(fmt.money(4900, 'kwd')).toContain('4.900')
  expect(fmt.money(150000, 'usd', true)).toBe('$1.5K')
})

test('switching workspaces in another tab leaves the current tab’s API calls scoped', async () => {
  const fetcher = vi.fn(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', fetcher)
  stored.set('openscope.workspace', 'other-tab')
  await api('/api/discovery?days=30')
  expect(fetcher).toHaveBeenLastCalledWith('/api/discovery?days=30', { headers: { 'x-workspace': 'initial' } })
  session.setWorkspace('demo')
  await api('/api/choices?days=30')
  expect(fetcher).toHaveBeenLastCalledWith('/api/choices?days=30', { headers: { 'x-workspace': 'demo' } })
  expect(stored.get('openscope.workspace')).toBe('demo')
})
