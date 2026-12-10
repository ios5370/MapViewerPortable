/* Maps & data — download manager for the portable viewer. */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };

  const els = {
    buildLine: $('#build-line'),
    systemLine: $('#system-line'),
    presets: $('#presets'),
    mapEstimate: $('#map-estimate'),
    searchSheets: $('#search-sheets'),
    searchTotal: $('#search-total'),
    summaryTitle: $('#summary-title'),
    summaryDetail: $('#summary-detail'),
    spaceValue: $('#space-value'),
    start: $('#start-download'),
    jobs: $('#jobs'),
    existing: $('#existing-maps'),
    mapCount: $('#map-count'),
    refreshJobs: $('#refresh-jobs'),
    openMapsFolder: $('#open-maps-folder'),
    rescan: $('#rescan'),
    selectNa: $('#select-na')
  };

  const state = {
    catalog: null,
    system: null,
    maps: [],
    presets: [],
    selectedPreset: 'us-z15-world-z13',
    selectedSheets: new Set(),
    searchSelectionInitialized: false,
    mapEstimate: null,
    running: false,
    pollTimer: 0,
    groupOpen: { world: false, northAmerica: false }
  };

  const GiB = 1024 ** 3;
  const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
  };
  const approx = (bytes) => `~${Math.round(bytes / GiB)} GB`;

  async function api(url, options) {
    const response = await fetch(url, options);
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
    if (!response.ok) {
      const error = new Error((data && data.error) || `HTTP ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function presetById(id) {
    return state.presets.find((p) => p.id === id) || null;
  }

  async function loadTheme() {
    document.documentElement.dataset.theme = 'dark';
  }

  async function refreshSystem() {
    try {
      state.system = await api('/api/system');
      els.systemLine.textContent = `${formatBytes(state.system.freeBytes)} free · ${state.system.maps} map${state.system.maps === 1 ? '' : 's'}`;
    } catch {
      els.systemLine.textContent = 'System information unavailable';
    }
    updateSummary();
  }

  async function refreshCatalog() {
    try {
      state.catalog = await api('/api/catalog');
      const build = state.catalog.build;
      els.buildLine.textContent = `Protomaps ${build.date} · style ${build.version} · ${formatBytes(build.size)} planet`;
      state.presets = state.catalog.presets || [];
      if (!state.searchSelectionInitialized) {
        state.selectedSheets = new Set(['usa', 'us-poi', 'world-places']);
        state.searchSelectionInitialized = true;
      }
      state.mapEstimate = presetById(state.selectedPreset);
      renderPresets();
      renderSheets();
      renderMapEstimate();
      updateSummary();
    } catch (error) {
      els.buildLine.textContent = navigator.onLine
        ? 'Could not read the Protomaps build list. Try again in a moment.'
        : 'Offline — connect to the internet to download map or search data.';
      console.warn(error);
      updateSummary();
    }
  }

  function presetCard(preset) {
    const label = el('label', 'preset' + (state.selectedPreset === preset.id ? ' active' : ''));
    const input = el('input');
    input.type = 'radio';
    input.name = 'preset';
    input.checked = state.selectedPreset === preset.id;
    input.addEventListener('change', () => selectPreset(preset.id));
    const main = el('span', 'preset-main');
    const title = el('span', 'preset-title');
    title.appendChild(el('strong', '', preset.title));
    const z = preset.parts && preset.parts.length
      ? 'z' + Math.min(...preset.parts.map((p) => p.minzoom)) + '–' + Math.max(...preset.parts.map((p) => p.maxzoom))
      : '';
    title.appendChild(el('span', '', z));
    main.appendChild(title);
    main.appendChild(el('small', '', preset.detail || ''));
    const estimate = el('span', 'estimate' + (presetOutputInstalled(preset) && preset.approxReplaceBytes > (state.system?.freeBytes || Infinity) ? ' over' : ''));
    estimate.textContent = `${approx(preset.approxArchiveBytes)} final archive`;
    main.appendChild(estimate);
    label.appendChild(input);
    label.appendChild(main);
    return label;
  }

  function renderPresets() {
    els.presets.replaceChildren();
    const none = el('label', 'preset' + (state.selectedPreset === 'none' ? ' active' : ''));
    const noneInput = el('input');
    noneInput.type = 'radio';
    noneInput.name = 'preset';
    noneInput.checked = state.selectedPreset === 'none';
    noneInput.addEventListener('change', () => selectPreset('none'));
    const noneMain = el('span', 'preset-main');
    noneMain.appendChild(el('strong', '', 'No map — search data only'));
    noneMain.appendChild(el('small', '', 'Keep the maps already on this drive and only add search data.'));
    noneMain.appendChild(el('span', 'estimate', '0 GB · no map download'));
    none.appendChild(noneInput);
    none.appendChild(noneMain);
    els.presets.appendChild(none);

    const top = presetById('us-z15-world-z13');
    if (top) els.presets.appendChild(presetCard(top));

    const groups = [
      {
        id: 'world',
        title: 'World maps',
        detail: 'Whole-planet presets from basic to maximum',
        ids: ['world-z10', 'world-z12', 'world-z13', 'world-z14', 'world-z15']
      },
      {
        id: 'northAmerica',
        title: 'North America',
        detail: 'US and North America maximum-detail presets',
        ids: ['us-z15', 'na-z15', 'na-z15-world-z13']
      }
    ];

    groups.forEach((group) => {
      const presets = group.ids.map(presetById).filter(Boolean);
      if (!presets.length) return;
      const details = el('details', 'preset-group');
      details.open = Boolean(state.groupOpen[group.id]);
      details.addEventListener('toggle', () => { state.groupOpen[group.id] = details.open; });
      const summary = el('summary');
      const summaryMain = el('span', 'preset-group-main');
      summaryMain.appendChild(el('strong', '', group.title));
      summaryMain.appendChild(el('small', '', group.detail));
      summary.appendChild(summaryMain);
      summary.appendChild(el('span', 'preset-group-count', presets.length + ' options'));
      details.appendChild(summary);
      presets.forEach((preset) => details.appendChild(presetCard(preset)));
      els.presets.appendChild(details);
    });

    const knownIds = new Set(['us-z15-world-z13', ...groups.flatMap((g) => g.ids)]);
    const extra = state.presets.filter((p) => !knownIds.has(p.id));
    if (extra.length) {
      const details = el('details', 'preset-group');
      details.open = Boolean(state.groupOpen.other);
      details.addEventListener('toggle', () => { state.groupOpen.other = details.open; });
      const summary = el('summary');
      const summaryMain = el('span', 'preset-group-main');
      summaryMain.appendChild(el('strong', '', 'Other maps'));
      summaryMain.appendChild(el('small', '', 'Additional presets'));
      summary.appendChild(summaryMain);
      details.appendChild(summary);
      extra.forEach((preset) => details.appendChild(presetCard(preset)));
      els.presets.appendChild(details);
    }
  }

  function presetOutputInstalled(preset) {
    return state.maps.some((m) => m.path === 'Maps/' + preset.output);
  }

  function selectPreset(id) {
    state.selectedPreset = id;
    state.mapEstimate = id === 'none' ? null : presetById(id);
    renderPresets();
    renderMapEstimate();
    updateSummary();
  }

  function renderMapEstimate() {
    els.mapEstimate.replaceChildren();
    if (state.selectedPreset === 'none') {
      els.mapEstimate.textContent = 'No map will be downloaded. The existing archives stay in Maps.';
      return;
    }
    const preset = state.mapEstimate;
    if (!preset) {
      els.mapEstimate.textContent = 'Choose a preset to see its storage estimate.';
      return;
    }
    els.mapEstimate.appendChild(el('div', 'big', approx(preset.approxArchiveBytes)));
    const installed = presetOutputInstalled(preset);
    const required = installed ? preset.approxReplaceBytes : preset.approxRequiredBytes;
    const rows = [
      ['Archive size', approx(preset.approxArchiveBytes)],
      ['Build workspace + reserve', approx(preset.approxRequiredBytes)],
      ['If replacing an existing copy', approx(preset.approxReplaceBytes)],
      ['Free on this drive', formatBytes(state.system?.freeBytes || 0)]
    ];
    rows.forEach(([label, value]) => {
      const row = el('div', 'row');
      row.appendChild(el('span', '', label));
      row.appendChild(el('span', '', value));
      els.mapEstimate.appendChild(row);
    });
    if (state.system && state.system.freeBytes < required) {
      els.mapEstimate.appendChild(el('div', 'warn', 'Not enough free space for this preset plus its build workspace. Free some space or choose a smaller preset.'));
    }
  }

  function renderSheets() {
    els.searchSheets.replaceChildren();
    if (!state.catalog) return;
    const groups = [
      ['Addresses', 'address'],
      ['Businesses & landmarks', 'places'],
      ['Worldwide towns', 'world']
    ];
    groups.forEach(([title, category]) => {
      const sheets = state.catalog.sheets.filter((s) => s.category === category);
      if (!sheets.length) return;
      const group = el('div', 'sheet-group');
      group.appendChild(el('h4', '', title));
      sheets.forEach((sheet) => {
        const label = el('label', 'sheet');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = state.selectedSheets.has(sheet.id);
        input.addEventListener('change', () => {
          if (input.checked) state.selectedSheets.add(sheet.id);
          else state.selectedSheets.delete(sheet.id);
          updateSummary();
        });
        const main = el('span', 'sheet-main');
        main.appendChild(el('strong', '', sheet.title));
        main.appendChild(el('small', '', sheet.file + ' · ' + (sheet.country || '')));
        label.appendChild(input);
        label.appendChild(main);
        label.appendChild(el('span', 'sheet-size', formatBytes(sheet.size)));
        group.appendChild(label);
      });
      els.searchSheets.appendChild(group);
    });
    renderSearchTotal();
  }

  function selectedSheetBytes() {
    if (!state.catalog) return 0;
    let total = 0;
    for (const sheet of state.catalog.sheets) {
      if (state.selectedSheets.has(sheet.id)) total += sheet.size || 0;
    }
    return total;
  }

  function renderSearchTotal() {
    const bytes = selectedSheetBytes();
    const count = state.selectedSheets.size;
    els.searchTotal.replaceChildren();
    if (!count) {
      els.searchTotal.textContent = 'No search data selected. Towns, repeaters and airports already work without it.';
      return;
    }
    els.searchTotal.appendChild(el('div', 'big', formatBytes(bytes)));
    const row = el('div', 'row');
    row.appendChild(el('span', '', count + ' dataset' + (count === 1 ? '' : 's')));
    row.appendChild(el('span', '', 'GridPin sheets'));
    els.searchTotal.appendChild(row);
    const free = state.system ? state.system.freeBytes : 0;
    if (free && bytes * 1.15 + 1024 ** 3 > free) {
      els.searchTotal.appendChild(el('div', 'warn', 'Not enough free space for these sheets.'));
    }
  }

  function updateSummary() {
    renderSearchTotal();
    const mapBytes = state.mapEstimate ? state.mapEstimate.approxArchiveBytes : 0;
    const mapRequired = state.mapEstimate
      ? (presetOutputInstalled(state.mapEstimate) ? state.mapEstimate.approxReplaceBytes : state.mapEstimate.approxRequiredBytes)
      : 0;
    const searchBytes = selectedSheetBytes();
    const searchRequired = searchBytes > 0 ? Math.round(searchBytes * 1.15 + 1024 ** 3) : 0;
    const required = Math.max(mapRequired, mapBytes) + searchRequired;
    const free = state.system?.freeBytes || 0;
    const hasSelection = Boolean(state.mapEstimate) || state.selectedSheets.size > 0;
    const enough = !free || required <= free;
    const offline = !navigator.onLine;

    const parts = [];
    if (state.mapEstimate) parts.push(state.mapEstimate.title);
    if (state.selectedSheets.size) parts.push(state.selectedSheets.size + ' search dataset' + (state.selectedSheets.size === 1 ? '' : 's'));
    els.summaryTitle.textContent = hasSelection ? parts.join(' + ') : 'Nothing selected';
    els.summaryDetail.textContent = hasSelection
      ? `Map ${formatBytes(mapBytes)} · search ${formatBytes(searchBytes)} · estimated total ${formatBytes(mapBytes + searchBytes)}`
      : 'Choose a map preset, search data, or both.';
    els.spaceValue.textContent = free ? formatBytes(free) : '—';
    els.spaceValue.style.color = free && !enough ? 'var(--danger)' : '';
    els.start.disabled = offline || !hasSelection || !enough || state.running;
    els.start.textContent = state.running ? 'Download in progress…' : offline ? 'Connect to the internet to download' : 'Download selected';
  }

  async function refreshMaps() {
    try {
      const data = await api('/api/maps');
      state.maps = data.maps || [];
      els.existing.replaceChildren();
      els.mapCount.textContent = String(state.maps.length);
      if (!state.maps.length) {
        els.existing.appendChild(el('p', 'dl-muted', 'No .pmtiles archives found yet.'));
        return;
      }
      state.maps.forEach((map) => {
        if (map.error) return;
        const row = el('div', 'existing');
        row.appendChild(el('span', 'name', map.path));
        row.appendChild(el('span', 'meta', `z${map.minZoom}–${map.maxZoom} · ${formatBytes(map.bytes)}`));
        els.existing.appendChild(row);
      });
    } catch (error) {
      els.existing.textContent = 'Could not list maps: ' + error.message;
    }
  }

  async function refreshJobs() {
    try {
      const data = await api('/api/jobs');
      const jobs = data.jobs || [];
      renderJobs(jobs);
      const active = jobs.find((j) => j.state === 'running' || j.state === 'queued');
      state.running = Boolean(active);
      updateSummary();
      if (active) startPolling(active.id);
    } catch { }
  }

  function renderJobs(jobs) {
    els.jobs.replaceChildren();
    if (!jobs.length) {
      els.jobs.appendChild(el('p', 'dl-muted', 'No download is running.'));
      return;
    }
    jobs.forEach((job) => els.jobs.appendChild(jobCard(job)));
  }

  function jobCard(job) {
    const card = el('div', 'job');
    const head = el('div', 'job-head');
    head.appendChild(el('span', 'job-title', job.title || job.type));
    head.appendChild(el('span', 'job-state ' + job.state, job.state));
    card.appendChild(head);
    card.appendChild(el('div', 'job-message', job.message || ''));
    const bar = el('div', 'job-bar');
    const fill = el('div');
    fill.style.width = `${Math.max(0, Math.min(100, Number(job.progress) || 0))}%`;
    bar.appendChild(fill);
    card.appendChild(bar);
    const meta = el('div', 'job-meta');
    meta.appendChild(el('span', '', `${Math.round(Number(job.progress) || 0)}%`));
    meta.appendChild(el('span', '', job.bytesTotal ? `${formatBytes(job.bytesDone)} / ${formatBytes(job.bytesTotal)}` : ''));
    card.appendChild(meta);
    if (job.error) card.appendChild(el('div', 'job-message', job.error));
    if (job.state === 'running' || job.state === 'queued') {
      const actions = el('div', 'job-actions');
      const cancel = el('button', 'btn', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', async () => {
        await api(`/api/jobs/${job.id}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
        refreshJobs();
      });
      actions.appendChild(cancel);
      card.appendChild(actions);
    }
    return card;
  }

  function startPolling(jobId) {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      try {
        const job = await api('/api/jobs/' + jobId);
        const data = await api('/api/jobs');
        renderJobs(data.jobs || []);
        state.running = job.state === 'running' || job.state === 'queued';
        updateSummary();
        if (!state.running) {
          clearInterval(state.pollTimer);
          state.pollTimer = 0;
          if (job.state === 'completed') {
            await Promise.all([refreshMaps(), refreshSystem(), refreshCatalog()]);
          }
        }
      } catch {
        clearInterval(state.pollTimer);
        state.pollTimer = 0;
        state.running = false;
        updateSummary();
      }
    }, 700);
  }

  async function waitForIdle() {
    for (let i = 0; i < 600; i += 1) {
      const data = await api('/api/jobs');
      const active = (data.jobs || []).find((j) => j.state === 'running' || j.state === 'queued');
      if (!active) return;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error('Timed out waiting for the current download to finish.');
  }

  function waitForJob(jobId) {
    return new Promise((resolve) => {
      const timer = setInterval(async () => {
        try {
          const job = await api('/api/jobs/' + jobId);
          if (job.state === 'completed' || job.state === 'failed' || job.state === 'cancelled') {
            clearInterval(timer);
            resolve(job);
          }
        } catch {
          clearInterval(timer);
          resolve({ state: 'failed', error: 'Could not read the job status.' });
        }
      }, 700);
    });
  }

  async function startDownload() {
    if (state.running) return;
    if (!navigator.onLine) {
      const message = el('p', 'dl-muted', 'This device is offline. Local maps still work; connect to the internet to download more data.');
      message.style.color = 'var(--warm)';
      els.jobs.appendChild(message);
      return;
    }
    const requests = [];
    if (state.mapEstimate) requests.push({ type: 'map', preset: state.mapEstimate.id });
    if (state.selectedSheets.size) requests.push({ type: 'search', sheets: [...state.selectedSheets] });
    if (!requests.length) return;

    state.running = true;
    updateSummary();
    try {
      for (const request of requests) {
        await waitForIdle();
        const job = await api('/api/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request)
        });
        const data = await api('/api/jobs');
        renderJobs(data.jobs || []);
        startPolling(job.id);
        const finished = await waitForJob(job.id);
        if (finished.state !== 'completed') {
          throw new Error(finished.error || `The ${request.type} download stopped without completing. No files were installed.`);
        }
      }
      await Promise.all([refreshMaps(), refreshSystem(), refreshCatalog()]);
    } catch (error) {
      console.error(error);
      const message = el('p', 'dl-muted', error.message || 'The download stopped before it finished. Existing maps were not changed.');
      message.style.color = 'var(--danger)';
      els.jobs.appendChild(message);
    } finally {
      state.running = false;
      updateSummary();
    }
  }

  function bind() {
    els.start.addEventListener('click', startDownload);
    els.refreshJobs.addEventListener('click', refreshJobs);
    els.rescan.addEventListener('click', async () => { await Promise.all([refreshMaps(), refreshSystem()]); });
    els.openMapsFolder.addEventListener('click', () => api('/api/open-folder', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Maps' })
    }).catch(() => {}));
    els.selectNa.addEventListener('click', () => {
      state.selectedSheets = new Set((state.catalog?.sheets || []).map((s) => s.id));
      renderSheets();
      updateSummary();
    });
    window.addEventListener('online', () => {
      refreshCatalog();
      refreshSystem();
    });
    window.addEventListener('offline', () => {
      els.buildLine.textContent = 'Offline — connect to the internet to download map or search data.';
      els.systemLine.textContent = 'Offline — local maps still work';
      updateSummary();
    });
  }

  async function boot() {
    await loadTheme();
    bind();
    await Promise.all([refreshSystem(), refreshMaps(), refreshCatalog(), refreshJobs()]);
    updateSummary();
  }

  boot();
})();
