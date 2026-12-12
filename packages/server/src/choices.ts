import { choiceReport } from '@openscope/core'
import type { Hono } from 'hono'
import type { AppContext } from './app.ts'

export const registerChoices = (app: Hono, ctx: AppContext) => {
  app.get('/api/choices', (c) => {
    const { from, to } = ctx.windowOf(c)
    const site = c.req.query('site')
    const ids = ctx.store.sites(ctx.workspaceOf(c)).map((s) => s.id).filter((id) => !site || id === site)
    const events = ctx.store.events(ids, from, to, 'choice')
    return c.json(choiceReport(events, { task: c.req.query('task'), segment: c.req.query('segment') }))
  })
}
