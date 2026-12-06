<script setup lang="ts">
import { PhSpinnerGap } from '@phosphor-icons/vue';
defineProps<{ active: boolean; overViewport?: boolean }>();
</script>

<template>
  <Transition
    enter-active-class="transition-opacity duration-150 motion-reduce:transition-none"
    leave-active-class="transition-opacity duration-200 motion-reduce:transition-none"
    enter-from-class="opacity-0"
    leave-to-class="opacity-0"
  >
    <div
      v-if="active"
      data-search-overlay
      class="absolute inset-0 z-10 flex flex-col justify-center rounded-md bg-canvas/75"
    >
      <div
        role="status"
        class="flex justify-center text-ink"
        :class="!overViewport && 'sticky top-[40dvh] bottom-[40dvh]'"
      >
        <PhSpinnerGap class="size-6 motion-safe:animate-spin" aria-hidden="true" />
        <span class="sr-only">Searching tabs…</span>
      </div>
    </div>
  </Transition>
</template>
