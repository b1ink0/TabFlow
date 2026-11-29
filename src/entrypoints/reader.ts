import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import type { PageContent } from '../shared/types';
export default defineUnlistedScript(() => {
  if (globalThis.__tabloomReader) return;
  // Unsaved input follows the classic suspender model: a trusted typing signal.
  // HTML defaultValue diffs are not trusted because pages pre-fill inputs programmatically.
  let dirty = false;
  document.addEventListener(
    'input',
    (event) => {
      const target = event.target;
      if (
        event.isTrusted &&
        target instanceof HTMLElement &&
        (target.matches('input,textarea,select,[contenteditable]') || target.isContentEditable)
      )
        dirty = true;
    },
    true,
  );
  // A submitted form is saved work; classic saves clear the typed-input signal.
  document.addEventListener(
    'submit',
    (event) => {
      if (event.isTrusted) dirty = false;
    },
    true,
  );
  globalThis.__tabloomReader = (limit: number): PageContent => {
    const scope = document.querySelector('main,article,[role="main"]') || document.body;
    const clone = scope?.cloneNode(true) as HTMLElement | undefined;
    clone
      ?.querySelectorAll(
        'script,style,noscript,nav,footer,header,input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"]',
      )
      .forEach((n) => n.remove());
    // Muted or autoplaying media does not block suspension; only real playback does.
    const playing = [...document.querySelectorAll<HTMLMediaElement>('video,audio')].some(
      (m) => !m.paused && !m.ended && !m.muted,
    );
    return {
      title: document.title,
      description:
        document
          .querySelector<HTMLMetaElement>('meta[name="description"]')
          ?.content?.slice(0, 1200) || '',
      headings: [...document.querySelectorAll('h1,h2,h3')]
        .slice(0, 25)
        .map((n) => n.textContent?.trim().slice(0, 200) || ''),
      text: (clone?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, limit),
      capturedAt: Date.now(),
      url: location.href,
      scroll: scrollY,
      dirty,
      playing,
    };
  };
});
