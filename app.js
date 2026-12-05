(() => {
  'use strict';

  const STORAGE_KEY = 'midi-velocity-monitor-settings-v1';
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const DEFAULT_SETTINGS = {
    activeTab: 'velocity',
    minVel: 50,
    maxVel: 85,
    colorLow: '#38bdf8',
    colorMid: '#22c55e',
    colorHigh: '#f43f5e',
    maxBars: 60,
    showValues: true,
    showNotes: false,
    showAvgLine: true,
    // Tab 2: Legato & Rhythm Roll settings
    bpm: 72,
    beatsPerBar: 4,
    subdiv: 2,
    barsVisible: 4,
    gapThresholdMs: 40,
    overlapThresholdMs: 70,
    showLegatoMarks: true,
    showTimingDots: true,
    showBeatGrid: true,
    // Tab 3: Spatial Blind Training settings
    spatialMode: 'landmark',
    spatialRange: 'c4-b4',
    spatialSharps: false,
    spatialPosition: 'C4',
    spatialInterval: 'basic',
    spatialHint: true,
    spatialVoice: false,
    spatialShowNoteName: true,
  };

  let settings = loadSettings();
  let midiAccess = null;
  let selectedDeviceId = 'all';
  let isPaused = false;
  let pausedAtTime = null;
  let demoTimer = null;
  let demoReleaseTimers = [];
  let events = []; // { velocity, note, time }
  let hoveredIndex = -1;

  // Tab 2 state
  let rollNotes = []; // { id, note, velocity, startTime, endTime, timingOffsetMs }
  let activeNotes = new Map(); // midiNote -> noteObj
  let nextNoteId = 1;
  let beatOriginTime = null; // performance.now() timestamp of Beat 1
  let lastActivityTime = 0;
  let rollViewNow = performance.now();
  let hoveredRollNoteId = null;
  let rollAnimFrame = null;

  // Metronome state (Web Audio API)
  let audioCtx = null;
  let metroRunning = false;
  let metroTimer = null;
  let metroNextBeatTime = 0; // audioCtx.currentTime
  let metroBeatIndex = 0;
  let metroOriginAudioTime = 0;
  let metroOriginPerfTime = 0;

  // DOM references
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const midiSelect = document.getElementById('midiSelect');
  const reconnectBtn = document.getElementById('reconnectBtn');
  const demoBtn = document.getElementById('demoBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const clearBtn = document.getElementById('clearBtn');
  const browserWarning = document.getElementById('browserWarning');

  // Tab references
  const tabBtnVelocity = document.getElementById('tabBtnVelocity');
  const tabBtnLegato = document.getElementById('tabBtnLegato');
  const tabBtnSpatial = document.getElementById('tabBtnSpatial');
  const panelVelocity = document.getElementById('panelVelocity');
  const panelLegato = document.getElementById('panelLegato');
  const panelSpatial = document.getElementById('panelSpatial');

  const statLatest = document.getElementById('statLatest');
  const statDynamic = document.getElementById('statDynamic');
  const statNote = document.getElementById('statNote');
  const statAvg = document.getElementById('statAvg');
  const statMinMax = document.getElementById('statMinMax');
  const statInRange = document.getElementById('statInRange');
  const statCount = document.getElementById('statCount');
  const statStd = document.getElementById('statStd');
  const statEvenness = document.getElementById('statEvenness');

  const swatchLow = document.getElementById('swatchLow');
  const swatchMid = document.getElementById('swatchMid');
  const swatchHigh = document.getElementById('swatchHigh');
  const legendMin = document.getElementById('legendMin');
  const legendRange = document.getElementById('legendRange');
  const legendMax = document.getElementById('legendMax');

  const toggleValues = document.getElementById('toggleValues');
  const toggleNotes = document.getElementById('toggleNotes');
  const toggleAvgLine = document.getElementById('toggleAvgLine');

  const minRange = document.getElementById('minRange');
  const minInput = document.getElementById('minInput');
  const maxRange = document.getElementById('maxRange');
  const maxInput = document.getElementById('maxInput');

  const colorLowInput = document.getElementById('colorLow');
  const colorMidInput = document.getElementById('colorMid');
  const colorHighInput = document.getElementById('colorHigh');

  const barCountRange = document.getElementById('barCountRange');
  const barCountValue = document.getElementById('barCountValue');
  const resetSettingsBtn = document.getElementById('resetSettingsBtn');

  const canvasWrap = document.getElementById('canvasWrap');
  const canvas = document.getElementById('velocityChart');
  const ctx = canvas.getContext('2d');
  const emptyOverlay = document.getElementById('emptyOverlay');

  // Tab 2 DOM references
  const legatoLatest = document.getElementById('legatoLatest');
  const legatoLatestBadge = document.getElementById('legatoLatestBadge');
  const legatoLatestPair = document.getElementById('legatoLatestPair');
  const legatoCleanRate = document.getElementById('legatoCleanRate');
  const legatoBreakdown = document.getElementById('legatoBreakdown');
  const timingAvg = document.getElementById('timingAvg');
  const timingTrend = document.getElementById('timingTrend');
  const timingHint = document.getElementById('timingHint');
  const tempoDisplay = document.getElementById('tempoDisplay');
  const beatBadge = document.getElementById('beatBadge');
  const meterDisplay = document.getElementById('meterDisplay');

  const legendGapMs = document.getElementById('legendGapMs');
  const legendOverlapMs = document.getElementById('legendOverlapMs');
  const toggleLegatoMarks = document.getElementById('toggleLegatoMarks');
  const toggleTimingDots = document.getElementById('toggleTimingDots');
  const toggleBeatGrid = document.getElementById('toggleBeatGrid');

  const legatoCanvasWrap = document.getElementById('legatoCanvasWrap');
  const legatoCanvas = document.getElementById('legatoRoll');
  const legatoCtx = legatoCanvas.getContext('2d');
  const legatoEmptyOverlay = document.getElementById('legatoEmptyOverlay');

  const metroBtn = document.getElementById('metroBtn');
  const bpmRange = document.getElementById('bpmRange');
  const bpmInput = document.getElementById('bpmInput');
  const barsVisibleSelect = document.getElementById('barsVisibleSelect');
  const meterSelect = document.getElementById('meterSelect');
  const subdivSelect = document.getElementById('subdivSelect');
  const realignBeatBtn = document.getElementById('realignBeatBtn');

  const gapThresholdRange = document.getElementById('gapThresholdRange');
  const gapThresholdInput = document.getElementById('gapThresholdInput');
  const overlapThresholdRange = document.getElementById('overlapThresholdRange');
  const overlapThresholdInput = document.getElementById('overlapThresholdInput');
  const resetLegatoBtn = document.getElementById('resetLegatoBtn');

  // Tab 3 DOM references
  const spatialAccuracy = document.getElementById('spatialAccuracy');
  const spatialCount = document.getElementById('spatialCount');
  const spatialStreak = document.getElementById('spatialStreak');
  const spatialBestStreak = document.getElementById('spatialBestStreak');
  const spatialAvgErr = document.getElementById('spatialAvgErr');
  const spatialErrBadge = document.getElementById('spatialErrBadge');
  const spatialModeLabel = document.getElementById('spatialModeLabel');
  const spatialRangeLabel = document.getElementById('spatialRangeLabel');

  const toggleSpatialHint = document.getElementById('toggleSpatialHint');
  const toggleSpatialVoice = document.getElementById('toggleSpatialVoice');
  const spatialSkipBtn = document.getElementById('spatialSkipBtn');
  const spatialPromptTag = document.getElementById('spatialPromptTag');
  const spatialTargetMain = document.getElementById('spatialTargetMain');
  const spatialTargetSub = document.getElementById('spatialTargetSub');
  const spatialPhraseStrip = document.getElementById('spatialPhraseStrip');
  const spatialFeedback = document.getElementById('spatialFeedback');
  const spatialFeedbackIcon = document.getElementById('spatialFeedbackIcon');
  const spatialFeedbackText = document.getElementById('spatialFeedbackText');
  const spatialDirectionBar = document.getElementById('spatialDirectionBar');
  const spatialDirArrow = document.getElementById('spatialDirArrow');
  const spatialDirDetail = document.getElementById('spatialDirDetail');

  const spatialRangeSelect = document.getElementById('spatialRangeSelect');
  const toggleSpatialSharps = document.getElementById('toggleSpatialSharps');
  const spatialPositionSelect = document.getElementById('spatialPositionSelect');
  const spatialIntervalSelect = document.getElementById('spatialIntervalSelect');
  const toggleSpatialShowNoteName = document.getElementById('toggleSpatialShowNoteName');
  const resetSpatialStatsBtn = document.getElementById('resetSpatialStatsBtn');

  // --- Settings Persistence ---
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      merged.activeTab = ['velocity', 'legato', 'spatial'].includes(merged.activeTab)
        ? merged.activeTab
        : 'velocity';
      merged.minVel = clamp(Number(merged.minVel) || DEFAULT_SETTINGS.minVel, 1, 126);
      merged.maxVel = clamp(Number(merged.maxVel) || DEFAULT_SETTINGS.maxVel, merged.minVel + 1, 127);
      merged.maxBars = clamp(Number(merged.maxBars) || DEFAULT_SETTINGS.maxBars, 15, 150);
      merged.bpm = clamp(Number(merged.bpm) || DEFAULT_SETTINGS.bpm, 40, 180);
      merged.beatsPerBar = [2, 3, 4, 6].includes(Number(merged.beatsPerBar)) ? Number(merged.beatsPerBar) : 4;
      merged.subdiv = [1, 2].includes(Number(merged.subdiv)) ? Number(merged.subdiv) : 2;
      merged.barsVisible = [2, 4, 6].includes(Number(merged.barsVisible)) ? Number(merged.barsVisible) : 4;
      merged.gapThresholdMs = clamp(Number(merged.gapThresholdMs) || DEFAULT_SETTINGS.gapThresholdMs, 10, 150);
      merged.overlapThresholdMs = clamp(Number(merged.overlapThresholdMs) || DEFAULT_SETTINGS.overlapThresholdMs, 15, 200);
      merged.spatialMode = ['landmark', 'fivefinger', 'interval'].includes(merged.spatialMode)
        ? merged.spatialMode
        : 'landmark';
      return merged;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function syncSettingsToUI() {
    minRange.value = settings.minVel;
    minInput.value = settings.minVel;
    maxRange.value = settings.maxVel;
    maxInput.value = settings.maxVel;

    colorLowInput.value = settings.colorLow;
    colorMidInput.value = settings.colorMid;
    colorHighInput.value = settings.colorHigh;

    barCountRange.value = settings.maxBars;
    barCountValue.textContent = settings.maxBars;

    toggleValues.checked = settings.showValues;
    toggleNotes.checked = settings.showNotes;
    toggleAvgLine.checked = settings.showAvgLine;

    swatchLow.style.background = settings.colorLow;
    swatchMid.style.background = settings.colorMid;
    swatchHigh.style.background = settings.colorHigh;

    legendMin.textContent = settings.minVel;
    legendRange.textContent = `${settings.minVel}–${settings.maxVel}`;
    legendMax.textContent = settings.maxVel;

    // Tab 2 UI sync
    bpmRange.value = settings.bpm;
    bpmInput.value = settings.bpm;
    barsVisibleSelect.value = String(settings.barsVisible);
    meterSelect.value = String(settings.beatsPerBar);
    subdivSelect.value = String(settings.subdiv);

    gapThresholdRange.value = settings.gapThresholdMs;
    gapThresholdInput.value = settings.gapThresholdMs;
    overlapThresholdRange.value = settings.overlapThresholdMs;
    overlapThresholdInput.value = settings.overlapThresholdMs;

    legendGapMs.textContent = settings.gapThresholdMs;
    legendOverlapMs.textContent = settings.overlapThresholdMs;
    toggleLegatoMarks.checked = settings.showLegatoMarks;
    toggleTimingDots.checked = settings.showTimingDots;
    toggleBeatGrid.checked = settings.showBeatGrid;

    tempoDisplay.textContent = `${settings.bpm} BPM`;
    const meterLabel = settings.beatsPerBar === 6 ? '6/8' : `${settings.beatsPerBar}/4`;
    meterDisplay.textContent = metroRunning
      ? `${meterLabel} 拍 · 節拍器同步中`
      : `${meterLabel} 拍 · 第一音自動對齊第 1 拍`;

    // Tab 3 UI sync
    toggleSpatialHint.checked = settings.spatialHint;
    toggleSpatialVoice.checked = settings.spatialVoice;
    spatialRangeSelect.value = settings.spatialRange;
    toggleSpatialSharps.checked = settings.spatialSharps;
    spatialPositionSelect.value = settings.spatialPosition;
    spatialIntervalSelect.value = settings.spatialInterval;
    toggleSpatialShowNoteName.checked = settings.spatialShowNoteName;

    document.querySelectorAll('.mode-pill[data-spatial-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.spatialMode === settings.spatialMode);
    });
  }

  function switchTab(tabName) {
    settings.activeTab = ['velocity', 'legato', 'spatial'].includes(tabName) ? tabName : 'velocity';
    const isVel = settings.activeTab === 'velocity';
    const isLegato = settings.activeTab === 'legato';
    const isSpatial = settings.activeTab === 'spatial';

    tabBtnVelocity.classList.toggle('active', isVel);
    tabBtnVelocity.setAttribute('aria-selected', String(isVel));
    tabBtnLegato.classList.toggle('active', isLegato);
    tabBtnLegato.setAttribute('aria-selected', String(isLegato));
    tabBtnSpatial.classList.toggle('active', isSpatial);
    tabBtnSpatial.setAttribute('aria-selected', String(isSpatial));

    panelVelocity.classList.toggle('hidden', !isVel);
    panelLegato.classList.toggle('hidden', !isLegato);
    panelSpatial.classList.toggle('hidden', !isSpatial);

    saveSettings();
    if (isLegato) {
      resizeLegatoCanvas();
      updateLegatoStats();
      drawLegatoRoll();
    } else if (isVel) {
      resizeCanvas();
    } else if (isSpatial) {
      renderSpatialUI();
      updateSpatialStats();
    }
  }

  // --- Helpers ---
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function midiNoteToName(note) {
    if (typeof note !== 'number' || note < 0 || note > 127) return '--';
    const name = NOTE_NAMES[note % 12];
    const octave = Math.floor(note / 12) - 1;
    return `${name}${octave}`;
  }

  function velocityToDynamic(v) {
    if (v <= 15) return 'ppp';
    if (v <= 31) return 'pp';
    if (v <= 47) return 'p';
    if (v <= 63) return 'mp';
    if (v <= 79) return 'mf';
    if (v <= 95) return 'f';
    if (v <= 111) return 'ff';
    return 'fff';
  }

  function getVelocityColor(v) {
    if (v < settings.minVel) return settings.colorLow;
    if (v > settings.maxVel) return settings.colorHigh;
    return settings.colorMid;
  }

  function getVelocityZoneLabel(v) {
    if (v < settings.minVel) return '偏輕';
    if (v > settings.maxVel) return '偏重';
    return '目標範圍';
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(34, 197, 94, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getVisibleEvents() {
    if (events.length <= settings.maxBars) return events;
    return events.slice(events.length - settings.maxBars);
  }

  // --- MIDI Handling ---
  async function initMIDI() {
    if (!navigator.requestMIDIAccess) {
      browserWarning.classList.remove('hidden');
      setStatus('error', '此瀏覽器不支援 Web MIDI API');
      return;
    }

    try {
      setStatus('', '正在要求 MIDI 裝置權限...');
      midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      midiAccess.onstatechange = () => {
        refreshMIDIDevices();
      };
      refreshMIDIDevices();
    } catch (err) {
      setStatus('error', `無法存取 MIDI 裝置：${err.message || err}`);
    }
  }

  function refreshMIDIDevices() {
    if (!midiAccess) return;

    const inputs = Array.from(midiAccess.inputs.values());
    const prevSelected = selectedDeviceId;

    // Detach old listeners
    for (const input of inputs) {
      input.onmidimessage = null;
    }

    midiSelect.innerHTML = '';

    if (inputs.length === 0) {
      midiSelect.disabled = true;
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '未偵測到 MIDI 裝置';
      midiSelect.appendChild(opt);
      if (!demoTimer) {
        setStatus('', '等待連接電鋼琴（請確認 USB-MIDI 已接上）');
      }
      return;
    }

    midiSelect.disabled = false;

    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = `全部 MIDI 裝置 (${inputs.length})`;
    midiSelect.appendChild(allOpt);

    for (const input of inputs) {
      const opt = document.createElement('option');
      opt.value = input.id;
      const label = [input.manufacturer, input.name].filter(Boolean).join(' - ') || `MIDI 裝置 (${input.id})`;
      opt.textContent = label;
      midiSelect.appendChild(opt);
    }

    const stillExists = prevSelected === 'all' || inputs.some((i) => i.id === prevSelected);
    selectedDeviceId = stillExists ? prevSelected : 'all';
    midiSelect.value = selectedDeviceId;

    bindSelectedInputs();
  }

  function bindSelectedInputs() {
    if (!midiAccess) return;
    const inputs = Array.from(midiAccess.inputs.values());
    let boundNames = [];

    for (const input of inputs) {
      if (selectedDeviceId === 'all' || input.id === selectedDeviceId) {
        input.onmidimessage = handleMIDIMessage;
        boundNames.push(input.name || 'MIDI 裝置');
      } else {
        input.onmidimessage = null;
      }
    }

    if (boundNames.length > 0 && !demoTimer) {
      const text =
        selectedDeviceId === 'all'
          ? `已連線：${boundNames.join('、')}`
          : `已連線：${boundNames[0]}`;
      setStatus('connected', text);
    }
  }

  function handleMIDIMessage(message) {
    if (isPaused) return;
    const data = message.data;
    if (!data || data.length < 2) return;

    const status = data[0] & 0xf0;
    const note = data[1];
    const velocity = data.length >= 3 ? data[2] : 0;
    const now = performance.now();

    // Note On with velocity > 0 (velocity === 0 is Note Off in MIDI running status)
    if (status === 0x90 && velocity > 0) {
      handleNoteOn(note, velocity, now);
    } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
      handleNoteOff(note, now);
    }
  }

  function handleNoteOn(note, velocity, now = performance.now()) {
    pushVelocityEvent(velocity, note, now);
    pushRollNoteOn(note, velocity, now);
    if (settings.activeTab === 'spatial') {
      handleSpatialNoteOn(note);
    }
  }

  function handleNoteOff(note, now = performance.now()) {
    pushRollNoteOff(note, now);
  }

  function pushVelocityEvent(velocity, note, now = performance.now()) {
    const v = clamp(Math.round(velocity), 1, 127);
    events.push({
      velocity: v,
      note,
      time: now,
    });

    // Keep reasonable memory cap
    if (events.length > 500) {
      events.splice(0, events.length - 500);
    }

    emptyOverlay.classList.add('hidden');
    updateStats();
    if (settings.activeTab === 'velocity') {
      drawChart();
    }
  }

  function setStatus(state, message) {
    statusDot.className = 'status-dot' + (state ? ` ${state}` : '');
    statusText.textContent = message;
  }

  // --- Stats ---
  function updateStats() {
    const visible = getVisibleEvents();
    if (visible.length === 0) {
      statLatest.textContent = '--';
      statLatest.style.color = '';
      statDynamic.textContent = '--';
      statNote.textContent = '等待輸入';
      statAvg.textContent = '--';
      statMinMax.textContent = '最低 -- / 最高 --';
      statInRange.textContent = '--%';
      statCount.textContent = '共 0 音符';
      statStd.textContent = '--';
      statEvenness.textContent = '--';
      statEvenness.style.color = '';
      return;
    }

    const latest = visible[visible.length - 1];
    statLatest.textContent = latest.velocity;
    statLatest.style.color = getVelocityColor(latest.velocity);
    statDynamic.textContent = velocityToDynamic(latest.velocity);
    statNote.textContent = `音符 ${midiNoteToName(latest.note)}・${getVelocityZoneLabel(latest.velocity)}`;

    let sum = 0;
    let min = 127;
    let max = 0;
    let inRangeCount = 0;

    for (const ev of visible) {
      sum += ev.velocity;
      if (ev.velocity < min) min = ev.velocity;
      if (ev.velocity > max) max = ev.velocity;
      if (ev.velocity >= settings.minVel && ev.velocity <= settings.maxVel) {
        inRangeCount++;
      }
    }

    const avg = sum / visible.length;
    let varianceSum = 0;
    for (const ev of visible) {
      const diff = ev.velocity - avg;
      varianceSum += diff * diff;
    }
    const std = Math.sqrt(varianceSum / visible.length);

    statAvg.textContent = avg.toFixed(1);
    statMinMax.textContent = `最低 ${min} / 最高 ${max}`;

    const pct = Math.round((inRangeCount / visible.length) * 100);
    statInRange.textContent = `${pct}%`;
    statCount.textContent = `畫面內 ${inRangeCount} / ${visible.length} 音符`;

    statStd.textContent = `±${std.toFixed(1)}`;
    if (visible.length < 3) {
      statEvenness.textContent = '累積中';
      statEvenness.style.color = '#94a3b8';
    } else if (std <= 5) {
      statEvenness.textContent = '非常平均';
      statEvenness.style.color = '#4ade80';
    } else if (std <= 10) {
      statEvenness.textContent = '良好';
      statEvenness.style.color = '#38bdf8';
    } else if (std <= 18) {
      statEvenness.textContent = '普通';
      statEvenness.style.color = '#fbbf24';
    } else {
      statEvenness.textContent = '落差較大';
      statEvenness.style.color = '#fb7185';
    }
  }

  // --- Canvas Bar Chart ---
  let chartLayout = {
    padLeft: 44,
    padRight: 20,
    padTop: 26,
    padBottom: 28,
    width: 0,
    height: 0,
    plotW: 0,
    plotH: 0,
    slotW: 0,
    barW: 0,
  };

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    chartLayout.width = rect.width;
    chartLayout.height = rect.height;
    chartLayout.padBottom = settings.showNotes ? 32 : 18;
    chartLayout.plotW = Math.max(1, rect.width - chartLayout.padLeft - chartLayout.padRight);
    chartLayout.plotH = Math.max(1, rect.height - chartLayout.padTop - chartLayout.padBottom);

    drawChart();
  }

  function velToY(v) {
    const ratio = clamp(v, 0, 127) / 127;
    return chartLayout.padTop + chartLayout.plotH * (1 - ratio);
  }

  function drawRoundedTopBar(x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  }

  function drawChart() {
    const { width, height, padLeft, padRight, padTop, plotW, plotH } = chartLayout;
    if (width <= 0 || height <= 0) return;

    ctx.clearRect(0, 0, width, height);

    // 1. Target range shaded band
    const yMax = velToY(settings.maxVel);
    const yMin = velToY(settings.minVel);
    ctx.fillStyle = hexToRgba(settings.colorMid, 0.11);
    ctx.fillRect(padLeft, yMax, plotW, Math.max(1, yMin - yMax));

    // 2. Horizontal gridlines & Y-axis ticks (0, 32, 64, 96, 127)
    const ticks = [0, 32, 64, 96, 127];
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const tick of ticks) {
      const y = velToY(tick);
      ctx.strokeStyle = tick === 0 ? '#334155' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.fillText(String(tick), padLeft - 8, y);
    }

    // 3. Target range boundary dashed lines
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.25;

    ctx.strokeStyle = hexToRgba(settings.colorHigh, 0.75);
    ctx.beginPath();
    ctx.moveTo(padLeft, yMax);
    ctx.lineTo(padLeft + plotW, yMax);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba(settings.colorLow, 0.75);
    ctx.beginPath();
    ctx.moveTo(padLeft, yMin);
    ctx.lineTo(padLeft + plotW, yMin);
    ctx.stroke();
    ctx.restore();

    // Small labels for upper/lower bounds on the right
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = hexToRgba(settings.colorHigh, 0.9);
    ctx.fillText(`上限 ${settings.maxVel}`, padLeft + plotW - 4, yMax - 3);

    ctx.textBaseline = 'top';
    ctx.fillStyle = hexToRgba(settings.colorLow, 0.9);
    ctx.fillText(`下限 ${settings.minVel}`, padLeft + plotW - 4, yMin + 3);

    // 4. Draw Bars
    const visible = getVisibleEvents();
    if (visible.length === 0) return;

    const totalSlots = settings.maxBars;
    const slotW = plotW / totalSlots;
    const gap = Math.max(1.5, Math.min(5, slotW * 0.22));
    const barW = Math.max(2, slotW - gap);
    chartLayout.slotW = slotW;
    chartLayout.barW = barW;

    const baselineY = velToY(0);
    const canShowValueText = settings.showValues && slotW >= 18;
    const canShowNoteText = settings.showNotes && slotW >= 22;

    for (let i = 0; i < visible.length; i++) {
      const ev = visible[i];
      const x = padLeft + i * slotW + gap / 2;
      const y = velToY(ev.velocity);
      const h = Math.max(2, baselineY - y);
      const color = getVelocityColor(ev.velocity);

      const isLatest = i === visible.length - 1;
      const isHovered = i === hoveredIndex;

      ctx.fillStyle = color;
      ctx.globalAlpha = isHovered ? 1 : isLatest ? 0.98 : 0.85;
      drawRoundedTopBar(x, y, barW, h, Math.min(4, barW / 2));

      if (isLatest || isHovered) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isHovered ? 1.5 : 1;
        ctx.strokeRect(x + 0.5, y + 0.5, Math.max(1, barW - 1), Math.max(1, h - 1));
      }

      ctx.globalAlpha = 1;

      if (canShowValueText) {
        ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(String(ev.velocity), x + barW / 2, Math.max(padTop - 2, y - 3));
      }

      if (canShowNoteText) {
        ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(midiNoteToName(ev.note), x + barW / 2, baselineY + 6);
      }
    }

    // 5. Average Velocity Line
    if (settings.showAvgLine && visible.length >= 2) {
      let sum = 0;
      for (const ev of visible) sum += ev.velocity;
      const avg = sum / visible.length;
      const yAvg = velToY(avg);

      ctx.save();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, yAvg);
      ctx.lineTo(padLeft + plotW, yAvg);
      ctx.stroke();
      ctx.restore();

      const label = `平均 ${avg.toFixed(1)}`;
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const textW = ctx.measureText(label).width;
      const pillW = textW + 12;
      const pillH = 20;
      const pillX = padLeft + 6;
      const pillY = clamp(yAvg - pillH / 2, padTop, baselineY - pillH);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + 6, pillY + pillH / 2);
    }

    // 6. Hover Tooltip
    if (hoveredIndex >= 0 && hoveredIndex < visible.length) {
      const ev = visible[hoveredIndex];
      const barCenterX = padLeft + hoveredIndex * slotW + slotW / 2;
      const barTopY = velToY(ev.velocity);

      const line1 = `力道 ${ev.velocity} (${velocityToDynamic(ev.velocity)})`;
      const line2 = `${midiNoteToName(ev.note)}・${getVelocityZoneLabel(ev.velocity)}`;

      ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const w1 = ctx.measureText(line1).width;
      const w2 = ctx.measureText(line2).width;
      const boxW = Math.max(w1, w2) + 20;
      const boxH = 44;

      let boxX = barCenterX - boxW / 2;
      boxX = clamp(boxX, padLeft + 4, width - padRight - boxW - 4);
      let boxY = barTopY - boxH - 10;
      if (boxY < 6) boxY = barTopY + 10;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.strokeStyle = getVelocityColor(ev.velocity);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(line1, boxX + 10, boxY + 7);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(line2, boxX + 10, boxY + 24);
    }
  }

  // =========================================================================
  // --- TAB 2: LEGATO & RHYTHM ROLL ---
  // =========================================================================
  function getBeatMs() {
    return 60000 / settings.bpm;
  }

  function getSubdivMs() {
    return getBeatMs() / settings.subdiv;
  }

  function getWindowMs() {
    return getBeatMs() * settings.beatsPerBar * settings.barsVisible;
  }

  function computeTimingOffset(timeMs) {
    if (beatOriginTime === null) return 0;
    const gridMs = getSubdivMs();
    const elapsed = timeMs - beatOriginTime;
    const nearestIndex = Math.round(elapsed / gridMs);
    const nearestGridTime = beatOriginTime + nearestIndex * gridMs;
    return timeMs - nearestGridTime; // negative = early, positive = late
  }

  function pushRollNoteOn(note, velocity, now) {
    if (beatOriginTime === null && !metroRunning) {
      beatOriginTime = now;
    }

    // Close any previous dangling note on the same pitch
    const existing = activeNotes.get(note);
    if (existing && existing.endTime === null) {
      existing.endTime = now;
    }

    const noteObj = {
      id: nextNoteId++,
      note,
      velocity: clamp(Math.round(velocity), 1, 127),
      startTime: now,
      endTime: null,
      timingOffsetMs: computeTimingOffset(now),
    };

    rollNotes.push(noteObj);
    activeNotes.set(note, noteObj);
    lastActivityTime = now;
    rollViewNow = now;

    if (rollNotes.length > 400) {
      rollNotes.splice(0, rollNotes.length - 400);
    }

    legatoEmptyOverlay.classList.add('hidden');
    updateLegatoStats();
    ensureRollLoop();
  }

  function pushRollNoteOff(note, now) {
    const existing = activeNotes.get(note);
    if (existing) {
      existing.endTime = Math.max(existing.startTime + 10, now);
      activeNotes.delete(note);
      lastActivityTime = now;
      updateLegatoStats();
      if (settings.activeTab === 'legato') {
        drawLegatoRoll();
      }
    }
  }

  // Analyze melodic transitions (ignoring simultaneous chord notes and long phrase rests)
  function analyzeRollTransitions(notes, now) {
    const beatMs = getBeatMs();
    const maxPhraseGapMs = Math.max(1000, beatMs * 1.5);
    const chordWindowMs = 45;

    const transitionByNoteId = new Map();
    const transitions = [];

    for (let i = 1; i < notes.length; i++) {
      const curr = notes[i];

      // Find the most recent previous note that isn't part of the same chord
      let prev = null;
      for (let j = i - 1; j >= 0; j--) {
        if (curr.startTime - notes[j].startTime >= chordWindowMs) {
          prev = notes[j];
          break;
        }
      }
      if (!prev) continue;

      const prevEnd = prev.endTime !== null ? prev.endTime : now;
      const deltaMs = curr.startTime - prevEnd; // > 0 means gap, < 0 means overlap

      // Skip long rests between phrases
      if (deltaMs > maxPhraseGapMs) continue;

      let status = 'clean';
      if (deltaMs > settings.gapThresholdMs) {
        status = 'gap';
      } else if (-deltaMs > settings.overlapThresholdMs) {
        status = 'overlap';
      }

      const item = {
        prev,
        curr,
        deltaMs, // positive = gap, negative = overlap
        overlapMs: Math.max(0, -deltaMs),
        gapMs: Math.max(0, deltaMs),
        status,
        prevEnd,
      };

      transitionByNoteId.set(curr.id, item);
      transitions.push(item);
    }

    return { transitionByNoteId, transitions };
  }

  function updateLegatoStats() {
    const now = isPaused && pausedAtTime !== null ? pausedAtTime : rollViewNow;
    const { transitions } = analyzeRollTransitions(rollNotes, now);

    if (transitions.length === 0) {
      legatoLatest.textContent = '--';
      legatoLatest.style.color = '';
      legatoLatestBadge.textContent = '--';
      legatoLatestBadge.style.color = '';
      legatoLatestPair.textContent = '等待連續單音輸入';
      legatoCleanRate.textContent = '--%';
      legatoBreakdown.textContent = '斷開 0 · 重疊 0 · 共 0 次銜接';
    } else {
      const latest = transitions[transitions.length - 1];
      const pairText = `${midiNoteToName(latest.prev.note)} → ${midiNoteToName(latest.curr.note)}`;
      legatoLatestPair.textContent = pairText;

      if (latest.status === 'clean') {
        legatoLatest.textContent = '乾淨連奏';
        legatoLatest.style.color = '#4ade80';
        const diffLabel =
          latest.deltaMs >= 0
            ? `微隙 ${Math.round(latest.deltaMs)}ms`
            : `微疊 ${Math.round(-latest.deltaMs)}ms`;
        legatoLatestBadge.textContent = diffLabel;
        legatoLatestBadge.style.color = '#4ade80';
      } else if (latest.status === 'gap') {
        legatoLatest.textContent = `斷開 ${Math.round(latest.gapMs)}ms`;
        legatoLatest.style.color = '#fbbf24';
        legatoLatestBadge.textContent = '提早放鍵';
        legatoLatestBadge.style.color = '#fbbf24';
      } else {
        legatoLatest.textContent = `重疊 ${Math.round(latest.overlapMs)}ms`;
        legatoLatest.style.color = '#fb7185';
        legatoLatestBadge.textContent = '略微沾黏';
        legatoLatestBadge.style.color = '#fb7185';
      }

      // Compute stats over recent 60 transitions
      const recent = transitions.slice(-60);
      let cleanCount = 0;
      let gapCount = 0;
      let overlapCount = 0;
      for (const t of recent) {
        if (t.status === 'clean') cleanCount++;
        else if (t.status === 'gap') gapCount++;
        else overlapCount++;
      }
      const pct = Math.round((cleanCount / recent.length) * 100);
      legatoCleanRate.textContent = `${pct}%`;
      legatoBreakdown.textContent = `斷開 ${gapCount} · 重疊 ${overlapCount} · 近 ${recent.length} 次銜接`;
    }

    // Timing accuracy stats over recent 40 notes
    const recentNotes = rollNotes.slice(-40);
    if (recentNotes.length < 2 || beatOriginTime === null) {
      timingAvg.textContent = '--';
      timingTrend.textContent = recentNotes.length === 1 ? '已對齊' : '--';
      timingTrend.style.color = '#94a3b8';
      timingHint.textContent = '相對於最近拍線（越接近 0 越穩）';
    } else {
      let absSum = 0;
      let signedSum = 0;
      for (const n of recentNotes) {
        absSum += Math.abs(n.timingOffsetMs);
        signedSum += n.timingOffsetMs;
      }
      const avgAbs = absSum / recentNotes.length;
      const avgSigned = signedSum / recentNotes.length;

      timingAvg.textContent = `±${Math.round(avgAbs)}ms`;
      if (avgAbs <= 22) {
        timingTrend.textContent = '非常穩定';
        timingTrend.style.color = '#4ade80';
      } else if (avgAbs <= 42) {
        timingTrend.textContent = '良好';
        timingTrend.style.color = '#38bdf8';
      } else if (avgSigned < -15) {
        timingTrend.textContent = '略微搶拍';
        timingTrend.style.color = '#fbbf24';
      } else if (avgSigned > 15) {
        timingTrend.textContent = '略微拖拍';
        timingTrend.style.color = '#fbbf24';
      } else {
        timingTrend.textContent = '起伏較大';
        timingTrend.style.color = '#fb7185';
      }

      const biasText =
        Math.abs(avgSigned) < 8
          ? '整體居中'
          : avgSigned < 0
            ? `平均偏早 ${Math.round(-avgSigned)}ms`
            : `平均偏晚 ${Math.round(avgSigned)}ms`;
      timingHint.textContent = `近 ${recentNotes.length} 音 · ${biasText}`;
    }
  }

  // --- Web Audio Metronome ---
  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function scheduleMetronomeClick(audioTime, isDownbeat) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isDownbeat ? 1120 : 780, audioTime);

    gain.gain.setValueAtTime(0.0001, audioTime);
    gain.gain.exponentialRampToValueAtTime(isDownbeat ? 0.24 : 0.14, audioTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioTime + 0.055);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(audioTime);
    osc.stop(audioTime + 0.06);
  }

  function metronomeScheduler() {
    if (!metroRunning || !audioCtx) return;
    const lookaheadSec = 0.12;
    const beatSec = 60 / settings.bpm;

    while (metroNextBeatTime < audioCtx.currentTime + lookaheadSec) {
      const beatInBar = metroBeatIndex % settings.beatsPerBar;
      scheduleMetronomeClick(metroNextBeatTime, beatInBar === 0);

      // Schedule visual beat badge update
      const delayMs = Math.max(0, (metroNextBeatTime - audioCtx.currentTime) * 1000);
      const displayBeat = beatInBar + 1;
      setTimeout(() => {
        if (metroRunning) {
          beatBadge.textContent = `第 ${displayBeat} 拍`;
          beatBadge.style.color = displayBeat === 1 ? '#38bdf8' : '#cbd5e1';
        }
      }, delayMs);

      metroNextBeatTime += beatSec;
      metroBeatIndex++;
    }
  }

  function startMetronome() {
    const ctxAudio = ensureAudioContext();
    if (!ctxAudio) return;

    metroRunning = true;
    metroBeatIndex = 0;
    metroOriginAudioTime = ctxAudio.currentTime + 0.05;
    metroOriginPerfTime = performance.now() + 50;
    metroNextBeatTime = metroOriginAudioTime;
    beatOriginTime = metroOriginPerfTime;

    metroBtn.textContent = '⏹ 停止節拍器';
    metroBtn.classList.add('active');
    syncSettingsToUI();

    metronomeScheduler();
    metroTimer = setInterval(metronomeScheduler, 25);
    ensureRollLoop();
  }

  function stopMetronome() {
    metroRunning = false;
    if (metroTimer) {
      clearInterval(metroTimer);
      metroTimer = null;
    }
    metroBtn.textContent = '▶ 開啟節拍器';
    metroBtn.classList.remove('active');
    beatBadge.textContent = '待機';
    beatBadge.style.color = '';
    syncSettingsToUI();
  }

  function toggleMetronome() {
    if (metroRunning) {
      stopMetronome();
    } else {
      startMetronome();
    }
  }

  // --- Piano Roll Canvas ---
  let rollLayout = {
    padLeft: 48,
    padRight: 18,
    padTop: 28,
    padBottom: 18,
    width: 0,
    height: 0,
    plotW: 0,
    plotH: 0,
  };
  let renderedRollRects = []; // { noteObj, x, y, w, h, transition }

  function resizeLegatoCanvas() {
    const rect = legatoCanvasWrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    legatoCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    legatoCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    legatoCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    rollLayout.width = rect.width;
    rollLayout.height = rect.height;
    rollLayout.plotW = Math.max(1, rect.width - rollLayout.padLeft - rollLayout.padRight);
    rollLayout.plotH = Math.max(1, rect.height - rollLayout.padTop - rollLayout.padBottom);

    drawLegatoRoll();
  }

  function isBlackKey(midiNote) {
    const pc = ((midiNote % 12) + 12) % 12;
    return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
  }

  function ensureRollLoop() {
    if (rollAnimFrame !== null) return;
    const loop = () => {
      const now = performance.now();
      const shouldAdvance =
        !isPaused &&
        (metroRunning ||
          demoTimer !== null ||
          activeNotes.size > 0 ||
          now - lastActivityTime < 850);

      if (shouldAdvance) {
        rollViewNow = now;
        if (settings.activeTab === 'legato') {
          drawLegatoRoll();
        }
        rollAnimFrame = requestAnimationFrame(loop);
      } else {
        rollAnimFrame = null;
        if (settings.activeTab === 'legato') {
          drawLegatoRoll();
        }
      }
    };
    rollAnimFrame = requestAnimationFrame(loop);
  }

  function drawLegatoRoll() {
    const { width, height, padLeft, padRight, padTop, padBottom, plotW, plotH } = rollLayout;
    if (width <= 0 || height <= 0) return;

    const c = legatoCtx;
    c.clearRect(0, 0, width, height);

    const viewNow = isPaused && pausedAtTime !== null ? pausedAtTime : rollViewNow;
    const windowMs = getWindowMs();
    const playheadRatio = 0.88;
    const playheadX = padLeft + plotW * playheadRatio;
    const pxPerMs = (plotW * playheadRatio) / windowMs;
    const leftEdgeTime = viewNow - windowMs;
    const rightEdgeTime = viewNow + (windowMs * (1 - playheadRatio)) / playheadRatio;

    const timeToX = (t) => playheadX - (viewNow - t) * pxPerMs;

    // Filter notes intersecting the visible time window
    const visibleNotes = rollNotes.filter((n) => {
      const end = n.endTime !== null ? n.endTime : viewNow;
      return end >= leftEdgeTime - 300 && n.startTime <= rightEdgeTime + 100;
    });

    // Determine pitch range (auto-fit played notes, minimum 13 semitones)
    let minPitch = 60; // C4
    let maxPitch = 72; // C5
    if (visibleNotes.length > 0) {
      minPitch = 127;
      maxPitch = 0;
      for (const n of visibleNotes) {
        if (n.note < minPitch) minPitch = n.note;
        if (n.note > maxPitch) maxPitch = n.note;
      }
      minPitch = Math.max(21, minPitch - 2);
      maxPitch = Math.min(108, maxPitch + 2);
      if (maxPitch - minPitch < 12) {
        const center = Math.round((minPitch + maxPitch) / 2);
        minPitch = Math.max(21, center - 6);
        maxPitch = Math.min(108, minPitch + 12);
      }
    }

    const pitchCount = maxPitch - minPitch + 1;
    const rowH = plotH / pitchCount;
    const pitchToY = (pitch) => padTop + (maxPitch - pitch) * rowH;

    // 1. Horizontal pitch lanes & left labels
    c.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    c.textAlign = 'right';
    c.textBaseline = 'middle';

    for (let p = minPitch; p <= maxPitch; p++) {
      const y = pitchToY(p);
      if (isBlackKey(p)) {
        c.fillStyle = 'rgba(15, 23, 42, 0.55)';
        c.fillRect(padLeft, y, plotW, rowH);
      }
      c.strokeStyle = p % 12 === 0 ? 'rgba(148, 163, 184, 0.24)' : 'rgba(148, 163, 184, 0.08)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(padLeft, y + rowH);
      c.lineTo(padLeft + plotW, y + rowH);
      c.stroke();

      // Show label on C notes, or every white key when rows are tall enough
      if (p % 12 === 0 || (rowH >= 17 && !isBlackKey(p))) {
        c.fillStyle = p % 12 === 0 ? '#cbd5e1' : '#64748b';
        c.fillText(midiNoteToName(p), padLeft - 8, y + rowH / 2);
      }
    }

    // 2. Vertical BPM Beat & Measure Gridlines
    if (settings.showBeatGrid && beatOriginTime !== null) {
      const beatMs = getBeatMs();
      const subdivMs = getSubdivMs();
      const firstSubIdx = Math.floor((leftEdgeTime - beatOriginTime) / subdivMs);
      const lastSubIdx = Math.ceil((rightEdgeTime - beatOriginTime) / subdivMs);

      c.save();
      c.beginPath();
      c.rect(padLeft, 0, plotW, height);
      c.clip();

      for (let s = firstSubIdx; s <= lastSubIdx; s++) {
        const t = beatOriginTime + s * subdivMs;
        const x = timeToX(t);
        if (x < padLeft - 1 || x > padLeft + plotW + 1) continue;

        const isWholeBeat = ((s % settings.subdiv) + settings.subdiv) % settings.subdiv === 0;
        const beatNum = Math.round(s / settings.subdiv);
        const isMeasureLine =
          isWholeBeat && ((beatNum % settings.beatsPerBar) + settings.beatsPerBar) % settings.beatsPerBar === 0;

        c.beginPath();
        if (isMeasureLine) {
          c.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          c.lineWidth = 1.4;
          c.setLineDash([]);
        } else if (isWholeBeat) {
          c.strokeStyle = 'rgba(148, 163, 184, 0.2)';
          c.lineWidth = 1;
          c.setLineDash([4, 4]);
        } else {
          c.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          c.lineWidth = 1;
          c.setLineDash([2, 4]);
        }
        c.moveTo(x, padTop);
        c.lineTo(x, padTop + plotH);
        c.stroke();

        // Top ruler labels
        c.setLineDash([]);
        if (isMeasureLine) {
          const measureNumber = Math.floor(beatNum / settings.beatsPerBar) + 1;
          if (measureNumber >= 1) {
            c.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillStyle = '#cbd5e1';
            c.fillText(`M${measureNumber}`, x + 4, padTop / 2);
          }
        } else if (isWholeBeat && beatMs * pxPerMs >= 26) {
          const beatInBar = (((beatNum % settings.beatsPerBar) + settings.beatsPerBar) % settings.beatsPerBar) + 1;
          c.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          c.textAlign = 'left';
          c.textBaseline = 'middle';
          c.fillStyle = '#64748b';
          c.fillText(String(beatInBar), x + 3, padTop / 2);
        }
      }
      c.restore();
    }

    // Playhead vertical line
    c.save();
    c.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(playheadX, padTop);
    c.lineTo(playheadX, padTop + plotH);
    c.stroke();
    c.restore();

    // 3. Analyze Transitions
    const { transitionByNoteId, transitions } = analyzeRollTransitions(rollNotes, viewNow);

    // Draw Gap / Overlap highlight zones behind notes
    if (settings.showLegatoMarks) {
      c.save();
      c.beginPath();
      c.rect(padLeft, padTop, plotW, plotH);
      c.clip();

      for (const tr of transitions) {
        const y1 = pitchToY(tr.prev.note) + rowH / 2;
        const y2 = pitchToY(tr.curr.note) + rowH / 2;
        const topY = Math.min(y1, y2) - rowH * 0.35;
        const bandH = Math.abs(y2 - y1) + rowH * 0.7;

        if (tr.status === 'gap') {
          const xStart = timeToX(tr.prevEnd);
          const xEnd = timeToX(tr.curr.startTime);
          if (xEnd < padLeft || xStart > padLeft + plotW) continue;
          const w = Math.max(2, xEnd - xStart);

          c.fillStyle = 'rgba(245, 158, 11, 0.16)';
          c.fillRect(xStart, topY, w, bandH);
          c.strokeStyle = 'rgba(245, 158, 11, 0.75)';
          c.lineWidth = 1.2;
          c.setLineDash([3, 3]);
          c.strokeRect(xStart, topY, w, bandH);
          c.setLineDash([]);

          if (w >= 26) {
            c.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#fbbf24';
            c.fillText(`${Math.round(tr.gapMs)}ms`, xStart + w / 2, (y1 + y2) / 2);
          }
        } else if (tr.status === 'overlap') {
          const xStart = timeToX(tr.curr.startTime);
          const xEnd = timeToX(tr.prevEnd);
          if (xEnd < padLeft || xStart > padLeft + plotW) continue;
          const w = Math.max(2, xEnd - xStart);

          c.fillStyle = 'rgba(244, 63, 94, 0.22)';
          c.fillRect(xStart, topY, w, bandH);
          c.strokeStyle = 'rgba(244, 63, 94, 0.8)';
          c.lineWidth = 1.2;
          c.strokeRect(xStart, topY, w, bandH);

          if (w >= 26) {
            c.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#fda4af';
            c.fillText(`疊${Math.round(tr.overlapMs)}`, xStart + w / 2, (y1 + y2) / 2);
          }
        } else if (tr.status === 'clean') {
          const xMid = timeToX(tr.curr.startTime);
          if (xMid < padLeft || xMid > padLeft + plotW) continue;
          c.strokeStyle = 'rgba(34, 197, 94, 0.55)';
          c.lineWidth = 1.5;
          c.beginPath();
          c.moveTo(xMid, y1);
          c.lineTo(xMid, y2);
          c.stroke();
        }
      }
      c.restore();
    }

    // 4. Draw Note Bars
    renderedRollRects = [];
    c.save();
    c.beginPath();
    c.rect(padLeft, padTop, plotW, plotH);
    c.clip();

    const barPadY = Math.max(1.5, rowH * 0.14);
    const barH = Math.max(6, rowH - barPadY * 2);

    for (const n of visibleNotes) {
      const end = n.endTime !== null ? n.endTime : viewNow;
      const x1 = timeToX(n.startTime);
      const x2 = timeToX(end);
      const w = Math.max(4, x2 - x1);
      const y = pitchToY(n.note) + barPadY;
      const tr = transitionByNoteId.get(n.id) || null;
      const isHovered = n.id === hoveredRollNoteId;
      const isActive = n.endTime === null;

      let fill = '#38bdf8';
      let stroke = '#7dd3fc';
      if (tr) {
        if (tr.status === 'clean') {
          fill = '#22c55e';
          stroke = '#86efac';
        } else if (tr.status === 'gap') {
          fill = '#f59e0b';
          stroke = '#fde68a';
        } else if (tr.status === 'overlap') {
          fill = '#f43f5e';
          stroke = '#fda4af';
        }
      }

      c.fillStyle = fill;
      c.globalAlpha = isHovered ? 1 : isActive ? 0.95 : 0.84;
      c.beginPath();
      c.roundRect(x1, y, w, barH, Math.min(4, barH / 2, w / 2));
      c.fill();

      c.globalAlpha = 1;
      c.strokeStyle = isHovered || isActive ? '#ffffff' : stroke;
      c.lineWidth = isHovered ? 1.8 : 1;
      c.stroke();

      // Timing offset pip at note onset
      if (settings.showTimingDots && beatOriginTime !== null) {
        const absOff = Math.abs(n.timingOffsetMs);
        const pipColor = absOff <= 25 ? '#4ade80' : n.timingOffsetMs < 0 ? '#38bdf8' : '#fbbf24';
        c.fillStyle = pipColor;
        c.beginPath();
        c.arc(x1, y + barH / 2, Math.min(3.5, barH / 3), 0, Math.PI * 2);
        c.fill();
      }

      // Note name inside bar if wide enough
      if (w >= 28 && barH >= 13) {
        c.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillStyle = '#08101f';
        c.fillText(midiNoteToName(n.note), x1 + 6, y + barH / 2);
      }

      renderedRollRects.push({ noteObj: n, x: x1, y, w, h: barH, transition: tr });
    }
    c.restore();

    // 5. Hover Tooltip
    if (hoveredRollNoteId !== null) {
      const hit = renderedRollRects.find((r) => r.noteObj.id === hoveredRollNoteId);
      if (hit) {
        const n = hit.noteObj;
        const durMs = Math.round((n.endTime !== null ? n.endTime : viewNow) - n.startTime);
        const line1 = `${midiNoteToName(n.note)} · 力道 ${n.velocity} (${velocityToDynamic(n.velocity)}) · 時長 ${durMs}ms`;

        let timingStr = '拍點：對齊基準';
        if (beatOriginTime !== null) {
          const off = Math.round(n.timingOffsetMs);
          if (Math.abs(off) <= 10) timingStr = '拍點：非常準確';
          else if (off < 0) timingStr = `拍點：早 ${-off}ms`;
          else timingStr = `拍點：晚 ${off}ms`;
        }

        let transStr = '銜接：樂句起音 / 獨立音';
        if (hit.transition) {
          const tr = hit.transition;
          if (tr.status === 'clean') {
            transStr = `銜接：乾淨連奏 (${tr.deltaMs >= 0 ? `微隙 ${Math.round(tr.deltaMs)}ms` : `微疊 ${Math.round(-tr.deltaMs)}ms`})`;
          } else if (tr.status === 'gap') {
            transStr = `銜接：斷開 ${Math.round(tr.gapMs)}ms（放鍵偏早）`;
          } else {
            transStr = `銜接：重疊過久 ${Math.round(tr.overlapMs)}ms`;
          }
        }

        c.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const boxW = Math.max(c.measureText(line1).width, c.measureText(timingStr).width, c.measureText(transStr).width) + 20;
        const boxH = 62;
        const boxX = clamp(hit.x + hit.w / 2 - boxW / 2, padLeft + 4, width - padRight - boxW - 4);
        let boxY = hit.y - boxH - 10;
        if (boxY < padTop) boxY = hit.y + hit.h + 10;

        c.fillStyle = 'rgba(15, 23, 42, 0.96)';
        c.strokeStyle = '#38bdf8';
        c.lineWidth = 1.4;
        c.beginPath();
        c.roundRect(boxX, boxY, boxW, boxH, 6);
        c.fill();
        c.stroke();

        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = '#f8fafc';
        c.fillText(line1, boxX + 10, boxY + 8);
        c.fillStyle = '#cbd5e1';
        c.fillText(timingStr, boxX + 10, boxY + 26);
        c.fillStyle = '#94a3b8';
        c.fillText(transStr, boxX + 10, boxY + 43);
      }
    }
  }

  // =========================================================================
  // --- TAB 3: SPATIAL BLIND TRAINING ---
  // =========================================================================
  const LANDMARK_HINTS = {
    0: '2 黑鍵群的左側白鍵',
    1: '2 黑鍵群的第 1 顆黑鍵',
    2: '2 黑鍵群中間的白鍵',
    3: '2 黑鍵群的第 2 顆黑鍵',
    4: '2 黑鍵群的右側白鍵',
    5: '3 黑鍵群的左側白鍵',
    6: '3 黑鍵群的第 1 顆黑鍵',
    7: '3 黑鍵群第 1 與第 2 黑鍵之間的白鍵',
    8: '3 黑鍵群中間的黑鍵',
    9: '3 黑鍵群第 2 與第 3 黑鍵之間的白鍵',
    10: '3 黑鍵群的第 3 顆黑鍵',
    11: '3 黑鍵群的右側白鍵',
  };

  const FIVE_FINGER_POSITIONS = {
    C4: { label: '右手 C 位 (C4–G4)', hand: 'RH', notes: [60, 62, 64, 65, 67], fingers: [1, 2, 3, 4, 5] },
    G4: { label: '右手 G 位 (G4–D5)', hand: 'RH', notes: [67, 69, 71, 72, 74], fingers: [1, 2, 3, 4, 5] },
    F4: { label: '右手 F 位 (F4–C5)', hand: 'RH', notes: [65, 67, 69, 70, 72], fingers: [1, 2, 3, 4, 5] },
    D4: { label: '右手 D 位 (D4–A4)', hand: 'RH', notes: [62, 64, 66, 67, 69], fingers: [1, 2, 3, 4, 5] },
    C3: { label: '左手 C 位 (C3–G3)', hand: 'LH', notes: [48, 50, 52, 53, 55], fingers: [5, 4, 3, 2, 1] },
  };

  const WHITE_KEY_PCS = [0, 2, 4, 5, 7, 9, 11];
  const INTERVAL_NAMES = {
    1: '二度',
    2: '三度',
    3: '四度',
    4: '五度',
    5: '六度',
    7: '八度',
  };

  const spatialState = {
    // Stats
    totalCompleted: 0,
    firstTryHits: 0,
    streak: 0,
    bestStreak: 0,
    missErrors: [], // absolute semitone errors when missed
    missedCurrent: false,

    // Current prompt
    targetNote: 60,
    lastLandmarkNote: null,

    // Stage 2 (5-finger phrase)
    activePositionKey: 'C4',
    phrase: [], // [{ note, finger }]
    phraseIndex: 0,

    // Stage 3 (interval leap)
    anchorNote: 60,
    leapNote: 67,
    leapDir: 1, // 1 = up, -1 = down
    leapWhiteSteps: 4,
    stage3Phase: 'anchor', // 'anchor' | 'leap'

    advanceTimer: null,
  };

  function getWhiteKeysInRange(minMidi, maxMidi) {
    const res = [];
    for (let m = minMidi; m <= maxMidi; m++) {
      if (!isBlackKey(m)) res.push(m);
    }
    return res;
  }

  function whiteKeyIndex(midi) {
    const octave = Math.floor(midi / 12);
    const pc = midi % 12;
    const idx = WHITE_KEY_PCS.indexOf(pc);
    return idx === -1 ? null : octave * 7 + idx;
  }

  function shiftWhiteKeys(startMidi, steps) {
    const startIdx = whiteKeyIndex(startMidi);
    if (startIdx === null) return startMidi;
    const targetIdx = startIdx + steps;
    const oct = Math.floor(targetIdx / 7);
    const rem = ((targetIdx % 7) + 7) % 7;
    return oct * 12 + WHITE_KEY_PCS[rem];
  }

  function speakSpatialPrompt(text) {
    if (!settings.spatialVoice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-TW';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors
    }
  }

  function getLandmarkRangePool() {
    let min = 60;
    let max = 71;
    if (settings.spatialRange === 'c3-c5') {
      min = 48;
      max = 72;
    } else if (settings.spatialRange === 'c3-b3') {
      min = 48;
      max = 59;
    }
    const pool = [];
    for (let m = min; m <= max; m++) {
      if (settings.spatialSharps || !isBlackKey(m)) {
        pool.push(m);
      }
    }
    return pool;
  }

  function generateSpatialQuestion() {
    if (spatialState.advanceTimer) {
      clearTimeout(spatialState.advanceTimer);
      spatialState.advanceTimer = null;
    }
    spatialState.missedCurrent = false;
    spatialDirectionBar.classList.add('hidden');
    setSpatialFeedback('idle', '🎹', '請不看鍵盤，在電鋼琴（或鍵盤 A–K）按下目標音');

    if (settings.spatialMode === 'landmark') {
      const pool = getLandmarkRangePool();
      let picked = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && picked === spatialState.lastLandmarkNote) {
        picked = pool[(pool.indexOf(picked) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
      }
      spatialState.targetNote = picked;
      spatialState.lastLandmarkNote = picked;

      renderSpatialUI();
      speakSpatialPrompt(`請按 ${midiNoteToName(picked).replace('#', ' 升 ')}`);
    } else if (settings.spatialMode === 'fivefinger') {
      const posKeys = Object.keys(FIVE_FINGER_POSITIONS);
      const posKey =
        settings.spatialPosition === 'random'
          ? posKeys[Math.floor(Math.random() * posKeys.length)]
          : settings.spatialPosition;
      const pos = FIVE_FINGER_POSITIONS[posKey] || FIVE_FINGER_POSITIONS.C4;
      spatialState.activePositionKey = posKey;

      // Build a musical 6-note phrase inside the 5-finger position
      const phrase = [];
      let deg = Math.random() < 0.7 ? 0 : 2;
      for (let i = 0; i < 6; i++) {
        phrase.push({ note: pos.notes[deg], finger: pos.fingers[deg] });
        const candidates = [];
        for (let d = 0; d < 5; d++) {
          if (d === deg) continue;
          const dist = Math.abs(d - deg);
          if (dist === 1) {
            candidates.push(d, d, d); // favor stepwise motion
          } else if (dist === 2) {
            candidates.push(d, d); // 3rds
          } else if (dist === 3 || dist === 4) {
            candidates.push(d); // occasional 4th/5th
          }
        }
        deg = candidates[Math.floor(Math.random() * candidates.length)];
      }

      spatialState.phrase = phrase;
      spatialState.phraseIndex = 0;
      spatialState.targetNote = phrase[0].note;

      renderSpatialUI();
      speakSpatialPrompt(`${pos.label.split(' ')[0]} ${posKey} 位，第一音 ${midiNoteToName(phrase[0].note)}`);
    } else {
      // Stage 3: Blind Interval Leap
      const anchors = [60, 62, 64, 65, 67]; // C4..G4
      const anchor = anchors[Math.floor(Math.random() * anchors.length)];
      const stepChoices = settings.spatialInterval === 'wide' ? [1, 2, 3, 4, 5, 7] : [1, 2, 3, 4];

      // Pick a direction + interval that stays within C3..C6 (48..84)
      let dir = Math.random() < 0.55 ? 1 : -1;
      let steps = stepChoices[Math.floor(Math.random() * stepChoices.length)];
      let leap = shiftWhiteKeys(anchor, dir * steps);
      if (leap < 48 || leap > 79) {
        dir = -dir;
        leap = shiftWhiteKeys(anchor, dir * steps);
      }

      spatialState.anchorNote = anchor;
      spatialState.leapNote = leap;
      spatialState.leapDir = dir;
      spatialState.leapWhiteSteps = steps;
      spatialState.stage3Phase = 'anchor';
      spatialState.targetNote = anchor;

      renderSpatialUI();
      speakSpatialPrompt(`先按 ${midiNoteToName(anchor)} 定位`);
    }

    updateSpatialStats();
  }

  function renderSpatialUI() {
    spatialTargetMain.classList.remove('hit');

    if (settings.spatialMode === 'landmark') {
      spatialPhraseStrip.classList.add('hidden');
      const note = spatialState.targetNote;
      const noteName = midiNoteToName(note);
      const pc = ((note % 12) + 12) % 12;

      spatialPromptTag.textContent = '階段 1：不看鍵盤，先摸黑鍵群確認位置再按下';
      spatialTargetMain.textContent = noteName;
      if (settings.spatialHint) {
        const extra = note === 60 ? '中央 C · ' : '';
        spatialTargetSub.textContent = `${extra}${LANDMARK_HINTS[pc]}`;
      } else {
        spatialTargetSub.textContent = '觸覺提示已關閉（純靠手感定位）';
      }
    } else if (settings.spatialMode === 'fivefinger') {
      spatialPhraseStrip.classList.remove('hidden');
      const pos = FIVE_FINGER_POSITIONS[spatialState.activePositionKey] || FIVE_FINGER_POSITIONS.C4;
      const curItem = spatialState.phrase[spatialState.phraseIndex] || { note: 60, finger: 1 };

      spatialPromptTag.textContent = `階段 2：${pos.label} · 眼睛看螢幕盲彈整句`;
      spatialTargetMain.textContent = midiNoteToName(curItem.note);
      spatialTargetSub.textContent = settings.spatialHint
        ? `建議使用 ${curItem.finger} 指（第 ${spatialState.phraseIndex + 1} / ${spatialState.phrase.length} 音）`
        : `第 ${spatialState.phraseIndex + 1} / ${spatialState.phrase.length} 音`;

      spatialPhraseStrip.innerHTML = '';
      spatialState.phrase.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'phrase-step';
        if (idx < spatialState.phraseIndex) div.classList.add('done');
        else if (idx === spatialState.phraseIndex) div.classList.add('current');

        const noteEl = document.createElement('span');
        noteEl.className = 'phrase-step-note';
        noteEl.textContent = midiNoteToName(item.note);
        div.appendChild(noteEl);

        if (settings.spatialHint) {
          const fingerEl = document.createElement('span');
          fingerEl.className = 'phrase-step-finger';
          fingerEl.textContent = `${item.finger}指`;
          div.appendChild(fingerEl);
        }
        spatialPhraseStrip.appendChild(div);
      });
    } else {
      // Stage 3: Interval Leap
      spatialPhraseStrip.classList.add('hidden');
      const anchorName = midiNoteToName(spatialState.anchorNote);
      const leapName = midiNoteToName(spatialState.leapNote);
      const dirWord = spatialState.leapDir > 0 ? '上行' : '下行';
      const intervalName = INTERVAL_NAMES[spatialState.leapWhiteSteps] || `${spatialState.leapWhiteSteps + 1}度`;

      if (spatialState.stage3Phase === 'anchor') {
        spatialPromptTag.textContent = '階段 3（步驟 1/2）：先按下起點錨點音建立位置感';
        spatialTargetMain.textContent = anchorName;
        const pc = ((spatialState.anchorNote % 12) + 12) % 12;
        spatialTargetSub.textContent = settings.spatialHint
          ? `定位起點 · ${LANDMARK_HINTS[pc]}`
          : '按下起點音後將進入音程跨度挑戰';
      } else {
        spatialPromptTag.textContent = `階段 3（步驟 2/2）：從 ${anchorName} 不看手直接跨度`;
        spatialTargetMain.textContent = settings.spatialShowNoteName
          ? `${dirWord}${intervalName} (${leapName})`
          : `${dirWord}${intervalName}`;
        spatialTargetSub.textContent = settings.spatialHint
          ? `起點 ${anchorName} 往${spatialState.leapDir > 0 ? '右' : '左'}跨 ${spatialState.leapWhiteSteps} 個白鍵`
          : `從 ${anchorName} 憑手掌跨度按下目標音`;
      }
    }
  }

  function setSpatialFeedback(kind, icon, text) {
    spatialFeedback.className = `spatial-feedback ${kind}`;
    spatialFeedbackIcon.textContent = icon;
    spatialFeedbackText.textContent = text;
  }

  function handleSpatialNoteOn(playedNote) {
    if (spatialState.advanceTimer) return; // brief pause during transition

    const target = spatialState.targetNote;
    if (playedNote === target) {
      spatialTargetMain.classList.add('hit');
      spatialDirectionBar.classList.add('hidden');

      // Stage 3 anchor step transitions immediately to leap step without counting as full question yet
      if (settings.spatialMode === 'interval' && spatialState.stage3Phase === 'anchor') {
        spatialState.stage3Phase = 'leap';
        spatialState.targetNote = spatialState.leapNote;
        spatialState.missedCurrent = false;
        setSpatialFeedback('correct', '✓', `已定位 ${midiNoteToName(playedNote)}！現在不看手直接跨到目標音`);
        renderSpatialUI();
        const dirWord = spatialState.leapDir > 0 ? '上行' : '下行';
        const intervalName = INTERVAL_NAMES[spatialState.leapWhiteSteps] || '';
        speakSpatialPrompt(`${dirWord}${intervalName}`);
        return;
      }

      // Record stats
      spatialState.totalCompleted++;
      if (!spatialState.missedCurrent) {
        spatialState.firstTryHits++;
        spatialState.streak++;
        if (spatialState.streak > spatialState.bestStreak) {
          spatialState.bestStreak = spatialState.streak;
        }
      } else {
        spatialState.streak = 0;
      }
      updateSpatialStats();

      if (settings.spatialMode === 'fivefinger') {
        spatialState.phraseIndex++;
        if (spatialState.phraseIndex < spatialState.phrase.length) {
          spatialState.targetNote = spatialState.phrase[spatialState.phraseIndex].note;
          spatialState.missedCurrent = false;
          setSpatialFeedback('correct', '✓', `正確！按下 ${midiNoteToName(playedNote)}`);
          renderSpatialUI();
          return;
        }
        setSpatialFeedback('correct', '🎉', '整句完成！準備下一組五指樂句...');
        spatialState.advanceTimer = setTimeout(() => {
          generateSpatialQuestion();
        }, 550);
      } else {
        setSpatialFeedback('correct', '✓', `命中 ${midiNoteToName(playedNote)}！`);
        spatialState.advanceTimer = setTimeout(() => {
          generateSpatialQuestion();
        }, 420);
      }
    } else {
      // Missed! Provide exact spatial offset guidance without skipping
      const diffSemi = target - playedNote; // > 0 means target is to the right
      const absSemi = Math.abs(diffSemi);

      if (!spatialState.missedCurrent) {
        spatialState.missedCurrent = true;
        spatialState.streak = 0;
      }
      spatialState.missErrors.push(absSemi);
      if (spatialState.missErrors.length > 60) {
        spatialState.missErrors.shift();
      }
      updateSpatialStats();

      const playedName = midiNoteToName(playedNote);
      const dirText = diffSemi > 0 ? '往右移 ▶' : '◀ 往左移';
      const wPlayed = whiteKeyIndex(playedNote);
      const wTarget = whiteKeyIndex(target);

      let stepDetail = `${absSemi} 個半音`;
      if (wPlayed !== null && wTarget !== null) {
        const wDiff = Math.abs(wTarget - wPlayed);
        stepDetail = `${wDiff} 個白鍵（${absSemi} 半音）`;
      }

      setSpatialFeedback('wrong', '🧭', `你按到 ${playedName}，先別看手，修正位置再按一次`);
      spatialDirArrow.textContent = dirText;
      spatialDirDetail.textContent = `目標在${diffSemi > 0 ? '右邊' : '左邊'} ${stepDetail}`;
      spatialDirectionBar.classList.remove('hidden');
    }
  }

  function updateSpatialStats() {
    if (spatialState.totalCompleted === 0) {
      spatialAccuracy.textContent = '--%';
      spatialCount.textContent = '完成 0 音（一次對 0）';
    } else {
      const pct = Math.round((spatialState.firstTryHits / spatialState.totalCompleted) * 100);
      spatialAccuracy.textContent = `${pct}%`;
      spatialCount.textContent = `完成 ${spatialState.totalCompleted} 音（一次對 ${spatialState.firstTryHits}）`;
    }

    spatialStreak.textContent = String(spatialState.streak);
    spatialBestStreak.textContent = `最佳 ${spatialState.bestStreak}`;

    if (spatialState.missErrors.length === 0) {
      spatialAvgErr.textContent = '--';
      spatialErrBadge.textContent = '尚無失誤';
      spatialErrBadge.style.color = '#94a3b8';
    } else {
      const sum = spatialState.missErrors.reduce((a, b) => a + b, 0);
      const avg = sum / spatialState.missErrors.length;
      spatialAvgErr.textContent = `±${avg.toFixed(1)} 半音`;
      if (avg <= 1.5) {
        spatialErrBadge.textContent = '非常接近';
        spatialErrBadge.style.color = '#4ade80';
      } else if (avg <= 3) {
        spatialErrBadge.textContent = '校準中';
        spatialErrBadge.style.color = '#38bdf8';
      } else {
        spatialErrBadge.textContent = '跨度偏大';
        spatialErrBadge.style.color = '#fbbf24';
      }
    }

    if (settings.spatialMode === 'landmark') {
      spatialModeLabel.textContent = '階段 1';
      const rangeText =
        settings.spatialRange === 'c3-c5'
          ? 'C3–C5'
          : settings.spatialRange === 'c3-b3'
            ? 'C3–B3'
            : 'C4–B4';
      spatialRangeLabel.textContent = `觸覺找音 · ${rangeText}${settings.spatialSharps ? ' (含黑鍵)' : ' (白鍵)'}`;
    } else if (settings.spatialMode === 'fivefinger') {
      spatialModeLabel.textContent = '階段 2';
      const pos = FIVE_FINGER_POSITIONS[spatialState.activePositionKey] || FIVE_FINGER_POSITIONS.C4;
      spatialRangeLabel.textContent = pos.label;
    } else {
      spatialModeLabel.textContent = '階段 3';
      spatialRangeLabel.textContent =
        settings.spatialInterval === 'wide' ? '音程跨度 · 2～8 度' : '音程跨度 · 2～5 度';
    }
  }

  // --- Demo Mode ---
  function toggleDemoMode() {
    if (demoTimer) {
      stopDemoMode();
    } else {
      startDemoMode();
    }
  }

  function startDemoMode() {
    if (isPaused) togglePause();
    demoBtn.classList.add('active');
    demoBtn.textContent = '停止模擬';
    setStatus('demo', '模擬彈奏模式運作中');

    const scale = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62];
    let step = 0;

    const emitDemoNote = () => {
      const beatMs = getBeatMs();
      const noteStepMs = beatMs / 2; // 8th notes at current BPM
      const mid = (settings.minVel + settings.maxVel) / 2;
      const spread = Math.max(12, (settings.maxVel - settings.minVel) * 0.75);
      const rand = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
      const vel = clamp(Math.round(mid + rand * spread * 2.2), 10, 125);
      const note = scale[step % scale.length];

      // Mix realistic clean legato, occasional gap, and occasional overlap
      let holdRatio = 1.04; // clean slight overlap
      if (step % 7 === 3) holdRatio = 0.76; // noticeable gap
      else if (step % 7 === 5) holdRatio = 1.28; // noticeable overlap

      const holdMs = Math.max(90, Math.round(noteStepMs * holdRatio));
      step++;

      handleNoteOn(note, vel, performance.now());
      const releaseTimer = setTimeout(() => {
        handleNoteOff(note, performance.now());
      }, holdMs);
      demoReleaseTimers.push(releaseTimer);

      const jitter = (Math.random() - 0.5) * 32;
      demoTimer = setTimeout(emitDemoNote, Math.max(120, noteStepMs + jitter));
    };

    emitDemoNote();
  }

  function stopDemoMode() {
    if (!demoTimer && demoReleaseTimers.length === 0) return;
    clearTimeout(demoTimer);
    demoTimer = null;
    for (const t of demoReleaseTimers) clearTimeout(t);
    demoReleaseTimers = [];
    // Release any held demo notes
    const now = performance.now();
    for (const note of Array.from(activeNotes.keys())) {
      handleNoteOff(note, now);
    }
    demoBtn.classList.remove('active');
    demoBtn.textContent = '模擬彈奏';
    if (midiAccess) {
      refreshMIDIDevices();
    } else {
      setStatus('', '已停止模擬');
    }
  }

  function togglePause() {
    isPaused = !isPaused;
    if (isPaused) {
      pausedAtTime = performance.now();
    } else {
      pausedAtTime = null;
      rollViewNow = performance.now();
      ensureRollLoop();
    }
    pauseBtn.textContent = isPaused ? '繼續' : '暫停';
    pauseBtn.classList.toggle('btn-accent', isPaused);
    pauseBtn.classList.toggle('btn-secondary', !isPaused);
  }

  // --- Event Listeners ---
  midiSelect.addEventListener('change', () => {
    selectedDeviceId = midiSelect.value;
    bindSelectedInputs();
  });

  reconnectBtn.addEventListener('click', () => {
    stopDemoMode();
    initMIDI();
  });

  demoBtn.addEventListener('click', toggleDemoMode);
  pauseBtn.addEventListener('click', togglePause);

  clearBtn.addEventListener('click', () => {
    events = [];
    hoveredIndex = -1;
    emptyOverlay.classList.remove('hidden');
    updateStats();
    drawChart();

    rollNotes = [];
    activeNotes.clear();
    hoveredRollNoteId = null;
    if (!metroRunning) {
      beatOriginTime = null;
    }
    legatoEmptyOverlay.classList.remove('hidden');
    updateLegatoStats();
    drawLegatoRoll();
  });

  // Tab switching
  tabBtnVelocity.addEventListener('click', () => switchTab('velocity'));
  tabBtnLegato.addEventListener('click', () => switchTab('legato'));
  tabBtnSpatial.addEventListener('click', () => switchTab('spatial'));

  function updateMinVel(val) {
    const parsed = clamp(parseInt(val, 10) || 1, 1, 126);
    settings.minVel = parsed;
    if (settings.maxVel <= settings.minVel) {
      settings.maxVel = clamp(settings.minVel + 1, 2, 127);
    }
    syncSettingsToUI();
    saveSettings();
    updateStats();
    drawChart();
  }

  function updateMaxVel(val) {
    const parsed = clamp(parseInt(val, 10) || 127, 2, 127);
    settings.maxVel = parsed;
    if (settings.minVel >= settings.maxVel) {
      settings.minVel = clamp(settings.maxVel - 1, 1, 126);
    }
    syncSettingsToUI();
    saveSettings();
    updateStats();
    drawChart();
  }

  minRange.addEventListener('input', (e) => updateMinVel(e.target.value));
  minInput.addEventListener('change', (e) => updateMinVel(e.target.value));
  maxRange.addEventListener('input', (e) => updateMaxVel(e.target.value));
  maxInput.addEventListener('change', (e) => updateMaxVel(e.target.value));

  document.querySelectorAll('.preset-btn[data-min]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.minVel = Number(btn.dataset.min);
      settings.maxVel = Number(btn.dataset.max);
      syncSettingsToUI();
      saveSettings();
      updateStats();
      drawChart();
    });
  });

  colorLowInput.addEventListener('input', (e) => {
    settings.colorLow = e.target.value;
    syncSettingsToUI();
    saveSettings();
    updateStats();
    drawChart();
  });

  colorMidInput.addEventListener('input', (e) => {
    settings.colorMid = e.target.value;
    syncSettingsToUI();
    saveSettings();
    updateStats();
    drawChart();
  });

  colorHighInput.addEventListener('input', (e) => {
    settings.colorHigh = e.target.value;
    syncSettingsToUI();
    saveSettings();
    updateStats();
    drawChart();
  });

  barCountRange.addEventListener('input', (e) => {
    settings.maxBars = Number(e.target.value);
    barCountValue.textContent = settings.maxBars;
    hoveredIndex = -1;
    saveSettings();
    updateStats();
    drawChart();
  });

  toggleValues.addEventListener('change', () => {
    settings.showValues = toggleValues.checked;
    saveSettings();
    drawChart();
  });

  toggleNotes.addEventListener('change', () => {
    settings.showNotes = toggleNotes.checked;
    saveSettings();
    resizeCanvas();
  });

  toggleAvgLine.addEventListener('change', () => {
    settings.showAvgLine = toggleAvgLine.checked;
    saveSettings();
    drawChart();
  });

  resetSettingsBtn.addEventListener('click', () => {
    settings.minVel = DEFAULT_SETTINGS.minVel;
    settings.maxVel = DEFAULT_SETTINGS.maxVel;
    settings.colorLow = DEFAULT_SETTINGS.colorLow;
    settings.colorMid = DEFAULT_SETTINGS.colorMid;
    settings.colorHigh = DEFAULT_SETTINGS.colorHigh;
    settings.maxBars = DEFAULT_SETTINGS.maxBars;
    settings.showValues = DEFAULT_SETTINGS.showValues;
    settings.showNotes = DEFAULT_SETTINGS.showNotes;
    settings.showAvgLine = DEFAULT_SETTINGS.showAvgLine;
    syncSettingsToUI();
    saveSettings();
    updateStats();
    resizeCanvas();
  });

  // --- Tab 2 Event Listeners ---
  function updateBpm(val) {
    settings.bpm = clamp(parseInt(val, 10) || DEFAULT_SETTINGS.bpm, 40, 180);
    syncSettingsToUI();
    saveSettings();
    if (metroRunning) {
      stopMetronome();
      startMetronome();
    } else {
      updateLegatoStats();
      drawLegatoRoll();
    }
  }

  bpmRange.addEventListener('input', (e) => updateBpm(e.target.value));
  bpmInput.addEventListener('change', (e) => updateBpm(e.target.value));

  document.querySelectorAll('.bpm-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => updateBpm(btn.dataset.bpm));
  });

  barsVisibleSelect.addEventListener('change', () => {
    settings.barsVisible = Number(barsVisibleSelect.value) || 4;
    saveSettings();
    drawLegatoRoll();
  });

  meterSelect.addEventListener('change', () => {
    settings.beatsPerBar = Number(meterSelect.value) || 4;
    syncSettingsToUI();
    saveSettings();
    if (metroRunning) {
      stopMetronome();
      startMetronome();
    } else {
      drawLegatoRoll();
    }
  });

  subdivSelect.addEventListener('change', () => {
    settings.subdiv = Number(subdivSelect.value) || 2;
    saveSettings();
    drawLegatoRoll();
  });

  realignBeatBtn.addEventListener('click', () => {
    if (metroRunning) {
      stopMetronome();
      startMetronome();
    } else {
      beatOriginTime = null;
      beatBadge.textContent = '待對齊';
      beatBadge.style.color = '#38bdf8';
      updateLegatoStats();
      drawLegatoRoll();
    }
  });

  metroBtn.addEventListener('click', toggleMetronome);

  function updateGapThreshold(val) {
    settings.gapThresholdMs = clamp(parseInt(val, 10) || DEFAULT_SETTINGS.gapThresholdMs, 10, 150);
    syncSettingsToUI();
    saveSettings();
    updateLegatoStats();
    drawLegatoRoll();
  }

  function updateOverlapThreshold(val) {
    settings.overlapThresholdMs = clamp(parseInt(val, 10) || DEFAULT_SETTINGS.overlapThresholdMs, 15, 200);
    syncSettingsToUI();
    saveSettings();
    updateLegatoStats();
    drawLegatoRoll();
  }

  gapThresholdRange.addEventListener('input', (e) => updateGapThreshold(e.target.value));
  gapThresholdInput.addEventListener('change', (e) => updateGapThreshold(e.target.value));
  overlapThresholdRange.addEventListener('input', (e) => updateOverlapThreshold(e.target.value));
  overlapThresholdInput.addEventListener('change', (e) => updateOverlapThreshold(e.target.value));

  document.querySelectorAll('.tol-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.gapThresholdMs = Number(btn.dataset.gap);
      settings.overlapThresholdMs = Number(btn.dataset.overlap);
      syncSettingsToUI();
      saveSettings();
      updateLegatoStats();
      drawLegatoRoll();
    });
  });

  toggleLegatoMarks.addEventListener('change', () => {
    settings.showLegatoMarks = toggleLegatoMarks.checked;
    saveSettings();
    drawLegatoRoll();
  });

  toggleTimingDots.addEventListener('change', () => {
    settings.showTimingDots = toggleTimingDots.checked;
    saveSettings();
    drawLegatoRoll();
  });

  toggleBeatGrid.addEventListener('change', () => {
    settings.showBeatGrid = toggleBeatGrid.checked;
    saveSettings();
    drawLegatoRoll();
  });

  resetLegatoBtn.addEventListener('click', () => {
    settings.bpm = DEFAULT_SETTINGS.bpm;
    settings.beatsPerBar = DEFAULT_SETTINGS.beatsPerBar;
    settings.subdiv = DEFAULT_SETTINGS.subdiv;
    settings.barsVisible = DEFAULT_SETTINGS.barsVisible;
    settings.gapThresholdMs = DEFAULT_SETTINGS.gapThresholdMs;
    settings.overlapThresholdMs = DEFAULT_SETTINGS.overlapThresholdMs;
    settings.showLegatoMarks = DEFAULT_SETTINGS.showLegatoMarks;
    settings.showTimingDots = DEFAULT_SETTINGS.showTimingDots;
    settings.showBeatGrid = DEFAULT_SETTINGS.showBeatGrid;
    syncSettingsToUI();
    saveSettings();
    updateLegatoStats();
    drawLegatoRoll();
  });

  // Legato Roll hover tooltip
  legatoCanvas.addEventListener('mousemove', (e) => {
    if (renderedRollRects.length === 0) return;
    const rect = legatoCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    let hitId = null;
    for (let i = renderedRollRects.length - 1; i >= 0; i--) {
      const r = renderedRollRects[i];
      if (mx >= r.x - 3 && mx <= r.x + r.w + 3 && my >= r.y - 2 && my <= r.y + r.h + 2) {
        hitId = r.noteObj.id;
        break;
      }
    }

    if (hitId !== hoveredRollNoteId) {
      hoveredRollNoteId = hitId;
      drawLegatoRoll();
    }
  });

  legatoCanvas.addEventListener('mouseleave', () => {
    if (hoveredRollNoteId !== null) {
      hoveredRollNoteId = null;
      drawLegatoRoll();
    }
  });

  // Canvas hover tooltip (Velocity Bar)
  canvas.addEventListener('mousemove', (e) => {
    const visible = getVisibleEvents();
    if (visible.length === 0 || chartLayout.slotW <= 0) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const idx = Math.floor((mx - chartLayout.padLeft) / chartLayout.slotW);

    const nextIdx = idx >= 0 && idx < visible.length ? idx : -1;
    if (nextIdx !== hoveredIndex) {
      hoveredIndex = nextIdx;
      drawChart();
    }
  });

  canvas.addEventListener('mouseleave', () => {
    if (hoveredIndex !== -1) {
      hoveredIndex = -1;
      drawChart();
    }
  });

  // Quick keyboard test (Space / Arrow keys, plus A-K piano keys for legato testing)
  const KEY_TO_MIDI = {
    KeyA: 60, // C4
    KeyW: 61,
    KeyS: 62, // D4
    KeyE: 63,
    KeyD: 64, // E4
    KeyF: 65, // F4
    KeyT: 66,
    KeyG: 67, // G4
    KeyY: 68,
    KeyH: 69, // A4
    KeyU: 70,
    KeyJ: 71, // B4
    KeyK: 72, // C5
  };

  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) {
      return;
    }
    if (e.repeat) return;

    if (KEY_TO_MIDI[e.code] !== undefined) {
      e.preventDefault();
      if (isPaused) return;
      const vel = Math.round((settings.minVel + settings.maxVel) / 2 + (Math.random() - 0.5) * 16);
      handleNoteOn(KEY_TO_MIDI[e.code], vel, performance.now());
      return;
    }

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault();
      if (isPaused) return;
      const vel =
        e.code === 'ArrowUp'
          ? clamp(settings.maxVel + 15, 1, 127)
          : e.code === 'ArrowDown'
            ? clamp(settings.minVel - 15, 1, 127)
            : Math.round((settings.minVel + settings.maxVel) / 2 + (Math.random() - 0.5) * 30);
      const note = 60 + Math.floor(Math.random() * 13);
      handleNoteOn(note, vel, performance.now());
      setTimeout(() => handleNoteOff(note, performance.now()), 220);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (KEY_TO_MIDI[e.code] !== undefined) {
      handleNoteOff(KEY_TO_MIDI[e.code], performance.now());
    }
  });

  window.addEventListener('resize', () => {
    resizeCanvas();
    resizeLegatoCanvas();
  });

  // --- Tab 3 Event Listeners ---
  document.querySelectorAll('.mode-pill[data-spatial-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.spatialMode = btn.dataset.spatialMode;
      syncSettingsToUI();
      saveSettings();
      generateSpatialQuestion();
    });
  });

  toggleSpatialHint.addEventListener('change', () => {
    settings.spatialHint = toggleSpatialHint.checked;
    saveSettings();
    renderSpatialUI();
  });

  toggleSpatialVoice.addEventListener('change', () => {
    settings.spatialVoice = toggleSpatialVoice.checked;
    saveSettings();
    if (!settings.spatialVoice && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  });

  spatialSkipBtn.addEventListener('click', () => {
    generateSpatialQuestion();
  });

  spatialRangeSelect.addEventListener('change', () => {
    settings.spatialRange = spatialRangeSelect.value;
    saveSettings();
    if (settings.spatialMode === 'landmark') {
      generateSpatialQuestion();
    } else {
      updateSpatialStats();
    }
  });

  toggleSpatialSharps.addEventListener('change', () => {
    settings.spatialSharps = toggleSpatialSharps.checked;
    saveSettings();
    if (settings.spatialMode === 'landmark') {
      generateSpatialQuestion();
    } else {
      updateSpatialStats();
    }
  });

  spatialPositionSelect.addEventListener('change', () => {
    settings.spatialPosition = spatialPositionSelect.value;
    saveSettings();
    if (settings.spatialMode === 'fivefinger') {
      generateSpatialQuestion();
    } else {
      updateSpatialStats();
    }
  });

  spatialIntervalSelect.addEventListener('change', () => {
    settings.spatialInterval = spatialIntervalSelect.value;
    saveSettings();
    if (settings.spatialMode === 'interval') {
      generateSpatialQuestion();
    } else {
      updateSpatialStats();
    }
  });

  toggleSpatialShowNoteName.addEventListener('change', () => {
    settings.spatialShowNoteName = toggleSpatialShowNoteName.checked;
    saveSettings();
    renderSpatialUI();
  });

  resetSpatialStatsBtn.addEventListener('click', () => {
    spatialState.totalCompleted = 0;
    spatialState.firstTryHits = 0;
    spatialState.streak = 0;
    spatialState.bestStreak = 0;
    spatialState.missErrors = [];
    spatialState.missedCurrent = false;
    updateSpatialStats();
    setSpatialFeedback('idle', '🎹', '統計已重置，請繼續不看鍵盤練習');
    spatialDirectionBar.classList.add('hidden');
  });

  // --- Boot ---
  syncSettingsToUI();
  generateSpatialQuestion();
  switchTab(settings.activeTab);
  initMIDI();
})();
