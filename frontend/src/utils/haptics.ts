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
