(() => {
  'use strict';

  const STORAGE_KEY = 'midi-velocity-monitor-settings-v1';
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const DEFAULT_SETTINGS = {
    minVel: 50,
    maxVel: 85,
    colorLow: '#38bdf8',
    colorMid: '#22c55e',
    colorHigh: '#f43f5e',
    maxBars: 60,
    showValues: true,
    showNotes: false,
    showAvgLine: true,
  };

  let settings = loadSettings();
  let midiAccess = null;
  let selectedDeviceId = 'all';
  let isPaused = false;
  let demoTimer = null;
  let events = []; // { velocity, note, time }
  let hoveredIndex = -1;

  // DOM references
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const midiSelect = document.getElementById('midiSelect');
  const reconnectBtn = document.getElementById('reconnectBtn');
  const demoBtn = document.getElementById('demoBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const clearBtn = document.getElementById('clearBtn');
  const browserWarning = document.getElementById('browserWarning');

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

  // --- Settings Persistence ---
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      merged.minVel = clamp(Number(merged.minVel) || DEFAULT_SETTINGS.minVel, 1, 126);
      merged.maxVel = clamp(Number(merged.maxVel) || DEFAULT_SETTINGS.maxVel, merged.minVel + 1, 127);
      merged.maxBars = clamp(Number(merged.maxBars) || DEFAULT_SETTINGS.maxBars, 15, 150);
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
    if (!data || data.length < 3) return;

    const status = data[0] & 0xf0;
    const note = data[1];
    const velocity = data[2];

    // Note On with velocity > 0 (velocity === 0 is Note Off in MIDI running status)
    if (status === 0x90 && velocity > 0) {
      pushVelocityEvent(velocity, note);
    }
  }

  function pushVelocityEvent(velocity, note) {
    const v = clamp(Math.round(velocity), 1, 127);
    events.push({
      velocity: v,
      note,
      time: performance.now(),
    });

    // Keep reasonable memory cap
    if (events.length > 500) {
      events.splice(0, events.length - 500);
    }

    emptyOverlay.classList.add('hidden');
    updateStats();
    drawChart();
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

    const scale = [60, 62, 64, 65, 67, 69, 71, 72];
    let step = 0;

    const emitDemoNote = () => {
      const mid = (settings.minVel + settings.maxVel) / 2;
      const spread = Math.max(12, (settings.maxVel - settings.minVel) * 0.75);
      // Approximate normal distribution
      const rand = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
      const vel = clamp(Math.round(mid + rand * spread * 2.2), 10, 125);
      const note = scale[step % scale.length];
      step++;
      pushVelocityEvent(vel, note);
    };

    emitDemoNote();
    demoTimer = setInterval(emitDemoNote, 260);
  }

  function stopDemoMode() {
    if (!demoTimer) return;
    clearInterval(demoTimer);
    demoTimer = null;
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
  });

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

  document.querySelectorAll('.preset-btn').forEach((btn) => {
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
    settings = { ...DEFAULT_SETTINGS };
    syncSettingsToUI();
    saveSettings();
    updateStats();
    resizeCanvas();
  });

  // Canvas hover tooltip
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

  // Quick keyboard test (Space / Arrow keys)
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) {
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
      pushVelocityEvent(vel, 60 + Math.floor(Math.random() * 13));
    }
  });

  window.addEventListener('resize', resizeCanvas);

  // --- Boot ---
  syncSettingsToUI();
  resizeCanvas();
  initMIDI();
})();
