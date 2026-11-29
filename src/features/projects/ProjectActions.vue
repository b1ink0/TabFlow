<script setup lang="ts">
import { PhDotsThree } from '@phosphor-icons/vue';
import { watch } from 'vue';
import type { ContextMenuItem } from '@nuxt/ui/components/ContextMenu.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import UiButton from '../../ui/UiButton.vue';
import ExternalClassificationDialog from './ExternalClassificationDialog.vue';
import { useProjectActions } from './project-actions';
import type { Project } from '../../shared/types';
const props = defineProps<{ project: Project; label?: string; onAddCategory?: () => void }>();
const emit = defineEmits<{ 'menu-items': [items: ContextMenuItem[]] }>();
const { items, external, protectFocus } = useProjectActions(
  () => props.project,
  props.onAddCategory ? () => props.onAddCategory?.() : undefined,
);
watch(items, (value) => emit('menu-items', value), { immediate: true });
</script>

<template>
  <UDropdownMenu :items="items" :content="{ onCloseAutoFocus: protectFocus }"
    ><UiButton
      square
      size="small"
      variant="ghost"
      :aria-label="label || `Project actions for ${project.name}`"
      :title="label || `Project actions for ${project.name}`"
      ><PhDotsThree class="size-4" /></UiButton
  ></UDropdownMenu>
  <ExternalClassificationDialog
    ref="external"
    hide-trigger
    :initial-scope="`project:${project.id}`"
    label="Classify project externally"
  />
</template>
