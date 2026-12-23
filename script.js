/* =====================================================================
   SNAPORA ADMIN DASHBOARD — WebRTC Live Receiver + Full Ops Center
   Website terpisah dari Client Booth; terhubung otomatis via Booth ID.
   ===================================================================== */
(() => {
  'use strict';

  const STORAGE_KEY = 'snapora_admin_store_v2';
  const cleanRoom = (v) => (v || 'SNAPORA01').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20) || 'SNAPORA01';
  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const $ = (id) => document.getElementById(id);

  const DEFAULT_DATA = {
    boothId: 'SNAPORA01',
    studioName: 'SNAPORA',
    studioSubtitle: 'Self-Photo Studio',
    marquee: 'CAPTURE YOUR MOMENT • SELF PHOTO STUDIO • LIVE SYNC READY • HD STRIP PRINT',
    defaultCountdown: 3,
    paperRemaining: 82,
    inkPercent: 91,
    packages: [
      { id: 'pkg_solo', name: 'Solo Strip 2×6', shots: 3, layout: 'strip', price: 25000, stock: 50, desc: '3 pose vertikal klasik, 2 lembar cetak HD + softcopy.' },
      { id: 'pkg_bestie', name: 'Bestie Classic 2×6', shots: 4, layout: 'strip', price: 35000, stock: 45, desc: '4 pose seru ala Korea, favorit bareng pasangan & teman.' },
      { id: 'pkg_grid', name: 'Postcard Grid 4×6', shots: 4, layout: 'grid', price: 45000, stock: 30, desc: 'Layout 2×2 lebar estetik, cocok untuk foto grup & pajangan.' },
      { id: 'pkg_duo', name: 'Duo Wide 4×6', shots: 2, layout: 'grid', price: 30000, stock: 35, desc: '2 pose jumbo tajam dengan margin minimalis elegan.' }
    ],
    frames: [
      { id: 'fr_cream', name: 'Warm Cream', layout: 'strip', bg: '#FAF6EE', bg2: '#F1E8D8', text: '#16161A', footer: 'SNAPORA STUDIO', builtin: true },
      { id: 'fr_noir', name: 'Editorial Noir', layout: 'strip', bg: '#151519', bg2: '#23232A', text: '#F5F4F0', footer: 'FILM NOIR EDITION', builtin: true },
      { id: 'fr_coral', name: 'Coral Pop', layout: 'strip', bg: '#FF5A3D', bg2: '#FF866D', text: '#FFFFFF', footer: 'MAIN CHARACTER', builtin: true },
      { id: 'fr_rose', name: 'Strawberry Milk', layout: 'strip', bg: '#FFE4EC', bg2: '#FFC2D4', text: '#6D214F', footer: 'SWEET MEMORIES', builtin: true },
      { id: 'fr_matcha', name: 'Matcha Grid', layout: 'grid', bg: '#E3F0DC', bg2: '#CBE0C1', text: '#1D3520', footer: 'FRESH VIBES', builtin: true },
      { id: 'fr_y2k', name: 'Y2K Chrome', layout: 'grid', bg: '#D8E3F2', bg2: '#A9BFE0', text: '#152238', footer: 'DIGITAL 2026', builtin: true },
      { id: 'fr_kodak', name: 'Kodak Gold', layout: 'strip', bg: '#F4B942', bg2: '#E39A1F', text: '#1B1A17', footer: '400 GOLD FILM', builtin: true },
      { id: 'fr_sky', name: 'Cloud Blue', layout: 'grid', bg: '#DBEAFE', bg2: '#BFDBFE', text: '#1E3A8A', footer: 'BLUE HOUR CLUB', builtin: true }
    ],
    vouchers: [
      { code: 'SNAP50', type: 'percent', value: 50, active: true, used: 2 },
      { code: 'BESTIE20', type: 'percent', value: 20, active: true, used: 4 },
      { code: 'FREEVIP', type: 'percent', value: 100, active: true, used: 1 }
    ],
    orders: [
      { id: 'ORD-2104', pkgName: 'Bestie Classic 2×6', frameName: 'Warm Cream', method: 'QRIS', amount: 35000, status: 'APPROVED', createdAt: '19:15' },
      { id: 'ORD-2108', pkgName: 'Postcard Grid 4×6', frameName: 'Matcha Grid', method: 'TUNAI', amount: 45000, status: 'APPROVED', createdAt: '19:42' }
    ],
    hourlySales: [70, 105, 140, 185, 210, 165],
    printQueue: [],
    gallery: []
  };

  function loadStore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved) return structuredClone(DEFAULT_DATA);
      return {
        ...structuredClone(DEFAULT_DATA),
        ...saved,
        gallery: [], // keep images in memory session to avoid localStorage quota errors
        printQueue: []
      };
    } catch (_) {
      return structuredClone(DEFAULT_DATA);
    }
  }

  function saveStore() {
    try {
      const copy = { ...store, gallery: [], printQueue: [] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch (_) {}
  }

  let store = loadStore();
  const runtime = {
    peer: null,
    dataConns: new Map(),
    activeCall: null,
    bc: null,
    clientOnline: false,
    clientLastSeen: 0,
    transportMode: 'Menunggu Client...',
    webrtcStreamActive: false,
    bcFrameActive: false,
    lastBcFrameAt: 0,
    cameraActive: false,
    paused: false,
    ringColor: 'rgba(255,240,214,0.92)',
    adminMirror: true,
    pendingOrderId: null,
    liveShots: [],
    clientStep: 'welcome',
    lightboxItem: null
  };

  /* ---------- Utilities ---------- */
  function toast(msg, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    $('toastStack').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 250); }, 3400);
  }

  function notifyChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = 780; g.gain.value = 0.14;
      o.connect(g); g.connect(ctx.destination);
      o.start();
      setTimeout(() => { o.frequency.value = 1040; }, 90);
      setTimeout(() => o.stop(), 240);
    } catch (_) {}
  }

  /* ---------- Chunked Messaging ---------- */
  function sendChunked(conn, obj) {
    if (!conn || !conn.open) return;
    const raw = JSON.stringify(obj);
    const CHUNK = 15000;
    if (raw.length <= CHUNK) conn.send(raw);
    else {
      const msgId = `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const total = Math.ceil(raw.length / CHUNK);
      conn.send(JSON.stringify({ __chunk: true, id: msgId, phase: 'start', total }));
      for (let i = 0; i < total; i++) {
        conn.send(JSON.stringify({ __chunk: true, id: msgId, phase: 'part', idx: i, data: raw.slice(i * CHUNK, (i + 1) * CHUNK) }));
      }
      conn.send(JSON.stringify({ __chunk: true, id: msgId, phase: 'end' }));
    }
  }

  const rxChunks = {};
  function parseIncoming(raw) {
    let msg = raw;
    if (typeof raw === 'string') {
      try { msg = JSON.parse(raw); } catch (_) { return; }
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.__chunk) {
      if (msg.phase === 'start') rxChunks[msg.id] = { total: msg.total, parts: [] };
      else if (msg.phase === 'part' && rxChunks[msg.id]) rxChunks[msg.id].parts[msg.idx] = msg.data;
      else if (msg.phase === 'end' && rxChunks[msg.id]) {
        const full = rxChunks[msg.id].parts.join('');
        delete rxChunks[msg.id];
        try { handleClientMessage(JSON.parse(full)); } catch (_) {}
      }
      return;
    }
    handleClientMessage(msg);
  }

  function broadcastToClients(payload) {
    const packet = { ...payload, from: 'ADMIN', boothId: store.boothId, ts: Date.now() };
    runtime.dataConns.forEach((conn) => {
      if (conn.open) {
        try { sendChunked(conn, packet); } catch (_) {}
      }
    });
    if (runtime.bc) {
      try { runtime.bc.postMessage(packet); } catch (_) {}
    }
  }

  function pushFullConfig() {
    broadcastToClients({
      type: 'SYNC_CONFIG',
      studioName: store.studioName,
      studioSubtitle: store.studioSubtitle,
      marquee: store.marquee,
      defaultCountdown: store.defaultCountdown,
      packages: store.packages,
      frames: store.frames,
      vouchers: store.vouchers
    });
  }

  /* ---------- Dual-Transport Sync Engine (PeerJS WebRTC + BroadcastChannel) ---------- */
  function initSync() {
    cleanupSync();
    const id = cleanRoom(store.boothId);
    store.boothId = id;
    saveStore();
    $('adminBoothIdInput').value = id;
    $('waitingBoothCode').textContent = id;
    $('pairBoothIdDisplay').value = id;
    $('peerErrorBanner').classList.add('hidden');

    // 1. BroadcastChannel (same-browser fallback)
    if ('BroadcastChannel' in window) {
      runtime.bc = new BroadcastChannel(`snapora_sync_${id}`);
      runtime.bc.onmessage = (ev) => {
        if (ev.data && ev.data.from === 'CLIENT') {
          if (ev.data.type !== 'BC_LIVE_FRAME') {
            markClientOnline(runtime.webrtcStreamActive ? 'WebRTC PeerJS' : 'BroadcastChannel (Lokal)');
          }
          handleClientMessage(ev.data);
        }
      };
      broadcastToClients({ type: 'ADMIN_HELLO' });
      pushFullConfig();
    }

    // 2. PeerJS WebRTC Receiver
    if (typeof Peer === 'undefined') {
      runtime.transportMode = 'BroadcastChannel (PeerJS CDN offline)';
      $('adminPeerIdText').textContent = 'Offline CDN';
      updateConnIndicators();
      return;
    }

    const adminId = `snapora-admin-${id.toLowerCase()}`;
    $('adminPeerIdText').textContent = adminId;

    const peer = new Peer(adminId, {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' }
        ]
      }
    });
    runtime.peer = peer;

    peer.on('open', () => {
      $('peerErrorBanner').classList.add('hidden');
      broadcastToClients({ type: 'ADMIN_HELLO' });
      pushFullConfig();
    });

    peer.on('connection', (conn) => {
      runtime.dataConns.set(conn.peer, conn);
      conn.on('open', () => {
        markClientOnline('WebRTC PeerJS (Real-Time)');
        sendChunked(conn, { type: 'ADMIN_HELLO', from: 'ADMIN', boothId: store.boothId });
        pushFullConfig();
        sendChunked(conn, { type: 'REQUEST_STREAM', from: 'ADMIN', boothId: store.boothId });
      });
      conn.on('data', parseIncoming);
      conn.on('close', () => {
        runtime.dataConns.delete(conn.peer);
        if (runtime.dataConns.size === 0 && !runtime.bcFrameActive) {
          runtime.clientOnline = false;
          updateConnIndicators();
        }
      });
    });

    // RECEIVE LIVE WEBRTC VIDEO STREAM FROM CLIENT!
    peer.on('call', (call) => {
      if (runtime.activeCall) { try { runtime.activeCall.close(); } catch (_) {} }
      runtime.activeCall = call;
      call.answer(); // receive-only answer (Admin needs no webcam!)

      call.on('stream', (remoteStream) => {
        runtime.webrtcStreamActive = true;
        runtime.cameraActive = true;
        runtime.clientOnline = true;
        runtime.clientLastSeen = Date.now();
        runtime.transportMode = 'WebRTC Live Video';

        const videoEl = $('adminLiveVideo');
        videoEl.srcObject = remoteStream;
        videoEl.classList.remove('hidden');
        videoEl.classList.toggle('mirrored', runtime.adminMirror);
        $('bcLiveImg').classList.add('hidden');
        $('videoWaiting').classList.add('hidden');
        $('videoHudTop').classList.remove('hidden');
        videoEl.play().catch(() => {});

        const meta = call.metadata || {};
        $('hudCamLabel').textContent = meta.isDemo ? 'Demo Virtual Cam' : (meta.cameraLabel || 'Webcam Client');
        if (meta.deviceName) $('monitorDeviceName').textContent = meta.deviceName;

        const vTrack = remoteStream.getVideoTracks()[0];
        if (vTrack) {
          vTrack.onended = () => clearRemoteStream();
        }

        updateConnIndicators();
        toast('Live Cam Client berhasil tersambung via WebRTC!', 'ok');
      });

      call.on('close', () => clearRemoteStream());
      call.on('error', () => clearRemoteStream());
    });

    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') {
        $('peerErrorBanner').classList.remove('hidden');
        $('peerErrorBanner').textContent = `Booth ID "${store.boothId}" sedang digunakan tab/browser Admin lain. Ganti Booth ID di pojok kanan atas atau tutup tab duplikat.`;
      }
    });

    // Watchdog loop for stale client / broadcast frames
    if (runtime._watch) clearInterval(runtime._watch);
    runtime._watch = setInterval(() => {
      const now = Date.now();
      if (runtime.bcFrameActive && now - runtime.lastBcFrameAt > 3500) {
        runtime.bcFrameActive = false;
        if (!runtime.webrtcStreamActive) clearRemoteStream();
      }
      if (runtime.clientOnline && now - runtime.clientLastSeen > 11000 && runtime.dataConns.size === 0) {
        runtime.clientOnline = false;
        runtime.cameraActive = false;
        clearRemoteStream();
        updateConnIndicators();
      }
    }, 2000);
  }

  function clearRemoteStream() {
    runtime.webrtcStreamActive = false;
    runtime.bcFrameActive = false;
    runtime.cameraActive = false;
    const v = $('adminLiveVideo');
    v.srcObject = null;
    v.classList.add('hidden');
    $('bcLiveImg').classList.add('hidden');
    $('videoHudTop').classList.add('hidden');
    $('videoWaiting').classList.remove('hidden');
    $('hwCamState').textContent = 'Off';
    $('hwCamLabel').textContent = 'Kamera client nonaktif';
    updateConnIndicators();
  }

  function cleanupSync() {
    if (runtime._watch) clearInterval(runtime._watch);
    if (runtime.activeCall) { try { runtime.activeCall.close(); } catch (_) {} runtime.activeCall = null; }
    runtime.dataConns.forEach((c) => { try { c.close(); } catch (_) {} });
    runtime.dataConns.clear();
    if (runtime.peer) { try { runtime.peer.destroy(); } catch (_) {} runtime.peer = null; }
    if (runtime.bc) { try { runtime.bc.close(); } catch (_) {} runtime.bc = null; }
    clearRemoteStream();
    runtime.clientOnline = false;
    updateConnIndicators();
  }

  function markClientOnline(mode) {
    runtime.clientOnline = true;
    runtime.clientLastSeen = Date.now();
    runtime.transportMode = mode;
    updateConnIndicators();
  }

  function updateConnIndicators() {
    const cChip = $('clientOnlineChip');
    cChip.classList.toggle('online', runtime.clientOnline);
    $('clientOnlineText').textContent = runtime.clientOnline ? 'Client Online' : 'Client Offline';

    const camLive = runtime.webrtcStreamActive || runtime.bcFrameActive || runtime.cameraActive;
    $('camFeedChip').classList.toggle('live', camLive);
    $('camFeedText').textContent = camLive ? 'LIVE CAM' : 'Cam Mati';

    const li = $('liveIndicatorBadge');
    li.classList.toggle('live', camLive);
    li.innerHTML = camLive ? '<i class="dot"></i> LIVE CAM' : '<i class="dot"></i> STANDBY';

    $('transportBadge').textContent = runtime.clientOnline ? runtime.transportMode : '-';
    $('adminTransportText').textContent = runtime.clientOnline ? runtime.transportMode : 'Menunggu Client';
    $('hwCamState').textContent = camLive ? 'Aktif' : 'Off';
  }

  /* ---------- Handle Messages from Client ---------- */
  function handleClientMessage(msg) {
    if (!msg || !msg.type) return;
    runtime.clientLastSeen = Date.now();

    switch (msg.type) {
      case 'CLIENT_HELLO':
        markClientOnline('BroadcastChannel (Lokal)');
        broadcastToClients({ type: 'ADMIN_HELLO' });
        pushFullConfig();
        if (msg.cameraActive) broadcastToClients({ type: 'REQUEST_STREAM' });
        break;

      case 'CLIENT_STATUS':
        runtime.clientOnline = true;
        runtime.clientStep = msg.step || 'welcome';
        runtime.cameraActive = !!msg.cameraActive;
        if (msg.deviceName) $('monitorDeviceName').textContent = `${msg.deviceName} (${msg.selectedPkgName || '-'})`;
        $('kpiStepSub').textContent = `Tahap: ${String(msg.step || 'welcome').toUpperCase()}`;
        $('hudFilterLabel').textContent = (msg.filter || 'none').toUpperCase();
        if (msg.width && msg.height) $('hudResLabel').textContent = `${msg.width}×${msg.height}`;
        if (msg.cameraLabel) $('hwCamLabel').textContent = msg.cameraLabel;
        $('liveShotCount').textContent = `${msg.shotsCount || 0}/${msg.totalShots || 4}`;
        updateJourneyBar(msg.step);
        if (!msg.cameraActive && !runtime.webrtcStreamActive && !runtime.bcFrameActive) {
          clearRemoteStream();
        }
        updateConnIndicators();
        break;

      case 'CAMERA_STATE':
        runtime.cameraActive = !!msg.active;
        if (msg.active) {
          $('hudCamLabel').textContent = msg.isDemo ? 'Demo Virtual Cam' : (msg.cameraLabel || 'Webcam');
          $('hwCamLabel').textContent = msg.cameraLabel || 'Webcam aktif';
          toast('Client telah mengizinkan kamera!', 'ok');
          if (!runtime.webrtcStreamActive) broadcastToClients({ type: 'REQUEST_STREAM' });
        } else {
          clearRemoteStream();
          toast('Kamera client dimatikan.', 'warn');
        }
        updateConnIndicators();
        break;

      case 'BC_LIVE_FRAME':
        if (runtime.webrtcStreamActive) return; // prefer real WebRTC video
        runtime.bcFrameActive = true;
        runtime.cameraActive = true;
        runtime.lastBcFrameAt = Date.now();
        runtime.transportMode = 'BroadcastChannel Live';
        const img = $('bcLiveImg');
        img.src = msg.frame;
        img.classList.remove('hidden');
        $('adminLiveVideo').classList.add('hidden');
        $('videoWaiting').classList.add('hidden');
        $('videoHudTop').classList.remove('hidden');
        $('hudCamLabel').textContent = msg.isDemo ? 'Demo Virtual Cam' : (msg.cameraLabel || 'Webcam Lokal');
        updateConnIndicators();
        break;

      case 'SHOT_CAPTURED':
        if (msg.thumb) {
          runtime.liveShots[msg.slot] = msg.thumb;
          renderLiveShots(msg.total || 4);
        }
        break;

      case 'NEW_ORDER':
        if (msg.order) {
          const exists = store.orders.find((o) => o.id === msg.order.id);
          if (!exists) {
            store.orders.unshift(msg.order);
            if (msg.order.status === 'PENDING') {
              runtime.pendingOrderId = msg.order.id;
              $('incomingOrderText').textContent = `${msg.order.id} • ${msg.order.pkgName} • ${rp(msg.order.amount)} (${msg.order.method})`;
              $('incomingOrderBar').classList.remove('hidden');
              notifyChime();
              toast(`Order baru masuk: ${msg.order.id}`, 'ok');
            } else {
              addRevenueSample(msg.order.amount);
            }
            saveStore();
            renderOrders();
            updateKPIs();
          }
        }
        break;

      case 'SESSION_COMPLETE':
        if (msg.job) {
          store.gallery.unshift({
            id: msg.job.id,
            title: `${msg.job.pkgName} • ${msg.job.frameName}`,
            createdAt: msg.job.createdAt,
            thumb: msg.job.thumb
          });
          runtime.liveShots = [];
          renderLiveShots(4);
          renderGallery();
          updateKPIs();
          toast('Hasil sesi baru masuk ke Galeri!', 'ok');
        }
        break;

      case 'PRINT_REQUEST':
        if (msg.job) {
          const exists = store.printQueue.find((j) => j.id === msg.job.id);
          if (!exists) {
            store.printQueue.unshift({ ...msg.job, status: 'QUEUED' });
            notifyChime();
            renderPrintQueue();
            updateKPIs();
            toast(`Antrean cetak baru: ${msg.job.id}`, 'ok');
          }
        }
        break;

      case 'CLIENT_BYE':
        runtime.clientOnline = false;
        clearRemoteStream();
        toast('Tab Client Booth ditutup.', 'warn');
        break;
    }
  }

  function updateJourneyBar(step) {
    const order = ['welcome', 'package', 'payment', 'camera', 'editor', 'result'];
    const cur = order.indexOf(step || 'welcome');
    document.querySelectorAll('#clientJourneyBar span').forEach((el) => {
      const idx = order.indexOf(el.dataset.j);
      el.classList.toggle('active', idx === cur);
      el.classList.toggle('done', idx >= 0 && idx < cur);
    });
  }

  function renderLiveShots(total) {
    const row = $('liveShotsRow');
    const filled = runtime.liveShots.filter(Boolean);
    if (!filled.length) {
      row.innerHTML = '<div class="empty-shot">Belum ada foto</div>';
      return;
    }
    row.innerHTML = '';
    for (let i = 0; i < total; i++) {
      if (runtime.liveShots[i]) {
        const im = document.createElement('img');
        im.src = runtime.liveShots[i];
        im.alt = `Shot ${i + 1}`;
        row.appendChild(im);
      }
    }
  }

  /* ---------- KPIs & Pure Canvas Revenue Chart ---------- */
  function addRevenueSample(amount) {
    const k = Math.round(Number(amount || 0) / 1000);
    store.hourlySales[store.hourlySales.length - 1] += k;
  }

  function updateKPIs() {
    const approved = store.orders.filter((o) => o.status === 'APPROVED');
    const revenue = approved.reduce((sum, o) => sum + Number(o.amount || 0), 0);
    const pending = store.orders.filter((o) => o.status === 'PENDING').length;
    const queued = store.printQueue.filter((j) => j.status === 'QUEUED' || j.status === 'PRINTING').length;

    $('kpiRevenue').textContent = rp(revenue);
    $('kpiRevSub').textContent = `${approved.length} transaksi lunas`;
    $('kpiSessions').textContent = String(Math.max(approved.length, store.gallery.length));
    $('kpiQueue').textContent = String(queued);
    $('kpiQueueSub').textContent = queued > 0 ? `${queued} job aktif` : 'Printer standby';
    $('kpiPaper').textContent = `${store.paperRemaining} lbr`;
    $('kpiPaperSub').textContent = store.paperRemaining < 20 ? 'Segera reload kertas!' : 'Status: Aman';

    $('sidePaperText').textContent = `${store.paperRemaining}%`;
    $('sidePaperBar').style.width = `${store.paperRemaining}%`;
    $('hwPaperCount').textContent = `${store.paperRemaining} / 100`;
    $('hwPaperBar').style.width = `${store.paperRemaining}%`;
    $('hwInkPct').textContent = `${store.inkPercent}%`;
    $('hwInkBar').style.width = `${store.inkPercent}%`;

    const pb = $('pendingOrderBadge');
    pb.textContent = pending; pb.classList.toggle('hidden', pending === 0);
    const qb = $('printQueueBadge');
    qb.textContent = queued; qb.classList.toggle('hidden', queued === 0);

    drawRevenueChart();
  }

  function drawRevenueChart() {
    const c = $('revenueChart');
    if (!c) return;
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const vals = store.hourlySales;
    const labels = ['16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
    const max = Math.max(100, ...vals) * 1.18;
    const padL = 36, padR = 16, padT = 16, padB = 28;
    const chartW = W - padL - padR, chartH = H - padT - padB;

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padT + (chartH / 3) * i;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    }

    // Bars
    const bw = chartW / vals.length * 0.56;
    const step = chartW / vals.length;
    vals.forEach((v, i) => {
      const h = (v / max) * chartH;
      const x = padL + i * step + (step - bw) / 2;
      const y = padT + chartH - h;
      const g = ctx.createLinearGradient(0, y, 0, padT + chartH);
      g.addColorStop(0, '#FF5A3D');
      g.addColorStop(1, 'rgba(255,90,61,0.22)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, bw, h, [6, 6, 0, 0]) : ctx.rect(x, y, bw, h);
      ctx.fill();

      ctx.fillStyle = '#9AA3B8';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(labels[i] || '', x + bw / 2, H - 9);
    });

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.font = '10px monospace';
    ctx.fillText(`${Math.round(max)}k`, padL - 6, padT + 8);
    ctx.fillText('0', padL - 6, padT + chartH);
  }

  /* ---------- Orders & POS ---------- */
  function decideOrder(orderId, status) {
    const o = store.orders.find((x) => x.id === orderId);
    if (!o) return;
    o.status = status;
    if (status === 'APPROVED') addRevenueSample(o.amount);
    if (runtime.pendingOrderId === orderId) {
      runtime.pendingOrderId = null;
      $('incomingOrderBar').classList.add('hidden');
    }
    broadcastToClients({ type: 'PAYMENT_DECISION', orderId, status });
    saveStore();
    renderOrders();
    updateKPIs();
    toast(status === 'APPROVED' ? `Order ${orderId} diterima!` : `Order ${orderId} ditolak.`, status === 'APPROVED' ? 'ok' : 'warn');
  }

  function renderOrders() {
    const q = $('orderSearchInput').value.trim().toLowerCase();
    const flt = $('orderFilterSelect').value;
    const tb = $('ordersTableBody');
    const rows = store.orders.filter((o) => {
      const matchQ = !q || o.id.toLowerCase().includes(q) || o.pkgName.toLowerCase().includes(q);
      const matchF = flt === 'ALL' || o.status === flt;
      return matchQ && matchF;
    });
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px;">Tidak ada transaksi yang cocok.</td></tr>';
      return;
    }
    tb.innerHTML = '';
    rows.forEach((o) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="mono"><strong>${o.id}</strong></td>
        <td>${o.createdAt}</td>
        <td><strong>${o.pkgName}</strong><br><small class="muted">${o.frameName || '-'}</small></td>
        <td>${o.method}</td>
        <td><strong>${rp(o.amount)}</strong></td>
        <td><span class="st-pill ${o.status}">${o.status}</span></td>
        <td>
          ${o.status === 'PENDING'
            ? `<div class="row-gap"><button class="btn btn-sm btn-emerald" data-approve="${o.id}">Terima</button><button class="btn btn-sm btn-danger" data-reject="${o.id}">Tolak</button></div>`
            : '<span class="muted">Selesai</span>'}
        </td>
      `;
      tb.appendChild(tr);
    });
    tb.querySelectorAll('[data-approve]').forEach((b) => (b.onclick = () => decideOrder(b.dataset.approve, 'APPROVED')));
    tb.querySelectorAll('[data-reject]').forEach((b) => (b.onclick = () => decideOrder(b.dataset.reject, 'REJECTED')));
  }

  /* ---------- Print Queue ---------- */
  function renderPrintQueue() {
    const grid = $('printQueueGrid');
    if (!store.printQueue.length) {
      grid.innerHTML = '<div class="empty-box">Antrean cetak kosong. Saat client menekan <b>Kirim ke Antrean Cetak Admin</b>, strip muncul di sini.</div>';
      return;
    }
    grid.innerHTML = '';
    store.printQueue.forEach((job) => {
      const card = document.createElement('div');
      card.className = 'print-card';
      card.innerHTML = `
        <div class="print-card-top">
          <img src="${job.thumb}" alt="${job.id}" />
          <div class="print-card-info">
            <strong>${job.id}</strong>
            <small>${job.pkgName} &bull; ${job.frameName}</small>
            <small>${job.createdAt}</small>
            <span class="st-pill ${job.status}" style="margin-top:4px;">${job.status}</span>
          </div>
        </div>
        <div class="print-actions">
          ${job.status === 'QUEUED' ? `<button class="btn btn-sm btn-primary" data-print="${job.id}">Cetak</button>` : ''}
          ${job.status === 'PRINTING' ? `<button class="btn btn-sm btn-emerald" data-done="${job.id}">Tandai Selesai</button>` : ''}
          <button class="btn btn-sm btn-outline" data-reprint="${job.id}">Ulang</button>
          <button class="btn btn-sm btn-danger" data-deljob="${job.id}">Hapus</button>
        </div>
      `;
      grid.appendChild(card);
    });
    grid.querySelectorAll('[data-print]').forEach((b) => (b.onclick = () => updatePrintJob(b.dataset.print, 'PRINTING')));
    grid.querySelectorAll('[data-done]').forEach((b) => (b.onclick = () => updatePrintJob(b.dataset.done, 'DONE')));
    grid.querySelectorAll('[data-reprint]').forEach((b) => (b.onclick = () => updatePrintJob(b.dataset.reprint, 'PRINTING')));
    grid.querySelectorAll('[data-deljob]').forEach((b) => (b.onclick = () => {
      store.printQueue = store.printQueue.filter((j) => j.id !== b.dataset.deljob);
      renderPrintQueue(); updateKPIs();
    }));
  }

  function updatePrintJob(id, status) {
    const job = store.printQueue.find((j) => j.id === id);
    if (!job) return;
    job.status = status;
    if (status === 'PRINTING') {
      store.paperRemaining = Math.max(0, store.paperRemaining - 1);
      store.inkPercent = Math.max(0, store.inkPercent - 1);
      broadcastToClients({ type: 'PRINT_STATUS', status: 'PRINTING', note: `Mencetak ${id}... mohon tunggu.` });
      toast(`Mencetak ${id}...`, 'info');
    } else if (status === 'DONE') {
      broadcastToClients({ type: 'PRINT_STATUS', status: 'DONE', note: 'Foto strip selesai dicetak! Silakan ambil di tray.' });
      toast(`Job ${id} selesai dicetak!`, 'ok');
    }
    saveStore(); renderPrintQueue(); updateKPIs();
  }

  /* ---------- Gallery ---------- */
  function renderGallery() {
    const grid = $('galleryGrid');
    if (!store.gallery.length) {
      grid.innerHTML = '<div class="empty-box">Belum ada photo strip di galeri sesi ini.</div>';
      return;
    }
    grid.innerHTML = '';
    store.gallery.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'gal-item';
      card.innerHTML = `<img src="${item.thumb}" alt="${item.title}" /><div class="gal-meta"><strong>${item.id}</strong><small>${item.title} • ${item.createdAt}</small></div>`;
      card.onclick = () => {
        runtime.lightboxItem = item;
        $('lightboxImg').src = item.thumb;
        $('lightboxTitle').textContent = `${item.id} — ${item.title}`;
        $('lightboxModal').classList.remove('hidden');
      };
      grid.appendChild(card);
    });
  }

  /* ---------- Frame Builder & Vouchers ---------- */
  function updateFramePreview() {
    const layout = $('fbLayout').value;
    const bg1 = $('fbBg1').value, bg2 = $('fbBg2').value, txt = $('fbText').value;
    const prev = $('fbPreview');
    prev.style.background = `linear-gradient(160deg, ${bg1}, ${bg2})`;
    prev.style.color = txt;
    const slots = $('fbSlots');
    slots.className = `fb-slots ${layout}`;
    slots.innerHTML = Array(layout === 'strip' ? 3 : 4).fill('<div class="fb-slot"></div>').join('');
    $('fbPreviewFooter').textContent = ($('fbFooter').value || 'SNAPORA').toUpperCase();
  }

  function renderFramesAdmin() {
    const list = $('adminFramesList');
    list.innerHTML = '';
    store.frames.forEach((f) => {
      const row = document.createElement('div');
      row.className = 'list-row-item';
      row.innerHTML = `
        <div class="row-gap">
          <div class="swatch-mini" style="background:linear-gradient(135deg,${f.bg},${f.bg2 || f.bg})"></div>
          <div><strong>${f.name}</strong><small>${f.layout.toUpperCase()} • ${f.footer}</small></div>
        </div>
        ${!f.builtin ? `<button class="btn btn-sm btn-danger" data-delframe="${f.id}">Hapus</button>` : '<small class="muted">Bawaan</small>'}
      `;
      list.appendChild(row);
    });
    list.querySelectorAll('[data-delframe]').forEach((b) => (b.onclick = () => {
      store.frames = store.frames.filter((f) => f.id !== b.dataset.delframe);
      saveStore(); renderFramesAdmin(); pushFullConfig();
    }));
  }

  function renderVouchers() {
    const list = $('voucherList');
    list.innerHTML = '';
    store.vouchers.forEach((v) => {
      const row = document.createElement('div');
      row.className = 'list-row-item';
      row.innerHTML = `
        <div><strong>${v.code}</strong><small>Diskon ${v.type === 'percent' ? v.value + '%' : rp(v.value)} • ${v.active ? 'Aktif' : 'Nonaktif'}</small></div>
        <div class="row-gap">
          <button class="btn btn-sm btn-outline" data-togglev="${v.code}">${v.active ? 'Matikan' : 'Aktifkan'}</button>
          <button class="btn btn-sm btn-danger" data-delv="${v.code}">&times;</button>
        </div>
      `;
      list.appendChild(row);
    });
    list.querySelectorAll('[data-togglev]').forEach((b) => (b.onclick = () => {
      const v = store.vouchers.find((x) => x.code === b.dataset.togglev);
      if (v) v.active = !v.active;
      saveStore(); renderVouchers(); pushFullConfig();
    }));
    list.querySelectorAll('[data-delv]').forEach((b) => (b.onclick = () => {
      store.vouchers = store.vouchers.filter((x) => x.code !== b.dataset.delv);
      saveStore(); renderVouchers(); pushFullConfig();
    }));
  }

  /* ---------- Package Settings ---------- */
  function renderPackageEditor() {
    const list = $('packageEditorList');
    list.innerHTML = '';
    const wiSel = $('wiPkgSelect');
    wiSel.innerHTML = '';
    store.packages.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'list-row-item pkg-edit-row';
      row.innerHTML = `
        <div><strong>${p.name}</strong><small>${p.shots} pose • ${p.layout}</small></div>
        <input type="number" min="0" step="1000" value="${p.price}" data-pprice="${idx}" aria-label="Harga ${p.name}" />
        <input type="number" min="0" value="${p.stock}" data-pstock="${idx}" aria-label="Stok ${p.name}" />
      `;
      list.appendChild(row);
      const opt = document.createElement('option');
      opt.value = p.id; opt.textContent = `${p.name} (${rp(p.price)})`;
      wiSel.appendChild(opt);
    });
  }

  /* ---------- Wire UI Events ---------- */
  function bindEvents() {
    // Nav tabs
    const titles = {
      monitor: 'Live Monitor', pos: 'Kasir & POS', print: 'Antrean Cetak',
      gallery: 'Galeri Sesi', frames: 'Frame & Promo', settings: 'Pengaturan Studio'
    };
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.onclick = () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
        $('pageTitle').textContent = titles[tab] || 'Dashboard';
        if (tab === 'monitor') drawRevenueChart();
      };
    });

    // Booth ID change
    $('applyBoothIdBtn').onclick = () => {
      store.boothId = cleanRoom($('adminBoothIdInput').value);
      saveStore();
      initSync();
      toast(`Menunggu Client di Booth ID: ${store.boothId}`, 'ok');
    };

    // Modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.onclick = () => $(btn.dataset.close).classList.add('hidden');
    });
    $('openPairModalBtn').onclick = () => {
      $('pairBoothIdDisplay').value = store.boothId;
      $('pairModal').classList.remove('hidden');
    };
    $('copyClientLinkBtn').onclick = () => {
      const base = $('clientUrlInput').value.trim() || window.location.href.replace(/admin-dashboard.*$/, 'client-booth/');
      const url = `${base}${base.includes('?') ? '&' : '?'}booth=${store.boothId}`;
      navigator.clipboard?.writeText(url).then(() => toast('Link Client disalin!', 'ok')).catch(() => toast(url, 'info'));
    };

    // Incoming order quick approve/reject
    $('quickApproveOrderBtn').onclick = () => runtime.pendingOrderId && decideOrder(runtime.pendingOrderId, 'APPROVED');
    $('quickRejectOrderBtn').onclick = () => runtime.pendingOrderId && decideOrder(runtime.pendingOrderId, 'REJECTED');

    // Video toolbar
    $('requestStreamBtn').onclick = () => {
      broadcastToClients({ type: 'REQUEST_STREAM' });
      toast('Meminta sinyal kamera dari Client...', 'info');
    };
    $('toggleAdminMirrorBtn').onclick = () => {
      runtime.adminMirror = !runtime.adminMirror;
      $('adminLiveVideo').classList.toggle('mirrored', runtime.adminMirror);
      $('bcLiveImg').classList.toggle('mirrored', runtime.adminMirror);
      $('toggleAdminMirrorBtn').classList.toggle('active', runtime.adminMirror);
    };
    $('toggleAdminGridBtn').onclick = () => {
      $('adminGridOverlay').classList.toggle('hidden');
      $('toggleAdminGridBtn').classList.toggle('active');
    };
    $('snapshotBtn').onclick = () => {
      const v = $('adminLiveVideo');
      const img = $('bcLiveImg');
      if (!runtime.webrtcStreamActive && !runtime.bcFrameActive) return toast('Belum ada feed kamera aktif.', 'warn');
      const c = document.createElement('canvas');
      c.width = 640; c.height = 480;
      const ctx = c.getContext('2d');
      ctx.drawImage(runtime.webrtcStreamActive ? v : img, 0, 0, 640, 480);
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `admin-snapshot-${Date.now()}.png`;
      a.click();
      toast('Snapshot live cam diunduh!', 'ok');
    };
    $('fullscreenCamBtn').onclick = () => {
      const el = $('videoStage');
      if (document.fullscreenElement) document.exitFullscreen();
      else el.requestFullscreen?.();
    };

    // Remote HUD controls
    $('remoteShutterBtn').onclick = () => {
      broadcastToClients({ type: 'REMOTE_SHUTTER' });
      toast('Perintah jepret dikirim ke Client!', 'ok');
    };
    $('remotePauseBtn').onclick = () => {
      runtime.paused = !runtime.paused;
      $('remotePauseBtn').textContent = runtime.paused ? 'Resume Booth' : 'Pause / Lock';
      broadcastToClients({
        type: 'SET_PAUSE',
        paused: runtime.paused,
        reason: 'Operator sedang melakukan pengecekan singkat. Mohon tunggu sebentar.'
      });
      toast(runtime.paused ? 'Client Booth dikunci!' : 'Client Booth dibuka kembali!', 'info');
    };
    $('remoteResetBtn').onclick = () => {
      broadcastToClients({ type: 'RESET_SESSION' });
      runtime.liveShots = [];
      renderLiveShots(4);
      toast('Perintah reset sesi dikirim.', 'info');
    };
    $('sendRemoteMsgBtn').onclick = () => {
      const text = $('remoteMsgInput').value.trim();
      if (!text) return;
      broadcastToClients({ type: 'ADMIN_MESSAGE', text });
      $('remoteMsgInput').value = '';
      toast('Pesan tampil di layar Client!', 'ok');
    };
    document.querySelectorAll('.qchip').forEach((q) => {
      q.onclick = () => {
        broadcastToClients({ type: 'ADMIN_MESSAGE', text: q.dataset.msg });
        toast('Pesan cepat terkirim!', 'ok');
      };
    });

    // Ring light
    $('ringBrightnessSlider').oninput = (e) => {
      const val = Number(e.target.value);
      $('ringBrightnessVal').textContent = `${val}%`;
      broadcastToClients({ type: 'SET_RINGLIGHT', brightness: val, color: runtime.ringColor });
    };
    document.querySelectorAll('.cdot').forEach((d) => {
      d.onclick = () => {
        document.querySelectorAll('.cdot').forEach((x) => x.classList.remove('active'));
        d.classList.add('active');
        runtime.ringColor = d.dataset.col;
        broadcastToClients({ type: 'SET_RINGLIGHT', brightness: Number($('ringBrightnessSlider').value), color: runtime.ringColor });
      };
    });

    // Theme push
    document.querySelectorAll('.theme-btn').forEach((tb) => {
      tb.onclick = () => {
        broadcastToClients({ type: 'PUSH_THEME', theme: tb.dataset.theme });
        toast(`Tema "${tb.dataset.theme}" dikirim ke Client!`, 'ok');
      };
    });

    // POS filters & walk-in
    $('orderSearchInput').oninput = renderOrders;
    $('orderFilterSelect').onchange = renderOrders;
    $('openWalkinModalBtn').onclick = () => $('walkinModal').classList.remove('hidden');
    $('walkinForm').onsubmit = (e) => {
      e.preventDefault();
      const pkg = store.packages.find((p) => p.id === $('wiPkgSelect').value) || store.packages[0];
      const order = {
        id: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
        pkgName: pkg.name, frameName: 'Walk-in Kasir',
        method: $('wiMethodSelect').value, amount: pkg.price, status: 'APPROVED',
        createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      };
      store.orders.unshift(order);
      addRevenueSample(order.amount);
      saveStore(); renderOrders(); updateKPIs();
      $('walkinModal').classList.add('hidden');
      toast(`Order walk-in ${order.id} tersimpan!`, 'ok');
    };
    $('exportCsvBtn').onclick = () => {
      const header = 'Order ID,Waktu,Paket,Metode,Nominal,Status\n';
      const body = store.orders.map((o) => `${o.id},${o.createdAt},"${o.pkgName}",${o.method},${o.amount},${o.status}`).join('\n');
      const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'snapora-orders.csv'; a.click();
    };

    // Print & Hardware
    $('reloadPaperBtn').onclick = () => { store.paperRemaining = 100; store.inkPercent = 100; saveStore(); updateKPIs(); toast('Kertas & ribbon di-reload!', 'ok'); };
    $('clearDonePrintsBtn').onclick = () => { store.printQueue = store.printQueue.filter((j) => j.status !== 'DONE'); renderPrintQueue(); updateKPIs(); };
    $('clearGalleryBtn').onclick = () => { store.gallery = []; renderGallery(); updateKPIs(); };

    // Lightbox actions
    $('lightboxDownloadBtn').onclick = () => {
      if (!runtime.lightboxItem) return;
      const a = document.createElement('a'); a.href = runtime.lightboxItem.thumb; a.download = `${runtime.lightboxItem.id}.jpg`; a.click();
    };
    $('lightboxReprintBtn').onclick = () => {
      if (!runtime.lightboxItem) return;
      store.printQueue.unshift({ ...runtime.lightboxItem, pkgName: 'Reprint Galeri', frameName: '-', status: 'QUEUED' });
      renderPrintQueue(); updateKPIs();
      $('lightboxModal').classList.add('hidden');
      toast('Dimasukkan ulang ke antrean cetak!', 'ok');
    };

    // Frame builder
    ['fbLayout', 'fbBg1', 'fbBg2', 'fbText', 'fbFooter'].forEach((id) => {
      $(id).addEventListener('input', updateFramePreview);
    });
    $('frameBuilderForm').onsubmit = (e) => {
      e.preventDefault();
      const frame = {
        id: `fr_custom_${Date.now()}`,
        name: $('fbName').value.trim() || 'Custom Frame',
        layout: $('fbLayout').value,
        bg: $('fbBg1').value,
        bg2: $('fbBg2').value,
        text: $('fbText').value,
        footer: ($('fbFooter').value || store.studioName).toUpperCase(),
        builtin: false
      };
      store.frames.unshift(frame);
      saveStore(); renderFramesAdmin(); pushFullConfig();
      $('fbName').value = '';
      toast(`Frame "${frame.name}" dikirim ke Client!`, 'ok');
    };

    // Voucher
    $('voucherForm').onsubmit = (e) => {
      e.preventDefault();
      const code = $('vcCode').value.trim().toUpperCase();
      if (!code) return;
      store.vouchers = store.vouchers.filter((v) => v.code !== code);
      store.vouchers.unshift({ code, type: $('vcType').value, value: Number($('vcValue').value), active: true, used: 0 });
      saveStore(); renderVouchers(); pushFullConfig();
      $('vcCode').value = '';
      toast(`Voucher ${code} disinkronkan ke Client!`, 'ok');
    };

    // Settings
    $('setStudioName').value = store.studioName;
    $('setStudioSub').value = store.studioSubtitle;
    $('setMarquee').value = store.marquee;
    $('setCountdown').value = String(store.defaultCountdown);
    $('studioSettingsForm').onsubmit = (e) => {
      e.preventDefault();
      store.studioName = $('setStudioName').value.trim() || 'SNAPORA';
      store.studioSubtitle = $('setStudioSub').value.trim() || 'Self-Photo Studio';
      store.marquee = $('setMarquee').value.trim();
      store.defaultCountdown = Number($('setCountdown').value) || 3;
      $('adminBrandName').textContent = store.studioName;
      saveStore(); pushFullConfig();
      toast('Pengaturan studio dikirim ke Client!', 'ok');
    };

    $('pushPackagesBtn').onclick = () => {
      document.querySelectorAll('[data-pprice]').forEach((inp) => {
        store.packages[Number(inp.dataset.pprice)].price = Number(inp.value) || 0;
      });
      document.querySelectorAll('[data-pstock]').forEach((inp) => {
        store.packages[Number(inp.dataset.pstock)].stock = Number(inp.value) || 0;
      });
      saveStore(); renderPackageEditor(); pushFullConfig();
      toast('Harga & kuota paket disinkronkan ke Client!', 'ok');
    };

    $('exportBackupBtn').onclick = () => {
      const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'snapora-backup.json'; a.click();
    };
    $('resetDemoBtn').onclick = () => {
      localStorage.removeItem(STORAGE_KEY);
      store = structuredClone(DEFAULT_DATA);
      saveStore(); renderAll(); pushFullConfig();
      toast('Data demo dikembalikan ke awal.', 'info');
    };
  }

  function renderAll() {
    $('adminBrandName').textContent = store.studioName;
    renderOrders();
    renderPrintQueue();
    renderGallery();
    renderFramesAdmin();
    renderVouchers();
    renderPackageEditor();
    updateFramePreview();
    updateKPIs();
  }

  function init() {
    bindEvents();
    renderAll();
    initSync();
  }

  window.addEventListener('beforeunload', cleanupSync);
  init();
})();
