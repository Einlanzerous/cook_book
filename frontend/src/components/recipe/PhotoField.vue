<script setup>
// "Drop a photo, or paste an image URL" (canvas 03, COOK-19). Holds a chosen file
// without sending it: the form uploads on save, so a form that is abandoned leaves
// nothing on the server. `url` is the saved photo or an outside link.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { photosApi } from '../../services/api'
import { PHOTO_TYPES, isStoredPhoto, photoAttrs, photoProblem } from '../../lib/photo'

const url = defineModel('url', { type: String, default: '' })
const file = defineModel('file', { type: Object, default: null })

// Until the server says it stores photos, the field is a link box only.
const canUpload = ref(false)
const maxBytes = ref(0)
onMounted(async () => {
  try {
    const { data } = await photosApi.status()
    canUpload.value = data.enabled === true
    maxBytes.value = data.maxBytes
  } catch {
    // Links still work.
  }
})

const problem = ref('')
const over = ref(false)
const picker = ref(null)

const preview = ref('')
const release = () => preview.value && URL.revokeObjectURL(preview.value)
watch(file, (f) => {
  release()
  preview.value = f ? URL.createObjectURL(f) : ''
}, { immediate: true })
onBeforeUnmount(release)

// A link is shown only once it is a whole one, not while it is being typed.
const shown = computed(() => preview.value || (/^https?:\/\/\S+\.\S+/i.test(url.value) || isStoredPhoto(url.value) ? url.value : ''))
const failed = ref(false)
watch(shown, () => { failed.value = false })

function take(f) {
  if (!f || !canUpload.value) return
  problem.value = photoProblem(f, maxBytes.value)
  if (problem.value) return
  file.value = f
}
function onPick(e) {
  take(e.target.files[0])
  e.target.value = '' // so the same file can be chosen again
}
function onDrop(e) {
  over.value = false
  take(e.dataTransfer?.files[0])
}
function onPaste(e) {
  const f = e.clipboardData?.files?.[0]
  if (!f || !canUpload.value) return // text pastes as usual
  e.preventDefault()
  take(f)
}
function remove() {
  file.value = null
  url.value = ''
  problem.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div
      class="flex min-h-[140px] flex-wrap items-center justify-center gap-6 rounded border border-dashed p-5"
      :class="over ? 'border-fir bg-fir-tint' : 'border-rule-strong'"
      data-test="photo-field"
      @dragover.prevent="over = canUpload"
      @dragleave="over = false"
      @drop.prevent="onDrop"
    >
      <template v-if="shown">
        <div class="photo-placeholder flex aspect-[4/3] w-[180px] shrink-0 items-center justify-center overflow-hidden rounded-sm">
          <span v-if="failed" class="bg-page px-[7px] py-[3px] font-mono text-[11px] text-faint">cannot show it</span>
          <img v-else v-bind="photoAttrs(shown, '180px')" alt="The recipe's photo" class="h-full w-full object-cover" @error="failed = true" />
        </div>
        <div class="flex min-w-0 flex-1 basis-[200px] flex-col items-start gap-2">
          <span class="max-w-full truncate text-sm text-ink-soft">{{ file?.name || (isStoredPhoto(url) ? 'Photo saved with this recipe' : url) }}</span>
          <div class="flex gap-5 text-sm">
            <button v-if="canUpload" type="button" class="text-fir hover:text-fir-dark" @click="picker.click()">Choose another</button>
            <button type="button" class="text-muted hover:text-ink" @click="remove">Remove photo</button>
          </div>
        </div>
      </template>
      <div v-else class="flex w-full max-w-[420px] flex-col items-center gap-3 text-sm text-faint">
        <p v-if="canUpload">
          Drop a photo, <button type="button" class="text-fir underline underline-offset-[3px] hover:text-fir-dark" @click="picker.click()">choose one</button>, or paste an image URL
        </p>
        <p v-else>Paste an image URL</p>
        <input v-model="url" type="url" class="input text-center" placeholder="https://" aria-label="Image link" @paste="onPaste" />
      </div>
      <input ref="picker" type="file" class="hidden" :accept="PHOTO_TYPES.join(',')" aria-label="Photo file" @change="onPick" />
    </div>
    <p v-if="problem" class="text-sm text-danger" role="alert">{{ problem }}</p>
  </div>
</template>
