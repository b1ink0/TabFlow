<script setup lang="ts">
import { PhPlus } from '@phosphor-icons/vue';
import UiButton from './UiButton.vue';

defineProps<{ label: string }>();
</script>

<template>
  <UiButton
    variant="ghost"
    class="min-h-[46px] w-full justify-start px-2 text-muted max-sm:min-h-[46px] focus-visible:[outline-offset:-3px]"
    :aria-label="label"
    :title="label"
  >
    <PhPlus aria-hidden="true" class="size-4 shrink-0" />
    <span>New tab</span>
  </UiButton>
</template>
