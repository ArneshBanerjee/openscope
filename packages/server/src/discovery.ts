import { discoveryReport } from '@openscope/core'
import type { Hono } from 'hono'
import type { AppContext } from './app.ts'

export const registerDiscovery = (app: Hono, ctx: AppContext) => {
  app.get('/api/discovery', (c) => {
    const workspace = ctx.workspaceOf(c)
    const window = ctx.windowOf(c)
    const { sessions } = ctx.analyzer.analyze(workspace, window, { siteId: c.req.query('site') })
    return c.json(discoveryReport(sessions, ctx.now(), {
      windowEnd: window.to,
      conversionStep: ctx.store.settings(workspace).conversionStep,
      source: c.req.query('source'), page: c.req.query('page'), query: c.req.query('q'),
      outcome: c.req.query('outcome'), offset: Number(c.req.query('offset')) || 0, limit: Number(c.req.query('limit')) || 12,
    }))
  })
}
