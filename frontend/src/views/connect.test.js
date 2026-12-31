/**
 * COOK-41: the Connect screen is public and read-only. It must not wait for a
 * session and must draw no write controls. COOK-15: it shows the URL, client
 * configs and a health test.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('../services/api', () => ({
  meApi: { get: vi.fn() },
  recipeApi: { getById: vi.fn() },
  healthApi: { get: vi.fn() },
  mcpApi: { status: vi.fn() }
}))

import { routes, requireAccess } from '../router'
import { meApi, healthApi, mcpApi } from '../services/api'

describe('Connect screen', () => {
  const route = routes.find((r) => r.path === '/connect')
  const load = async () => mount((await route.component()).default)
  const runTest = async (wrapper) => {
    await wrapper.findAll('button').find((b) => b.text() === 'Test connection').trigger('click')
    await flushPromises()
  }

  beforeEach(() => vi.clearAllMocks())

  it('is not behind any access requirement, so signed out it renders at once', async () => {
    setActivePinia(createPinia())
    expect(route).toBeTruthy()
    expect(route.meta?.needs).toBeUndefined()
    expect(await requireAccess({ meta: route.meta, params: {} })).toBe(true)
    expect(meApi.get).not.toHaveBeenCalled()
  })

  it('renders with no write controls or write links', async () => {
    const wrapper = await load()
    expect(wrapper.text()).toContain('Let your agent cook from the book.')
    expect(wrapper.findAll('input, textarea, select, form')).toHaveLength(0)
    const labels = wrapper.findAll('button').map((b) => b.text())
    expect(labels.filter((l) => /save|add recipe|create|delete|edit/i.test(l))).toEqual([])
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href'))
    expect(hrefs.filter((h) => /\/(create|edit)\b/.test(h || ''))).toEqual([])
  })

  it('shows both bundle URLs, and the config follows the chosen client and bundle', async () => {
    const wrapper = await load()
    const read = 'https://heitan.zerogravity.industries/mcp/commonplace.read'
    const both = `${read}+commonplace.write`
    expect(wrapper.findAll('[data-testid=server-url]').map((e) => e.text())).toEqual([read, both])
    const config = () => wrapper.get('[data-testid=config]').text()
    await wrapper.findAll('[role=tab]')[2].trigger('click')
    expect(config()).toBe(`claude mcp add --transport http commonplace ${read}`)
    await wrapper.findAll('button').find((b) => b.text() === 'Read and file').trigger('click')
    expect(config()).toBe(`claude mcp add --transport http commonplace ${both}`)
  })

  it('says that filing needs a sign-in on the web first', async () => {
    const wrapper = await load()
    expect(wrapper.text()).toContain('file new ones under your name')
    expect(wrapper.findAll('a').map((a) => a.attributes('href'))).toEqual(['/auth/sso?next=%2Fconnect'])
  })

  const HEALTH = { data: { status: 'ok', version: '2.4.1', sha: '1a195d1abcdef' } }

  it('running: shows the app build and the live tool count, and claims nothing about heitan', async () => {
    healthApi.get.mockResolvedValue(HEALTH)
    mcpApi.status.mockResolvedValue({ data: { enabled: true, tools: 4, bundles: { read: 4, write: 1 } } })
    const wrapper = await load()
    expect(wrapper.text()).toContain('Not tested yet')
    await runTest(wrapper)
    expect(wrapper.text()).toContain('Commonplace MCP server is running')
    expect(wrapper.text()).toMatch(/Read tools\s*4 available/)
    expect(wrapper.text()).toMatch(/Write tools\s*1 available/)
    expect(wrapper.text()).toContain('2.4.1')
    expect(wrapper.text()).toContain('1a195d1')
    expect(wrapper.text()).not.toMatch(/Connected/)
  })

  it('off: says MCP not enabled, shows the app is up and no tool count', async () => {
    healthApi.get.mockResolvedValue(HEALTH)
    mcpApi.status.mockResolvedValue({ data: { enabled: false } })
    const wrapper = await load()
    await runTest(wrapper)
    expect(wrapper.text()).toContain('MCP not enabled')
    expect(wrapper.text()).not.toContain('Tools')
    expect(wrapper.text()).not.toContain('running')
    expect(wrapper.text()).toContain('2.4.1')
  })

  it('reports failure when the app does not answer', async () => {
    healthApi.get.mockRejectedValue(new Error('down'))
    mcpApi.status.mockRejectedValue(new Error('down'))
    const wrapper = await load()
    await runTest(wrapper)
    expect(wrapper.text()).toContain('Could not check')
  })

  it('clears the copy timer on unmount', async () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(globalThis, 'clearTimeout')
    const wrapper = await load()
    await wrapper.findAll('button').find((b) => b.text() === 'Copy').trigger('click')
    await flushPromises()
    spy.mockClear()
    wrapper.unmount()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    vi.useRealTimers()
  })
})
