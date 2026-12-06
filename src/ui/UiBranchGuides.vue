<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { useEventListener, useMutationObserver, useResizeObserver } from '@vueuse/core';

const props = withDefaults(defineProps<{ variant?: 'tab' | 'category' }>(), { variant: 'tab' });
const category = computed(() => props.variant === 'category');
const selectors = computed(() =>
  category.value
    ? {
        row: '[data-cat-tree-id]',
        icon: '[data-cat-tree-icon]',
        id: 'catTreeId',
        parent: 'catTreeParent',
      }
    : {
        row: '[data-tab-tree-id]',
        icon: '[data-tab-tree-icon]',
        id: 'tabTreeId',
        parent: 'tabTreeParent',
      },
);
const svg = ref<SVGSVGElement>();
const target = computed(() => svg.value?.parentElement);
const viewBox = ref('0 0 1 1');
const paths = shallowRef<Array<{ id: string; parentId: string; d: string; color?: string }>>([]);
const families = computed(() => {
  const grouped = new Map<string, typeof paths.value>();
  for (const path of paths.value) {
    const family = grouped.get(path.parentId) || [];
    family.push(path);
    grouped.set(path.parentId, family);
  }
  return [...grouped].map(([id, children]) => ({ id, children }));
});
const hovered = ref<string>(),
  focused = ref<string>();
