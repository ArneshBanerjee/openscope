import type { StoredEvent } from './events.ts'
import type { Session } from './journey.ts'

const code = (value?: string) => value && /^[a-z]{3}$/i.test(value) ? value.toLowerCase() : undefined

/** Only an unlabelled payment inherits the workspace currency. No exchange rate is assumed. */
export const paymentAmounts = (paid: readonly StoredEvent[], workspaceCurrency?: string) => {
  const amounts: Record<string, number> = {}
  const preferred = code(workspaceCurrency)
  for (const p of paid) {
    const currency = code(p.currency) ?? preferred ?? 'usd'
    amounts[currency] = (amounts[currency] ?? 0) + (p.amount ?? 0)
  }
  const currency = preferred ?? Object.keys(amounts)[0]
  return {
    revenueByCurrency: amounts,
    ...(currency && paid.length ? { currency } : {}),
    revenue: currency ? amounts[currency] ?? 0 : 0,
  }
}

/** One reporting currency across a window, chosen before splitting into agents or intents. */
export const currencyOf = (preferred: string, sessions: readonly Session[]): string => {
  const requested = code(preferred)
  if (requested) return requested
  const counts = new Map<string, number>()
  for (const s of sessions) if (s.currency) counts.set(s.currency, (counts.get(s.currency) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'usd'
}

export const revenueIn = (s: Session, currency: string) => s.revenueByCurrency[currency] ?? 0

export const revenueTotals = (sessions: readonly Session[], preferred: string, requested?: string) => {
  const primary = currencyOf(preferred, sessions)
  const totals = new Map<string, { currency: string; total: number; paying: number }>()
  totals.set(primary, { currency: primary, total: 0, paying: 0 })
  for (const s of sessions) {
    for (const [currency, amount] of Object.entries(s.revenueByCurrency)) {
      const item = totals.get(currency) ?? { currency, total: 0, paying: 0 }
      item.total += amount
      if (amount > 0) item.paying++
      totals.set(currency, item)
    }
  }
  const selected = totals.get(code(requested) ?? primary) ?? totals.get(primary)!
  return {
    ...selected,
    primary,
    byCurrency: [...totals.values()],
    perPaying: selected.paying ? selected.total / selected.paying : 0,
  }
}
