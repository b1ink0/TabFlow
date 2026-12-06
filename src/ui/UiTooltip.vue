<script setup lang="ts">
import UTooltip from '@nuxt/ui/components/Tooltip.vue';
import { useMutationObserver, useResizeObserver } from '@vueuse/core';
import { ref, watchPostEffect } from 'vue';

const props = withDefaults(
  defineProps<{ text?: string; disabled?: boolean; onlyWhenTruncated?: boolean }>(),
  { text: '' },
);
const trigger = ref<HTMLElement>();
const truncated = ref(false);
function measure() {
  const label = trigger.value?.querySelector<HTMLElement>('[data-tooltip-label]') ?? trigger.value;
  truncated.value = !!label && label.scrollWidth > label.clientWidth;
}
watchPostEffect(measure);
useResizeObserver(trigger, measure);
useMutationObserver(trigger, measure, { childList: true, characterData: true, subtree: true });
</script>

<template>
  <UTooltip
    :text="text"
    :disabled="disabled || (onlyWhenTruncated && !truncated)"
    :disable-hoverable-content="true"
    :delay-duration="250"
    :content="{ collisionPadding: 12 }"
    :ui="{
      content: 'z-[60] h-auto max-w-[min(20rem,calc(100vw-24px))] py-1.5',
      text: 'min-w-0 whitespace-normal break-words',
    }"
  >
    <span
      v-if="props.onlyWhenTruncated"
      ref="trigger"
      class="block min-w-0 truncate"
      @pointerenter="measure"
      ><slot
    /></span>
    <slot v-else />
  </UTooltip>
</template>
