<script setup lang="ts">
import UInput from '@nuxt/ui/components/Input.vue';
import { PhX } from '@phosphor-icons/vue';
import { useTemplateRef } from 'vue';
import UiButton from './UiButton.vue';

defineProps<{ modelValue: string; placeholder?: string; label: string; embedded?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const field = useTemplateRef('field');
function clear() {
  emit('update:modelValue', '');
  field.value?.inputRef?.focus();
}
</script>
<template>
  <UInput
    ref="field"
    :model-value="modelValue"
    type="search"
    icon="i-ph-magnifying-glass-bold"
    :aria-label="label"
    :data-embedded-search="embedded || undefined"
    :placeholder="placeholder"
    color="neutral"
    :variant="embedded ? 'none' : 'outline'"
    class="w-full min-w-0"
    :ui="{
      base: [
        'min-h-9 rounded-md text-[13px]',
        embedded && 'leading-5 py-0 [&::-webkit-search-cancel-button]:appearance-none',
        embedded && modelValue && 'pe-9',
      ],
      trailing: 'pe-1',
    }"
    @update:model-value="$emit('update:modelValue', String($event ?? ''))"
  >
    <template v-if="embedded && modelValue" #trailing>
      <UiButton
        size="small"
        square
        variant="ghost"
        class="size-7 min-h-7 max-sm:size-7 max-sm:min-h-7"
        title="Clear search"
        aria-label="Clear search"
        @click="clear"
        ><PhX aria-hidden="true" class="size-3.5"
      /></UiButton>
    </template>
  </UInput>
</template>

<style scoped>
:deep(input[data-embedded-search]:focus-visible) {
  box-shadow: none;
}
</style>
