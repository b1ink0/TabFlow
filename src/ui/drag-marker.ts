export function positionDragFeedback(preview: HTMLElement) {
  const feedback = document.querySelector<HTMLElement>('[data-drag-feedback]');
  if (!feedback) return;
  const box = preview.getBoundingClientRect();
  feedback.style.left = `${Math.max(8, box.left)}px`;
  feedback.style.maxWidth = `${Math.min(box.width, innerWidth - 16)}px`;
  const height = feedback.getBoundingClientRect().height;
  feedback.style.top = `${box.bottom + height + 6 <= innerHeight ? box.bottom + 4 : Math.max(4, box.top - height - 4)}px`;
}

export function dragMarker({ local = false } = {}) {
  let marker: HTMLDivElement | undefined;
  let feedback: HTMLDivElement | undefined;
  let anchor: HTMLElement | undefined;
  let gapAttribute = '';
  let gap = 0;
  let frame = 0;
  let animateUntil = 0;
  function clearAnchor() {
    if (gapAttribute) anchor?.removeAttribute(gapAttribute);
    anchor?.style.removeProperty('--tab-drop-size');
  }
  function gapSize(row: HTMLElement, before: boolean) {
    const style = getComputedStyle(row);
    return Number.parseFloat(before ? style.marginBlockStart : style.marginBlockEnd) || 0;
  }
  return {
    setHeight(height: number) {
      gap = height;
    },
    contains(point: { clientX: number; clientY: number }) {
      if (!local || !marker || !anchor || !gapAttribute) return false;
      const row = anchor.getBoundingClientRect();
      const before = gapAttribute === 'data-drop-slot-before';
      const openGap = gapSize(anchor, before);
      const top = before ? row.top - openGap : row.bottom;
      return (
        point.clientX >= row.left &&
        point.clientX <= row.right &&
        point.clientY >= top &&
        point.clientY <= top + openGap
      );
    },
    update(target: HTMLElement, position: string, parent?: HTMLElement, edge = target) {
      marker ||= document.createElement('div');
      marker.className = 'drag-drop-marker';
      marker.setAttribute('aria-hidden', 'true');
      if (local) {
        marker.dataset.localDrop = position;
        const nextAnchor = position === 'before' ? target : edge;
        const nextAttribute =
          position === 'before' ? 'data-drop-slot-before' : 'data-drop-slot-after';
        if (anchor !== nextAnchor || gapAttribute !== nextAttribute) {
          clearAnchor();
          anchor = nextAnchor;
          gapAttribute = nextAttribute;
          anchor.style.setProperty('--tab-drop-size', `${gap}px`);
          anchor.setAttribute(gapAttribute, '');
          animateUntil = matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 0
            : performance.now() + 220;
        }
      } else {
        feedback ||= document.createElement('div');
        feedback.className = 'drag-drop-feedback';
        feedback.dataset.dragFeedback = '';
        feedback.setAttribute('aria-hidden', 'true');
        const action =
          target.dataset.treeDropLabel ||
          {
            before: 'Move above',
            after: 'Move below',
            inside: 'Nest inside',
            root: 'Move to root',
          }[position] ||
          'Move';
        const title = target
          .querySelector('[data-tab-tree-title], [data-reorder-label]')
          ?.textContent?.trim();
        const message = title ? `${action} · ${title}` : action;
        if (feedback.textContent !== message) feedback.textContent = message;
        if (!feedback.isConnected) document.body.appendChild(feedback);
      }
      const render = () => {
        if (!marker) return;
        const inside = position === 'inside';
        const nesting = local && inside && Boolean(parent);
        const edgeBox = edge.getBoundingClientRect();
        const box = local && inside && !nesting ? edgeBox : target.getBoundingClientRect();
        const parentIcon = parent?.querySelector('[data-tab-tree-icon]')?.getBoundingClientRect();
        const icon = target.querySelector('[data-tab-tree-icon]')?.getBoundingClientRect();
        const left = local
          ? nesting
            ? (parentIcon?.right ?? box.left) + 8
            : position === 'root'
              ? box.left + 8
              : Math.max(box.left + 8, (icon?.left ?? box.left) - 4)
          : box.left;
        const openGap = local && anchor ? gapSize(anchor, position === 'before') : 0;
        const top = local
          ? position === 'before'
            ? box.top - openGap
            : edgeBox.bottom
          : inside
            ? box.top
            : position === 'before'
              ? box.top - 1
              : edgeBox.bottom - 1;
        const width = Math.max(0, box.right - left - (local ? 8 : 0));
        const color = 'var(--text-secondary)';
        Object.assign(marker.style, {
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: local ? `${openGap}px` : inside ? `${box.height}px` : '2px',
          border: inside && !local ? `1px solid ${color}` : 'none',
          background: local ? 'var(--bg-raised)' : inside ? 'transparent' : color,
          borderRadius: inside || local ? '6px' : '2px',
        });
        if (!marker.isConnected) document.body.appendChild(marker);
        const preview = document.querySelector<HTMLElement>('.tab-drag-preview');
        if (preview) positionDragFeedback(preview);
        if (local && performance.now() < animateUntil) frame = requestAnimationFrame(render);
      };
      cancelAnimationFrame(frame);
      render();
    },
    clear() {
      cancelAnimationFrame(frame);
      animateUntil = 0;
      clearAnchor();
      anchor = undefined;
      gapAttribute = '';
      marker?.remove();
      marker = undefined;
      feedback?.remove();
      feedback = undefined;
    },
  };
}
