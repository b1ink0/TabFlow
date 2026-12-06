import { nextTick, onUnmounted } from 'vue';
import { useEventListener } from '@vueuse/core';
import type { MoveEvent, DraggableEvent } from 'vue-draggable-plus';
import { useWorkspace } from '../../stores/workspace';
import { workspaceEditBaseline } from '../../shared/workspace/workspace-edits';
import {
  tabTreeDrop,
  tabTreeSectionDrop,
  type TreeDropPosition,
} from '../../shared/tabs/tab-tree-drop';
import { tabDragIndex } from '../../shared/tabs/tab-tree-drag';
import { dragLift, type DragPoint } from '../../ui/drag-lift';
import { dragMarker } from '../../ui/drag-marker';

export function useTabTreeDrag(
  commitOrder: (
    sourceId: string,
    targetId: string,
    position: TreeDropPosition,
    movedIds: string[],
    sectionId?: string,
  ) => void,
) {
  const store = useWorkspace();
  let intent:
    | {
        sourceId: string;
        targetId: string;
        position: TreeDropPosition;
        section?: { id: string; projectId: string; categoryId: string | null };
      }
    | undefined;
  let indicator: HTMLElement | undefined;
  const marker = dragMarker({ local: true });
  let lastPoint: { clientX: number; clientY: number } | undefined;
  let draggedId: string | undefined;
  let index: ReturnType<typeof tabDragIndex> | undefined;
  let frame = 0,
    viewport: HTMLElement | undefined;
  let preview: HTMLElement | null = null;
  let liftedBox: DOMRect | undefined;
  let grabPoint: DragPoint | undefined;
  let lift: ReturnType<typeof dragLift> | undefined;
  useEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Element && event.target.closest('[data-tab-tree-id]'))
        grabPoint = { clientX: event.clientX, clientY: event.clientY };
    },
    { capture: true },
  );
  let lastIndicatorKey = '';
  let refreshIndicator: (() => void) | undefined;
  let needsHitTest = false;
  let cancelled = false;
  function setIndicator(
    node?: HTMLElement,
    position?: TreeDropPosition,
    label = '',
    parent?: HTMLElement,
    edge?: HTMLElement,
  ) {
    const key = node ? `${node.dataset.tabTreeId || node.dataset.sectionId}:${position}` : '';
    if (indicator === node && key === lastIndicatorKey) {
      if (node && position) marker.update(node, position, parent, edge);
      return;
    }
    clear();
    indicator = node;
    lastIndicatorKey = key;
    if (node && position) {
      node.dataset.treeDrop = position;
      node.dataset.treeDropLabel = label;
      refreshIndicator = () => marker.update(node, position, parent, edge);
      refreshIndicator();
    }
  }
  function tick() {
    frame = 0;
    if (!draggedId || !lastPoint || !store.draggingTabs) return;
    preview ||= document.querySelector<HTMLElement>('.tab-drag-preview[data-tab-tree-id]');
    let scrolled = false;
    if (viewport) {
      const rect = viewport.getBoundingClientRect();
      let bottom = Math.min(rect.bottom, innerHeight);
      for (const footer of document.querySelectorAll('[data-tabflow-sticky-footer]')) {
        const box = footer.getBoundingClientRect();
        if (box.width && box.left < rect.right && box.right > rect.left && box.top > rect.top)
          bottom = Math.min(bottom, box.top);
      }
      const top = Math.max(0, rect.top),
        zone = 48;
      const velocity =
        lastPoint.clientY > bottom - zone
          ? Math.min(18, (lastPoint.clientY - bottom + zone) / 3)
          : lastPoint.clientY < top + zone
            ? -Math.min(18, (top + zone - lastPoint.clientY) / 3)
            : 0;
      if (lastPoint.clientX >= rect.left && lastPoint.clientX <= rect.right && velocity) {
        const previous = viewport.scrollTop;
        viewport.scrollTop += velocity;
        scrolled = previous !== viewport.scrollTop;
      }
    }
    if (needsHitTest || scrolled) chooseTarget(draggedId, lastPoint);
    if (preview && lift) {
      lift(preview, lastPoint);
      liftedBox = preview.getBoundingClientRect();
    }
    needsHitTest = false;
    if (scrolled) frame = requestAnimationFrame(tick);
  }
  useEventListener(
    document,
    'pointermove',
    (event) => {
      lastPoint = { clientX: event.clientX, clientY: event.clientY };
      if (store.draggingTabs) {
        needsHitTest = true;
        if (draggedId && !frame) frame = requestAnimationFrame(tick);
      }
    },
    { capture: true },
  );
  function clear() {
    marker.clear();
    indicator?.removeAttribute('data-tree-drop');
    indicator?.removeAttribute('data-tree-drop-label');
    indicator = undefined;
    lastIndicatorKey = '';
    refreshIndicator = undefined;
  }
  function cancel() {
    if (!draggedId) return;
    cancelled = true;
    intent = undefined;
    draggedId = undefined;
    index = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    clear();
  }
  useEventListener(window, 'blur', cancel);
  useEventListener(document, 'pointercancel', cancel);
  useEventListener(document, 'keydown', (event) => {
    if (event.key === 'Escape') {
      cancel();
    }
  });
  function start(event: DraggableEvent) {
    cancelled = false;
    intent = undefined;
    preview = null;
    liftedBox = undefined;
    const box = event.item.getBoundingClientRect();
    marker.setHeight(box.height);
    lift = dragLift(
      event.item,
      grabPoint || { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 },
      false,
    );
    draggedId = event.item.dataset.tabTreeId;
    index = store.app && draggedId ? tabDragIndex(store.app, draggedId) : undefined;
    viewport = event.from.closest<HTMLElement>('[data-reka-scroll-area-viewport]') || undefined;
    while (viewport && viewport.scrollHeight <= viewport.clientHeight + 1)
      viewport =
        viewport.parentElement?.closest<HTMLElement>('[data-reka-scroll-area-viewport]') ||
        undefined;
    clear();
    store.draggingTabs = true;
    if (lastPoint) {
      needsHitTest = true;
      frame = requestAnimationFrame(tick);
    }
  }
  function move(event: MoveEvent, pointer: Event) {
    if (!store.tabTreeMode) return true;
    const sourceId = event.dragged.dataset.tabTreeId;
    const point =
      pointer instanceof MouseEvent
        ? pointer
        : pointer instanceof TouchEvent
          ? pointer.touches[0]
          : lastPoint;
    if (sourceId && point) {
      lastPoint = { clientX: point.clientX, clientY: point.clientY };
      needsHitTest = true;
      if (!frame) frame = requestAnimationFrame(tick);
    }
    return false;
  }
  function chooseTarget(sourceId: string, point: { clientX: number; clientY: number }) {
    if (intent && marker.contains(point)) {
      refreshIndicator?.();
      return;
    }
    intent = undefined;
    const element = document.elementFromPoint(point.clientX, point.clientY);
    let row = element?.closest<HTMLElement>('[data-tab-tree-id]');
    let targetId = row?.dataset.tabTreeId;
    const sideways = Boolean(grabPoint && point.clientX < grabPoint.clientX - 36);
    if (store.tabTreeMode && sideways && row && targetId === sourceId) {
      const list = row.parentElement;
      let parent = index?.records.get(sourceId)?.parent;
      while (parent) {
        const visible = list?.querySelector<HTMLElement>(
          `[data-tab-tree-id="${CSS.escape(parent)}"]`,
        );
        if (visible) {
          row = visible;
          targetId = parent;
        }
        parent = index?.records.get(parent)?.parent;
      }
    }
    if (!row || !targetId) {
      const section = element?.closest<HTMLElement>(
        '[data-category-drop], [data-section-id][data-project-id]',
      );
      const sectionId = section?.dataset.categoryDrop || section?.dataset.sectionId;
      if (section?.dataset.projectId && sectionId && store.app) {
        try {
          const destination = {
            id: sectionId,
            projectId: section.dataset.projectId,
            categoryId: section.dataset.categoryId || null,
          };
          if (!index?.validSection(destination.projectId, destination.categoryId)) {
            setIndicator();
            return;
          }
          intent = { sourceId, targetId: '', position: 'root', section: destination };
          setIndicator(
            section,
            'inside',
            'Move into category',
            undefined,
            section.querySelector<HTMLElement>('header, [data-category-empty]') || section,
          );
        } catch {
          /* Invalid section drops do not commit. */
        }
      }
      if (!intent) setIndicator();
      return;
    }
    if (!store.tabTreeMode || sourceId === targetId) {
      setIndicator();
      return;
    }
    const rect = row.getBoundingClientRect();
    const fraction = (point.clientY - rect.top) / rect.height;
    const icon = row.querySelector('[data-tab-tree-icon]')?.getBoundingClientRect();
    const position: TreeDropPosition =
      sideways || (icon && point.clientX < icon.left - 8)
        ? 'root'
        : fraction < 0.25
          ? 'before'
          : fraction > 0.75
            ? 'after'
            : 'inside';
    try {
      if (!store.app) return;
      if (!index?.validTarget(targetId, position)) {
        setIndicator();
        return;
      }
      intent = { sourceId, targetId, position };
      const list = row.parentElement;
      const rowFor = (id: string) =>
        list?.querySelector<HTMLElement>(`[data-tab-tree-id="${CSS.escape(id)}"]`) || undefined;
      const parentId = index.records.get(targetId)?.parent;
      const parent =
        position === 'inside'
          ? row
          : position !== 'root' && parentId
            ? rowFor(parentId)
            : undefined;
      let edge = row;
      if (position !== 'before') {
        const family = new Set([targetId]);
        let next = row.nextElementSibling;
        while (
          next instanceof HTMLElement &&
          next.dataset.tabTreeId &&
          family.has(index.records.get(next.dataset.tabTreeId)?.parent || '')
        ) {
          family.add(next.dataset.tabTreeId);
          if (!index.moved.has(next.dataset.tabTreeId)) edge = next;
          next = next.nextElementSibling;
        }
      }
      setIndicator(
        row,
        position,
        position === 'inside'
          ? 'Nest inside'
          : position === 'before'
            ? 'Move above'
            : position === 'after'
              ? 'Move below'
              : 'Move to root',
        parent,
        edge,
      );
    } catch {
      // Invalid targets have no drop indicator and cannot commit a partial move.
    }
  }
  function animateLanding(event: DraggableEvent, sourceId: string) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
    const area = event.from.closest('[data-reka-scroll-area-viewport]') ?? document;
    const selector = '[data-tab-tree-id]:not(.tab-drag-preview)';
    const rows = () => area.querySelectorAll<HTMLElement>(selector);
    const before = new Map<string, DOMRect>();
    for (const row of rows()) {
      const box = row.getBoundingClientRect();
      if (box.bottom > 0 && box.top < innerHeight) before.set(row.dataset.tabTreeId!, box);
    }
    if (liftedBox) before.set(sourceId, liftedBox);
    return async () => {
      await nextTick();
      const moves = [...rows()].flatMap((row) => {
        const id = row.dataset.tabTreeId!;
        const start = before.get(id);
        if (!start) return [];
        const end = row.getBoundingClientRect();
        const x = start.x - end.x,
          y = start.y - end.y;
        return Math.abs(x) + Math.abs(y) < 1 && id !== sourceId ? [] : [{ row, id, x, y }];
      });
      for (const { row, id, x, y } of moves) {
        row.animate(
          [
            { transform: `translate(${x}px,${y}px)`, opacity: id === sourceId ? 0.78 : 1 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 180, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' },
        );
        row.dispatchEvent(new Event('tab-drop-motion', { bubbles: true }));
      }
    };
  }
  async function end(event: DraggableEvent) {
    if (draggedId && lastPoint) chooseTarget(draggedId, lastPoint);
    cancelAnimationFrame(frame);
    frame = 0;
    const land = intent && !cancelled && animateLanding(event, intent.sourceId);
    store.draggingTabs = false;
    store.suppressTabClicksUntil = Date.now() + 400;
    clear();
    const drop = intent;
    draggedId = undefined;
    index = undefined;
    viewport = undefined;
    intent = undefined;
    if (cancelled) return true;
    if (!store.tabTreeMode && !drop) return false;
    if (!drop || event.item.dataset.tabTreeId !== drop.sourceId) return true;
    await store.run(async () => {
      if (!store.app) return;
      const plan = drop.section
        ? tabTreeSectionDrop(
            store.app,
            drop.sourceId,
            drop.section.projectId,
            drop.section.categoryId,
          )
        : tabTreeDrop(store.app, drop.sourceId, drop.targetId, drop.position);
      await store.saveTabDrop(
        {
          kind: 'workspace_edits',
          summary: drop.position === 'inside' ? 'Nest tab branch' : 'Move tab branch',
          edits: plan.edits.map((edit) => ({
            edit,
            before: workspaceEditBaseline(store.app!, edit),
          })),
        },
        () => {
          commitOrder(drop.sourceId, drop.targetId, drop.position, plan.movedIds, drop.section?.id);
          if (plan.parentRecordId)
            store.collapsedBranches = store.collapsedBranches.filter(
              (id) => id !== plan.parentRecordId,
            );
          if (land) void land();
        },
      );
    });
    return true;
  }
  onUnmounted(() => {
    cancelAnimationFrame(frame);
    clear();
  });
  return { start, move, end };
}