const highlighted = computed(() => {
  const selected = hovered.value || focused.value;
  const parents = new Set<string>();
  const byChild = new Map(paths.value.map((path) => [path.id, path.parentId]));
  let id = selected;
  while (id && !parents.has(id)) {
    parents.add(id);
    id = byChild.get(id);
  }
  return parents;
});
interface Anchor {
  x: number;
  left: number;
  railLeft: number;
  top: number;
  bottom: number;
  parent?: string;
  color?: string;
}
let frame = 0;
function measure() {
  const element = svg.value;
  if (!element?.parentElement) return;
  if (element.classList.contains('invisible')) return;
  const bounds = element.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  viewBox.value = `0 0 ${bounds.width} ${bounds.height}`;
  const { row, icon, id, parent } = selectors.value;
  const nodes = new Map<string, Anchor>();
  const rows = element.parentElement.querySelectorAll<HTMLElement>(row);
  const parentIds = new Set(Array.from(rows, (entry) => entry.dataset[parent]).filter(Boolean));
  for (const entry of rows) {
    if (!entry.dataset[parent] && !parentIds.has(entry.dataset[id])) continue;
    // A flat project has no header; do not mistake its first category for it.
    const marker = entry.querySelector<HTMLElement>(
      category.value ? `:scope > header ${icon}, :scope > div > header ${icon}` : icon,
    );
    if (!marker || !entry.dataset[id]) continue;
    const markerRect = marker.getBoundingClientRect();
    const header = marker.closest('header');
    const expandedMarker =
      category.value && (header?.matches(':hover') || header?.querySelector(':focus-visible'));
    const rect = (
      expandedMarker ? marker.parentElement?.parentElement : marker
    )?.getBoundingClientRect();
    if (!rect?.width || !rect.height) continue;
    nodes.set(entry.dataset[id], {
      x: rect.left + rect.width / 2 - bounds.left,
      left: rect.left - bounds.left,
      railLeft: markerRect.left - bounds.left,
      top: rect.top - bounds.top,
      bottom: rect.bottom - bounds.top,
      parent: entry.dataset[parent],
      color: category.value ? entry.dataset.catTreeColor : undefined,
    });
  }
  const next: Array<{ id: string; parentId: string; d: string; color?: string }> = [];
  const grouped = new Map<string, Array<{ id: string; anchor: Anchor; color?: string }>>();
  for (const [id, child] of nodes) {
    const anchorParent = child.parent ? nodes.get(child.parent) : undefined;
    if (anchorParent) {
      if (child.top <= anchorParent.bottom) continue;
    } else if (!category.value || !child.parent) continue;
    // Tab guides need a rendered parent row. Category guides fall back to a
    // synthetic root when the project header is hidden (horizontal layout).
    const family = grouped.get(child.parent!) || [];
    family.push({ id, anchor: child, color: child.color });
    grouped.set(child.parent!, family);
  }
  for (const [parentId, children] of grouped) {
    if (category.value) {
      const parent = nodes.get(parentId);
      // Keep the rail clear of tab rows; each category colors its own stretch.
      const rail =
        (parent
          ? Math.min(parent.railLeft, ...children.map(({ anchor }) => anchor.railLeft))
          : Math.min(...children.map(({ anchor }) => anchor.railLeft)) - 8) - 4;
      if (parent) {
        const first = children[0]!.anchor;
        const firstY = (first.top + first.bottom) / 2;
        const firstRadius = Math.min(8, (first.left - rail) / 2);
        const shoulderY = parent.bottom + 6;
        const radius = Math.min(8, (parent.x - rail) / 2);
        next.push({
          id: `${parentId}:stem`,
          parentId,
          color: parent.color,
          // The tail reaches 2px into the first bend so the strokes overlap
          // and the drop visibly meets the category stretch.
          d: `M ${parent.x} ${parent.bottom} V ${shoulderY - radius} Q ${parent.x} ${shoulderY} ${parent.x - radius} ${shoulderY} H ${rail + radius} Q ${rail} ${shoulderY} ${rail} ${shoulderY + radius} V ${firstY - firstRadius + 2}`,
        });
      }
      const bends = children.map(({ anchor }) => ({
        y: (anchor.top + anchor.bottom) / 2,
        radius: Math.min(8, (anchor.left - rail) / 2),
      }));
      for (const [index, { id, color }] of children.entries()) {
        const childY = bends[index]!.y,
          radius = bends[index]!.radius;
        const endY = bends[index + 1]
          ? bends[index + 1]!.y - bends[index + 1]!.radius + 1
          : childY - radius;
        if (!parent && index === 0) {
          if (children.length > 1) {
            next.push({
              id,
              parentId,
              color,
              d: `M ${children[index]!.anchor.left} ${childY} H ${rail + radius} Q ${rail} ${childY} ${rail} ${childY + radius} V ${endY}`,
            });
          }
          continue;
        }
        next.push({
          id,
          parentId,
          color,
          d: `M ${rail} ${endY} V ${childY - radius} Q ${rail} ${childY} ${rail + radius} ${childY} H ${children[index]!.anchor.left}`,
        });
      }
      continue;
    }
    const parent = nodes.get(parentId)!;
    if (children.length > 1) {
      const rail = Math.min(parent.left, ...children.map(({ anchor }) => anchor.left)) - 4;
      const parentY = parent.bottom;
      const shoulderY = parentY + 6;
      const shoulderRadius = Math.min(4, (parent.x - rail) / 2);
      for (const [index, { id, anchor: child }] of children.entries()) {
        const childY = (child.top + child.bottom) / 2;
        const radius = Math.min(4, (childY - shoulderY) / 4);
        const last = index === children.length - 1;
        next.push({
          id,
          parentId,
          d: last
            ? `M ${parent.x} ${parentY} V ${shoulderY - shoulderRadius} Q ${parent.x} ${shoulderY} ${parent.x - shoulderRadius} ${shoulderY} H ${rail + shoulderRadius} Q ${rail} ${shoulderY} ${rail} ${shoulderY + shoulderRadius} V ${childY - radius} Q ${rail} ${childY} ${rail + radius} ${childY} H ${child.left}`
            : `M ${rail} ${childY - radius} Q ${rail} ${childY} ${rail + radius} ${childY} H ${child.left}`,
        });
      }
      continue;
    }
    const { id, anchor: child } = children[0]!;
    const start = parent.bottom,
      end = child.top;
    const middle = (start + end) / 2;
    const offset = child.x - parent.x;
    const direction = Math.sign(offset);
    const radius = Math.min(4, Math.abs(offset) / 2, (end - start) / 4);
    next.push({
      id,
      parentId,
      d: radius
        ? `M ${parent.x} ${start} V ${middle - radius} Q ${parent.x} ${middle} ${parent.x + direction * radius} ${middle} H ${child.x - direction * radius} Q ${child.x} ${middle} ${child.x} ${middle + radius} V ${end}`
        : `M ${parent.x} ${start} V ${end}`,
    });
  }
  if (
    next.length !== paths.value.length ||
    next.some(
      (path, index) =>
        path.id !== paths.value[index]?.id ||
        path.parentId !== paths.value[index]?.parentId ||
        path.d !== paths.value[index]?.d ||
        path.color !== paths.value[index]?.color,
    )
  )
    paths.value = next;
}
let measureUntil = 0;
function schedule() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame((time) => {
    measure();
    if (time < measureUntil) schedule();
  });
}
useEventListener(target, 'tab-drop-motion', () => {
  measureUntil = performance.now() + 200;
  schedule();
});
useEventListener(target, 'transitionrun', (event) => {
  if (
    !['margin-block-start', 'margin-block-end', 'margin-top', 'margin-bottom'].includes(
      event.propertyName,
    )
  )
    return;
  measureUntil = performance.now() + 200;
  schedule();
});
function rowId(node: EventTarget | null) {
  if (!(node instanceof Element)) return undefined;
  const row = node.closest<HTMLElement>(selectors.value.row);
  return row && target.value?.contains(row) ? row.dataset[selectors.value.id] : undefined;
}
useEventListener(target, 'pointerover', (event) => {
  hovered.value = rowId(event.target);
  if (category.value) schedule();
});
useEventListener(target, 'pointerleave', () => {
  hovered.value = undefined;
  if (category.value) schedule();
});
useEventListener(target, 'focusin', (event) => {
  focused.value = rowId(event.target);
  if (category.value) schedule();
});
useEventListener(target, 'focusout', (event) => {
  focused.value = rowId(event.relatedTarget);
  if (category.value) schedule();
});
useResizeObserver(target, schedule);
useMutationObserver(
  target,
  (changes) => {
    if (changes.some(({ target }) => !svg.value?.contains(target))) schedule();
  },
  {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'class',
      'style',
      'data-tab-tree-id',
      'data-tab-tree-parent',
      'data-drop-slot-before',
      'data-drop-slot-after',
      'data-cat-tree-id',
      'data-cat-tree-parent',
      'data-cat-tree-color',
    ],
  },
);
onMounted(schedule);
onUnmounted(() => cancelAnimationFrame(frame));
</script>
<template>
  <svg
    ref="svg"
    :viewBox="viewBox"
    preserveAspectRatio="none"
    style="border: 0"
    aria-hidden="true"
    data-tab-parent-connectors
    :data-category-guides="category ? '' : undefined"
    class="pointer-events-none absolute inset-0 z-1 size-full overflow-visible fill-none"
  >
    <g
      v-for="family in families"
      :key="family.id"
      class="transition-opacity duration-150 ease-out motion-reduce:transition-none"
      :opacity="
        highlighted.has(family.id)
          ? 1
          : category
            ? 'var(--category-guide-opacity)'
            : 'var(--tree-guide-opacity)'
      "
      :style="{ color: 'var(--tree-guide-color)' }"
    >
      <path
        v-for="path in family.children"
        :key="path.id"
        class="transition-[stroke] duration-150 ease-out motion-reduce:transition-none"
        :data-child-id="path.id"
        :data-parent-id="path.parentId"
        :d="path.d"
        :stroke="
          category
            ? undefined
            : highlighted.has(path.parentId)
              ? 'var(--text-muted)'
              : 'currentColor'
        "
        :style="category ? { stroke: path.color || 'var(--tree-guide-color)' } : undefined"
        :stroke-width="category ? 1.5 : 1.25"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </g>
  </svg>
</template>
