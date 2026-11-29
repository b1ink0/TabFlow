<script setup lang="ts">
import { onUnmounted, watch } from 'vue';
import { useToast } from '@nuxt/ui/composables/useToast';
import { useWorkspace } from '../../stores/workspace';

const store = useWorkspace();
const toast = useToast();
const NOTICE_DURATION = 6000;
let dismissTimer: number | undefined;
let hoverPause = false;
let hoverBound = false;
// Reka pauses every toast while this window is unfocused. Own the dismissal timer
// so toasts pause only on direct hover and never linger on panel blur.
function bindHoverPause() {
  if (hoverBound) return;
  const viewport = document.querySelector<HTMLElement>('[data-slot="viewport"]');
  if (!viewport) return;
  viewport.addEventListener('mouseenter', () => {
    hoverPause = true;
  });
  viewport.addEventListener('mouseleave', () => {
    hoverPause = false;
  });
  hoverBound = true;
}
function scheduleDismissal(id: string) {
  window.clearTimeout(dismissTimer);
  bindHoverPause();
  const deadline = Date.now() + NOTICE_DURATION;
  const tick = () => {
    if (hoverPause) {
      dismissTimer = window.setTimeout(tick, 500);
      return;
    }
    if (Date.now() >= deadline) {
      toast.remove(id);
      return;
    }
    dismissTimer = window.setTimeout(tick, Math.min(deadline - Date.now(), 500));
  };
  dismissTimer = window.setTimeout(tick, 250);
}
watch(
  () => store.notification,
  (notice) => {
    if (!notice?.message) return;
    const id = notice.error ? `workspace-error-${notice.sequence}` : 'workspace-notice';
    // Progress replaces progress; errors stay independently dismissible.
    toast.add({
      id,
      description: notice.message,
      color: notice.error ? 'error' : 'neutral',
      duration: notice.error ? 0 : NOTICE_DURATION,
      close: { 'aria-label': 'Dismiss notification' },
      ...(notice.action
        ? {
            actions: [
              {
                label: notice.action.label,
                onClick: () => {
                  notice.action?.run();
                  toast.remove(id);
                },
              },
            ],
          }
        : {}),
    });
    if (!notice.error) scheduleDismissal(id);
  },
);
onUnmounted(() => window.clearTimeout(dismissTimer));
</script>

<template><span class="hidden" aria-hidden="true" /></template>
