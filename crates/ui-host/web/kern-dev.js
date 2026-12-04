// Loaded only by the local source-backed UI host.
(() => {
  const version = document.currentScript.dataset.version;
  const screenKey = 'kern-dev-screen';
  const savedScreen = sessionStorage.getItem(screenKey);
  sessionStorage.removeItem(screenKey);
  if (savedScreen && typeof uiReady !== 'undefined') {
    uiReady.then(() => {
      const item = uiForScreen(savedScreen);
      if (item && uiVisible(item)) activateUIScreen(savedScreen);
    });
  }

  function editing() {
    return document.querySelector('dialog[open]') ||
      (typeof dirty !== 'undefined' && dirty) ||
      (typeof calibrationDraft !== 'undefined' && calibrationDraft) ||
      (typeof applyingParameters !== 'undefined' && applyingParameters) ||
      (typeof imMapDirty !== 'undefined' && (imMapDirty || imConfigDirty || imBusy)) ||
      (typeof settingsSaving !== 'undefined' && settingsSaving) ||
      (typeof chartPersistencePending === 'function' && chartPersistencePending());
  }

  let previous;
  async function poll() {
    try {
      const key = sessionStorage.getItem('kern-key') || new URLSearchParams(location.hash.slice(1)).get('access');
      const reply = await fetch('/api/dev-version', { headers: { 'X-Kern-Key': key } });
      const current = reply.ok && await reply.text();
      if (current && current !== version && previous === current && !editing()) {
        if (typeof tab === 'string') sessionStorage.setItem(screenKey, tab);
        location.reload();
        return;
      }
      previous = current;
    } catch { /* An editor may briefly replace a source file. Retry on the next poll. */ }
    setTimeout(poll, 700);
  }
  poll();
})();
