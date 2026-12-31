import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json'
  }
})

export const recipeApi = {
  getAll(tag = null, sort = 'createdAt') {
    // "Recently added" order by default (COOK-6 sort=createdAt)
    const params = { sort }
    if (tag) params.tag = tag
    return api.get('/recipes', { params })
  },

  getById(id) {
    return api.get(`/recipes/${id}`)
  },

  create(recipe) {
    return api.post('/recipes', recipe)
  },

  update(id, recipe) {
    return api.put(`/recipes/${id}`, recipe)
  },

  delete(id) {
    return api.delete(`/recipes/${id}`)
  },

  // Random pick (COOK-12). Resolves to { recipe: <recipe|null>, matches }.
  // `exclude` is a list of ids not to return (never the same recipe twice in a row).
  random({ vegetarian = false, maxMinutes = null, exclude = [] } = {}) {
    const params = {}
    if (vegetarian) params.vegetarian = 1
    if (maxMinutes) params.maxMinutes = maxMinutes
    if (exclude.length) params.exclude = exclude.join(',')
    return api.get('/recipes/random', { params })
  },

  search(query) {
    return api.get('/search', { params: { q: query } })
  }
}

export const tagApi = {
  getAll() {
    return api.get('/tags')
  },

  getRecipes(tagName) {
    return api.get(`/tags/${encodeURIComponent(tagName)}/recipes`)
  }
}

export const contributorApi = {
  getAll() {
    return api.get('/contributors')
  },

  getById(id) {
    return api.get(`/contributors/${encodeURIComponent(id)}`)
  },
}

export const importApi = {
  importHelloFresh(url) {
    return api.post('/import/hellofresh', { url })
  },

  // Parse a HelloFresh page without saving it (COOK-10). Resolves to the recipe
  // in create shape; send it to recipeApi.create to confirm.
  previewHelloFresh(url) {
    return api.post('/import/hellofresh/preview', { url })
  }
}

// Who is signed in (COOK-23). Never 401: signed out is { contributor: null }.
export const meApi = {
  get() {
    return api.get('/me')
  },

  // Your own portrait: a url from photosApi.upload, or null to remove it (COOK-19).
  setPortrait(portraitUrl) {
    return api.put('/me/portrait', { portraitUrl })
  }
}

// Stored photos (COOK-19). `status` resolves to { enabled, maxBytes }; `upload`
// sends the file itself and resolves to { url }.
export const photosApi = {
  status() {
    return api.get('/photos')
  },

  upload(file) {
    return api.post('/photos', file, { headers: { 'Content-Type': file.type } })
  }
}

// Build identity (SERV-128 contract: status, version, sha). The Connect screen's
// test card reads it; it needs no session.
export const healthApi = {
  get() {
    return api.get('/health')
  }
}

// Is the MCP listener running, and how many tools each bundle offers (COOK-15, COOK-63).
// Resolves to { enabled: false } or { enabled: true, tools, bundles: { read, write } }.
export const mcpApi = {
  status() {
    return api.get('/mcp/status')
  }
}

// Sign-in lives outside /api: /auth/sso is a full-page navigation (a plain link),
// and sign-out is a bodyless POST.
const authClient = axios.create({ baseURL: '/auth' })
export const authApi = {
  logout() {
    return authClient.post('/logout')
  }
}

export default api
