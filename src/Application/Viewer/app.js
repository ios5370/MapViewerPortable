/* Portable Map Viewer — local MapLibre + PMTiles, offline search and data manager. */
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
    map: $('#map'),
    status: $('#status'),
    statusText: $('#status-text'),
    brandSub: $('#brand-sub'),
    sidebar: $('#sidebar'),
    sidebarToggle: $('#sidebar-toggle'),
    sidebarClose: $('#sidebar-close'),
    sidebarSub: $('#sidebar-sub'),
    searchBox: $('#search-box'),
    searchInput: $('#search-input'),
    searchClear: $('#search-clear'),
    searchResults: $('#search-results'),
    searchHint: $('#search-hint'),
    searchSourceStatus: $('#search-source-status'),
    topOffline: $('#mode-offline-top'),
    topOnline: $('#mode-online-top'),
    sourceNote: $('#source-note'),
    mapList: $('#map-list'),
    layerKicker: $('#layer-kicker'),
    repeaterRow: $('#repeater-row'),
    repeaterCount: $('#repeater-count'),
    repeaterToggle: $('#layer-repeaters'),
    repeaterFilterBtn: $('#repeater-filter-btn'),
    repeaterFilters: $('#repeater-filters'),
    repeaterBands: $('#repeater-bands'),
    rfOperational: $('#rf-operational'),
    rfOpen: $('#rf-open'),
    rfEmcomm: $('#rf-emcomm'),
    repeaterFilterNote: $('#repeater-filter-note'),
    airportRow: $('#airport-row'),
    airportCount: $('#airport-count'),
    airportToggle: $('#layer-airports'),
    airportFilterBtn: $('#airport-filter-btn'),
    airportFilters: $('#airport-filters'),
    afLarge: $('#af-large'),
    afMedium: $('#af-medium'),
    afSmall: $('#af-small'),
    afScheduled: $('#af-scheduled'),
    daynightShadowToggle: $('#layer-daynight-shadow'),
    nightlightsToggle: $('#layer-nightlights'),
    daynightNote: $('#daynight-note'),
    simulateOffline: $('#simulate-offline'),
    offlineNote: $('#offline-note'),
    dataKicker: $('#data-kicker'),
    dataStatus: $('#data-status'),
    openDownload: $('#open-download'),
    downloadBtn: $('#download-btn'),
    openFile: $('#open-file'),
    refreshRepeaters: $('#refresh-repeaters'),
    openMapsFolder: $('#open-maps-folder'),
    fileInput: $('#file-input'),
    themeLight: $('#theme-light'),
    themeDark: $('#theme-dark'),
    spacewxBtn: $('#spacewx-btn'),
    spacewxDialog: $('#spacewx-dialog'),
    spacewxClose: $('#spacewx-close'),
    spacewxRefresh: $('#spacewx-refresh'),
    spacewxStatus: $('#spacewx-status'),
    spacewxGrid: $('#spacewx-grid'),
    helpBtn: $('#help-btn'),
    helpDialog: $('#help-dialog'),
    helpClose: $('#help-close'),
    welcome: $('#welcome'),
    welcomeLead: $('#welcome-lead'),
    welcomeDownload: $('#welcome-download'),
    welcomeOpen: $('#welcome-open'),
    hudCoords: $('#hud-coords'),
    hudZoom: $('#hud-zoom'),
    rulerBar: $('#ruler-bar'),
    rulerLabel: $('#ruler-label'),
    attribution: $('#attribution'),
    sidebarAttribution: $('#sidebar-attribution'),
    detail: $('#detail-panel'),
    detailKicker: $('#detail-kicker'),
    detailTitle: $('#detail-title'),
    detailBody: $('#detail-body'),
    detailActions: $('#detail-actions'),
    detailClose: $('#detail-close'),
    toast: $('#toast'),
    toastText: $('#toast-text'),
    toastClose: $('#toast-close'),
    loadBar: $('#load-bar')
  };

  const BANDS = [
    { id: '2m', label: '2m' },
    { id: '70cm', label: '70cm' },
    { id: '1.25m', label: '1.25m' },
    { id: '6m', label: '6m' },
    { id: '10m', label: '10m' },
    { id: 'GMRS', label: 'GMRS' },
    { id: 'other', label: 'Other' }
  ];
  const BAND_COLORS = {
    '2m': '#58cbaa',
    '70cm': '#f0b45c',
    '1.25m': '#64b5f6',
    '6m': '#b39ddb',
    '10m': '#ff8f84',
    'GMRS': '#ff6b6b',
    'other': '#9aa7ae'
  };
  const US_STATE_NAMES = ['alabama','alaska','arizona','arkansas','california','colorado','connecticut','delaware','district of columbia','florida','georgia','hawaii','idaho','illinois','indiana','iowa','kansas','kentucky','louisiana','maine','maryland','massachusetts','michigan','minnesota','mississippi','missouri','montana','nebraska','nevada','new hampshire','new jersey','new mexico','new york','north carolina','north dakota','ohio','oklahoma','oregon','pennsylvania','rhode island','south carolina','south dakota','tennessee','texas','utah','vermont','virginia','washington','west virginia','wisconsin','wyoming'];
  const US_STATE_CODES = ['al','ak','az','ar','ca','co','ct','de','dc','fl','ga','hi','id','il','in','ia','ks','ky','la','me','md','ma','mi','mn','ms','mo','mt','ne','nv','nh','nj','nm','ny','nc','nd','oh','ok','or','pa','ri','sc','sd','tn','tx','ut','vt','va','wa','wv','wi','wy'];
  const CA_PROVINCE_NAMES = ['alberta','british columbia','manitoba','new brunswick','newfoundland and labrador','nova scotia','ontario','prince edward island','quebec','saskatchewan','northwest territories','nunavut','yukon'];

  const DEFAULT_SETTINGS = {
    theme: 'dark',
    mode: navigator.onLine ? 'online' : 'offline',
    sidebar: true,
    layers: { repeaters: false, airports: false, daynightShadow: false, nightlights: false },
    simulateOffline: false,
    repeaterBands: Object.fromEntries(BANDS.map((b) => [b.id, true])),
    repeaterFlags: { operational: false, open: false, emcomm: false },
    airportTypes: { large_airport: true, medium_airport: true, small_airport: true },
    airportScheduled: false,
    activeMap: null
  };

  const state = {
    map: null,
    maps: [],
    activeMap: null,
    archive: null,
    manualMap: false,
    token: 0,
    mode: 'offline',
    theme: DEFAULT_SETTINGS.theme,
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    settingsLoaded: false,
    styleReady: false,
    onlineStyle: null,
    onlineAttribution: '',
    gridpin: null,
    gridpinReady: false,
    repeaters: null,
    repeaterMeta: null,
    repeatersLoading: null,
    airports: null,
    airportMeta: null,
    airportsLoading: null,
    places: null,
    placesLoading: null,
    layersAdded: { repeaters: false, airports: false },
    searchHits: [],
    searchIndex: -1,
    searchSeq: 0,
    searchTimer: 0,
    gridpinNotice: '',
    simulateOffline: false,
    daynightTimer: 0,
    daynightDataUrl: '',
    daynightLightsUrl: '',
    nightLightsImage: null,
    nightLightsLoading: false,
    nightArea: null,
    labelContrastBackup: {},
    saveTimer: 0,
    toastTimer: 0,
    moveTimer: 0,
    overlayRetry: 0,
    lastTileError: 0,
    busy: false
  };

  /* ------------------------------------------------------------ utilities */

  const normalize = (value) => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  const escapeForRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function editDistance(a, b, max = 1) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const prev = new Array(b.length + 1);
    const curr = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j += 1) prev[j] = j;
    for (let i = 1; i <= a.length; i += 1) {
      curr[0] = i;
      let rowMin = curr[0];
      for (let j = 1; j <= b.length; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        if (curr[j] < rowMin) rowMin = curr[j];
      }
      if (rowMin > max) return max + 1;
      for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  function fuzzyTokenMatch(text, query) {
    const qTokens = query.split(' ').filter((t) => t.length >= 4);
    if (!qTokens.length) return false;
    const tokens = text.split(' ').filter(Boolean);
    return qTokens.every((qt) => tokens.some((t) => t.length >= 3 && editDistance(t, qt, 1) <= 1));
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
  }

  function formatMHz(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? `${n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')} MHz` : '—';
  }

  function normalizeLon(lon) {
    let value = Number(lon);
    while (value > 180) value -= 360;
    while (value < -180) value += 360;
    return value;
  }

  const formatLat = (lat) => `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`;
  const formatLon = (lon) => `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;

  function debounce(fn, delay) {
    let timer = 0;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function hasBounds(map) {
    return map && Array.isArray(map.bounds) && map.bounds.length === 4 &&
      map.bounds[2] > map.bounds[0] && map.bounds[3] > map.bounds[1];
  }

  function boundsContain(map, lon, lat, margin = 0) {
    if (!hasBounds(map)) return false;
    return lon >= map.bounds[0] - margin && lon <= map.bounds[2] + margin &&
      lat >= map.bounds[1] - margin && lat <= map.bounds[3] + margin;
  }

  function mapArea(map) {
    if (!hasBounds(map)) return Number.MAX_VALUE;
    return (map.bounds[2] - map.bounds[0]) * (map.bounds[3] - map.bounds[1]);
  }

  function visibleLayers(ids) {
    return ids.filter((id) => state.map.getLayer(id));
  }

  /* --------------------------------------------------------------- toast */

  function toast(message, kind = 'info', duration = 7000) {
    clearTimeout(state.toastTimer);
    els.toastText.textContent = message;
    els.toast.classList.toggle('is-error', kind === 'error');
    els.toast.classList.toggle('is-ok', kind === 'ok');
    els.toast.hidden = false;
    state.toastTimer = setTimeout(() => { els.toast.hidden = true; }, duration);
  }

  function setStatus(mode, text) {
    els.status.dataset.state = mode;
    els.statusText.textContent = text;
    els.statusText.title = text;
  }

  function setBusy(busy, text) {
    state.busy = busy;
    els.loadBar.classList.toggle('is-on', busy);
    if (busy && text) setStatus('busy', text);
  }

  /* ----------------------------------------------------------- map styles */

  function emptyStyle() {
    const dark = state.theme === 'dark';
    const grid = [];
    for (let lat = -60; lat <= 60; lat += 30) {
      grid.push({ type: 'Feature', properties: { major: lat === 0 }, geometry: { type: 'LineString', coordinates: [[-180, lat], [180, lat]] } });
    }
    for (let lon = -180; lon <= 180; lon += 30) {
      grid.push({ type: 'Feature', properties: { major: lon === 0 }, geometry: { type: 'LineString', coordinates: [[lon, -85], [lon, 85]] } });
    }
    return {
      version: 8,
      name: 'Portable Map Viewer — no map',
      sources: { graticule: { type: 'geojson', data: { type: 'FeatureCollection', features: grid } } },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': dark ? '#08141b' : '#dfe9ea' } },
        { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': dark ? '#2a4a5c' : '#a9bfc5', 'line-width': ['case', ['get', 'major'], 1.1, 0.6], 'line-opacity': dark ? 0.42 : 0.55 } }
      ]
    };
  }

  function buildOfflineStyle() {
    const style = JSON.parse(JSON.stringify(window.SMV_STYLES[state.theme]));
    const source = style.sources.protomaps;
    source.tiles = [`pmtiles://active/${state.token}/{z}/{x}/{y}`];
    source.minzoom = state.activeMap ? state.activeMap.minZoom : 0;
    source.maxzoom = state.activeMap ? state.activeMap.maxZoom : 15;
    source.bounds = hasBounds(state.activeMap) ? state.activeMap.bounds.slice() : [-180, -85, 180, 85];
    source.attribution = offlineAttribution();
    style.glyphs = new URL('../Fonts/', location.href).href + '{fontstack}/{range}.pbf';
    style.sprite = new URL(`../Icons/${state.theme}`, location.href).href;
    style.name = `Portable Map Viewer — ${state.activeMap?.name || 'offline'}`;
    return style;
  }

  async function loadOnlineStyle() {
    const config = await fetch('../Styles/online.json', { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('Online style config missing.');
      return r.json();
    });
    const isDark = state.theme === 'dark';
    const url = isDark ? config.darkStyleUrl : config.lightStyleUrl;
    if (!url) throw new Error('Online style URL is missing.');
    const style = await fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('Online style request failed: HTTP ' + r.status);
      return r.json();
    });
    state.onlineStyle = style;
    state.onlineAttribution = isDark ? (config.darkAttribution || config.attribution || '') : (config.lightAttribution || config.attribution || '');
    return { style, config };
  }

  /* ------------------------------------------------------------- protocol */

  maplibregl.addProtocol('pmtiles', async (params, abortController) => {
    const match = /^pmtiles:\/\/active\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
    if (!match || !state.archive) return { data: new Uint8Array(0) };
    if (Number(match[1]) !== state.token) return { data: new Uint8Array(0) };
    const signal = abortController && abortController.signal ? abortController.signal : abortController;
    try {
      const tile = await state.archive.getZxy(Number(match[2]), Number(match[3]), Number(match[4]), signal);
      if (!tile || !tile.data) return { data: new Uint8Array(0) };
      return { data: tile.data instanceof Uint8Array ? tile.data : new Uint8Array(tile.data) };
    } catch (error) {
      if (error && error.name === 'AbortError') return { data: new Uint8Array(0) };
      throw error;
    }
  });

  /* ------------------------------------------------------------------ map */

  function niceScaleStep(target, steps) {
    let best = steps[0];
    for (const step of steps) {
      if (step <= target) best = step;
    }
    return best;
  }

  function metersBetween(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function updateRuler() {
    if (!state.map || !els.rulerBar || !els.rulerLabel) return;
    const canvas = state.map.getCanvas();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const span = Math.min(100, width - 40);
    if (span <= 10) return;
    const y = height / 2;
    const a = state.map.unproject([(width - span) / 2, y]);
    const b = state.map.unproject([(width + span) / 2, y]);
    const metersPerPixel = metersBetween(a, b) / span;
    if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return;
    const feetTarget = metersPerPixel * 90 * 3.280839895;
    let barMeters;
    let label;
    if (feetTarget < 900) {
      const feet = niceScaleStep(feetTarget, [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]);
      barMeters = feet / 3.280839895;
      label = feet.toLocaleString() + ' ft';
    } else {
      const miles = niceScaleStep(feetTarget / 5280, [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]);
      barMeters = miles * 1609.344;
      label = (miles < 1 ? miles.toFixed(1) : miles.toLocaleString()) + ' mi';
    }
    const barPixels = Math.max(24, Math.min(120, barMeters / metersPerPixel));
    els.rulerBar.style.width = barPixels.toFixed(1) + 'px';
    els.rulerLabel.textContent = label;
  }

  function initMap() {
    state.map = new maplibregl.Map({
      container: els.map,
      style: emptyStyle(),
      center: [-98.5, 39.5],
      zoom: 3.5,
      bearing: 0,
      pitch: 0,
      minZoom: 0,
      maxZoom: 18,
      attributionControl: false,
      renderWorldCopies: true,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0
    });

    state.map.addControl(new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }), 'top-right');
    try {
      state.map.dragRotate.disable();
      state.map.touchZoomRotate.disableRotation();
      state.map.keyboard.disableRotation();
      state.map.touchPitch.disable();
    } catch { }

    state.map.on('style.load', onStyleLoad);
    state.map.on('idle', scheduleOverlayRetry);
    state.map.on('idle', debounce(selectBestMap, 150));
    state.map.on('moveend', debounce(selectBestMap, 250));
    state.map.on('mousemove', (event) => {
      const lat = event.lngLat.lat;
      const lon = normalizeLon(event.lngLat.lng);
      els.hudCoords.textContent = `${formatLat(lat)} · ${formatLon(lon)}`;
    });
    state.map.on('mouseout', () => { els.hudCoords.textContent = 'lat — · lon —'; });
    state.map.on('move', () => {
      els.hudZoom.textContent = `zoom ${state.map.getZoom().toFixed(2)}`;
      updateRuler();
    });
    state.map.on('resize', updateRuler);
    state.map.on('load', updateRuler);
    state.map.on('click', onMapClick);
    state.map.on('error', (event) => {
      const message = String(event && event.error && event.error.message || '');
      if (!message) return;
      console.warn('[PortableMapViewer]', message);
      if (/pmtiles|Bad response|range|ETag|Failed to fetch/i.test(message) && Date.now() - state.lastTileError > 12000) {
        state.lastTileError = Date.now();
        toast('A map tile could not be read. The archive may have moved or changed.', 'error');
      }
    });

    state.map.once('load', () => { els.hudZoom.textContent = `zoom ${state.map.getZoom().toFixed(2)}`; });
    els.hudZoom.textContent = 'zoom 3.50';
    window.__portableMapViewer = { map: state.map, state };
  }

  function onStyleLoad() {
    state.styleReady = true;
    state.layersAdded.repeaters = Boolean(state.map.getSource('repeaters') && state.map.getSource('repeaters-points'));
    state.layersAdded.airports = Boolean(state.map.getSource('airports'));
    if (state.repeaters) addRepeaterLayers();
    if (state.airports) addAirportLayers();
    state.labelContrastBackup = {};
    if (dayNightEnabled()) addDayNightLayers();
    applyLayerVisibility();
    updateMarkerTextStyle();
    updateAttribution();
    if (state.settings.layers.daynightShadow && state.nightArea) applyDayNightLabelContrast(true);
    scheduleOverlayRetry();
  }

  function scheduleOverlayRetry() {
    clearTimeout(state.overlayRetry);
    state.overlayRetry = setTimeout(() => {
      if (!state.map) return;
      if (state.settings.layers.repeaters && state.repeaters && (!state.map.getSource('repeaters') || !state.map.getSource('repeaters-points'))) addRepeaterLayers();
      if (state.settings.layers.airports && state.airports && !state.map.getSource('airports')) addAirportLayers();
      if (dayNightEnabled() && (!state.map.getSource('daynight') || (state.settings.layers.nightlights && state.daynightLightsUrl && !state.map.getSource('daynight-lights')))) addDayNightLayers();
    }, 350);
  }

  function updateMarkerTextStyle() {
    if (!state.map) return;
    const dark = state.theme === 'dark';
    // Daylight: dark text with a light outline. Shadow: light text with a
    // thin dark outline, applied per marker so a view that straddles the
    // terminator keeps both treatments in the right places.
    const dayLabel = dark ? '#eef7fb' : '#17323d';
    const dayHalo = dark ? 'rgba(4,12,17,.92)' : 'rgba(255,255,255,.95)';
    const dayStroke = dark ? 'rgba(4,12,17,.9)' : 'rgba(255,255,255,.9)';
    const nightLabel = '#f4f8fa';
    const nightHalo = 'rgba(3,7,10,.95)';
    const nightStroke = 'rgba(3,7,10,.95)';
    ['repeaters-labels', 'airports-labels'].forEach((id) => {
      if (!state.map.getLayer(id)) return;
      state.map.setPaintProperty(id, 'text-color', withNight(dayLabel, nightLabel));
      state.map.setPaintProperty(id, 'text-halo-color', withNight(dayHalo, nightHalo));
      state.map.setPaintProperty(id, 'text-halo-width', withNight(1.1, 0.8));
    });
    ['repeaters-dots', 'airports-dots'].forEach((id) => {
      if (!state.map.getLayer(id)) return;
      state.map.setPaintProperty(id, 'circle-stroke-color', withNight(dayStroke, nightStroke));
      state.map.setPaintProperty(id, 'circle-stroke-width', withNight(0.9, 0.7));
    });
    [['repeaters-clusters', 'repeaters'], ['airports-clusters', 'airports']].forEach(([id, source]) => {
      if (!state.map.getLayer(id)) return;
      state.map.setPaintProperty(id, 'circle-color', clusterColor(source));
      if (source !== 'repeaters') {
        state.map.setPaintProperty(id, 'circle-stroke-color', withNight(dayStroke, nightStroke));
        state.map.setPaintProperty(id, 'circle-stroke-width', withNight(1.3, 0.7));
      }
    });
    [['repeaters-cluster-count', 'repeaters'], ['airports-cluster-count', 'airports']].forEach(([id, source]) => {
      if (!state.map.getLayer(id)) return;
      state.map.setPaintProperty(id, 'text-color', withNight(dark ? (source === 'repeaters' ? '#062019' : '#041b2b') : '#f4fbff', nightLabel));
      state.map.setPaintProperty(id, 'text-halo-color', withNight(dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.25)', nightHalo));
      state.map.setPaintProperty(id, 'text-halo-width', withNight(0.6, 0.6));
    });
  }

  /* ------------------------------------------------------------- maps */

  async function refreshMaps() {
    try {
      const data = await fetch('/api/maps', { cache: 'no-store' }).then((r) => r.json());
      state.maps = Array.isArray(data.maps) ? data.maps : [];
      renderMapList();
      updateSourceUi();
      if (!state.maps.length && state.mode === 'offline' && !state.manualMap) {
        showWelcome(true);
      } else if (state.maps.length) {
        showWelcome(false);
      }
    } catch (error) {
      console.warn('Map discovery failed', error);
      state.maps = [];
      renderMapList();
      updateSourceUi();
    }
  }

  function boundsContainViewport(map, view) {
    if (!hasBounds(map) || !view) return false;
    const west = view.getWest();
    const east = view.getEast();
    const south = view.getSouth();
    const north = view.getNorth();
    if (west > east) return false;
    return west >= map.bounds[0] - 0.2 && east <= map.bounds[2] + 0.2 &&
      south >= map.bounds[1] - 0.2 && north <= map.bounds[3] + 0.2;
  }

  function bestMapFor(lat, lon, view) {
    let candidates = state.maps.filter((m) => !m.error && hasBounds(m) && (isWorldBounds(m) || boundsContainViewport(m, view)));
    if (!candidates.length) {
      candidates = state.maps.filter((m) => !m.error && hasBounds(m) && boundsContain(m, lon, lat, 0.15));
    }
    if (!candidates.length) {
      return state.maps.find((m) => !m.error && (m.maxZoom || 0) <= 13) || state.maps.find((m) => !m.error) || null;
    }
    candidates.sort((a, b) => (b.maxZoom - a.maxZoom) || (mapArea(a) - mapArea(b)) || ((b.bytes || 0) - (a.bytes || 0)));
    return candidates[0];
  }

  async function selectBestMap() {
    if (state.mode !== 'offline' || state.manualMap || !state.maps.length) return;
    if (state.map.isMoving()) return;
    const center = state.map.getCenter();
    const best = bestMapFor(center.lat, center.lng, state.map.getBounds());
    if (!best) return;
    if (state.activeMap && state.activeMap.path === best.path) return;
    await activateMap(best, false);
  }

  async function activateMap(mapInfo, fit) {
    if (!mapInfo || mapInfo.error) return;
    if (state.mode === 'online') {
      state.mode = 'offline';
      updateSourceUi();
    }
    if (state.activeMap?.path === mapInfo.path && state.archive && !state.manualMap) {
      if (fit) fitActiveMap();
      return;
    }

    setBusy(true, `Opening ${mapInfo.name}…`);
    try {
      const url = '/' + encodeURI(mapInfo.path);
      const archive = new pmtiles.PMTiles(new pmtiles.FetchSource(url));
      await archive.getHeader();
      state.archive = archive;
      state.activeMap = mapInfo;
      state.manualMap = false;
      state.token += 1;
      state.map.setStyle(buildOfflineStyle());
      state.map.setMinZoom(0);
      state.map.setMaxZoom(18);
      updateSourceUi();
      updateAttribution();
      if (fit) fitActiveMap();
      showWelcome(false);
      setStatus('ready', statusLine());
      saveSettings();
    } catch (error) {
      console.error('Could not open map', error);
      setStatus('error', 'Map could not be opened');
      toast('Could not open ' + mapInfo.name + ': ' + (error.message || error), 'error', 9000);
      if (!state.archive) showWelcome(true);
    } finally {
      setBusy(false);
    }
  }

  async function activateManualFile(file) {
    if (!file) return;
    if (!/\.pmtiles$/i.test(file.name)) {
      toast('Choose a .pmtiles file.', 'error');
      return;
    }
    setBusy(true, `Opening ${file.name}…`);
    try {
      const archive = new pmtiles.PMTiles(new pmtiles.FileSource(file));
      const header = await archive.getHeader();
      if (header.specVersion > 3) throw new Error('This archive uses PMTiles spec v' + header.specVersion + '; this viewer supports v3.');
      if (header.tileType !== 1) throw new Error('This archive is not a vector basemap.');
      state.archive = archive;
      state.activeMap = {
        path: null,
        name: file.name,
        bytes: file.size,
        minZoom: header.minZoom,
        maxZoom: header.maxZoom,
        bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
        center: [header.centerLon, header.centerLat, header.centerZoom],
        tileType: header.tileType
      };
      state.manualMap = true;
      state.token += 1;
      state.mode = 'offline';
      state.map.setStyle(buildOfflineStyle());
      state.map.setMinZoom(0);
      state.map.setMaxZoom(18);
      updateSourceUi();
      updateAttribution();
      fitActiveMap();
      showWelcome(false);
      setStatus('ready', statusLine());
      toast('Opened local file. It is not copied into Maps.', 'ok');
    } catch (error) {
      console.error(error);
      toast('Could not open that file: ' + (error.message || error), 'error', 9000);
    } finally {
      setBusy(false);
    }
  }

  function fitActiveMap() {
    if (!state.activeMap || !hasBounds(state.activeMap)) {
      state.map.jumpTo({ center: [-98.5, 39.5], zoom: 3.5, bearing: 0, pitch: 0 });
      return;
    }
    if (isWorldBounds(state.activeMap)) {
      state.map.jumpTo({ center: [-98.5, 39.5], zoom: 3.5, bearing: 0, pitch: 0 });
      return;
    }
    state.map.fitBounds(state.activeMap.bounds, {
      padding: { top: 96, bottom: 64, left: document.body.classList.contains('sidebar-open') ? 390 : 70, right: 70 },
      maxZoom: 10,
      duration: 800
    });
  }

  function isWorldBounds(map) {
    if (!hasBounds(map)) return true;
    return (map.bounds[2] - map.bounds[0]) >= 350 || (map.bounds[3] - map.bounds[1]) >= 170;
  }

  /* ------------------------------------------------------------- online */

  async function setMode(mode, options = {}) {
    if (state.mode === mode && !options.force) {
      if (options.fit) fitActiveMap();
      return;
    }
    if (mode === 'online' && !isOnline()) {
      updateOnlineAvailability();
      toast(state.simulateOffline ? 'Simulated offline mode is on.' : 'Online mode needs an internet connection. Local maps still work.', 'info', 5000);
      return;
    }
    if (mode === 'online') {
      setBusy(true, 'Loading online OpenStreetMap style…');
      try {
        const { style } = await loadOnlineStyle();
        state.mode = 'online';
        state.map.setStyle(style);
        state.map.setMinZoom(0);
        state.map.setMaxZoom(20);
        updateSourceUi();
        updateAttribution();
        showWelcome(false);
        setStatus('ready', 'Online map');
        saveSettings();
      } catch (error) {
        console.error(error);
        state.mode = 'offline';
        updateSourceUi();
        setStatus(state.activeMap ? 'ready' : 'idle', state.activeMap ? statusLine() : 'No map loaded');
        if (!state.activeMap) showWelcome(true);
        toast('Online mode could not load. Check your internet connection.', 'error', 9000);
      } finally {
        setBusy(false);
      }
      return;
    }

    state.mode = 'offline';
    if (!state.activeMap && state.maps.length) {
      const center = state.map.getCenter();
      const best = bestMapFor(center.lat, center.lng, state.map.getBounds());
      if (best) {
        await activateMap(best, options.fit !== false);
        return;
      }
    }
    if (state.activeMap) {
      state.map.setStyle(buildOfflineStyle());
      state.map.setMinZoom(0);
      state.map.setMaxZoom(18);
      updateSourceUi();
      updateAttribution();
      setStatus('ready', statusLine());
      if (options.fit) fitActiveMap();
    } else {
      state.map.setStyle(emptyStyle());
      updateSourceUi();
      updateAttribution();
      setStatus('idle', 'No map loaded');
      showWelcome(true);
    }
    saveSettings();
  }

  /* ----------------------------------------------------------- map click */

  function expandCluster(sourceId, feature) {
    const source = state.map.getSource(sourceId);
    if (!source || typeof source.getClusterExpansionZoom !== 'function') return;
    const clusterId = feature.properties && feature.properties.cluster_id;
    if (clusterId === undefined) return;
    source.getClusterExpansionZoom(clusterId).then((zoom) => {
      state.map.easeTo({
        center: feature.geometry.coordinates,
        zoom: Math.min(18, zoom),
        duration: 650
      });
    }).catch(() => {});
  }

  async function onMapClick(event) {
    const layerIds = visibleLayers(['repeaters-clusters', 'repeaters-hit', 'airports-clusters', 'airports-hit']);
    if (layerIds.length) {
      const features = state.map.queryRenderedFeatures(event.point, { layers: layerIds });
      if (features.length) {
        const feature = features[0];
        if (feature.layer && feature.layer.id === 'repeaters-clusters') { expandCluster('repeaters', feature); return; }
        if (feature.layer && feature.layer.id === 'airports-clusters') { expandCluster('airports', feature); return; }
        if (feature.source === 'repeaters' || feature.source === 'repeaters-points') { showRepeaterDetail(feature.properties); return; }
        if (feature.source === 'airports') { showAirportDetail(feature.properties); return; }
      }
    }
  }

  /* ------------------------------------------------------------ details */

  function detailButton(label, iconId, onClick) {
    const button = el('button', 'btn');
    button.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', iconId);
    svg.appendChild(use);
    button.appendChild(svg);
    button.appendChild(el('span', '', label));
    button.addEventListener('click', onClick);
    return button;
  }

  function openDetail(kicker, title) {
    els.detail.hidden = false;
    els.detailKicker.textContent = kicker;
    els.detailTitle.textContent = title;
    els.detailBody.replaceChildren();
    els.detailActions.replaceChildren();
    els.detailClose.onclick = () => { els.detail.hidden = true; };
  }

  function detailGrid(rows) {
    const dl = el('dl', 'detail-grid');
    rows.forEach(([label, value]) => {
      if (value === undefined || value === null || value === '') return;
      dl.appendChild(el('dt', '', label));
      dl.appendChild(el('dd', '', value));
    });
    return dl;
  }

  function detailTags(tags) {
    const wrap = el('div', 'detail-tags');
    tags.forEach(([label, kind]) => { if (label) wrap.appendChild(el('span', 'tag ' + (kind || ''), label)); });
    return wrap;
  }

  function fmtDate(value) {
    if (!value) return '';
    const text = String(value);
    return text.length >= 10 ? text.slice(0, 10) : text;
  }

  function relativeAge(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const days = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (days < 0) return 'future date';
    if (days === 0) return 'today';
    if (days === 1) return '1 day ago';
    if (days < 30) return days + ' days ago';
    if (days < 365) {
      const months = Math.floor(days / 30);
      return months + (months === 1 ? ' month ago' : ' months ago');
    }
    const years = (days / 365).toFixed(1).replace(/\.0$/, '');
    return years + (years === '1' ? ' year ago' : ' years ago');
  }

  function showRepeaterDetail(props) {
    const output = Number(props.output);
    const input = Number(props.input);
    const call = String(props.callsign || 'Repeater');
    const city = String(props.city || '').split(',')[0].trim();
    const place = [city, props.county && props.county !== city ? props.county : '', props.state].filter(Boolean).join(', ');
    const date = props.updated || props.created || '';
    const dateText = date ? `${fmtDate(date)} · ${relativeAge(date)}` : 'Not provided';
    const description = String(props.description || '').trim();
    const webUrl = props.url || `https://www.qrz.com/db/${encodeURIComponent(call)}`;
    openDetail('Amateur repeater', call);
    els.detailBody.appendChild(detailGrid([
      ['Output', formatMHz(output)],
      ['Input', formatMHz(input)],
      ['Offset', props.offset ? (props.offsetSign || '') + Number(props.offset).toFixed(3) + ' MHz' : ''],
      ['Tone', Number(props.ctcss) > 0 ? Number(props.ctcss).toFixed(1) + ' Hz' : 'No tone listed'],
      ['Band / mode', [props.band, props.mode].filter(Boolean).join(' · ')],
      ['Location', place],
      ['Owner / trustee', props.owner || 'Not listed'],
      ['Group', props.group],
      ['Date', dateText],
      ['Source', props.source]
    ]));
    els.detailBody.appendChild(detailTags([
      [props.operational ? 'Operational' : 'Status unknown', props.operational ? 'good' : 'warn'],
      [props.open ? 'Open' : 'Restricted', props.open ? 'good' : 'warn'],
      [props.coordinated ? 'Coordinated' : '', ''],
      [props.ares ? 'ARES' : '', ''],
      [props.races ? 'RACES' : '', ''],
      [props.skywarn ? 'SKYWARN' : '', '']
    ]));
    if (description) {
      els.detailBody.appendChild(el('div', 'detail-note', description));
    }
    els.detailBody.appendChild(el('div', 'detail-note', 'Amateur repeater data is a reference snapshot. Verify access, tone and operational status before relying on it.'));
    els.detailActions.appendChild(detailButton('Center', '#i-target', () => {
      state.map.flyTo({ center: [Number(props.lon), Number(props.lat)], zoom: 12, duration: 900 });
    }));
    const webButton = detailButton(props.url ? 'Source page' : 'Look up callsign', '#i-external', () => {
      if (!isOnline()) {
        toast('This link is available when online.', 'info', 4000);
        return;
      }
      window.open(webUrl, '_blank', 'noopener');
    });
    if (!isOnline()) {
      webButton.disabled = true;
      webButton.title = 'Available when online';
    }
    els.detailActions.appendChild(webButton);
    els.detailActions.appendChild(detailButton('Copy frequency', '#i-copy', () => copyText(formatMHz(output))));
    els.detailActions.appendChild(detailButton('Copy coordinates', '#i-copy', () => copyText(`${Number(props.lat).toFixed(5)}, ${Number(props.lon).toFixed(5)}`)));
  }

  function showAirportDetail(props) {
    openDetail('Airport', String(props.name || props.ident || 'Airport'));
    els.detailBody.appendChild(detailGrid([
      ['Ident', [props.ident, props.iata, props.icao].filter(Boolean).join(' · ')],
      ['Type', String(props.type || '').replaceAll('_', ' ')],
      ['City', [props.city, props.country].filter(Boolean).join(', ')],
      ['Elevation', props.elev !== undefined && props.elev !== null ? `${Math.round(Number(props.elev))} ft` : ''],
      ['Scheduled', props.scheduled === true || props.scheduled === 'true' ? 'Yes' : 'No']
    ]));
    els.detailActions.appendChild(detailButton('Center', '#i-target', () => {
      state.map.flyTo({ center: [Number(props.lon), Number(props.lat)], zoom: 11, duration: 900 });
    }));
    els.detailActions.appendChild(detailButton('Copy coordinates', '#i-copy', () => copyText(`${Number(props.lat).toFixed(5)}, ${Number(props.lon).toFixed(5)}`)));
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied: ' + text, 'ok', 2500);
    } catch {
      toast('Copy failed. Select the value and copy it manually.', 'error');
    }
  }

  /* ----------------------------------------------------------- repeaters */

  function loadRepeatersData() {
    if (state.repeaters) return Promise.resolve(state.repeaters);
    if (state.repeatersLoading) return state.repeatersLoading;
    els.repeaterCount.textContent = 'Loading…';
    state.repeatersLoading = fetch('/Search/Repeaters/repeaters.json', { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => {
        state.repeaterMeta = data;
        state.repeaters = (data.repeaters || []).filter((r) => Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)));
        state.repeaters.forEach((r) => {
          r._search = normalize([r.callsign, r.city, r.county, r.state, r.band, r.mode, r.output, r.group, r.source].filter(Boolean).join(' '));
          r._callsign = normalize(r.callsign);
        });
        els.repeaterCount.textContent = state.repeaters.length.toLocaleString() + ' listings';
        renderBandChips();
        applyRepeaterFilters();
        if (state.settings.layers.repeaters) addRepeaterLayers();
        return state.repeaters;
      })
      .catch((error) => {
        console.error(error);
        els.repeaterCount.textContent = 'Not available';
        toast('The repeater snapshot could not be loaded.', 'error');
        return [];
      })
      .finally(() => { state.repeatersLoading = null; });
    return state.repeatersLoading;
  }

  function repeaterMatchesFilters(r) {
    if (!state.settings.repeaterBands[r.band || 'other']) return false;
    if (state.settings.repeaterFlags.operational && !r.operational) return false;
    if (state.settings.repeaterFlags.open && !r.open) return false;
    if (state.settings.repeaterFlags.emcomm && !(r.ares || r.races || r.skywarn)) return false;
    return true;
  }

  function repeaterFeatures() {
    return (state.repeaters || []).filter(repeaterMatchesFilters).map((r) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(r.lon), Number(r.lat)] },
      properties: {
        id: r.id, callsign: r.callsign, output: r.output, input: r.input, offset: r.offset,
        offsetSign: r.offsetSign, band: r.band, mode: r.mode, group: r.group, ctcss: r.ctcss,
        lat: r.lat, lon: r.lon, city: r.city, county: r.county, state: r.state,
        operational: r.operational, open: r.open, coordinated: r.coordinated,
        ares: r.ares, races: r.races, skywarn: r.skywarn,
        created: r.created, updated: r.updated, description: r.description,
        url: r.url, owner: r.owner, source: r.source
      }
    }));
  }

  function clusterColor(source) {
    return source === 'repeaters'
      ? (state.theme === 'dark' ? '#58cbaa' : '#137c69')
      : (state.theme === 'dark' ? '#64b5f6' : '#1565c0');
  }

  function markerNightArea() {
    return state.settings.layers.daynightShadow && state.nightArea ? state.nightArea : null;
  }

  // Marker styling is per feature: only markers inside the terminator get the
  // inverted light-on-dark treatment. Daylight markers keep the normal style.
  function withNight(dayValue, nightValue) {
    const area = markerNightArea();
    return area ? ['case', ['within', area], nightValue, dayValue] : dayValue;
  }

  function addRepeaterLayers() {
    if (!state.map || !state.repeaters) return;
    if (!state.map.isStyleLoaded()) { scheduleOverlayRetry(); return; }
    if (!state.map.getSource('repeaters') || !state.map.getSource('repeaters-points')) {
      const data = { type: 'FeatureCollection', features: repeaterFeatures() };
      if (!state.map.getSource('repeaters')) {
        state.map.addSource('repeaters', {
          type: 'geojson',
          data,
          cluster: true,
          clusterMaxZoom: 6,
          clusterRadius: 46
        });
      }
      if (!state.map.getSource('repeaters-points')) {
        state.map.addSource('repeaters-points', {
          type: 'geojson',
          data
        });
      }
    }
    if (!state.map.getLayer('repeaters-clusters')) {
      state.map.addLayer({
        id: 'repeaters-clusters',
        type: 'circle',
        source: 'repeaters',
        maxzoom: 6,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': clusterColor('repeaters'),
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 0.9, 6, 0],
          'circle-radius': ['step', ['get', 'point_count'], 9, 10, 13, 50, 17, 200, 21]
        }
      });
    }
    if (!state.map.getLayer('repeaters-cluster-count')) {
      state.map.addLayer({
        id: 'repeaters-cluster-count',
        type: 'symbol',
        source: 'repeaters',
        maxzoom: 6,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-allow-overlap': true
        },
        paint: {
          'text-color': withNight(state.theme === 'dark' ? '#062019' : '#f2fffb', '#f4f8fa'),
          'text-halo-color': withNight(state.theme === 'dark' ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.25)', 'rgba(3,7,10,.95)'),
          'text-halo-width': withNight(0.6, 0.6),
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 1, 6, 0]
        }
      });
    }
    if (!state.map.getLayer('repeaters-dots')) {
      state.map.addLayer({
        id: 'repeaters-dots',
        type: 'circle',
        source: 'repeaters-points',
        minzoom: 6,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2.6, 9, 3.2, 12, 4.2, 15, 5.8, 18, 7.5],
          'circle-color': ['match', ['get', 'band'], '2m', BAND_COLORS['2m'], '70cm', BAND_COLORS['70cm'], '1.25m', BAND_COLORS['1.25m'], '6m', BAND_COLORS['6m'], '10m', BAND_COLORS['10m'], 'GMRS', BAND_COLORS.GMRS, BAND_COLORS.other],
          'circle-stroke-color': withNight(state.theme === 'dark' ? 'rgba(4,12,17,.9)' : 'rgba(255,255,255,.95)', 'rgba(3,7,10,.95)'),
          'circle-stroke-width': withNight(0.9, 0.7),
          'circle-opacity': 0.9
        }
      });
    }
    if (!state.map.getLayer('repeaters-labels')) {
      state.map.addLayer({
        id: 'repeaters-labels',
        type: 'symbol',
        source: 'repeaters-points',
        minzoom: 7,
        layout: {
          'text-field': ['get', 'callsign'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-allow-overlap': false
        },
        paint: {
          'text-color': withNight(state.theme === 'dark' ? '#eef7fb' : '#17323d', '#f4f8fa'),
          'text-halo-color': withNight(state.theme === 'dark' ? 'rgba(4,12,17,.92)' : 'rgba(255,255,255,.95)', 'rgba(3,7,10,.95)'),
          'text-halo-width': withNight(1.1, 0.8)
        }
      });
    }
    if (!state.map.getLayer('repeaters-hit')) {
      state.map.addLayer({
        id: 'repeaters-hit',
        type: 'circle',
        source: 'repeaters-points',
        minzoom: 6,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 8, 10, 12, 15, 16],
          'circle-color': '#000',
          'circle-opacity': 0.01
        }
      });
    }
    state.layersAdded.repeaters = true;
    updateMarkerTextStyle();
    applyLayerVisibility();
    applyRepeaterFilters();
  }

  function applyRepeaterFilters() {
    if (!state.map) return;
    const data = { type: 'FeatureCollection', features: repeaterFeatures() };
    const source = state.map.getSource('repeaters');
    const points = state.map.getSource('repeaters-points');
    if (source) source.setData(data);
    if (points) points.setData(data);
    if (state.repeaters) {
      const shown = state.repeaters.filter(repeaterMatchesFilters).length;
      els.repeaterCount.textContent = shown === state.repeaters.length
        ? state.repeaters.length.toLocaleString() + ' listings'
        : shown.toLocaleString() + ' of ' + state.repeaters.length.toLocaleString();
      els.repeaterFilterNote.textContent = shown === state.repeaters.length
        ? 'All listings match the current filters.'
        : shown.toLocaleString() + ' of ' + state.repeaters.length.toLocaleString() + ' listings match.';
    }
    updateLayerKicker();
  }

  function renderBandChips() {
    els.repeaterBands.replaceChildren();
    BANDS.forEach((band) => {
      const button = el('button', 'chip' + (state.settings.repeaterBands[band.id] ? ' on' : ''), band.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        state.settings.repeaterBands[band.id] = !state.settings.repeaterBands[band.id];
        button.classList.toggle('on', state.settings.repeaterBands[band.id]);
        applyRepeaterFilters();
        saveSettings();
      });
      els.repeaterBands.appendChild(button);
    });
  }

  /* ------------------------------------------------------------ airports */

  function loadAirportsData() {
    if (state.airports) return Promise.resolve(state.airports);
    if (state.airportsLoading) return state.airportsLoading;
    els.airportCount.textContent = 'Loading…';
    state.airportsLoading = fetch('/Search/Reference/airports.json', { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => {
        state.airportMeta = data;
        state.airports = (data.airports || []).filter((a) => Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lon)));
        state.airports.forEach((a) => {
          a._search = normalize([a.ident, a.iata, a.icao, a.name, a.city, a.country, a.type].filter(Boolean).join(' '));
        });
        els.airportCount.textContent = state.airports.length.toLocaleString() + ' airports';
        applyAirportFilters();
        if (state.settings.layers.airports) addAirportLayers();
        return state.airports;
      })
      .catch((error) => {
        console.error(error);
        els.airportCount.textContent = 'Not available';
        return [];
      })
      .finally(() => { state.airportsLoading = null; });
    return state.airportsLoading;
  }

  function airportMatchesFilters(a) {
    const allThree = state.settings.airportTypes.large_airport && state.settings.airportTypes.medium_airport && state.settings.airportTypes.small_airport;
    if (!allThree && !state.settings.airportTypes[a.type]) return false;
    if (state.settings.airportScheduled && !a.scheduled) return false;
    return true;
  }

  function airportFeatures() {
    return (state.airports || []).filter(airportMatchesFilters).map((a) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(a.lon), Number(a.lat)] },
      properties: {
        id: a.id, ident: a.id, iata: a.iata, icao: a.icao, name: a.name, type: a.type,
        lat: a.lat, lon: a.lon, elev: a.elev, city: a.city, country: a.country, scheduled: a.scheduled
      }
    }));
  }

  function addAirportLayers() {
    if (!state.map || !state.airports) return;
    if (!state.map.isStyleLoaded()) { scheduleOverlayRetry(); return; }
    if (!state.map.getSource('airports')) {
      state.map.addSource('airports', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: airportFeatures() }
      });
    }
    const dotLayers = [
      ['airports-large', 'large_airport', 3, '#64b5f6'],
      ['airports-medium', 'medium_airport', 5.5, '#4db6ac'],
      ['airports-small', 'small_airport', 8, '#90a4ae']
    ];
    dotLayers.forEach(([id, type, minzoom, color]) => {
      if (state.map.getLayer(id)) return;
      state.map.addLayer({
        id,
        type: 'circle',
        source: 'airports',
        minzoom,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], minzoom, 2.2, 10, 3.2, 14, 4.8],
          'circle-color': color,
          'circle-stroke-color': state.theme === 'dark' ? 'rgba(4,12,17,.9)' : 'rgba(255,255,255,.95)',
          'circle-stroke-width': 0.8,
          'circle-opacity': 0.88
        }
      });
    });
    if (!state.map.getLayer('airports-labels')) {
      state.map.addLayer({
        id: 'airports-labels',
        type: 'symbol',
        source: 'airports',
        minzoom: 7,
        filter: ['in', ['get', 'type'], ['literal', ['large_airport', 'medium_airport']]],
        layout: {
          'text-field': ['coalesce', ['get', 'iata'], ['get', 'ident']],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-allow-overlap': false
        },
        paint: { 'text-color': state.theme === 'dark' ? '#eef7fb' : '#17323d', 'text-halo-color': state.theme === 'dark' ? 'rgba(4,12,17,.92)' : 'rgba(255,255,255,.95)', 'text-halo-width': 1.1 }
      });
    }
    if (!state.map.getLayer('airports-hit')) {
      state.map.addLayer({
        id: 'airports-hit',
        type: 'circle',
        source: 'airports',
        minzoom: 5,
        paint: { 'circle-radius': 12, 'circle-color': '#000', 'circle-opacity': 0.01 }
      });
    }
    state.layersAdded.airports = true;
    updateMarkerTextStyle();
    applyLayerVisibility();
    applyAirportFilters();
  }

  function airportLayerFilter(type) {
    if (!state.settings.airportTypes[type]) return ['==', ['get', 'type'], '__none__'];
    const parts = [['==', ['get', 'type'], type]];
    if (state.settings.airportScheduled) parts.push(['==', ['get', 'scheduled'], true]);
    return ['all', ...parts];
  }

  function applyAirportFilters() {
    if (!state.map) return;
    const source = state.map.getSource('airports');
    if (source) source.setData({ type: 'FeatureCollection', features: airportFeatures() });
    const typeLayers = {
      large_airport: 'airports-large',
      medium_airport: 'airports-medium',
      small_airport: 'airports-small'
    };
    Object.entries(typeLayers).forEach(([type, id]) => {
      if (state.map.getLayer(id)) state.map.setFilter(id, airportLayerFilter(type));
    });
    const selected = Object.keys(typeLayers).filter((t) => state.settings.airportTypes[t]);
    const labelParts = [selected.length ? ['in', ['get', 'type'], ['literal', selected]] : ['==', ['get', 'type'], '__none__']];
    if (state.settings.airportScheduled) labelParts.push(['==', ['get', 'scheduled'], true]);
    const expression = ['all', ...labelParts];
    ['airports-labels', 'airports-hit'].forEach((id) => {
      if (state.map.getLayer(id)) state.map.setFilter(id, expression);
    });
    if (state.airports) {
      const shown = state.airports.filter(airportMatchesFilters).length;
      els.airportCount.textContent = shown === state.airports.length
        ? state.airports.length.toLocaleString() + ' airports'
        : shown.toLocaleString() + ' of ' + state.airports.length.toLocaleString();
    }
    applyLayerVisibility();
  }

  function applyLayerVisibility() {
    if (!state.map) return;
    ['repeaters-clusters', 'repeaters-cluster-count', 'repeaters-dots', 'repeaters-labels', 'repeaters-hit'].forEach((id) => {
      if (state.map.getLayer(id)) state.map.setLayoutProperty(id, 'visibility', state.settings.layers.repeaters ? 'visible' : 'none');
    });
    ['airports-large', 'airports-medium', 'airports-small', 'airports-labels', 'airports-hit'].forEach((id) => {
      if (state.map.getLayer(id)) state.map.setLayoutProperty(id, 'visibility', state.settings.layers.airports ? 'visible' : 'none');
    });
    updateDayNightVisibility();
    updateLayerKicker();
  }

  function updateLayerKicker() {
    const active = [];
    if (state.settings.layers.repeaters) active.push('repeaters');
    if (state.settings.layers.airports) active.push('airports');
    if (state.settings.layers.daynightShadow || state.settings.layers.nightlights) active.push('day/night');
    els.layerKicker.textContent = active.length ? active.join(' · ') : 'none';
  }

  function setSimulateOffline(enabled) {
    state.simulateOffline = Boolean(enabled);
    state.settings.simulateOffline = state.simulateOffline;
    els.offlineNote.hidden = !state.simulateOffline;
    updateOnlineAvailability();
    if (state.simulateOffline && state.mode === 'online') {
      setMode('offline', { fit: false });
    }
    if (els.spacewxDialog.open) refreshSpaceWeather();
    toast(state.simulateOffline ? 'Simulated offline mode on. Online tiles and live feeds are disabled.' : 'Simulated offline mode off.', 'info', 4000);
    saveSettings();
  }

  async function toggleLayer(kind, enabled) {
    if (kind === 'repeaters') {
      state.settings.layers.repeaters = enabled;
      if (enabled) {
        await loadRepeatersData();
        addRepeaterLayers();
      }
      applyLayerVisibility();
      applyRepeaterFilters();
    } else {
      state.settings.layers.airports = enabled;
      if (enabled) {
        await loadAirportsData();
        addAirportLayers();
      }
      applyLayerVisibility();
      applyAirportFilters();
    }
    saveSettings();
  }

  /* ------------------------------------------------------------- day/night */

  const DAYNIGHT_COORDINATES = [[-180, 85], [180, 85], [180, -85], [-180, -85]];
  const NIGHT_LIGHTS_URL = 'data/night-lights.png';
  const NIGHT_LIGHTS_WIDTH = 2048;
  const NIGHT_LIGHTS_HEIGHT = 1024;

  function solarPosition(date) {
    const rad = Math.PI / 180;
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const meanLongitude = (280.460 + 0.9856474 * n) % 360;
    const meanAnomaly = (357.528 + 0.9856003 * n) % 360;
    const eclipticLongitude = meanLongitude + 1.915 * Math.sin(meanAnomaly * rad) + 0.020 * Math.sin(2 * meanAnomaly * rad);
    const obliquity = 23.439 - 0.0000004 * n;
    const declination = Math.asin(Math.sin(obliquity * rad) * Math.sin(eclipticLongitude * rad));
    const rightAscension = Math.atan2(Math.cos(obliquity * rad) * Math.sin(eclipticLongitude * rad), Math.cos(eclipticLongitude * rad));
    const gmst = ((18.697374558 + 24.06570982441908 * n) % 24 + 24) % 24;
    let subsolarLon = rightAscension / rad - gmst * 15;
    subsolarLon = ((subsolarLon + 540) % 360) - 180;
    return { declination, subsolarLon };
  }

  function lonForColumn(x, width) {
    return -180 + ((x + 0.5) / width) * 360;
  }

  function latForRow(y, height) {
    const rad = Math.PI / 180;
    const mercatorTop = Math.asinh(Math.tan(85 * rad));
    const mercator = mercatorTop - (2 * mercatorTop) * ((y + 0.5) / height);
    return Math.atan(Math.sinh(mercator)) / rad;
  }

  // Convert the rendered shadow mask into one or more polygons. Each meridian
  // crosses the night cap in a single latitude span, so the union of those
  // spans is a simple polygon. Splitting at the antimeridian keeps every ring
  // inside one map copy, which is what MapLibre's `within` expression expects.
  function buildNightArea(image, width, height, cutoff) {
    const columns = new Array(width);
    for (let x = 0; x < width; x += 1) {
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < height; y += 1) {
        if (image.data[(y * width + x) * 4 + 3] >= cutoff) {
          if (top < 0) top = y;
          bottom = y;
        }
      }
      columns[x] = top < 0 ? null : { top, bottom };
    }
    const step = Math.max(1, Math.round(width / 160));
    const polygons = [];
    let x = 0;
    while (x < width) {
      if (!columns[x]) { x += 1; continue; }
      const start = x;
      while (x < width && columns[x]) x += 1;
      const end = x - 1;
      const xs = [];
      for (let cx = start; cx <= end; cx += step) xs.push(cx);
      if (xs[xs.length - 1] !== end) xs.push(end);
      const ring = [];
      for (const cx of xs) {
        ring.push([lonForColumn(cx, width), latForRow(columns[cx].top, height)]);
      }
      for (let i = xs.length - 1; i >= 0; i -= 1) {
        const cx = xs[i];
        ring.push([lonForColumn(cx, width), latForRow(columns[cx].bottom, height)]);
      }
      const cleaned = [];
      for (const point of ring) {
        const lon = Math.round(point[0] * 1000) / 1000;
        const lat = Math.round(point[1] * 1000) / 1000;
        const last = cleaned[cleaned.length - 1];
        if (!last || last[0] !== lon || last[1] !== lat) cleaned.push([lon, lat]);
      }
      if (cleaned.length < 4) continue;
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) cleaned.push([first[0], first[1]]);
      let signed = 0;
      for (let i = 0; i < cleaned.length - 1; i += 1) {
        signed += cleaned[i][0] * cleaned[i + 1][1] - cleaned[i + 1][0] * cleaned[i][1];
      }
      if (signed < 0) cleaned.reverse();
      polygons.push([cleaned]);
    }
    return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : null;
  }

  function renderDayNightImage(now) {
    const solar = solarPosition(now);
    const width = 720;
    const height = 360;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return '';
    const image = context.createImageData(width, height);
    const rad = Math.PI / 180;
    const sinDec = Math.sin(solar.declination);
    const cosDec = Math.cos(solar.declination);
    // Keep the night side dark enough to read as night, but light enough that
    // the underlying map labels (dark text on the light basemap) stay legible.
    const maxNightAlpha = state.theme === 'light' ? 138 : 122;
    const mercatorTop = Math.asinh(Math.tan(85 * rad));
    for (let y = 0; y < height; y += 1) {
      const mercator = mercatorTop - (2 * mercatorTop) * ((y + 0.5) / height);
      const latitude = Math.atan(Math.sinh(mercator));
      const sinLat = Math.sin(latitude);
      const cosLat = Math.cos(latitude);
      for (let x = 0; x < width; x += 1) {
        const longitude = -180 + ((x + 0.5) / width) * 360;
        const hourAngle = (longitude - solar.subsolarLon) * rad;
        const sinAltitude = sinLat * sinDec + cosLat * cosDec * Math.cos(hourAngle);
        const altitude = Math.asin(Math.max(-1, Math.min(1, sinAltitude))) / rad;
        let alpha = 0;
        if (altitude < 0) {
          const t = Math.max(0, Math.min(1, -altitude / 18));
          const smooth = t * t * (3 - 2 * t);
          alpha = Math.round(maxNightAlpha * smooth);
        }
        const index = (y * width + x) * 4;
        image.data[index] = 2;
        image.data[index + 1] = 6;
        image.data[index + 2] = 11;
        image.data[index + 3] = alpha;
      }
    }
    state.nightArea = buildNightArea(image, width, height, Math.max(1, Math.round(maxNightAlpha * 0.4)));
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function preloadNightLights() {
    if (state.nightLightsImage || state.nightLightsLoading) return;
    state.nightLightsLoading = true;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      state.nightLightsImage = image;
      state.nightLightsLoading = false;
      if (state.settings.layers.nightlights) addDayNightLayers();
    };
    image.onerror = () => { state.nightLightsLoading = false; };
    image.src = NIGHT_LIGHTS_URL;
  }

  function renderNightLightsImage(now) {
    const source = state.nightLightsImage;
    if (!source) return '';
    const width = NIGHT_LIGHTS_WIDTH;
    const height = NIGHT_LIGHTS_HEIGHT;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return '';
    context.clearRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const frame = context.getImageData(0, 0, width, height);
    const solar = solarPosition(now);
    const rad = Math.PI / 180;
    const sinDec = Math.sin(solar.declination);
    const cosDec = Math.cos(solar.declination);
    const mercatorTop = Math.asinh(Math.tan(85 * rad));
    const rowSin = new Float32Array(height);
    const rowCos = new Float32Array(height);
    for (let y = 0; y < height; y += 1) {
      const mercator = mercatorTop - (2 * mercatorTop) * ((y + 0.5) / height);
      const latitude = Math.atan(Math.sinh(mercator));
      rowSin[y] = Math.sin(latitude);
      rowCos[y] = Math.cos(latitude);
    }
    const columnCos = new Float32Array(width);
    for (let x = 0; x < width; x += 1) {
      const longitude = -180 + ((x + 0.5) / width) * 360;
      columnCos[x] = Math.cos((longitude - solar.subsolarLon) * rad);
    }
    for (let y = 0; y < height; y += 1) {
      const sinLat = rowSin[y];
      const cosLat = rowCos[y];
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        const alpha = frame.data[index + 3];
        if (!alpha) continue;
        const sinAltitude = sinLat * sinDec + cosLat * cosDec * columnCos[x];
        const altitude = Math.asin(Math.max(-1, Math.min(1, sinAltitude))) / rad;
        const t = Math.max(0, Math.min(1, -altitude / 10));
        const smooth = t * t * (3 - 2 * t);
        frame.data[index + 3] = Math.round(alpha * smooth);
      }
    }
    context.putImageData(frame, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function nightLightsOpacityExpression() {
    // City lights are a wide-area visual flourish, not a detail layer:
    // keep them strong at world/continent zooms and fade them past zoom 3.
    return ['interpolate', ['linear'], ['zoom'], 1, 0.9, 2.5, 0.85, 3, 0.55, 4.2, 0, 18, 0];
  }

  function firstSymbolLayerId() {
    const style = state.map && state.map.getStyle();
    return style && style.layers ? style.layers.find((layer) => layer.type === 'symbol')?.id : undefined;
  }

  function dayNightEnabled() {
    return Boolean(state.settings.layers.daynightShadow || state.settings.layers.nightlights);
  }

  function applyDayNightLabelContrast(enabled) {
    if (!state.map) return;
    const layers = state.map.getStyle()?.layers || [];
    if (enabled && state.nightArea) {
      const area = state.nightArea;
      for (const layer of layers) {
        if (layer.type !== 'symbol' || !layer.layout || !layer.layout['text-field']) continue;
        if (layer.id === 'roads_shields') continue;
        if (!state.labelContrastBackup[layer.id]) {
          state.labelContrastBackup[layer.id] = {
            textColor: state.map.getPaintProperty(layer.id, 'text-color'),
            haloColor: state.map.getPaintProperty(layer.id, 'text-halo-color'),
            haloWidth: state.map.getPaintProperty(layer.id, 'text-halo-width'),
            haloBlur: state.map.getPaintProperty(layer.id, 'text-halo-blur')
          };
        }
        const original = state.labelContrastBackup[layer.id];
        const dayColor = original.textColor === undefined ? '#000000' : original.textColor;
        const dayHalo = original.haloColor === undefined ? 'rgba(0,0,0,0)' : original.haloColor;
        const dayWidth = original.haloWidth === undefined ? 0 : original.haloWidth;
        const dayBlur = original.haloBlur === undefined ? 0 : original.haloBlur;
        // Only the part of a label that falls inside the shadow gets the
        // light fill and dark outline; daytime labels keep their original
        // colours exactly.
        state.map.setPaintProperty(layer.id, 'text-color', ['case', ['within', area], '#f4f8fa', dayColor]);
        state.map.setPaintProperty(layer.id, 'text-halo-color', ['case', ['within', area], 'rgba(3,7,10,.95)', dayHalo]);
        state.map.setPaintProperty(layer.id, 'text-halo-width', ['case', ['within', area], 1.25, dayWidth]);
        state.map.setPaintProperty(layer.id, 'text-halo-blur', ['case', ['within', area], 0.2, dayBlur]);
      }
    } else {
      Object.entries(state.labelContrastBackup).forEach(([id, original]) => {
        if (!state.map.getLayer(id)) return;
        if (original.textColor !== undefined) state.map.setPaintProperty(id, 'text-color', original.textColor);
        if (original.haloColor !== undefined) state.map.setPaintProperty(id, 'text-halo-color', original.haloColor);
        if (original.haloWidth !== undefined) state.map.setPaintProperty(id, 'text-halo-width', original.haloWidth);
        if (original.haloBlur !== undefined) state.map.setPaintProperty(id, 'text-halo-blur', original.haloBlur);
      });
      state.labelContrastBackup = {};
    }
  }

  function addDayNightLayers() {
    if (!state.map || !dayNightEnabled()) return;
    if (!state.map.isStyleLoaded()) { scheduleOverlayRetry(); return; }
    if (state.settings.layers.nightlights) preloadNightLights();
    if (state.settings.layers.daynightShadow && !state.daynightDataUrl) {
      state.daynightDataUrl = renderDayNightImage(new Date());
    }
    if (state.settings.layers.nightlights && state.nightLightsImage && !state.daynightLightsUrl) {
      state.daynightLightsUrl = renderNightLightsImage(new Date());
    }
    const before = firstSymbolLayerId();
    if (state.daynightDataUrl) {
      if (!state.map.getSource('daynight')) {
        state.map.addSource('daynight', { type: 'image', url: state.daynightDataUrl, coordinates: DAYNIGHT_COORDINATES });
      } else {
        const source = state.map.getSource('daynight');
        if (source && typeof source.updateImage === 'function') source.updateImage({ url: state.daynightDataUrl, coordinates: DAYNIGHT_COORDINATES });
      }
      if (!state.map.getLayer('daynight-layer')) {
        state.map.addLayer({ id: 'daynight-layer', type: 'raster', source: 'daynight', paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } }, before);
      }
    }
    if (state.daynightLightsUrl) {
      if (!state.map.getSource('daynight-lights')) {
        state.map.addSource('daynight-lights', { type: 'image', url: state.daynightLightsUrl, coordinates: DAYNIGHT_COORDINATES });
      } else {
        const source = state.map.getSource('daynight-lights');
        if (source && typeof source.updateImage === 'function') source.updateImage({ url: state.daynightLightsUrl, coordinates: DAYNIGHT_COORDINATES });
      }
      if (!state.map.getLayer('daynight-lights-layer')) {
        state.map.addLayer({
          id: 'daynight-lights-layer',
          type: 'raster',
          source: 'daynight-lights',
          paint: { 'raster-opacity': nightLightsOpacityExpression(), 'raster-fade-duration': 0 }
        }, before);
      }
    }
    updateDayNightVisibility();
    if (state.settings.layers.daynightShadow && state.nightArea) applyDayNightLabelContrast(true);
  }

  function updateDayNightVisibility() {
    if (!state.map) return;
    if (state.map.getLayer('daynight-layer')) {
      state.map.setLayoutProperty('daynight-layer', 'visibility', state.settings.layers.daynightShadow ? 'visible' : 'none');
    }
    if (state.map.getLayer('daynight-lights-layer')) {
      state.map.setLayoutProperty('daynight-lights-layer', 'visibility', state.settings.layers.nightlights ? 'visible' : 'none');
    }
  }

  function refreshDayNight() {
    if (!dayNightEnabled() || !state.map) return;
    if (state.settings.layers.daynightShadow) {
      state.daynightDataUrl = renderDayNightImage(new Date());
      const daySource = state.map.getSource('daynight');
      if (daySource && typeof daySource.updateImage === 'function') {
        daySource.updateImage({ url: state.daynightDataUrl, coordinates: DAYNIGHT_COORDINATES });
      } else {
        addDayNightLayers();
      }
    }
    if (state.settings.layers.nightlights && state.nightLightsImage) {
      state.daynightLightsUrl = renderNightLightsImage(new Date());
      const lightsSource = state.map.getSource('daynight-lights');
      if (lightsSource && typeof lightsSource.updateImage === 'function') {
        lightsSource.updateImage({ url: state.daynightLightsUrl, coordinates: DAYNIGHT_COORDINATES });
      } else {
        addDayNightLayers();
      }
    }
    els.daynightNote.textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (state.settings.layers.daynightShadow) {
      applyDayNightLabelContrast(true);
      updateMarkerTextStyle();
    }
  }

  function startDayNightTimer() {
    clearInterval(state.daynightTimer);
    if (!dayNightEnabled()) return;
    state.daynightTimer = setInterval(refreshDayNight, 60000);
  }

  function toggleDaynightShadow(enabled) {
    state.settings.layers.daynightShadow = Boolean(enabled);
    if (state.settings.layers.daynightShadow) {
      state.daynightDataUrl = '';
      addDayNightLayers();
      applyDayNightLabelContrast(true);
    } else {
      applyDayNightLabelContrast(false);
    }
    updateMarkerTextStyle();
    startDayNightTimer();
    updateDayNightVisibility();
    updateLayerKicker();
    saveSettings();
  }

  function toggleNightlights(enabled) {
    state.settings.layers.nightlights = Boolean(enabled);
    if (state.settings.layers.nightlights) {
      preloadNightLights();
      addDayNightLayers();
      refreshDayNight();
    }
    startDayNightTimer();
    updateDayNightVisibility();
    updateLayerKicker();
    saveSettings();
  }

  /* --------------------------------------------------------------- places */

  function loadPlacesData() {
    if (state.places) return Promise.resolve(state.places);
    if (state.placesLoading) return state.placesLoading;
    state.placesLoading = fetch('/Search/Reference/places.json', { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => {
        const countries = data.countries || {};
        const places = (data.places || []).map((p) => ({
          kind: 'city',
          name: p[0],
          ascii: p[1] || p[0],
          admin1: p[2] || '',
          country: p[3] || '',
          countryName: countries[p[3]] || p[3] || '',
          lat: Number(p[4]),
          lon: Number(p[5]),
          population: Number(p[6]) || 0,
          nameNorm: normalize(p[0] + ' ' + (p[1] || '')),
          search: normalize([p[0], p[1], p[2], p[3], countries[p[3]], p[3] === 'US' ? 'USA' : ''].filter(Boolean).join(' '))
        })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
        const postal = (data.postal || []).map((p) => ({
          kind: 'zip',
          name: p[0],
          place: p[1] || '',
          admin1: p[2] || '',
          country: 'US',
          countryName: 'United States',
          lat: Number(p[3]),
          lon: Number(p[4]),
          population: 0,
          nameNorm: normalize(p[0]),
          search: normalize([p[0], p[1], p[2], 'United States US'].filter(Boolean).join(' '))
        })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
        state.places = { places, postal };
        return state.places;
      })
      .catch((error) => {
        console.warn('Place index unavailable', error);
        return null;
      })
      .finally(() => { state.placesLoading = null; });
    return state.placesLoading;
  }

  /* -------------------------------------------------------------- search */

  function validCoordinate(lat, lon) {
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  }

  function dmsToDecimal(deg, min, sec, hemi) {
    let value = Number(deg || 0) + Number(min || 0) / 60 + Number(sec || 0) / 3600;
    if (String(hemi || '').toUpperCase() === 'S' || String(hemi || '').toUpperCase() === 'W') value = -value;
    return value;
  }

  function parseHemispherePair(text) {
    const normalized = String(text)
      .replace(/[°º]/g, ' ')
      .replace(/['’′]/g, ' ')
      .replace(/["”″]/g, ' ')
      .replace(/[,;]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const latPattern = /(?:^|\s)([NS])\s*(\d{1,3}(?:\.\d+)?)(?:\s+(\d{1,2}(?:\.\d+)?))?(?:\s+(\d{1,2}(?:\.\d+)?))?\b|(?:^|\s)(\d{1,3}(?:\.\d+)?)(?:\s+(\d{1,2}(?:\.\d+)?))?(?:\s+(\d{1,2}(?:\.\d+)?))?\s*([NS])\b/i;
    const lonPattern = /(?:^|\s)([EW])\s*(\d{1,3}(?:\.\d+)?)(?:\s+(\d{1,2}(?:\.\d+)?))?(?:\s+(\d{1,2}(?:\.\d+)?))?\b|(?:^|\s)(\d{1,3}(?:\.\d+)?)(?:\s+(\d{1,2}(?:\.\d+)?))?(?:\s+(\d{1,2}(?:\.\d+)?))?\s*([EW])\b/i;
    const latMatch = latPattern.exec(normalized);
    const lonMatch = lonPattern.exec(normalized);
    if (!latMatch || !lonMatch) return null;
    let lat;
    let lon;
    if (latMatch[1]) lat = dmsToDecimal(latMatch[2], latMatch[3], latMatch[4], latMatch[1]);
    else lat = dmsToDecimal(latMatch[5], latMatch[6], latMatch[7], latMatch[8]);
    if (lonMatch[1]) lon = dmsToDecimal(lonMatch[2], lonMatch[3], lonMatch[4], lonMatch[1]);
    else lon = dmsToDecimal(lonMatch[5], lonMatch[6], lonMatch[7], lonMatch[8]);
    return validCoordinate(lat, lon) ? { lat, lon } : null;
  }

  function parseNumberPair(text) {
    const numbers = String(text).match(/[-+]?\d{1,3}(?:\.\d+)?/g);
    if (!numbers || numbers.length < 2) return null;
    const values = numbers.map(Number);
    if (values.length >= 6) {
      // DMS without hemisphere letters: 40 42 46 74 0 21
      const lat = dmsToDecimal(values[0], values[1], values[2]);
      const lon = dmsToDecimal(values[3], values[4], values[5]);
      if (validCoordinate(lat, lon)) return { lat, lon };
    }
    if (values.length === 4) {
      // Degrees and minutes only: 40 42 74 0
      const lat = dmsToDecimal(values[0], values[1]);
      const lon = dmsToDecimal(values[2], values[3]);
      if (validCoordinate(lat, lon)) return { lat, lon };
    }
    let lat = values[0];
    let lon = values[1];
    if (Math.abs(lat) > 90 && Math.abs(lon) <= 90) {
      const swap = lat;
      lat = lon;
      lon = swap;
    }
    return validCoordinate(lat, lon) ? { lat, lon } : null;
  }

  function parseCoordinates(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    // Google Maps links: .../@40.7128,-74.0060,15z or ?q=40.7128,-74.0060
    let match = text.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (!match) match = text.match(/[?&](?:q|query|ll)=(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i);
    if (match) {
      const lat = Number(match[1]);
      const lon = Number(match[2]);
      if (validCoordinate(lat, lon)) return { lat, lon };
    }

    // geo: URI
    match = text.match(/^geo:\s*(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)/i);
    if (match) {
      const lat = Number(match[1]);
      const lon = Number(match[2]);
      if (validCoordinate(lat, lon)) return { lat, lon };
    }

    // Full or recoverable Plus Code.
    const plus = text.match(/([23456789CFGHJMPQRVWX]{4,}\+[23456789CFGHJMPQRVWX]{2,})/i);
    if (plus && window.OpenLocationCode) {
      try {
        let code = plus[1].toUpperCase();
        if (code.length < 10 && window.OpenLocationCode.recoverNearest) {
          const center = state.map ? state.map.getCenter() : { lat: 0, lng: 0 };
          code = window.OpenLocationCode.recoverNearest(code, center.lat, center.lng);
        }
        const area = window.OpenLocationCode.decode(code);
        if (area && validCoordinate(area.latitudeCenter, area.longitudeCenter)) {
          return { lat: area.latitudeCenter, lon: area.longitudeCenter };
        }
      } catch { }
    }

    let cleaned = text
      .replace(/^geo:\s*/i, ' ')
      .replace(/\b(lat|latitude|lon|lng|long|longitude|coords?|coordinates?)\b\s*[:=]?/gi, ' ')
      .replace(/[()\[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // MGRS
    if (window.mgrs && /^\d{1,2}[C-X][A-Z]{2}\s*\d{2,10}$/i.test(cleaned)) {
      try {
        const point = window.mgrs.toPoint(cleaned);
        if (point && validCoordinate(point[1], point[0])) return { lat: point[1], lon: point[0] };
      } catch { }
    }

    // UTM: 31U 448252 5411955 (optional E/N letters)
    if (window.LifeboatUtm) {
      const utm = cleaned.match(/^\s*(\d{1,2})([C-X])\s+(\d{5,7})\s*[EN]?\s+(\d{5,7})\s*[EN]?\s*$/i);
      if (utm) {
        try {
          const result = window.LifeboatUtm.toLatLon(Number(utm[1]), utm[2], Number(utm[3]), Number(utm[4]));
          if (result && validCoordinate(result.lat, result.lon)) return result;
        } catch { }
      }
    }

    const hemisphere = parseHemispherePair(cleaned);
    if (hemisphere) return hemisphere;

    // Never mine a coordinate pair out of prose. "1400 Pennsylvania Ave"
    // must go to the address search, not become 14.00 / 140.00.
    if (/[a-z]/i.test(cleaned)) return null;
    return parseNumberPair(cleaned);
  }

  function placeMatchScore(place, norm, tokens) {
    if (!tokens.length) return -1;
    let score = -1;
    if (place.nameNorm === norm) score = 9000;
    else if (place.nameNorm.startsWith(norm)) score = 6500;
    else if (place.search.includes(norm)) score = 4200;
    else if (tokens.every((t) => place.search.includes(t))) score = 3200;
    else if (fuzzyTokenMatch(place.nameNorm, norm)) score = 1600;
    if (score < 0) return -1;
    return score + Math.min(2200, Math.log10((place.population || 0) + 1) * 380);
  }

  function searchPlacesLocal(query) {
    if (!state.places) return [];
    const norm = normalize(query);
    if (!norm) return [];
    const tokens = norm.split(' ').filter(Boolean);
    const hits = [];
    const includePostal = /\d/.test(norm);
    const scan = (records, kind) => {
      for (const record of records) {
        let score = -1;
        if (kind === 'zip') {
          if (record.name === norm) score = 9800;
          else if (record.name.startsWith(norm)) score = 6200;
          else if (record.search.includes(norm)) score = 2800;
        } else {
          score = placeMatchScore(record, norm, tokens);
        }
        if (score >= 0) hits.push({ score, record });
      }
    };
    scan(state.places.places, 'city');
    if (includePostal) scan(state.places.postal, 'zip');
    hits.sort((a, b) => b.score - a.score || (b.record.population || 0) - (a.record.population || 0) || a.record.name.localeCompare(b.record.name));
    return hits.slice(0, 6).map((hit) => {
      const r = hit.record;
      const isZip = r.kind === 'zip';
      return {
        type: isZip ? 'zip' : 'city',
        title: isZip ? r.name : r.name,
        subtitle: isZip
          ? ['ZIP · ' + [r.place, r.admin1].filter(Boolean).join(', ')].filter(Boolean).join(' ')
          : [r.admin1, r.countryName, r.population ? Math.round(r.population).toLocaleString() + ' people' : ''].filter(Boolean).join(' · '),
        lat: r.lat,
        lon: r.lon,
        zoom: isZip ? 12 : r.population >= 500000 ? 10 : r.population >= 100000 ? 11 : 12,
        score: hit.score
      };
    });
  }

  function searchRepeatersLocal(query) {
    if (!state.repeaters) return [];
    const norm = normalize(query);
    if (!norm) return [];
    const tokens = norm.split(' ').filter(Boolean);
    const numeric = /^\d+(?:\.\d+)?$/.test(norm);
    const hits = [];
    for (const r of state.repeaters) {
      let score = -1;
      if (r._callsign === norm) score = 10000;
      else if (r._callsign.startsWith(norm)) score = 9000;
      else if (numeric && String(r.output).startsWith(norm)) score = 8700;
      else if (numeric && String(r.input).startsWith(norm)) score = 8500;
      else if (r._search.includes(norm)) score = 4200;
      else if (tokens.every((t) => r._search.includes(t))) score = 3000;
      else if (fuzzyTokenMatch(r._search, norm)) score = 1400;
      if (score < 0) continue;
      if (r.operational) score += 120;
      if (r.open) score += 60;
      hits.push({ score, record: r });
    }
    hits.sort((a, b) => b.score - a.score || String(a.record.callsign).localeCompare(String(b.record.callsign)));
    return hits.slice(0, 6).map((hit) => {
      const r = hit.record;
      return {
        type: 'repeater',
        title: [r.callsign, formatMHz(r.output)].filter(Boolean).join(' · '),
        subtitle: [r.city, r.state, r.band, r.mode].filter(Boolean).join(' · '),
        lat: Number(r.lat),
        lon: Number(r.lon),
        zoom: 12,
        score: hit.score,
        data: r
      };
    });
  }

  function searchAirportsLocal(query) {
    if (!state.airports) return [];
    const norm = normalize(query);
    if (!norm) return [];
    const tokens = norm.split(' ').filter(Boolean);
    const hits = [];
    for (const a of state.airports) {
      const ident = normalize(a.id || a.ident || '');
      const iata = normalize(a.iata || '');
      const icao = normalize(a.icao || '');
      let score = -1;
      if (ident === norm || iata === norm || icao === norm) score = 9800;
      else if (ident.startsWith(norm) || iata.startsWith(norm) || icao.startsWith(norm)) score = 9000;
      else if (a._search.includes(norm)) score = 4500;
      else if (tokens.every((t) => a._search.includes(t))) score = 3300;
      else if (fuzzyTokenMatch(a._search, norm)) score = 1500;
      if (score < 0) continue;
      if (a.type === 'large_airport') score += 200;
      if (a.scheduled) score += 100;
      hits.push({ score, record: a });
    }
    hits.sort((a, b) => b.score - a.score || String(a.record.name).localeCompare(String(b.record.name)));
    return hits.slice(0, 5).map((hit) => {
      const a = hit.record;
      return {
        type: 'airport',
        title: a.name || a.id,
        subtitle: [[a.iata || a.icao || a.id].filter(Boolean).join(' · '), a.city, a.country].filter(Boolean).join(' · '),
        lat: Number(a.lat),
        lon: Number(a.lon),
        zoom: a.type === 'large_airport' ? 9 : 11,
        score: hit.score,
        data: a
      };
    });
  }

  function countryHintForQuery(text) {
    const raw = String(text || '');
    const norm = normalize(raw);
    if (!norm) return '';
    if (/\b(usa|united states|u s a)\b/.test(norm)) return 'us';
    if (/\b(canada|canadian)\b/.test(norm)) return 'ca';
    if (/\b(mexico|mexican|cdmx)\b/.test(norm)) return 'mx';
    const tokens = norm.split(' ');
    if (tokens.some((t) => US_STATE_CODES.includes(t))) return 'us';
    if (US_STATE_NAMES.some((name) => norm === name || norm.startsWith(name + ' ') || norm.includes(' ' + name + ' '))) return 'us';
    if (/\b\d{5}(?:-\d{4})?\b/.test(raw)) return 'us';
    if (CA_PROVINCE_NAMES.some((name) => norm.includes(name))) return 'ca';
    if (/\b[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d\b/.test(raw)) return 'ca';
    return '';
  }

  async function searchGridPin(query) {
    if (!state.gridpinReady) return [];
    const hint = countryHintForQuery(query);
    if (hint) {
      const ready = (state.gridpin?.sheets || []).filter((s) => s.ready).map((s) => String(s.country).toLowerCase());
      if (!ready.includes(hint)) {
        const names = { us: 'U.S.', ca: 'Canadian', mx: 'Mexican' };
        state.gridpinNotice = `${names[hint] || hint.toUpperCase()} address data is not installed. Download it from Maps & data.`;
        return [];
      }
    }
    try {
      const country = hint ? `&country=${encodeURIComponent(hint)}` : '';
      const data = await fetch(`/api/gridpin/search?q=${encodeURIComponent(query)}&limit=6${country}`, { cache: 'no-store' }).then((r) => r.json());
      const hits = (data.results || []).map((r) => {
        if (r.weak === true) return null;
        const lat = Number(r.lat);
        const lon = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || (Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6)) return null;
        const isPoi = r.match_level === 'POI' || r.poi_layer === true;
        const title = [r.housenumber, r.street].filter(Boolean).join(' ') || r.label || r.commune || 'Address';
        const confidence = Number(r.confidence) || 0;
        const subtitle = [r.commune, r.postcode, r.country ? String(r.country).toUpperCase() : '', isPoi ? 'business / landmark' : 'address', confidence < 0.4 ? 'low confidence' : ''].filter(Boolean).join(' · ');
        return {
          type: isPoi ? 'poi' : 'address',
          title,
          subtitle,
          lat,
          lon,
          zoom: 16,
          score: 7000 + confidence * 1200,
          data: r
        };
      }).filter(Boolean);
      if (!hits.length && hint) {
        state.gridpinNotice = `No strong ${hint.toUpperCase()} address match. Try adding the town or ZIP.`;
      }
      return hits;
    } catch (error) {
      console.warn('GridPin search failed', error);
      return [];
    }
  }

  async function runSearch(query) {
    const seq = ++state.searchSeq;
    state.gridpinNotice = '';
    const text = String(query || '').trim();
    if (!text || text.length < 2) {
      hideSearchResults();
      return;
    }

    const hits = [];
    const coords = parseCoordinates(text);
    if (coords) {
      hits.push({
        type: 'coords',
        title: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`,
        subtitle: 'Coordinates · click to center',
        lat: coords.lat,
        lon: coords.lon,
        zoom: 13,
        score: 20000
      });
    }

    if (!state.places && !state.placesLoading) loadPlacesData();
    if (state.places) hits.push(...searchPlacesLocal(text));
    if (state.repeaters) hits.push(...searchRepeatersLocal(text));
    if (state.airports) hits.push(...searchAirportsLocal(text));
    const gridHits = await searchGridPin(text);

    if (seq !== state.searchSeq) return;
    hits.push(...gridHits);
    const seen = new Set();
    const unique = hits.filter((hit) => {
      if (!Number.isFinite(hit.lat) || !Number.isFinite(hit.lon)) return false;
      const key = `${hit.type}|${hit.title}|${hit.lat.toFixed(4)}|${hit.lon.toFixed(4)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => b.score - a.score);
    renderSearchResults(unique.slice(0, 14), text);
  }

  function renderSearchResults(hits, query) {
    els.searchResults.replaceChildren();
    state.searchHits = hits;
    state.searchIndex = -1;
    if (!hits.length) {
      const empty = el('div', 'search-empty');
      empty.appendChild(el('strong', '', 'No matches'));
      empty.appendChild(el('div', '', state.gridpinNotice || (state.repeatersLoading || state.airportsLoading || state.placesLoading
        ? 'Loading local directories, try again in a moment.'
        : 'Try a different spelling, a ZIP code, a callsign, or “lat, lon”.')));
      if (!state.gridpinReady) {
        const button = el('button', 'btn', 'Get offline address search');
        button.type = 'button';
        button.style.marginTop = '10px';
        button.addEventListener('click', () => window.open('download.html', '_blank'));
        empty.appendChild(button);
      }
      els.searchResults.appendChild(empty);
      els.searchResults.hidden = false;
      return;
    }

    hits.forEach((hit, index) => {
      const button = el('button', 'search-result');
      button.type = 'button';
      button.dataset.index = String(index);
      const badge = el('span', 'result-badge ' + hit.type, hit.type === 'repeater' ? 'RPT' : hit.type === 'airport' ? 'AIR' : hit.type === 'city' ? 'CITY' : hit.type === 'zip' ? 'ZIP' : hit.type === 'coords' ? 'LL' : hit.type === 'poi' ? 'POI' : 'ADDR');
      const main = el('span', 'result-main');
      main.appendChild(el('span', 'result-title', hit.title));
      main.appendChild(el('span', 'result-meta', hit.subtitle || ''));
      button.appendChild(badge);
      button.appendChild(main);
      button.addEventListener('click', () => goToResult(hit));
      els.searchResults.appendChild(button);
    });

    if (state.gridpinNotice) {
      const footer = el('div', 'search-empty');
      footer.appendChild(el('div', '', state.gridpinNotice));
      els.searchResults.appendChild(footer);
    } else if (!state.gridpinReady) {
      const footer = el('div', 'search-empty');
      footer.appendChild(el('div', '', 'Offline address and business search is not installed.'));
      const button = el('button', 'btn', 'Download search data');
      button.type = 'button';
      button.style.marginTop = '8px';
      button.addEventListener('click', () => window.open('download.html', '_blank'));
      footer.appendChild(button);
      els.searchResults.appendChild(footer);
    }
    els.searchResults.hidden = false;
  }

  function goToResult(hit) {
    if (!hit) return;
    els.searchResults.hidden = true;
    state.map.flyTo({ center: [hit.lon, hit.lat], zoom: hit.zoom || 13, duration: 900 });
    if (hit.type === 'repeater') {
      showRepeaterDetail(hit.data);
    } else if (hit.type === 'airport') {
      showAirportDetail(hit.data);
    }
  }

  function hideSearchResults() {
    els.searchResults.hidden = true;
    els.searchResults.replaceChildren();
    state.searchHits = [];
    state.searchIndex = -1;
  }

  function setSearchIndex(index) {
    if (!state.searchHits.length) return;
    state.searchIndex = (index + state.searchHits.length) % state.searchHits.length;
    const buttons = els.searchResults.querySelectorAll('.search-result');
    buttons.forEach((button, i) => button.classList.toggle('active', i === state.searchIndex));
    const active = buttons[state.searchIndex];
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  /* ------------------------------------------------------------- settings */

  function settingsSnapshot() {
    return {
      theme: state.theme,
      mode: state.mode,
      sidebar: document.body.classList.contains('sidebar-open'),
      layers: { ...state.settings.layers },
      repeaterBands: { ...state.settings.repeaterBands },
      repeaterFlags: { ...state.settings.repeaterFlags },
      airportTypes: { ...state.settings.airportTypes },
      airportScheduled: state.settings.airportScheduled,
      simulateOffline: Boolean(state.simulateOffline),
      activeMap: state.activeMap?.path || null
    };
  }

  function saveSettings() {
    if (!state.settingsLoaded) return;
    state.settings = { ...state.settings, ...settingsSnapshot() };
    const snapshot = settingsSnapshot();
    try { localStorage.setItem('pmv.settings', JSON.stringify(snapshot)); } catch { }
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot) }).catch(() => {});
    }, 400);
  }

  async function loadSettings() {
    let loaded = null;
    try {
      const data = await fetch('/api/settings', { cache: 'no-store' }).then((r) => r.json());
      if (data && Object.keys(data).length) loaded = data;
    } catch { }
    if (!loaded) {
      try { loaded = JSON.parse(localStorage.getItem('pmv.settings') || 'null'); } catch { }
    }
    const source = loaded || {};
    const legacyDaynight = Boolean(source.layers && source.layers.daynight);
    state.settings = {
      ...DEFAULT_SETTINGS,
      ...source,
      layers: {
        ...DEFAULT_SETTINGS.layers,
        ...(source.layers || {}),
        daynightShadow: Boolean(source.layers?.daynightShadow ?? legacyDaynight),
        nightlights: Boolean(source.layers?.nightlights ?? legacyDaynight)
      },
      repeaterBands: { ...DEFAULT_SETTINGS.repeaterBands, ...(source.repeaterBands || {}) },
      repeaterFlags: { ...DEFAULT_SETTINGS.repeaterFlags, ...(source.repeaterFlags || {}) },
      airportTypes: { ...DEFAULT_SETTINGS.airportTypes, ...(source.airportTypes || {}) },
      simulateOffline: Boolean(source.simulateOffline)
    };
    state.theme = state.settings.theme === 'light' ? 'light' : 'dark';
    state.simulateOffline = Boolean(state.settings.simulateOffline);
    state.settingsLoaded = true;
  }

  function applySettingsToUi() {
    els.repeaterToggle.checked = Boolean(state.settings.layers.repeaters);
    els.airportToggle.checked = Boolean(state.settings.layers.airports);
    els.rfOperational.checked = Boolean(state.settings.repeaterFlags.operational);
    els.rfOpen.checked = Boolean(state.settings.repeaterFlags.open);
    els.rfEmcomm.checked = Boolean(state.settings.repeaterFlags.emcomm);
    els.afLarge.checked = Boolean(state.settings.airportTypes.large_airport);
    els.afMedium.checked = Boolean(state.settings.airportTypes.medium_airport);
    els.afSmall.checked = Boolean(state.settings.airportTypes.small_airport);
    els.afScheduled.checked = Boolean(state.settings.airportScheduled);
    els.daynightShadowToggle.checked = Boolean(state.settings.layers.daynightShadow);
    els.nightlightsToggle.checked = Boolean(state.settings.layers.nightlights);
    els.simulateOffline.checked = Boolean(state.simulateOffline);
    els.offlineNote.hidden = !state.simulateOffline;
    document.body.classList.toggle('sidebar-open', state.settings.sidebar !== false);
    renderBandChips();
  }

  /* ---------------------------------------------------------------- theme */

  function applyTheme(theme, rebuild = true) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    // The application chrome stays dark; only the map style changes.
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.dataset.mapTheme = state.theme;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = 'dark';
    els.themeLight.classList.toggle('active', state.theme === 'light');
    els.themeDark.classList.toggle('active', state.theme === 'dark');
    if (state.settings.layers.daynightShadow) {
      // The terminator alpha is tuned per map theme; the city-lights image
      // itself does not depend on the theme and can be reused.
      state.daynightDataUrl = '';
    }
    state.labelContrastBackup = {};
    if (!rebuild || !state.map) return;
    if (state.mode === 'online') {
      loadOnlineStyle().then(({ style }) => {
        state.map.setStyle(style);
        updateAttribution();
        updateSourceUi();
        setStatus('ready', statusLine());
      }).catch(() => {});
    } else if (state.activeMap) {
      state.map.setStyle(buildOfflineStyle());
    } else {
      state.map.setStyle(emptyStyle());
    }
  }

  /* -------------------------------------------------------------- online */

  function offlineAttribution() {
    let value = state.activeMap?.attribution || '© OpenStreetMap contributors · Protomaps';
    if (/openstreetmap/i.test(value) && !/protomaps/i.test(value)) value += ' · Protomaps';
    if (/protomaps/i.test(value) && !/odbl|open data commons/i.test(value)) value += ' · ODbL';
    return value;
  }

  function updateAttribution() {
    const text = state.mode === 'online'
      ? (state.onlineAttribution || '© OpenStreetMap contributors · OpenFreeMap / CARTO')
      : offlineAttribution();
    els.attribution.textContent = text;
    els.sidebarAttribution.textContent = text;
  }

  function updateSourceUi() {
    if (els.topOffline) els.topOffline.classList.toggle('active', state.mode === 'offline');
    if (els.topOnline) els.topOnline.classList.toggle('active', state.mode === 'online');
    els.status.dataset.source = state.mode;
    els.brandSub.textContent = state.mode === 'online' ? 'Online map' : state.activeMap ? 'Offline map' : 'No map loaded';
    els.sidebarSub.textContent = state.mode === 'online' ? 'Online OpenStreetMap' : (state.activeMap?.name || 'Offline vector map');
    els.sourceNote.textContent = state.mode === 'online'
      ? 'Online mode uses OpenFreeMap Liberty (light) or CARTO Dark Matter (dark). Requires internet.'
      : state.manualMap
        ? 'Local file opened from disk. It is not stored in Maps; add it there to keep it.'
        : state.maps.length > 1
          ? state.maps.length + ' archives discovered. The best detail follows the map view.'
          : state.maps.length === 1 ? 'One local archive discovered.' : 'No archives in Maps yet.';
    renderMapList();
    updateAttribution();
    if (state.mode === 'offline' && state.activeMap) setStatus('ready', statusLine());
  }

  function renderMapList() {
    if (!els.mapList) return;
    els.mapList.replaceChildren();
    if (state.manualMap && state.activeMap) {
      const item = el('div', 'map-item active');
      item.appendChild(el('span', 'dot'));
      item.appendChild(el('span', 'name', state.activeMap.name + ' (local file)'));
      item.appendChild(el('span', 'zoom', `z${state.activeMap.minZoom}–${state.activeMap.maxZoom}`));
      els.mapList.appendChild(item);
    }
    state.maps.forEach((map) => {
      if (map.error) return;
      const button = el('button', 'map-item' + (state.activeMap?.path === map.path ? ' active' : ''));
      button.type = 'button';
      button.title = map.path + (map.bytes ? ' · ' + formatBytes(map.bytes) : '');
      button.appendChild(el('span', 'dot'));
      button.appendChild(el('span', 'name', map.name));
      button.appendChild(el('span', 'zoom', `z${map.minZoom}–${map.maxZoom}`));
      button.addEventListener('click', () => { setMode('offline').then(() => activateMap(map, true)); });
      els.mapList.appendChild(button);
    });
    if (!state.maps.length && !state.manualMap) {
      const note = el('div', 'map-item');
      note.appendChild(el('span', 'name', 'No .pmtiles archives in Maps'));
      els.mapList.appendChild(note);
    }
  }

  function statusLine() {
    if (state.mode === 'online') return 'Online map';
    if (!state.activeMap) return 'No map loaded';
    return 'Offline map';
  }

  /* ------------------------------------------------------------- welcome */

  function showWelcome(show) {
    els.welcome.hidden = !show;
    if (show) {
      els.welcomeLead.textContent = state.maps.length
        ? 'The archives in Maps could not be used. Download a map pack or open a compatible .pmtiles file.'
        : 'Download a map pack, or place a compatible .pmtiles file in the Maps folder.';
    }
  }

  /* ------------------------------------------------------------ gridpin */

  async function refreshGridPinStatus() {
    try {
      const data = await fetch('/api/gridpin/status', { cache: 'no-store' }).then((r) => r.json());
      state.gridpin = data;
      state.gridpinReady = Boolean(data.ready);
      updateSearchSourceStatus();
      updateSearchHint();
    } catch {
      state.gridpinReady = false;
    }
  }

  function updateSearchSourceStatus() {
    els.searchSourceStatus.replaceChildren();
    const rows = [];
    const add = (label, detail, ok) => {
      const row = el('div', '', '');
      const strong = el('b', '', label + ': ');
      row.appendChild(strong);
      row.appendChild(el('span', '', detail));
      if (ok === false) row.style.color = 'var(--muted-2)';
      rows.push(row);
    };
    add('Towns & ZIPs', state.places ? 'GeoNames · worldwide' : 'loading…', true);
    add('Repeaters', state.repeaters ? state.repeaters.length.toLocaleString() + ' ARD/HearHam listings' : 'loading…', true);
    add('Airports', state.airports ? state.airports.length.toLocaleString() + ' OurAirports entries' : 'loading…', true);
    if (state.gridpinReady) {
      const sheets = (state.gridpin.sheets || []).filter((s) => s.ready).map((s) => s.label || s.country.toUpperCase());
      add('Addresses & places', sheets.length ? sheets.join(', ') + ' · offline GridPin' : 'offline GridPin', true);
    } else if (state.gridpin?.installed) {
      add('Addresses & places', 'not installed — use Maps & data', false);
    } else {
      add('Addresses & places', 'GridPin engine missing', false);
    }
    rows.forEach((row) => els.searchSourceStatus.appendChild(row));
  }

  function updateSearchHint() {
    els.searchHint.textContent = state.gridpinReady
      ? 'Address, business, town, ZIP, callsign, frequency — or paste coordinates in almost any format.'
      : 'Town, ZIP, callsign, frequency — or paste coordinates in almost any format. Offline addresses need the optional search pack.';
  }

  function isOnline() {
    return navigator.onLine && !state.simulateOffline;
  }

  function updateOnlineAvailability() {
    const online = isOnline();
    [els.topOnline].forEach((button) => {
      if (!button) return;
      button.disabled = !online;
      button.title = online ? 'Online OpenStreetMap tiles' : 'Requires internet';
    });
    if (els.refreshRepeaters) {
      els.refreshRepeaters.disabled = !online;
      els.refreshRepeaters.title = online ? 'Refresh from ARD / HearHam' : 'Requires internet';
    }
  }

  async function refreshSystem() {
    try {
      const data = await fetch('/api/system', { cache: 'no-store' }).then((r) => r.json());
      const free = formatBytes(data.freeBytes || 0);
      els.dataKicker.textContent = free + ' free';
      els.dataStatus.textContent = `${state.maps.length} map archive${state.maps.length === 1 ? '' : 's'} discovered · ${free} free`;
      els.dataStatus.className = 'data-status';
    } catch { }
  }

  /* -------------------------------------------------------- space weather */

  function swTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function swDateTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function swCard(label, value, unit, time) {
    const card = el('div', 'sw-card');
    card.appendChild(el('span', 'sw-label', label));
    card.appendChild(el('strong', 'sw-value', value));
    card.appendChild(el('span', 'sw-unit', unit));
    if (time) card.appendChild(el('span', 'sw-time', 'Observed ' + swTime(time)));
    return card;
  }

  function setSpaceWxImage(id, name, label) {
    const image = document.getElementById(id);
    if (!image) return;
    const fallback = image.parentElement ? image.parentElement.querySelector('.sw-image-fallback') : null;
    image.classList.remove('loaded');
    if (fallback) {
      fallback.hidden = false;
      fallback.textContent = 'Loading ' + label + '…';
    }
    image.onload = () => {
      image.classList.add('loaded');
      if (fallback) fallback.hidden = true;
    };
    image.onerror = () => {
      image.classList.remove('loaded');
      if (fallback) {
        fallback.hidden = false;
        fallback.textContent = isOnline() ? 'Image unavailable' : 'Image unavailable offline';
      }
    };
    const offline = isOnline() ? '' : '&offline=1';
    image.src = `/api/spacewx/image?name=${encodeURIComponent(name)}&t=${Date.now()}${offline}`;
  }

  function loadSpaceWeatherImages() {
    setSpaceWxImage('spacewx-sun-img', 'sun', 'solar image');
    setSpaceWxImage('spacewx-aurora-img', 'aurora', 'aurora image');
    setSpaceWxImage('spacewx-corona-img', 'corona', 'corona image');
  }

  function openSpaceWeather() {
    els.spacewxDialog.showModal();
    refreshSpaceWeather();
  }

  async function refreshSpaceWeather() {
    els.spacewxGrid.replaceChildren();
    loadSpaceWeatherImages();
    const offlineOnly = !isOnline();
    els.spacewxRefresh.disabled = offlineOnly;
    els.spacewxStatus.classList.remove('is-cached');
    els.spacewxStatus.textContent = offlineOnly ? 'Loading cached data…' : 'Loading current values…';
    try {
      const url = '/api/spacewx' + (offlineOnly ? '?offline=1' : '');
      const data = await fetch(url, { cache: 'no-store' }).then((r) => r.json());
      if (!data || !data.available) {
        els.spacewxStatus.classList.remove('is-cached');
        els.spacewxStatus.textContent = (data && data.reason) || 'Space weather is temporarily unavailable.';
        return;
      }
      if (data.cached) {
        const when = swDateTime(data.cachedAt) || 'unknown';
        els.spacewxStatus.textContent = 'Cached data — offline · last updated ' + when;
        els.spacewxStatus.classList.add('is-cached');
      } else {
        els.spacewxStatus.classList.remove('is-cached');
        els.spacewxStatus.textContent = 'Updated ' + (swTime(data.updated) || 'just now') + ' · NOAA SWPC';
      }
      const grid = els.spacewxGrid;
      grid.appendChild(swCard('Kp index', data.kp ? Number(data.kp.value).toFixed(2) : '—', 'planetary K index', data.kp?.time));
      grid.appendChild(swCard('Solar flux', data.solarFlux ? Math.round(Number(data.solarFlux.value)) : '—', 'F10.7 sfu', data.solarFlux?.time));
      grid.appendChild(swCard('Solar wind', data.solarWind ? Math.round(Number(data.solarWind.speed)) : '—', data.solarWind?.density ? `${Number(data.solarWind.density).toFixed(1)} p/cm³` : 'km/s', data.solarWind?.time));
      grid.appendChild(swCard('Bz (GSM)', data.bz ? Number(data.bz.value).toFixed(1) : '—', 'nT', data.bz?.time));
      grid.appendChild(swCard('X-ray', data.xray ? data.xray.xrayClass : '—', 'GOES 0.1–0.8 nm', data.xray?.time));
      grid.appendChild(swCard('Protons ≥10 MeV', data.protons ? Number(data.protons.value).toFixed(2) : '—', 'pfu', data.protons?.time));
      if (data.errors && data.errors.length) {
        const note = el('div', 'sw-errors', 'Some feeds are unavailable: ' + data.errors.join(' · '));
        grid.appendChild(note);
      }
    } catch (error) {
      console.warn('Space weather unavailable', error);
      els.spacewxStatus.classList.remove('is-cached');
      els.spacewxStatus.textContent = 'Space weather is temporarily unavailable.';
    }
  }

  /* ------------------------------------------------------------ download */

  function openDownload() {
    window.open('download.html', '_blank');
  }

  function openFilePicker() {
    els.fileInput.click();
  }

  async function openMapsFolder() {
    try {
      await fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Maps' }) });
    } catch {
      toast('Could not open the Maps folder.', 'error');
    }
  }

  async function refreshRepeaters() {
    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'repeaters' })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Another download is running.');
      }
      const job = await response.json();
      toast('Refreshing amateur repeater data…', 'info');
      pollJob(job.id, (finished) => {
        if (finished.state === 'completed') {
          toast('Repeater snapshot refreshed.', 'ok');
          state.repeaters = null;
          state.repeatersLoading = null;
          if (state.settings.layers.repeaters) loadRepeatersData().then(addRepeaterLayers);
          updateSearchSourceStatus();
        } else if (finished.state === 'failed') {
          toast('Repeater refresh failed: ' + (finished.error || finished.message), 'error', 9000);
        }
      });
    } catch (error) {
      toast(error.message || String(error), 'error');
    }
  }

  function pollJob(id, onDone) {
    const timer = setInterval(async () => {
      try {
        const job = await fetch('/api/jobs/' + id, { cache: 'no-store' }).then((r) => r.json());
        if (job.state === 'completed' || job.state === 'failed' || job.state === 'cancelled') {
          clearInterval(timer);
          onDone(job);
        }
        els.dataStatus.textContent = `${job.title}: ${job.message || job.state}${job.bytesTotal ? ' · ' + formatBytes(job.bytesDone) + ' / ' + formatBytes(job.bytesTotal) : ''}`;
        els.dataStatus.className = 'data-status ' + (job.state === 'failed' ? 'error' : job.state === 'completed' ? 'ok' : '');
      } catch {
        clearInterval(timer);
      }
    }, 700);
  }

  /* ---------------------------------------------------------------- boot */

  function bindUi() {
    els.sidebarToggle.addEventListener('click', () => {
      document.body.classList.toggle('sidebar-open');
      saveSettings();
      setTimeout(() => state.map && state.map.resize(), 250);
    });
    els.sidebarClose.addEventListener('click', () => {
      document.body.classList.remove('sidebar-open');
      saveSettings();
      setTimeout(() => state.map && state.map.resize(), 250);
    });

    els.downloadBtn.addEventListener('click', openDownload);
    els.openDownload.addEventListener('click', openDownload);
    els.welcomeDownload.addEventListener('click', openDownload);
    els.welcomeOpen.addEventListener('click', openFilePicker);
    els.openFile.addEventListener('click', openFilePicker);
    els.openMapsFolder.addEventListener('click', openMapsFolder);
    els.refreshRepeaters.addEventListener('click', refreshRepeaters);

    els.fileInput.addEventListener('change', () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = '';
      if (file) activateManualFile(file);
    });

    els.topOffline.addEventListener('click', () => setMode('offline', { fit: true }));
    els.topOnline.addEventListener('click', () => setMode('online'));

    els.repeaterToggle.addEventListener('change', () => toggleLayer('repeaters', els.repeaterToggle.checked));
    els.airportToggle.addEventListener('change', () => toggleLayer('airports', els.airportToggle.checked));
    els.daynightShadowToggle.addEventListener('change', () => toggleDaynightShadow(els.daynightShadowToggle.checked));
    els.nightlightsToggle.addEventListener('change', () => toggleNightlights(els.nightlightsToggle.checked));
    els.simulateOffline.addEventListener('change', () => setSimulateOffline(els.simulateOffline.checked));

    els.repeaterFilterBtn.addEventListener('click', () => {
      const open = els.repeaterFilters.hidden;
      els.repeaterFilters.hidden = !open;
      els.repeaterFilterBtn.classList.toggle('active', open);
    });
    els.airportFilterBtn.addEventListener('click', () => {
      const open = els.airportFilters.hidden;
      els.airportFilters.hidden = !open;
      els.airportFilterBtn.classList.toggle('active', open);
    });
    els.rfOperational.addEventListener('change', () => { state.settings.repeaterFlags.operational = els.rfOperational.checked; applyRepeaterFilters(); saveSettings(); });
    els.rfOpen.addEventListener('change', () => { state.settings.repeaterFlags.open = els.rfOpen.checked; applyRepeaterFilters(); saveSettings(); });
    els.rfEmcomm.addEventListener('change', () => { state.settings.repeaterFlags.emcomm = els.rfEmcomm.checked; applyRepeaterFilters(); saveSettings(); });
    els.afLarge.addEventListener('change', () => { state.settings.airportTypes.large_airport = els.afLarge.checked; applyAirportFilters(); saveSettings(); });
    els.afMedium.addEventListener('change', () => { state.settings.airportTypes.medium_airport = els.afMedium.checked; applyAirportFilters(); saveSettings(); });
    els.afSmall.addEventListener('change', () => { state.settings.airportTypes.small_airport = els.afSmall.checked; applyAirportFilters(); saveSettings(); });
    els.afScheduled.addEventListener('change', () => { state.settings.airportScheduled = els.afScheduled.checked; applyAirportFilters(); saveSettings(); });

    els.themeLight.addEventListener('click', () => {
      applyTheme('light');
      saveSettings();
    });
    els.themeDark.addEventListener('click', () => {
      applyTheme('dark');
      saveSettings();
    });
    els.spacewxBtn.addEventListener('click', openSpaceWeather);
    els.spacewxClose.addEventListener('click', () => els.spacewxDialog.close());
    els.spacewxDialog.addEventListener('click', (event) => {
      if (event.target === els.spacewxDialog) els.spacewxDialog.close();
    });
    els.spacewxRefresh.addEventListener('click', refreshSpaceWeather);
    els.helpBtn.addEventListener('click', () => els.helpDialog.showModal());
    els.helpClose.addEventListener('click', () => els.helpDialog.close());
    els.helpDialog.addEventListener('click', (event) => { if (event.target === els.helpDialog) els.helpDialog.close(); });
    els.toastClose.addEventListener('click', () => { clearTimeout(state.toastTimer); els.toast.hidden = true; });
    els.detailClose.addEventListener('click', () => { els.detail.hidden = true; });

    els.searchInput.addEventListener('input', () => {
      const text = els.searchInput.value.trim();
      els.searchClear.hidden = !text;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => runSearch(text), 220);
    });
    els.searchInput.addEventListener('focus', () => {
      if (els.searchInput.value.trim()) runSearch(els.searchInput.value.trim());
    });
    els.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); setSearchIndex(state.searchIndex + 1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); setSearchIndex(state.searchIndex - 1); }
      else if (event.key === 'Enter') {
        event.preventDefault();
        if (state.searchHits.length) goToResult(state.searchHits[Math.max(0, state.searchIndex)]);
        else runSearch(els.searchInput.value.trim());
      } else if (event.key === 'Escape') {
        hideSearchResults();
        els.searchInput.blur();
      }
    });
    els.searchClear.addEventListener('click', () => {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      hideSearchResults();
      els.searchInput.focus();
    });

    window.addEventListener('focus', debounce(() => {
      refreshMaps();
      refreshSystem();
      refreshGridPinStatus();
    }, 600));

    window.addEventListener('offline', () => {
      updateOnlineAvailability();
      if (state.mode === 'online') {
        setMode('offline', { fit: false });
        toast('Internet connection lost — switched to the offline map.', 'info', 6000);
      }
      if (els.spacewxDialog.open) refreshSpaceWeather();
    });
    window.addEventListener('online', () => {
      updateOnlineAvailability();
      toast('Internet connection restored.', 'ok', 3000);
      if (els.spacewxDialog.open) refreshSpaceWeather();
    });
    updateOnlineAvailability();
  }

  async function boot() {
    await loadSettings();
    applyTheme(state.theme, false);
    initMap();
    bindUi();
    applySettingsToUi();
    updateSearchHint();

    await Promise.all([refreshMaps(), refreshGridPinStatus(), refreshSystem()]);

    const center = state.map.getCenter();
    const best = bestMapFor(center.lat, center.lng, state.map.getBounds());
    const chosen = best || state.maps.find((m) => !m.error) || null;

    if (state.settings.mode === 'online' && isOnline()) {
      await setMode('online', { force: true });
      if (state.mode !== 'online' && chosen) await activateMap(chosen, true);
    } else if (chosen) {
      await activateMap(chosen, true);
    } else {
      setStatus('idle', 'No map loaded');
      showWelcome(true);
      setBusy(false);
    }

    // Start local search directories in the background after the map has painted.
    setTimeout(() => {
      loadPlacesData().then(updateSearchSourceStatus).catch(() => {});
      loadAirportsData().then(updateSearchSourceStatus).catch(() => {});
      loadRepeatersData().then(updateSearchSourceStatus).catch(() => {});
    }, 700);

    if (state.settings.layers.repeaters) toggleLayer('repeaters', true);
    if (state.settings.layers.airports) toggleLayer('airports', true);
    if (state.settings.layers.nightlights) preloadNightLights();
    if (dayNightEnabled()) {
      addDayNightLayers();
      startDayNightTimer();
      if (state.settings.layers.daynightShadow) applyDayNightLabelContrast(true);
    }
    setTimeout(preloadNightLights, 1200);
  }

  boot();
})();
