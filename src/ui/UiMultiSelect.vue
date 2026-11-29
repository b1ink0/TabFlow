<script setup lang="ts">
import { computed } from 'vue';
import USelectMenu from '@nuxt/ui/components/SelectMenu.vue';

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    items: Array<{ label: string; value: string }>;
    placeholder?: string;
  }>(),
  { placeholder: undefined },
);
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();
const labels = computed(() =>
  props.modelValue.map((value) => props.items.find((item) => item.value === value)?.label || value),
);
</script>

<template>
  <USelectMenu
    :model-value="modelValue"
    multiple
    value-key="value"
    :placeholder="placeholder"
    :items="items"
    :search-input="{ placeholder: 'Search…', ui: { base: 'rounded-md px-2.5' } }"
    :ui="{
      content: 'z-50 min-w-48 max-w-[calc(100vw-24px)] bg-overlay ring-line-strong p-1',
      item: 'flex items-center gap-2 min-h-9 rounded-md before:rounded-md text-[13px] my-0.5',
      itemWrapper: 'min-w-0 flex-1',
      itemLabel: 'min-w-0 truncate leading-5',
      itemTrailing: 'relative flex size-4 shrink-0 items-center justify-center self-center',
    }"
    @update:model-value="(value: string[]) => emit('update:modelValue', value)"
  >
    <template #default>
      <span v-if="labels.length" class="flex min-w-0 flex-wrap items-center gap-1">
        <span
          v-for="label in labels.slice(0, 2)"
          :key="label"
          class="max-w-24 truncate rounded bg-raised px-1.5 py-0.5 text-xs"
          >{{ label }}</span
        >
        <span v-if="labels.length > 2" class="text-xs text-muted">+{{ labels.length - 2 }}</span>
      </span>
      <span v-else class="text-xs text-muted">{{ placeholder || 'All' }}</span>
    </template>
  </USelectMenu>
</template>
