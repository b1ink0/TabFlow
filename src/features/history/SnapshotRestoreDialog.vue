<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import {
  PhClock as Clock3,
  PhArrowCounterClockwise as RotateCcw,
  PhCopy as Copy,
} from '@phosphor-icons/vue';
import UiButton from '../../ui/UiButton.vue';
import UiSearchInput from '../../ui/UiSearchInput.vue';
import UiScrollArea from '../../ui/UiScrollArea.vue';
import UiLoadMore from '../../ui/UiLoadMore.vue';
import EmptyState from '../../ui/EmptyState.vue';
import { useWorkspace } from '../../stores/workspace';
import { rpc } from '../../shared/rpc';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();
const store = useWorkspace();
const search = ref('');
const shown = ref(30);
const arming = ref<string>();
const snapshots = computed(() =>
  [...(store.app?.snapshots || [])].sort((a, b) => b.createdAt - a.createdAt),
);
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (!query) return snapshots.value;
  return snapshots.value.filter((snapshot) =>
    `${snapshot.label} ${new Date(snapshot.createdAt).toLocaleString()}`
      .toLowerCase()
      .includes(query),
  );
});
const visible = computed(() => filtered.value.slice(0, shown.value));
watch([search, () => props.open], () => {
  arming.value = undefined;
});
watch(search, () => {
  shown.value = 30;
});
async function restore(id: string, newWindows: boolean) {
  await store.run(async () => {
    await rpc('restore', { id, newWindows });
    await store.refresh();
    store.notify('Snapshot restored');
  });
  arming.value = undefined;
  emit('update:open', false);
}
</script>

<template>
  <UModal
    :open="open"
    title="Restore a snapshot"
    description="Pick a saved point to bring back. Tabs that are not part of it stay where they are."
    :ui="{
      content:
        'z-40 w-[min(560px,calc(100vw-32px))] divide-y-0 rounded-xl bg-overlay ring-line-strong',
      header: 'p-4 pb-2 border-0',
      body: 'px-4 py-2 border-0',
      title: 'text-base font-semibold',
      description: 'text-[13px] leading-5 text-muted',
      overlay: 'bg-black/65 z-40',
    }"
    @update:open="(value) => emit('update:open', value)"
  >
    <template #body>
      <div class="flex flex-col gap-3">
        <UiSearchInput
          v-model="search"
          label="Search snapshots"
          placeholder="Search by name or date…"
        />
        <EmptyState
          v-if="!filtered.length"
          title="No matching snapshots"
          description="Try another search, or save a snapshot first."
        />
        <UiScrollArea v-else class="h-[min(50vh,28rem)]" content-class="flex flex-col">
          <article
            v-for="snapshot in visible"
            :key="snapshot.id"
            class="flex flex-wrap items-center gap-4 border-b border-line py-3"
          >
            <Clock3 class="size-4 shrink-0 text-muted" />
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <h3 class="truncate text-xs font-medium">{{ snapshot.label }}</h3>
              <p class="text-xs text-muted">
                {{ new Date(snapshot.createdAt).toLocaleString() }} ·
                {{ snapshot.windowCount }} windows · {{ snapshot.tabCount }} tabs
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <UiButton v-if="arming !== snapshot.id" size="small" @click="arming = snapshot.id"
                ><RotateCcw class="size-3" />Restore</UiButton
              >
              <template v-else>
                <UiButton size="small" variant="ghost" @click="arming = undefined">Cancel</UiButton>
                <UiButton size="small" @click="restore(snapshot.id, false)"
                  ><RotateCcw class="size-3" />Restore now</UiButton
                >
              </template>
              <UiButton
                size="small"
                variant="ghost"
                title="Open this snapshot in new windows"
                @click="restore(snapshot.id, true)"
                ><Copy class="size-3" />As copy</UiButton
              >
            </div>
          </article>
          <UiLoadMore
            v-if="filtered.length > shown"
            :remaining="filtered.length - shown"
            @load="shown += 30"
          />
        </UiScrollArea>
      </div>
    </template>
  </UModal>
</template>
