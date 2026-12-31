<script setup>
// Change your own portrait, from your own profile (COOK-19). Renders nothing on a
// server that does not store photos.
import { onMounted, ref } from 'vue'
import { meApi, photosApi } from '../../services/api'
import { PHOTO_TYPES, photoProblem } from '../../lib/photo'
import { isUnauthorized } from '../../lib/draft'

defineProps({ portraitUrl: { type: String, default: null } })
const emit = defineEmits(['changed'])

const enabled = ref(false)
const maxBytes = ref(0)
const busy = ref(false)
const problem = ref('')
const picker = ref(null)

onMounted(async () => {
  try {
    const { data } = await photosApi.status()
    enabled.value = data.enabled === true
    maxBytes.value = data.maxBytes
  } catch {
    // No upload, then.
  }
})

async function save(getUrl) {
  busy.value = true
  problem.value = ''
  try {
    const { data } = await meApi.setPortrait(await getUrl())
    emit('changed', data.portraitUrl)
  } catch (e) {
    problem.value = isUnauthorized(e)
      ? 'Your session expired. Sign in again to change your portrait.'
      : e.response?.data?.error || 'Could not save the portrait'
  } finally {
    busy.value = false
  }
}

function onPick(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  problem.value = photoProblem(file, maxBytes.value)
  if (!problem.value) save(async () => (await photosApi.upload(file)).data.url)
}
</script>

<template>
  <div v-if="enabled" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
    <button type="button" class="text-fir hover:text-fir-dark" :disabled="busy" @click="picker.click()">
      {{ busy ? 'Saving…' : portraitUrl ? 'Change portrait' : 'Add a portrait' }}
    </button>
    <button v-if="portraitUrl && !busy" type="button" class="text-muted hover:text-ink" @click="save(async () => null)">Remove</button>
    <input ref="picker" type="file" class="hidden" :accept="PHOTO_TYPES.join(',')" aria-label="Portrait file" @change="onPick" />
    <p v-if="problem" class="w-full text-danger" role="alert">{{ problem }}</p>
  </div>
</template>
