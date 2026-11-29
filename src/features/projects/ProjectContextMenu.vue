<script setup lang="ts">
import UContextMenu from '@nuxt/ui/components/ContextMenu.vue';
import ExternalClassificationDialog from './ExternalClassificationDialog.vue';
import { useProjectActions } from './project-actions';
import type { Project } from '../../shared/types';

const props = defineProps<{ project: Project }>();
const { items, external, protectFocus } = useProjectActions(() => props.project);
</script>

<template>
  <UContextMenu :items="items" :modal="false" :content="{ onCloseAutoFocus: protectFocus }">
    <slot />
  </UContextMenu>
  <ExternalClassificationDialog
    ref="external"
    hide-trigger
    :initial-scope="`project:${project.id}`"
    label="Classify project externally"
  />
</template>
