// COOK-16: the header field, "/" and the results view, together.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

vi.mock('../services/api', () => ({
  meApi: { get: vi.fn() },
  authApi: { logout: vi.fn() },
  recipeApi: { getAll: vi.fn(), search: vi.fn() },
  tagApi: { getAll: vi.fn() }
}))

import AppHeader from '../components/layout/AppHeader.vue'
import SearchView from './SearchView.vue'
import { meApi, recipeApi } from '../services/api'

const dish = (id, title) => ({ id, title, tags: [], totalMinutes: 30, servings: 2, sourceLabel: null, contributor: { id: 'c', name: 'Grandma Ada' } })

let wrapper
async function mountAt(path, results = SearchView) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<p>home</p>' } },
      { path: '/search', component: results },
      { path: '/recipe/:id', component: { template: '<p>recipe</p>' } },
      { path: '/contributors', component: { template: '<p>cooks</p>' } },
      { path: '/connect', component: { template: '<p>connect</p>' } }
    ]
  })
  router.push(path)
  await router.isReady()
  wrapper = mount({ components: { AppHeader }, template: '<div><AppHeader /><router-view /></div>' }, { global: { plugins: [createPinia(), router] }, attachTo: document.body })
  await flushPromises()
  const field = wrapper.find('#global-search')
  const submit = async (q) => {
    await field.setValue(q)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
  }
  return { router, field, submit }
}

beforeEach(() => {
  vi.resetAllMocks()
  meApi.get.mockResolvedValue({ data: { contributor: null, signInAvailable: false } })
  recipeApi.search.mockResolvedValue({ data: [dish('1', 'Chowder'), dish('2', 'Peppers')] })
})
afterEach(() => wrapper.unmount())

describe('search', () => {
  it('"/" focuses the field, but types a slash inside a text field', async () => {
    const { field } = await mountAt('/')
    expect(document.activeElement).not.toBe(field.element)
    const press = (target) => {
      const e = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
      target.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(press(document.body)).toBe(true)
    expect(document.activeElement).toBe(field.element)
    expect(press(field.element)).toBe(false)
  })

  it('goes from any page to the results, in the order the server ranked them', async () => {
    const { router, submit } = await mountAt('/contributors')
    await submit('Grandma Ada')
    expect(router.currentRoute.value.fullPath).toBe('/search?q=Grandma+Ada')
    expect(recipeApi.search).toHaveBeenCalledWith('Grandma Ada')
    expect(wrapper.find('h1').text()).toBe('Results for “Grandma Ada”')
    expect(wrapper.find('[data-test="count"]').text()).toBe('2 recipes')
    expect(wrapper.findAll('[data-test="grid"] h3').map((h) => h.text())).toEqual(['Chowder', 'Peppers'])
  })

  it('a shared link fills the field; leaving the results empties it', async () => {
    const { router, field } = await mountAt('/search?q=leek')
    expect(field.element.value).toBe('leek')
    await router.push('/')
    expect(field.element.value).toBe('')
  })

  it('refining a search replaces its history entry, so Back leaves it', async () => {
    const { router, submit } = await mountAt('/contributors')
    await submit('lee')
    await submit('leek')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/contributors')
  })

  it('keeps what was typed while the results view was still loading, and searches it', async () => {
    let loaded
    const { router, field, submit } = await mountAt('/', () => new Promise((r) => { loaded = () => r(SearchView) }))
    await submit('chicken')
    await field.setValue('chicken thighs')
    loaded()
    await flushPromises()
    expect(field.element.value).toBe('chicken thighs')
    await vi.waitFor(() => expect(router.currentRoute.value.query.q).toBe('chicken thighs'))
    await flushPromises()
    expect(recipeApi.search).toHaveBeenLastCalledWith('chicken thighs')
  })

  it('clearing the field goes home', async () => {
    const { router } = await mountAt('/search?q=leek')
    await wrapper.find('[aria-label="Clear search"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('a slow answer to an older query never replaces a newer one', async () => {
    let slow
    recipeApi.search.mockImplementation((q) => q === 'l' ? new Promise((r) => { slow = r }) : Promise.resolve({ data: [dish('9', 'Leek tart')] }))
    const { submit } = await mountAt('/')
    await submit('l')
    await submit('leek')
    slow({ data: [dish('1', 'Lentils')] })
    await flushPromises()
    expect(wrapper.findAll('[data-test="grid"] h3').map((h) => h.text())).toEqual(['Leek tart'])
  })

  it('says so when nothing matches, and when the search fails', async () => {
    recipeApi.search.mockResolvedValueOnce({ data: [] })
    const { submit } = await mountAt('/search?q=zzz')
    expect(wrapper.text()).toContain('Nothing in the book matches')
    recipeApi.search.mockRejectedValueOnce({ response: { data: { error: '"q" is too long' } } })
    await submit('yyy')
    expect(wrapper.find('[role="alert"]').text()).toBe('"q" is too long')
    expect(wrapper.text()).not.toContain('Nothing in the book matches')
  })
})
