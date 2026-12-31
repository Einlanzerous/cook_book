<script setup>
// Search results (COOK-16): /search?q=…, the library's card grid, best match
// first. The header owns the search box and writes ?q=; this view only reads it.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { recipeApi } from '../services/api'
import { plural } from '../services/library'
import RecipeCard from '../components/recipe/RecipeCard.vue'

const route = useRoute()
const query = computed(() => String(route.query.q ?? '').trim())

// `answered` is the query `recipes` belongs to. While the next one is in flight
// the previous results stay up, so typing does not flash an empty page.
const recipes = ref([])
const answered = ref('')
const error = ref('')
let latest = 0

watch(
  query,
  async (q) => {
    const mine = ++latest
    error.value = ''
    if (!q) {
      recipes.value = []
      answered.value = ''
      return
    }
    try {
      const { data } = await recipeApi.search(q)
      if (mine !== latest) return
      recipes.value = data
      answered.value = q
    } catch (e) {
      if (mine !== latest) return
      error.value = e.response?.data?.error || 'Search failed'
    }
  },
  { immediate: true }
)
</script>

<template>
  <section class="pt-6 pb-16">
    <div class="mb-9 flex flex-wrap items-baseline justify-between gap-6 border-t border-ink pt-5">
      <h1 class="min-w-0 break-words font-serif text-[32px] font-normal tracking-[-0.01em] text-ink">
        <template v-if="answered && !error">Results for “{{ answered }}”</template>
        <template v-else>Search</template>
      </h1>
      <p role="status" class="font-mono text-xs text-muted" data-test="count">
        <template v-if="error"></template>
        <template v-else-if="answered">{{ plural(recipes.length, 'recipe') }}</template>
        <template v-else-if="query">Searching…</template>
      </p>
    </div>

    <p v-if="error" role="alert" class="text-danger">{{ error }}</p>
    <p v-else-if="!query" class="text-muted">Type a dish, an ingredient or a cook in the search box.</p>
    <p v-else-if="answered && !recipes.length" class="text-muted">
      Nothing in the book matches. Try fewer words, or <router-link to="/">browse the collection</router-link>.
    </p>
    <div v-else class="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-x-7 gap-y-12" data-test="grid">
      <RecipeCard v-for="recipe in recipes" :key="recipe.id" :recipe="recipe" />
    </div>
  </section>
</template>
