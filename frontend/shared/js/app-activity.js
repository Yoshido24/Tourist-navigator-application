(function () {
  const loading = document.createElement('div');
  loading.className = 'app-loading';
  loading.dataset.startup = 'true';
  loading.setAttribute('role', 'status');
  loading.setAttribute('aria-live', 'polite');
  loading.textContent = 'Loading, please wait...';
  document.body.appendChild(loading);

  let pending = 0;
  let pageLoaded = false;
  function updateLoading() {
    loading.hidden = pageLoaded && pending === 0;
    if (loading.hidden) delete loading.dataset.startup;
  }
  window.addEventListener('load', () => {
    pageLoaded = true;
    updateLoading();
  });
  window.AppActivity = {
    async fetch(input, init) {
      pending += 1;
      updateLoading();
      try {
        return await window.fetch(input, init);
      } finally {
        pending -= 1;
        updateLoading();
      }
    }
  };

  if (window.Capacitor?.isNativePlatform()) {
    const refreshPage = () => {
      if (window.confirm('Refresh this page? Unsaved changes will be lost.')) window.location.reload();
    };
    const refresh = document.createElement('button');
    refresh.className = 'app-refresh';
    refresh.type = 'button';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', refreshPage);
    document.body.appendChild(refresh);

    const pullIndicator = document.createElement('div');
    pullIndicator.className = 'app-pull-refresh';
    pullIndicator.hidden = true;
    pullIndicator.setAttribute('role', 'status');
    pullIndicator.setAttribute('aria-live', 'polite');
    document.body.appendChild(pullIndicator);
    let pullStart = null;
    let pullReady = false;
    function resetPull() {
      pullStart = null;
      pullReady = false;
      pullIndicator.hidden = true;
    }
    document.addEventListener('touchstart', (event) => {
      resetPull();
      if (window.scrollY > 0 || event.touches.length !== 1 ||
          event.target.closest('input, textarea, select, [contenteditable="true"], .leaflet-container, [role="dialog"]')) return;
      for (let element = event.target; element && element !== document.body; element = element.parentElement) {
        if (element.scrollHeight > element.clientHeight &&
            /^(auto|scroll|overlay)$/.test(window.getComputedStyle(element).overflowY)) return;
      }
      pullStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    document.addEventListener('touchmove', (event) => {
      if (!pullStart) return;
      if (window.scrollY > 0 || event.touches.length !== 1) return resetPull();
      const dx = event.touches[0].clientX - pullStart.x;
      const dy = event.touches[0].clientY - pullStart.y;
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) return resetPull();
      if (dy > 0 && dy > Math.abs(dx) && event.cancelable) event.preventDefault();
      pullReady = dy >= 80;
      pullIndicator.hidden = dy < 20;
      pullIndicator.textContent = pullReady ? 'Release to refresh' : 'Pull down to refresh';
    }, { passive: false });
    document.addEventListener('touchend', (event) => {
      const shouldRefresh = pullReady && event.touches.length === 0 && window.scrollY <= 0;
      resetPull();
      if (shouldRefresh) refreshPage();
    }, { passive: true });
    document.addEventListener('touchcancel', resetPull, { passive: true });

    document.addEventListener('DOMContentLoaded', () => {
      const active = document.querySelector('[data-guide-tab].is-active, [data-resort-tab].is-active');
      if (!active) return;
      const tabId = (element) => element.dataset.guideTab || element.dataset.guideTabTarget || element.dataset.resortTab;
      let currentTab = tabId(active);
      let restoring = false;
      window.history.replaceState({ ...window.history.state, partnerTab: currentTab }, '');
      document.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-guide-tab], [data-guide-tab-target], [data-resort-tab]');
        if (!tab || restoring) return;
        const nextTab = tabId(tab);
        if (nextTab === currentTab) return;
        currentTab = nextTab;
        window.history.pushState({ ...window.history.state, partnerTab: currentTab }, '');
      });
      window.addEventListener('popstate', (event) => {
        const target = event.state?.partnerTab;
        if (!target || target === currentTab) return;
        const tab = Array.from(document.querySelectorAll('[data-guide-tab], [data-resort-tab]'))
          .find((item) => tabId(item) === target);
        if (!tab) return;
        currentTab = target;
        restoring = true;
        try { tab.click(); } finally { restoring = false; }
      });
    });
  }
})();
