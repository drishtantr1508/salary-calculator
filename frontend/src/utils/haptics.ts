export function triggerHaptic(effect: 'click' | 'tick' | 'heavy' = 'click') {
  try {
    const w = window as any;
    let bridge: any = w.AndroidHapticsBridge || w.IOSHapticsBridge;
    if (!bridge) {
      try {
        bridge =
          w.parent?.AndroidHapticsBridge ||
          w.parent?.IOSHapticsBridge ||
          w.top?.AndroidHapticsBridge ||
          w.top?.IOSHapticsBridge;
      } catch {
        // Cross-origin parent access blocked on WebKit; fall through to postMessage
      }
    }

    if (bridge) {
      if (typeof bridge[effect] === 'function') {
        bridge[effect]();
        return;
      }
      if (typeof bridge.performHaptic === 'function') {
        bridge.performHaptic(effect);
        return;
      }
    }

    const msg = { type: 'HAPTIC_TRIGGER', effect };
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(msg, '*');
    }
    if (window.top && window.top !== window && window.top !== window.parent) {
      window.top.postMessage(msg, '*');
    }

    if (navigator?.vibrate) {
      navigator.vibrate(10);
    }
  } catch {
    // Ignore haptic errors on unsupported platforms
  }
}

export function initParentScrollBridge() {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return;

  document.documentElement.dataset.inUtilities = 'true';
  window.parent.postMessage({ type: 'UTILITIES_TOPBAR_SYNC', supported: true }, '*');

  const darkMq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const reportStatusBarTheme = () => {
    const attr = document.documentElement.getAttribute('data-theme');
    const isDark = attr ? attr === 'dark' : Boolean(darkMq?.matches);
    const bg = getComputedStyle(document.body).backgroundColor || (isDark ? '#0f172a' : '#f8fafc');
    window.parent.postMessage({ type: 'UTILITIES_STATUSBAR', color: bg, isDark }, '*');
  };
  reportStatusBarTheme();
  const obs = new MutationObserver(reportStatusBarTheme);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  darkMq?.addEventListener?.('change', reportStatusBarTheme);

  const onParentMessage = (event: MessageEvent) => {
    if (event.data?.type === 'UTILITIES_ENV') {
      const safeTop = Math.max(0, Number(event.data.safeTop) || 0);
      const barHeight = Math.max(0, Number(event.data.barHeight) || 0);
      const offset = event.data.collapsed ? 0 : barHeight;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--app-safe-top', `${safeTop}px`);
      rootStyle.setProperty('--app-bar-height', `${barHeight}px`);
      rootStyle.setProperty('--app-bar-offset', `${offset}px`);
    }
  };
  window.addEventListener('message', onParentMessage);

  const lastScrollMap = new WeakMap<EventTarget, number>();
  let lastSentState: 'up' | 'down' | null = null;

  const handleScroll = (e: Event) => {
    const target = e.target;
    let scrollTop = 0;
    let scrollableRange = 0;

    if (target === document || target === window || target === document.documentElement || target === document.body) {
      scrollTop = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      scrollableRange = document.documentElement.scrollHeight - window.innerHeight;
    } else if (target instanceof HTMLElement) {
      scrollTop = target.scrollTop;
      scrollableRange = target.scrollHeight - target.clientHeight;
    } else {
      return;
    }

    if (scrollableRange < 80) return;

    const key: EventTarget = (target === document || target === window) ? document : target;
    const prevTop = lastScrollMap.get(key) ?? scrollTop;
    const delta = scrollTop - prevTop;

    if (scrollTop <= 12) {
      lastScrollMap.set(key, scrollTop);
      if (lastSentState !== 'up') {
        lastSentState = 'up';
        window.parent.postMessage({ type: 'UTILITIES_SCROLL', direction: 'up', atTop: true }, '*');
      }
      return;
    }

    if (Math.abs(delta) < 12) return;
    lastScrollMap.set(key, scrollTop);

    const dir = delta > 0 ? 'down' : 'up';
    if (dir !== lastSentState) {
      lastSentState = dir;
      window.parent.postMessage({ type: 'UTILITIES_SCROLL', direction: dir, atTop: false }, '*');
    }
  };

  window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
}
