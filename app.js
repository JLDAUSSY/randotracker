/**
 * RandoTracker v20 - Application Mobile PWA de Randonnée & Suivi Multi-Marcheurs
 * Cartes Officielles IGN Géoplateforme (France) & IGN España (MTN Topo 1:25k),
 * Version Organisateur (Privilèges GPX, Invitations, Purge) & Mode Invité Simplifié,
 * Auto-Commutation Intelligente selon la Géolocalisation & Coordonnées GPX,
 * Multi-Traces GPX (jusqu'à 5), Calcul Automatique de Progression & ETA.
 */

// ============================================================================
// SYSTÈME DE LOGGING UNIFIÉ & PERSISTANT (RING BUFFER + LOCALSTORAGE + EXPORT)
// ============================================================================
const RandoLogger = (function() {
  const MAX_MEMORY_LOGS = 400;
  const MAX_STORAGE_LOGS = 120;
  const STORAGE_KEY = 'rando_system_logs_v1';
  let activeFilter = 'ALL';
  let persistTimeout = null;
  let isLogsModalOpen = false;

  let logs = [];
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      logs = JSON.parse(saved);
      if (!Array.isArray(logs)) logs = [];
    }
  } catch (e) {
    logs = [];
  }

  function formatTime(d) {
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  }

  function persistLogs() {
    try {
      const subset = logs.slice(-MAX_STORAGE_LOGS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(subset));
    } catch (e) {}
  }

  function addLog(level, tag, message, data = null) {
    const now = new Date();
    let dataStr = '';
    if (data !== null && data !== undefined) {
      try {
        dataStr = typeof data === 'object' ? JSON.stringify(data) : String(data);
      } catch (e) {
        dataStr = '[Object non sérialisable]';
      }
    }

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      time: formatTime(now),
      timestamp: now.getTime(),
      level: level.toUpperCase(), // INFO, WARN, ERROR, DEBUG, GPS, MQTT
      tag: tag ? tag.replace(/[\[\]]/g, '').trim().toUpperCase() : 'APP',
      message: String(message || ''),
      data: dataStr
    };

    logs.push(entry);
    if (logs.length > MAX_MEMORY_LOGS) {
      logs.shift();
    }

    if (!persistTimeout) {
      persistTimeout = setTimeout(() => {
        persistTimeout = null;
        persistLogs();
      }, 2000);
    }

    if (isLogsModalOpen && typeof renderLogsList === 'function') {
      try { renderLogsList(); } catch (e) {}
    }

    return entry;
  }

  // Interception sécurisée de la console
  const origLog = console.log ? console.log.bind(console) : () => {};
  const origWarn = console.warn ? console.warn.bind(console) : () => {};
  const origError = console.error ? console.error.bind(console) : () => {};
  const origInfo = console.info ? console.info.bind(console) : origLog;

  function parseAndLog(defaultLevel, args) {
    if (!args || args.length === 0) return;
    const first = String(args[0] || '');
    let tag = 'APP';
    let msg = first;
    let level = defaultLevel;

    const tagMatch = first.match(/^\[([A-Za-z0-9_-]+)\]/);
    if (tagMatch) {
      tag = tagMatch[1];
      msg = first.substring(tagMatch[0].length).trim();
      const upperTag = tag.toUpperCase();
      if (upperTag.includes('GPS') || upperTag.includes('POS')) level = 'GPS';
      else if (upperTag.includes('MQTT') || upperTag.includes('ROOM') || upperTag.includes('BROADCAST')) level = 'MQTT';
    }

    let extra = null;
    if (args.length > 1) {
      extra = args.length === 2 ? args[1] : args.slice(1);
    }

    addLog(level, tag, msg, extra);
  }

  console.log = function(...args) {
    origLog(...args);
    parseAndLog('INFO', args);
  };
  console.info = function(...args) {
    origInfo(...args);
    parseAndLog('INFO', args);
  };
  console.warn = function(...args) {
    origWarn(...args);
    parseAndLog('WARN', args);
  };
  console.error = function(...args) {
    origError(...args);
    parseAndLog('ERROR', args);
  };

  return {
    info: (tag, msg, data) => addLog('INFO', tag, msg, data),
    warn: (tag, msg, data) => addLog('WARN', tag, msg, data),
    error: (tag, msg, data) => addLog('ERROR', tag, msg, data),
    debug: (tag, msg, data) => addLog('DEBUG', tag, msg, data),
    gps: (msg, data) => addLog('GPS', 'GPS', msg, data),
    mqtt: (msg, data) => addLog('MQTT', 'MQTT', msg, data),
    getLogs: () => [...logs],
    clear: () => {
      logs = [];
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
      if (typeof renderLogsList === 'function') renderLogsList();
    },
    exportAsText: () => {
      const lines = [
        `=== RANDOTRACKER RAPPORT DE DIAGNOSTIC & LOGS ===`,
        `Généré le : ${new Date().toLocaleString('fr-FR')}`,
        `Version : v1.4.28 (67) • Cache v152`,
        `User Agent : ${navigator.userAgent}`,
        `Salon : ${typeof state !== 'undefined' ? state.roomCode : 'N/A'}`,
        `Moi : ${typeof state !== 'undefined' && state.myUser ? state.myUser.name : 'N/A'} (ID: ${typeof state !== 'undefined' && state.myUser ? state.myUser.id : 'N/A'})`,
        `Position : ${typeof state !== 'undefined' && state.myUser && typeof state.myUser.lat === 'number' ? `${state.myUser.lat.toFixed(6)}, ${state.myUser.lon.toFixed(6)} (Alt: ${Math.round(state.myUser.ele || 0)}m)` : 'Non fixée'}`,
        `Mode Natif Android : ${window.IS_NATIVE_ANDROID_APP ? 'OUI' : 'NON'}`,
        `Service Worker : ${'serviceWorker' in navigator ? 'Disponible' : 'Non'}`,
        `====================================================\n`
      ];

      logs.forEach(l => {
        lines.push(`[${l.time}] [${l.level}] [${l.tag}] ${l.message} ${l.data ? `| ${l.data}` : ''}`);
      });
      return lines.join('\n');
    },
    setModalOpen: (isOpen) => { isLogsModalOpen = isOpen; },
    getFilter: () => activeFilter,
    setFilter: (f) => { activeFilter = f; }
  };
})();

// ============================================================================
// GARDIEN GLOBAL ANTI-CRASH & CAPTURE D'ERREURS DANS LES LOGS
// ============================================================================
window.addEventListener('error', function(e) {
  RandoLogger.error('RUNTIME', e.message, { filename: e.filename, lineno: e.lineno, colno: e.colno });
  try {
    if (typeof ensureBarsVisible === 'function') ensureBarsVisible();
  } catch (err) {}
});

window.addEventListener('unhandledrejection', function(e) {
  const reason = e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled rejection';
  RandoLogger.error('PROMISE', reason);
});

// ============================================================================
// ASSAINISSEMENT IMMÉDIAT DU STOCKAGE LOCAL (ÉRADICATION GHOSTS GUIDE & ANIMATEUR)
// ============================================================================
(function sanitizeLegacyStorage() {
  try {
    const savedName = (localStorage.getItem('rando_user_name') || '').trim().toLowerCase();
    if (savedName === 'guide' || savedName === 'animateur' || savedName === 'guide de tête' || savedName === 'guide de tete') {
      localStorage.removeItem('rando_user_name');
    }
    const savedRole = (localStorage.getItem('rando_user_role') || '').trim().toLowerCase();
    if (savedRole === 'guide' || savedRole === 'animateur' || savedRole === 'guide de tête' || savedRole === 'guide de tete') {
      localStorage.setItem('rando_user_role', 'Randonneur');
    }
    const otherUsersStr = localStorage.getItem('rando_saved_other_users');
    if (otherUsersStr) {
      const parsed = JSON.parse(otherUsersStr);
      if (parsed && Array.isArray(parsed.users)) {
        parsed.users = parsed.users.filter(u => {
          const n = (u && u.name ? u.name.trim().toLowerCase() : '');
          return n !== 'guide' && n !== 'animateur' && n !== 'guide de tête' && n !== 'guide de tete';
        });
        localStorage.setItem('rando_saved_other_users', JSON.stringify(parsed));
      }
    }
    // Nettoyage des coordonnées résiduelles Annecy des anciennes versions
    const savedLat = parseFloat(localStorage.getItem('rando_last_lat'));
    const savedLon = parseFloat(localStorage.getItem('rando_last_lon'));
    if (!isNaN(savedLat) && !isNaN(savedLon)) {
      if (Math.abs(savedLat - 45.8960) < 0.02 && Math.abs(savedLon - 6.1680) < 0.02) {
        localStorage.removeItem('rando_last_lat');
        localStorage.removeItem('rando_last_lon');
      }
    }
  } catch (e) {}
})();

// ============================================================================
// CONFIGURATION & CONSTANTES
// ============================================================================
const MAX_TRACKS = 5;
const MAX_USERS = 10;
const ABSOLUTE_MAX_HOURS = 24; // Limite stricte maximale de 24 heures
const MAX_POINTS_PER_TRACK = 2500; // Optimisation pour fluidité 60fps sur mobile

const TRACK_COLORS = [
  { name: 'Vert Émeraude', hex: '#10b981', border: '#059669', bgClass: 'bg-emerald-500' },
  { name: 'Bleu Azur', hex: '#3b82f6', border: '#2563eb', bgClass: 'bg-blue-500' },
  { name: 'Rouge Corail', hex: '#ef4444', border: '#dc2626', bgClass: 'bg-red-500' },
  { name: 'Orange Fluo', hex: '#f97316', border: '#ea580c', bgClass: 'bg-orange-500' },
  { name: 'Violet Améthyste', hex: '#8b5cf6', border: '#7c3aed', bgClass: 'bg-purple-500' },
  { name: 'Jaune Soleil', hex: '#eab308', border: '#ca8a04', bgClass: 'bg-yellow-500' },
  { name: 'Cyan Lagon', hex: '#06b6d4', border: '#0891b2', bgClass: 'bg-cyan-500' },
  { name: 'Rose Magenta', hex: '#ec4899', border: '#db2777', bgClass: 'bg-pink-500' },
  { name: 'Blanc Alpin', hex: '#f8fafc', border: '#cbd5e1', bgClass: 'bg-slate-100' },
  { name: 'Marron Fauve', hex: '#b45309', border: '#92400e', bgClass: 'bg-amber-700' }
];

// ============================================================================
// CONFIGURATION MONÉTISATION : GOOGLE ADMOB & AMAZON PARTENAIRES
// ============================================================================
const MONETIZATION_CONFIG = {
  // Google AdMob & AdSense (Éditeur officiel)
  admob: {
    publisherId: 'ca-pub-1457919469523324',
    appId: 'ca-app-pub-1457919469523324~7359434004',
    appOpenAdUnitId: 'ca-app-pub-1457919469523324/7772255130',
    slotId: '7772255130',
    enabled: true
  },
  // Amazon Partenaires (Tag certifié multi-produits)
  amazon: {
    tag: 'watermetrics-21',
    // Suggestions d'équipements pour la modale Traces GPX
    trackSuggestions: [
      {
        icon: '🥾',
        badge: 'Équipement Recommandé',
        title: 'Bâtons de Randonnée Anti-Chocs',
        desc: 'Soulagez vos genoux et gagnez en stabilité en montée comme en descente.',
        btnText: 'Voir les bâtons',
        searchQuery: 'batons randonnee telescopiques anti chocs legers'
      },
      {
        icon: '👟',
        badge: 'Confort & Protection',
        title: 'Chaussures & Chaussettes Anti-Ampoules',
        desc: 'Adhérence tout-terrain Vibram et imperméabilité Gore-Tex pour vos parcours.',
        btnText: 'Voir les chaussures',
        searchQuery: 'chaussures randonnee homme femme gore tex vibram'
      },
      {
        icon: '🎒',
        badge: 'Portage & Hydratation',
        title: 'Sacs à Dos Légers & Gourdes Filtrantes',
        desc: 'Portage ergonomique ventilé et eau potable garantie partout en montagne.',
        btnText: 'Voir les sacs & gourdes',
        searchQuery: 'sac a dos randonnee legere gourde filtrante poche a eau'
      }
    ],
    // Suggestions d'équipements pour la modale Mon Profil
    profileSuggestions: [
      {
        icon: '🔋',
        badge: 'Autonomie GPS Recommandée',
        title: 'Batterie Externe Étanche 20 000 mAh',
        desc: 'Gardez votre smartphone et le suivi GPS allumés toute la journée sans coupure.',
        btnText: 'Voir les batteries GPS',
        searchQuery: 'batterie externe powerbank 20000mah etanche antichoc randonnee'
      },
      {
        icon: '🔦',
        badge: 'Sécurité & Visibilité',
        title: 'Lampes Frontales Puissantes & Rechargeables',
        desc: 'Éclairage haute puissance et autonomie en cas de fin de randonnée tardive.',
        btnText: 'Voir les lampes frontales',
        searchQuery: 'lampe frontale puissante rechargeable usb rando trail'
      },
      {
        icon: '🩹',
        badge: 'Sécurité du Groupe',
        title: 'Trousses de Secours Compactes & Couvertures',
        desc: 'Matériel de premiers soins indispensable pour parer aux petits imprévus.',
        btnText: 'Voir les trousses de secours',
        searchQuery: 'trousse de secours compacte randonnee montagne premier secours'
      }
    ]
  }
};

let currentTrackAdIndex = 0;
let currentProfileAdIndex = 0;

// ============================================================================
// IDENTIFIANT UNIQUE PERSISTANT DE L'UTILISATEUR
// ============================================================================
function getOrCreateUserId() {
  try {
    let uid = localStorage.getItem('rando_user_id');
    if (!uid) {
      uid = 'u_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now().toString(36);
      localStorage.setItem('rando_user_id', uid);
    }
    return uid;
  } catch (e) {
    return 'u_' + Math.random().toString(36).substr(2, 9);
  }
}

// ============================================================================
// ÉTAT GLOBAL DE L'APPLICATION
// ============================================================================
const state = {
  map: null,
  activeLayerName: 'ign',
  layers: {},
  tracks: [],
  roomCode: 'RANDO-2026',
  isOrganizer: true, // true pour l'Organisateur, false pour les Invités QR code (lecture seule traces)
  isQrGuest: false,
  myUser: {
    id: getOrCreateUserId(),
    name: 'Randonneur',
    role: 'Randonneur',
    icon: '🥾',
    color: '#10b981',
    assignedTrackId: 'auto', // 'auto' ou l'ID d'une trace GPX
    lat: null,
    lon: null,
    ele: null,
    speed: 0.0,
    movingAvgSpeed: 0.0,
    movingDistance: 0.0,
    movingTimeMs: 0,
    pausedTimeMs: 0,
    isAutoPaused: false,
    battery: 95,
    isSos: false,
    lastSeen: Date.now()
  },
  batteryTracking: {
    startLevel: null,
    startTime: null,
    lastLevel: null,
    lastTime: null,
    ratePerHour: null,
    estHoursLeft: null
  },
  recording: {
    isActive: false,
    isPaused: false,
    startTime: null,
    pauseTime: null,
    accumulatedPausedMs: 0,
    points: [],
    totalDistance: 0.0,
    eleGain: 0,
    eleLoss: 0,
    lastPoint: null,
    lastNativePointAt: null,
    pendingSegmentBreak: false,
    mode: 'self',
    groupTracks: {},
    layer: null,
    startMarker: null
  },
  batteryHistory: [],
  batteryChartInstance: null,
  isInPocketMode: false,
  shareDurationHours: 8, // Par défaut 8h, max 24h
  gpsStartTime: null,
  expiryCheckInterval: null,
  otherUsers: new Map(),
  userMarkers: new Map(),
  trackLayers: new Map(),
  chartInstance: null,
  isTrackingGps: false,
  gpsWatchId: null,
  accuracyCircle: null,
  lastGpsPos: null,
  lastGpsTimestamp: null,
  offTrackCounter: 0,
  lastOffTrackAlertTime: 0,
  wasOffTrackAlerted: false,
  ws: null,
  broadcastChannel: null,
  peer: null,
  peerConnections: new Map(),
  hoverMarker: null,
  activeDrawer: null,
  hasAutoCenteredGps: false,
  isMapFollowingUser: true,
  hasAutoDetectedGpsCountry: false,
  waypoints: [],
  waypointLayers: new Map(),
  waypointsVisible: true,
  compassHeading: null,
  compassSource: null,
  compassActive: false,
  mapBearing: 0,
  hasSentArrivalAnnouncement: false,
  nearbyPoi: {
    waterActive: false,
    toiletsActive: false,
    daeActive: false,
    waterLayer: null,
    toiletsLayer: null,
    daeLayer: null,
    waterData: [],
    toiletsData: [],
    daeData: []
  }
};

// ============================================================================
// PONT NATIF ANDROID : SYNCHRONISATION ARRIÈRE-PLAN ÉCRAN ÉTEINT
// ============================================================================
function syncNativeAndroidSession() {
  if (window.AndroidBridge) {
    try {
      const room = state.roomCode || 'RANDO-2026';
      const uid = (state.myUser && state.myUser.id) ? state.myUser.id : 'anonymous';
      const name = (state.myUser && state.myUser.name) ? state.myUser.name : 'Randonneur';
      const role = (state.myUser && state.myUser.role) ? state.myUser.role : 'Randonneur';
      const color = (state.myUser && state.myUser.color) ? state.myUser.color : '#059669';
      const icon = (state.myUser && state.myUser.icon) ? state.myUser.icon : '🥾';
      const isSos = !!(state.myUser && state.myUser.isSos);

      if (typeof window.AndroidBridge.syncTrackingSession === 'function') {
        window.AndroidBridge.syncTrackingSession(room, uid, name, role, color, icon, isSos);
        console.log('[NativeBridge] Session synchronisée avec Android Service (syncTrackingSession):', room, name);
      } else if (typeof window.AndroidBridge.updateSession === 'function') {
        window.AndroidBridge.updateSession(
          room,
          uid,
          name,
          icon,
          color,
          state.myUser?.assignedTrackId || 'auto',
          state.isTrackingGps !== false
        );
        console.log('[NativeBridge] Session synchronisée avec Android Service (updateSession):', room, name);
      }
      updatePocketModeButtonVisibility();
    } catch (e) {
      console.warn('[NativeBridge] Erreur sync session:', e);
    }
  }
}

window.onNativeAndroidReady = function() {
  syncNativeAndroidSession();
  updatePocketModeButtonVisibility();
};

window.onNativePermissionsGranted = function() {
  console.log('[NativeBridge] Permissions Android accordées : démarrage service natif & GPS...');
  syncNativeAndroidSession();
  updatePocketModeButtonVisibility();
  if (!gpsUserStoppedManually && typeof navigator !== 'undefined' && navigator.geolocation) {
    startGpsWatch(true);
  }
};

// ============================================================================
// NOTIFICATIONS TOAST HAUTE VISIBILITÉ
// ============================================================================
function showToast(msg, type = 'info') {
  const existing = document.getElementById('app-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'app-toast';
  const bgColor = type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-red-600' : 'bg-slate-800';
  toast.className = `fixed top-24 left-1/2 -translate-x-1/2 z-50 ${bgColor} text-white text-sm sm:text-base font-black px-5 py-3.5 rounded-2xl shadow-2xl border-2 border-white/20 flex items-center gap-3 transition-all duration-300 transform translate-y-0 max-w-[90vw]`;
  toast.innerHTML = `
    <span class="text-xl">${type === 'success' ? '📍' : type === 'error' ? '⚠️' : 'ℹ️'}</span>
    <span class="truncate">${msg}</span>
  `;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}

// ============================================================================
// MOTEUR DE CALCUL : PROGRESSION SUR LA TRACE GPX & ESTIMATION DE L'ETA
// ============================================================================
function computeTrackProgress(user) {
  if (!state.tracks || state.tracks.length === 0) {
    return null;
  }
  if (!user || user.lat === null || user.lat === undefined || isNaN(user.lat) ||
      user.lon === null || user.lon === undefined || isNaN(user.lon)) {
    return null;
  }

  // 1. Déterminer la trace suivie
  let track = null;
  if (user.assignedTrackId && user.assignedTrackId !== 'auto') {
    track = state.tracks.find(t => t.id === user.assignedTrackId);
  }

  // Si pas de trace définie ou 'auto', trouver la trace géographiquement la plus proche
  if (!track) {
    let minDistanceToAnyTrack = Infinity;
    state.tracks.forEach(t => {
      if (t.visible !== false && t.points && t.points.length > 0) {
        for (let i = 0; i < t.points.length; i++) {
          const pt = t.points[i];
          const dist = calculateDistance(user.lat, user.lon, pt.lat, pt.lon);
          if (dist < minDistanceToAnyTrack) {
            minDistanceToAnyTrack = dist;
            track = t;
          }
        }
      }
    });
  }

  // Fallback si toutes les traces étaient masquées
  if (!track && state.tracks.length > 0) {
    track = state.tracks[0];
  }

  if (!track || !track.points || track.points.length === 0) {
    return null;
  }

  // 2. Trouver le point le plus proche sur la trace sélectionnée
  let closestIndex = 0;
  let minDistance = Infinity;
  for (let i = 0; i < track.points.length; i++) {
    const pt = track.points[i];
    const dist = calculateDistance(user.lat, user.lon, pt.lat, pt.lon);
    if (dist < minDistance) {
      minDistance = dist;
      closestIndex = i;
    }
  }

  const closestPt = track.points[closestIndex];
  const startPt = track.points[0];
  const distToStart = calculateDistance(user.lat, user.lon, startPt.lat, startPt.lon);
  const distFromStart = closestPt.distanceFromStart || 0;
  const totalDist = track.totalDistance || 1;
  const remainingDist = Math.max(0, totalDist - distFromStart);
  const isOffTrack = minDistance > 0.05; // Hors sentier si à plus de 50m
  const progressPct = Math.min(100, Math.max(0, Math.round((distFromStart / totalDist) * 100)));

  // 3. Calcul du dénivelé positif restant (D+ restant)
  let remainingEleGain = 0;
  for (let i = closestIndex; i < track.points.length - 1; i++) {
    const diff = (track.points[i + 1].ele || 0) - (track.points[i].ele || 0);
    if (diff > 0.5) remainingEleGain += diff;
  }
  remainingEleGain = Math.round(remainingEleGain);

  // 4. Calcul de la vitesse de marche et du temps restant (Formule Suisse / FFRando)
  // Basé prioritairement sur la Vitesse Moyenne en Déplacement (Moving Speed)
  let walkingSpeed = 4.0;
  if (user.movingAvgSpeed && user.movingAvgSpeed >= 1.5 && user.movingAvgSpeed <= 12.0) {
    walkingSpeed = user.movingAvgSpeed;
  } else if (user.speed && user.speed >= 1.8 && user.speed <= 12.0) {
    walkingSpeed = (user.speed * 0.7) + (4.0 * 0.3);
  }

  // Temps restant : (Distance à plat / Vitesse de déplacement) + (D+ restant / 350m par heure)
  const timeFlatHours = remainingDist / walkingSpeed;
  const timeClimbHours = remainingEleGain / 350;
  const totalRemainingHours = timeFlatHours + timeClimbHours;
  const totalRemainingMs = totalRemainingHours * 3600 * 1000;

  // Formatage ETA
  const etaDate = new Date(Date.now() + totalRemainingMs);
  const etaHours = etaDate.getHours().toString().padStart(2, '0');
  const etaMins = etaDate.getMinutes().toString().padStart(2, '0');

  const durationMinTotal = Math.round(totalRemainingHours * 60);
  let durationStr = '';
  if (durationMinTotal < 60) {
    durationStr = `~${durationMinTotal} min`;
  } else {
    const h = Math.floor(durationMinTotal / 60);
    const m = durationMinTotal % 60;
    durationStr = `~${h}h${m.toString().padStart(2, '0')}`;
  }

  const etaShort = (progressPct >= 99 || remainingDist < 0.05) ? 'Arrivé' : `${etaHours}:${etaMins}`;
  let etaFormatted = `${etaHours}h${etaMins} (${durationStr})`;
  if (progressPct >= 99 || remainingDist < 0.05) {
    etaFormatted = '🏁 Arrivé';
  } else if (isOffTrack && minDistance > 1.0) {
    etaFormatted = `${etaHours}h${etaMins} (${durationStr} sur circuit)`;
  }

  return {
    trackId: track.id,
    trackName: track.name,
    trackColor: track.color ? track.color.hex : '#10b981',
    progressPct: progressPct,
    distFromStart: distFromStart,
    distToStart: distToStart,
    distanceToTrack: minDistance, // en kilomètres réels
    isOffTrack: isOffTrack,
    remainingDist: remainingDist,
    remainingEleGain: remainingEleGain,
    etaString: etaFormatted,
    etaShort: etaShort,
    walkingSpeed: walkingSpeed
  };
}

// ============================================================================
// NORMALISATION DES MÉTRIQUES DE TRACE (DISTANCE CUMULÉE, D+, MIN/MAX ALTI)
// ============================================================================
function normalizeTrackMetrics(track) {
  if (!track || !Array.isArray(track.points) || track.points.length === 0) return track;

  let totalDist = 0;
  let computedEleGain = 0;
  let minE = Infinity;
  let maxE = -Infinity;
  let hasNonZeroEle = false;
  let prevLat = null;
  let prevLon = null;
  let prevEle = null;

  for (let i = 0; i < track.points.length; i++) {
    const pt = track.points[i];
    if (!pt) continue;

    const lat = Number(pt.lat);
    const lon = Number(pt.lon);
    const eleRaw = Number(pt.ele);
    const ele = isNaN(eleRaw) ? 0 : Math.round(eleRaw);

    if (!isNaN(lat) && !isNaN(lon)) {
      pt.lat = lat;
      pt.lon = lon;
      if (prevLat !== null && prevLon !== null) {
        totalDist += calculateDistance(prevLat, prevLon, lat, lon);
      }
      prevLat = lat;
      prevLon = lon;
    }

    pt.ele = ele;
    if (ele !== 0) hasNonZeroEle = true;
    if (ele < minE) minE = ele;
    if (ele > maxE) maxE = ele;

    if (prevEle !== null) {
      const dEle = ele - prevEle;
      if (dEle > 0.5) computedEleGain += dEle;
    }
    prevEle = ele;

    if (typeof pt.distanceFromStart !== 'number' || isNaN(pt.distanceFromStart)) {
      pt.distanceFromStart = Number(totalDist.toFixed(2));
    }
  }

  if (typeof track.totalDistance !== 'number' || isNaN(track.totalDistance) || (track.totalDistance <= 0 && totalDist > 0)) {
    track.totalDistance = totalDist;
  }
  if (typeof track.eleGain !== 'number' || isNaN(track.eleGain) || (track.eleGain <= 0 && computedEleGain > 0)) {
    track.eleGain = Math.round(computedEleGain);
  }
  if (typeof track.minEle !== 'number' || isNaN(track.minEle) || (track.minEle === 0 && hasNonZeroEle && minE !== Infinity && minE !== 0)) {
    track.minEle = minE === Infinity ? 0 : Math.round(minE);
  }
  if (typeof track.maxEle !== 'number' || isNaN(track.maxEle) || (track.maxEle === 0 && hasNonZeroEle && maxE !== -Infinity && maxE !== 0)) {
    track.maxEle = maxE === -Infinity ? 0 : Math.round(maxE);
  }

  return track;
}
window.normalizeTrackMetrics = normalizeTrackMetrics;

// ============================================================================
// PERSISTANCE DE LA RANDONNÉE (GPX GARDÉS EN MÉMOIRE JUSQU'À 8H / 24H)
// ============================================================================
function saveHikeSessionToStorage() {
  try {
    const sessionData = {
      savedAt: Date.now(),
      durationHours: state.shareDurationHours || 8,
      roomCode: state.roomCode,
      tracks: state.tracks.map(t => ({
        id: t.id,
        name: t.name,
        points: t.points,
        totalDistance: t.totalDistance,
        eleGain: t.eleGain,
        minEle: t.minEle,
        maxEle: t.maxEle,
        visible: t.visible,
        color: t.color,
        waypoints: Array.isArray(t.waypoints) ? t.waypoints : []
      }))
    };
    localStorage.setItem('rando_saved_session', JSON.stringify(sessionData));
  } catch (e) {
    console.warn('[Storage] Erreur sauvegarde session:', e);
  }
}

function loadHikeSessionFromStorage() {
  try {
    const savedStr = localStorage.getItem('rando_saved_session');
    if (!savedStr) return false;

    const sessionData = JSON.parse(savedStr);
    if (!sessionData || !Array.isArray(sessionData.tracks) || sessionData.tracks.length === 0) return false;

    // Ne pas restaurer les traces d'un ancien salon si l'utilisateur ouvre un lien d'invitation (?room=NOUVEAU)
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const hasInviteRoomParam = Boolean(urlParams.get('room') || (window.location.hash && window.location.hash.includes('room=')));
      if (hasInviteRoomParam && sessionData.roomCode && sanitizeRoomCode(sessionData.roomCode) !== sanitizeRoomCode(state.roomCode)) {
        console.log('[Storage] Ancienne session ignorée lors de l\'ouverture sur le salon invité:', sessionData.roomCode, '->', state.roomCode);
        return false;
      }
    } catch (e) {}

    // Filtrer et supprimer toute ancienne trace exemple
    const realTracks = sessionData.tracks.filter(t => t.id && !t.id.startsWith('track_sample_') && !t.name.includes('Exemple') && !t.name.includes('Boucle Découverte'));
    if (realTracks.length === 0) {
      localStorage.removeItem('rando_saved_session');
      return false;
    }

    const now = Date.now();
    const durationHours = sessionData.durationHours || 8;
    const maxAgeMs = durationHours * 3600 * 1000;

    if (now - sessionData.savedAt > maxAgeMs) {
      console.log('[Storage] Session de rando expirée (> ' + durationHours + 'h)');
      localStorage.removeItem('rando_saved_session');
      return false;
    }

    state.tracks = [];
    state.trackLayers.clear();

    realTracks.forEach(track => {
      normalizeTrackMetrics(track);
      state.tracks.push(track);
      renderTrackOnMap(track);
    });

    renderAllWaypoints();
    renderQuickTracksBar();
    fitAllTracks();

    // Auto-détection du pays de la trace restaurée
    if (state.tracks.length > 0 && state.tracks[0].points && state.tracks[0].points.length > 0) {
      const p0 = state.tracks[0].points[0];
      autoSelectMapLayerForCoords(p0.lat, p0.lon, 'gpx');
    }

    const remainingHours = Math.max(1, Math.ceil((sessionData.savedAt + maxAgeMs - now) / 3600000));
    showToast(`Randonnée restaurée : ${state.tracks.length} trace(s) (Valide encore ${remainingHours}h)`, 'success');
    return true;
  } catch (e) {
    console.warn('[Storage] Erreur chargement session:', e);
    return false;
  }
}

function saveOtherUsersToStorage() {
  try {
    const now = Date.now();
    // Conserver les participants de la rando jusqu'à 5 heures (pour traverser les zones blanches)
    const activeUsersArr = Array.from(state.otherUsers.values()).filter(u => (now - (u.lastSeen || 0)) < 5 * 3600 * 1000);
    localStorage.setItem('rando_saved_other_users', JSON.stringify({
      savedAt: now,
      roomCode: state.roomCode,
      users: activeUsersArr
    }));
  } catch (e) {
    console.warn('[Storage] Erreur sauvegarde participants:', e);
  }
}

function loadSavedOtherUsersFromStorage() {
  try {
    const str = localStorage.getItem('rando_saved_other_users');
    if (!str) return false;
    const data = JSON.parse(str);
    if (!data || sanitizeRoomCode(data.roomCode) !== sanitizeRoomCode(state.roomCode) || !Array.isArray(data.users)) return false;

    // Restaurer les participants de la session de moins de 5 heures
    const now = Date.now();
    const maxFreshnessMs = 5 * 3600 * 1000;
    let loadedCount = 0;

    data.users.forEach(u => {
      if (u && u.id && u.id !== state.myUser.id && (now - (u.lastSeen || 0) < maxFreshnessMs)) {
        state.otherUsers.set(u.id, u);
        createOrUpdateUserMarker(u);
        loadedCount++;
      }
    });

    if (loadedCount > 0) {
      renderUsersList();
      return true;
    } else {
      saveOtherUsersToStorage();
    }
  } catch (e) {
    console.warn('[Storage] Erreur chargement participants:', e);
  }
  return false;
}

function clearHikeSession() {
  if (!state.isOrganizer) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    return;
  }
  if (!confirm('Voulez-vous réinitialiser la randonnée ?\nCela effacera toutes les traces GPX et réinitialisera la liste des participants pour démarrer une nouvelle randonnée.')) return;

  // 1. Effacer toutes les traces de la carte et de l'état
  state.tracks.forEach(t => {
    const l = state.trackLayers.get(t.id);
    if (l) state.map.removeLayer(l);
  });
  state.tracks = [];
  state.trackLayers.clear();
  state.myUser.assignedTrackId = 'auto';

  // 2. Effacer tous les autres participants de la carte et de la liste (sauf Moi)
  // Purge radicale : marquer chaque ID comme exclu pour rejeter tout paquet MQTT ultérieur
  state.otherUsers.forEach((u, id) => {
    markUserDismissed(id);
    removeUserMarker(id);
  });
  state.otherUsers.clear();

  // 3. Purger les stockages locaux (traces, anciens participants et repères)
  state.waypointLayers.forEach(l => {
    if (l && state.map) {
      try { state.map.removeLayer(l); } catch (e) {}
    }
  });
  state.waypoints = [];
  state.waypointLayers.clear();
  if (typeof updateWaypointToggleButtonUI === 'function') updateWaypointToggleButtonUI();
  localStorage.removeItem(`rando_waypoints_${state.roomCode}`);
  localStorage.removeItem('rando_saved_session');
  localStorage.removeItem('rando_saved_other_users');

  // 4. Mettre à jour l'interface
  renderQuickTracksBar();
  renderUsersList();
  updateProfileUI();
  showToast('Randonnée et salon purgés radicalement !', 'info');

  // 5. Diffuser le signal de réinitialisation et de purge à tous les participants du salon
  publishMessage({
    type: 'kick_all',
    from: state.myUser.id
  });
  publishMessage({
    type: 'reset_session',
    from: state.myUser.id
  });
  publishMessage({
    type: 'clear_tracks',
    from: state.myUser.id
  });
}

function clearOnlyParticipants() {
  if (state.otherUsers.size === 0) {
    showToast('Aucun autre participant dans le salon.', 'info');
    return;
  }
  const count = state.otherUsers.size;
  if (!confirm(`Voulez-vous purger radicalement les ${count} autre(s) participant(s) de votre carte ?\n(Vos traces GPX seront conservées).`)) return;

  // 1. Effacer tous les autres participants de la carte et de la liste (sauf Moi)
  // Purge radicale : ajout à la liste des exclus persistants (bloque tout paquet MQTT fantôme)
  state.otherUsers.forEach((u, id) => {
    markUserDismissed(id);
    removeUserMarker(id);
  });
  state.otherUsers.clear();

  // 2. Purger le stockage local des participants
  localStorage.removeItem('rando_saved_other_users');

  // 3. Mettre à jour l'affichage
  renderUsersList();
  showToast(`${count} participant(s) purgé(s) définitivement.`, 'info');

  // 4. Diffuser l'ordre de purge aux autres téléphones
  publishMessage({
    type: 'kick_all',
    from: state.myUser.id
  });
}

// ============================================================================
// GESTION DU PREMIER PLAN DES FENÊTRES & MODALES (TOUJOURS AU-DESSUS)
// ============================================================================
let topWindowZIndex = 4000;
function bringWindowToFront(el) {
  if (!el) return;
  topWindowZIndex += 10;
  if (el.style) {
    el.style.setProperty('z-index', String(topWindowZIndex), 'important');
  }
  const inner = el.querySelector ? el.querySelector(':scope > div') : null;
  if (inner && inner.style) {
    inner.style.setProperty('z-index', String(topWindowZIndex + 1), 'important');
  }
}
window.bringWindowToFront = bringWindowToFront;

// ============================================================================
// DIALOGUE DE CONFIRMATION MODALE (SUPPRESSION MARCHEUR, ACTIONS CRITIQUES)
// ============================================================================
let pendingConfirmCallback = null;

function showConfirmDialog(options = {}) {
  const {
    title = 'Confirmation requise',
    message = 'Êtes-vous sûr de vouloir effectuer cette action ?',
    confirmText = 'Oui, supprimer',
    cancelText = 'Non, annuler',
    isDanger = true
  } = options;

  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    if (!modal) {
      resolve(window.confirm(message));
      return;
    }
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const okBtn = document.getElementById('confirm-modal-ok-btn');
    const cancelBtn = document.getElementById('confirm-modal-cancel-btn');

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (okBtn) {
      okBtn.textContent = confirmText;
      if (!isDanger) {
        okBtn.className = 'w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm shadow-xl transition active:scale-95 cursor-pointer';
      } else {
        okBtn.className = 'w-full py-3.5 px-4 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-sm border border-red-500 shadow-xl shadow-red-600/30 transition active:scale-95 cursor-pointer';
      }
    }
    if (cancelBtn) cancelBtn.textContent = cancelText;

    pendingConfirmCallback = resolve;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    bringWindowToFront(modal);
    pushModalState('confirm-modal');
  });
}

function closeConfirmModal(result = false) {
  const modal = document.getElementById('confirm-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  if (typeof pendingConfirmCallback === 'function') {
    const cb = pendingConfirmCallback;
    pendingConfirmCallback = null;
    cb(Boolean(result));
  }
}

// ============================================================================
// GESTION DES PARTICIPANTS EXCLUS / SUPPRIMÉS (ANTI-RÉAPPARITION)
// ============================================================================
let dismissedUserIds = new Set();
try {
  const savedDismissed = JSON.parse(localStorage.getItem('rando_dismissed_users') || '[]');
  if (Array.isArray(savedDismissed)) dismissedUserIds = new Set(savedDismissed);
} catch (e) {}

function markUserDismissed(userId) {
  if (!userId) return;
  dismissedUserIds.add(userId);
  try {
    localStorage.setItem('rando_dismissed_users', JSON.stringify(Array.from(dismissedUserIds).slice(-100)));
  } catch (e) {}
}

function clearDismissedUsers() {
  dismissedUserIds.clear();
  try {
    localStorage.removeItem('rando_dismissed_users');
  } catch (e) {}
}

function deleteParticipant(userId) {
  const user = state.otherUsers.get(userId);
  const userName = user ? user.name : 'ce marcheur';

  showConfirmDialog({
    title: 'Supprimer ce marcheur',
    message: `Êtes-vous sûr de vouloir supprimer ${userName} de la session et de la carte ?`,
    confirmText: 'Oui, supprimer',
    cancelText: 'Non, annuler',
    isDanger: true
  }).then((confirmed) => {
    if (!confirmed) return;

    // 1. Fermer le popup de la carte s'il est ouvert
    if (state.map) {
      state.map.closePopup();
    }

    // 2. Marquer l'ID comme exclu définitivement pour bloquer toute réapparition via MQTT
    markUserDismissed(userId);

    // 3. Supprimer le marqueur de la carte et de la collection
    removeUserMarker(userId);
    state.otherUsers.delete(userId);

    // 4. Mettre à jour le stockage local persistant
    saveOtherUsersToStorage();

    // 5. Mettre à jour l'interface utilisateur
    renderUsersList();
    showToast(`Participant ${userName} supprimé de la session.`, 'info');

    // 6. Diffuser l'exclusion aux autres téléphones du groupe
    publishMessage({
      type: 'kick_user',
      targetUserId: userId,
      from: state.myUser.id
    });
  });
}

// ============================================================================
// GESTION DES RÔLES : ORGANISATEUR VS INVITÉ QR CODE (LECTURE SEULE TRACES)
// ============================================================================
function setUserOrganizerRole(isOrganizer, guestRoom = null) {
  state.isOrganizer = Boolean(isOrganizer);
  state.isQrGuest = !state.isOrganizer;
  try {
    localStorage.setItem('rando_is_organizer', state.isOrganizer ? 'true' : 'false');
    if (state.isQrGuest && guestRoom) {
      localStorage.setItem('rando_guest_room_code', sanitizeRoomCode(guestRoom));
    } else if (state.isOrganizer) {
      localStorage.removeItem('rando_guest_room_code');
    }
  } catch (e) {}
  applyRoleUI();
}
window.setUserOrganizerRole = setUserOrganizerRole;

function initUserRole() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const roomParam = urlParams.get('room') || (window.location.hash && window.location.hash.includes('room=') ? window.location.hash.replace(/^#room=/, '').replace(/^#/, '') : null);
    if (roomParam) {
      const cleanParamRoom = sanitizeRoomCode(decodeURIComponent(roomParam));
      if (cleanParamRoom) {
        setUserOrganizerRole(false, cleanParamRoom);
        return;
      }
    }
    const savedGuestRoom = sanitizeRoomCode(localStorage.getItem('rando_guest_room_code') || '');
    const currentSavedRoom = sanitizeRoomCode(localStorage.getItem('rando_room_code') || state.roomCode || '');
    if (savedGuestRoom && currentSavedRoom && savedGuestRoom === currentSavedRoom && localStorage.getItem('rando_is_organizer') === 'false') {
      setUserOrganizerRole(false, savedGuestRoom);
      return;
    }
  } catch (e) {}
  setUserOrganizerRole(true);
}

function applyRoleUI() {
  const isOrg = Boolean(state.isOrganizer);
  const headerInvite = document.getElementById('header-invite-btn');
  const drawerAdminActions = document.getElementById('drawer-admin-actions');
  const navBtnGpx = document.getElementById('nav-btn-gpx');
  const navBtnEle = document.getElementById('nav-btn-ele');
  const newHikeBtn = document.getElementById('btn-drawer-new-hike');
  const broadcastBtn = document.getElementById('btn-broadcast-tracks');
  const requestBtn = document.getElementById('btn-request-tracks');
  const guestBanner = document.getElementById('tracks-modal-guest-banner');

  if (headerInvite) headerInvite.classList.remove('hidden');
  if (drawerAdminActions) drawerAdminActions.classList.remove('hidden');
  if (navBtnGpx) navBtnGpx.classList.remove('hidden');
  if (navBtnEle) navBtnEle.classList.add('hidden');
  if (newHikeBtn) {
    newHikeBtn.classList.toggle('hidden', !isOrg);
  }
  if (broadcastBtn) {
    broadcastBtn.classList.toggle('hidden', !isOrg);
  }
  if (requestBtn) {
    requestBtn.classList.toggle('col-span-2', !isOrg);
  }
  if (guestBanner) {
    guestBanner.classList.toggle('hidden', isOrg);
  }
  const recorderModeSelector = document.getElementById('recorder-mode-selector');
  if (recorderModeSelector) {
    recorderModeSelector.classList.toggle('hidden', !isOrg);
  }
  if (!isOrg && state.recording && state.recording.mode === 'group') {
    state.recording.mode = 'self';
  }
  const recorderGroupSummary = document.getElementById('recorder-group-summary');
  if (recorderGroupSummary && !isOrg) {
    recorderGroupSummary.classList.add('hidden');
  }
  if (typeof updateRecorderUI === 'function') {
    updateRecorderUI();
  }

  // Mettre à jour les marqueurs sur la carte et la liste
  state.otherUsers.forEach(u => createOrUpdateUserMarker(u));
  renderUsersList();
  renderQuickTracksBar();
  if (typeof updateQrGuestPocketBanner === 'function') {
    updateQrGuestPocketBanner();
  }
}

function openGuestTrackView() {
  if (state.tracks.length > 0) {
    fitAllTracks();
    openElevationDrawer(state.tracks[0].id);
  } else {
    showToast('En attente de la transmission des traces de la rando...', 'info');
  }
}

// ============================================================================
// GESTION DU PROFIL UTILISATEUR & ÉCHELLE DE LISIBILITÉ OUTDOOR
// ============================================================================
function applyUiScale(scale = 'normal') {
  document.documentElement.classList.remove('ui-scale-normal', 'ui-scale-large', 'ui-scale-xlarge');
  if (scale === 'large') {
    document.documentElement.classList.add('ui-scale-large');
  } else if (scale === 'xlarge') {
    document.documentElement.classList.add('ui-scale-xlarge');
  } else {
    document.documentElement.classList.add('ui-scale-normal');
  }

  localStorage.setItem('rando_ui_scale', scale);

  // Mettre à jour l'état visuel des boutons de zoom/lisibilité
  document.querySelectorAll('.ui-scale-btn').forEach(btn => {
    const btnScale = btn.getAttribute('data-scale');
    if (btnScale === scale) {
      btn.className = 'ui-scale-btn py-2.5 px-2 rounded-xl border-2 border-emerald-500 bg-emerald-600/30 text-white font-black text-xs flex flex-col items-center justify-center gap-1 transition active:scale-95 shadow-md';
    } else {
      btn.className = 'ui-scale-btn py-2.5 px-2 rounded-xl border-2 border-slate-700 bg-slate-800 text-slate-300 font-black text-xs flex flex-col items-center justify-center gap-1 transition active:scale-95 hover:border-slate-600';
    }
  });

  // Forcer Leaflet à recalculer sa taille géométrique
  if (state.map) {
    setTimeout(() => {
      state.map.invalidateSize();
    }, 100);
  }
}

function loadSavedUiScale() {
  const savedScale = localStorage.getItem('rando_ui_scale') || 'normal';
  applyUiScale(savedScale);
}

function isOffTrackSoundEnabled() {
  const saved = localStorage.getItem('rando_offtrack_sound_enabled');
  return saved === null ? true : saved === 'true';
}

function setOffTrackSoundEnabled(enabled) {
  localStorage.setItem('rando_offtrack_sound_enabled', enabled ? 'true' : 'false');
}

function loadUserProfile() {
  loadSavedUiScale();

  const urlParams = new URLSearchParams(window.location.search);
  const isGuest = !!urlParams.get('room') || (window.location.hash && window.location.hash.includes('room='));

  let savedName = localStorage.getItem('rando_user_name');
  const savedRole = localStorage.getItem('rando_user_role');
  const savedIcon = localStorage.getItem('rando_user_icon');
  const savedColor = localStorage.getItem('rando_user_color');
  const savedTrack = localStorage.getItem('rando_user_track');
  const savedDuration = localStorage.getItem('rando_share_duration');

  // Purger les anciens libellés par défaut "Animateur", "Guide", "Guide de tête"
  const cleanSavedName = (savedName || '').trim().toLowerCase();
  if (cleanSavedName === 'animateur' || cleanSavedName === 'guide' || cleanSavedName === 'guide de tête' || cleanSavedName === 'guide de tete') {
    savedName = '';
    localStorage.removeItem('rando_user_name');
  }

  if (savedName && savedName.trim() !== '') {
    state.myUser.name = savedName;
  } else {
    state.myUser.name = 'Randonneur';
  }

  const cleanSavedRole = (savedRole || '').trim().toLowerCase();
  if (cleanSavedRole === 'animateur' || cleanSavedRole === 'guide' || cleanSavedRole === 'guide de tête' || cleanSavedRole === 'guide de tete') {
    state.myUser.role = 'Randonneur';
    localStorage.setItem('rando_user_role', 'Randonneur');
  } else if (savedRole && savedRole.trim() !== '') {
    state.myUser.role = savedRole;
  } else {
    state.myUser.role = 'Randonneur';
    localStorage.setItem('rando_user_role', 'Randonneur');
  }

  if (savedIcon) {
    state.myUser.icon = savedIcon;
  } else {
    state.myUser.icon = '🥾';
  }

  if (savedColor) {
    state.myUser.color = savedColor;
  } else {
    state.myUser.color = '#10b981';
  }
  
  if (savedTrack && !savedTrack.startsWith('track_sample_')) {
    state.myUser.assignedTrackId = savedTrack;
  } else {
    state.myUser.assignedTrackId = 'auto';
    localStorage.setItem('rando_user_track', 'auto');
  }

  if (savedDuration) {
    const d = parseFloat(savedDuration);
    state.shareDurationHours = Math.min(ABSOLUTE_MAX_HOURS, Math.max(1, isNaN(d) ? 8 : d));
  }

  updateProfileUI();
}

function formatAvatarHtml(icon, extraClass = '') {
  if (!icon) return '<span>🥾</span>';
  if (icon === '🐱_pink' || icon === 'cat_pink' || icon === 'chat_rose' || (typeof icon === 'string' && icon.includes('cat_pink_icon'))) {
    return `<img src="cat_pink_icon.png?v=69" alt="Chat Rose" class="w-full h-full object-cover rounded-full pointer-events-none select-none ${extraClass}" />`;
  }
  if (icon === '🐱' || icon === 'cat' || icon === 'chat' || (typeof icon === 'string' && icon.includes('cat_icon'))) {
    return `<img src="cat_icon.png?v=69" alt="Chat Jaune" class="w-full h-full object-cover rounded-full pointer-events-none select-none ${extraClass}" />`;
  }
  return `<span>${icon}</span>`;
}

function updateProfileUI() {
  const headerBadge = document.getElementById('header-avatar-badge');
  if (headerBadge) {
    headerBadge.innerHTML = formatAvatarHtml(state.myUser.icon);
    headerBadge.style.backgroundColor = state.myUser.color;
  }

  const myName = document.getElementById('my-name-display');
  const myRole = document.getElementById('my-role-display');
  const myAvatar = document.getElementById('my-avatar-display');

  if (myName) myName.textContent = state.myUser.name;
  if (myRole) myRole.textContent = state.myUser.role;
  if (myAvatar) {
    myAvatar.innerHTML = formatAvatarHtml(state.myUser.icon);
    myAvatar.style.backgroundColor = state.myUser.color;
  }

  const inputName = document.getElementById('input-user-name');
  const inputRole = document.getElementById('input-user-role');
  const inputDuration = document.getElementById('input-share-duration');
  const inputTrack = document.getElementById('input-user-track');
  const soundToggle = document.getElementById('toggle-offtrack-sound');

  if (inputName) {
    const n = (state.myUser.name || '').trim();
    inputName.value = (!['randonneur', 'marcheur', 'participant', 'guide', 'animateur'].includes(n.toLowerCase())) ? n : '';
  }
  if (inputRole) inputRole.value = state.myUser.role;
  if (inputDuration) inputDuration.value = String(state.shareDurationHours);
  if (soundToggle) soundToggle.checked = isOffTrackSoundEnabled();

  // Mettre à jour la liste des traces disponibles dans le sélecteur
  if (inputTrack) {
    let optionsHtml = '<option value="auto">🎯 Automatique (Trace la plus proche)</option>';
    state.tracks.forEach(t => {
      optionsHtml += `<option value="${t.id}">${t.name} (${t.totalDistance.toFixed(1)} km)</option>`;
    });
    inputTrack.innerHTML = optionsHtml;
    inputTrack.value = state.myUser.assignedTrackId || 'auto';
  }

  document.querySelectorAll('.avatar-opt').forEach(btn => {
    const btnIcon = btn.getAttribute('data-icon');
    const isSelected = btnIcon === state.myUser.icon || 
      (btnIcon === '🐱' && (state.myUser.icon === '🐱' || state.myUser.icon === 'cat' || state.myUser.icon === 'chat' || (typeof state.myUser.icon === 'string' && state.myUser.icon.includes('cat_icon.png')))) ||
      (btnIcon === '🐱_pink' && (state.myUser.icon === '🐱_pink' || state.myUser.icon === 'cat_pink' || (typeof state.myUser.icon === 'string' && state.myUser.icon.includes('cat_pink_icon'))));
    if (isSelected) {
      btn.classList.add('border-white', 'scale-110');
      btn.classList.remove('border-transparent');
    } else {
      btn.classList.remove('border-white', 'scale-110');
      btn.classList.add('border-transparent');
    }
  });

  const savedScale = localStorage.getItem('rando_ui_scale') || 'normal';
  document.querySelectorAll('.ui-scale-btn').forEach(btn => {
    const btnScale = btn.getAttribute('data-scale');
    if (btnScale === savedScale) {
      btn.className = 'ui-scale-btn py-2.5 px-2 rounded-xl border-2 border-emerald-500 bg-emerald-600/30 text-white font-black text-xs flex flex-col items-center justify-center gap-1 transition active:scale-95 shadow-md';
    } else {
      btn.className = 'ui-scale-btn py-2.5 px-2 rounded-xl border-2 border-slate-700 bg-slate-800 text-slate-300 font-black text-xs flex flex-col items-center justify-center gap-1 transition active:scale-95 hover:border-slate-600';
    }
  });

  // Gestion de l'affichage contextuel de la carte Application Native Android
  const downloadBtn = document.getElementById('native-app-download-btn');
  const activeBadge = document.getElementById('native-app-active-badge');
  const statusText = document.getElementById('native-app-status-text');
  const subtitleText = document.getElementById('native-app-subtitle');

  if (window.IS_NATIVE_ANDROID_APP || (typeof AndroidBridge !== 'undefined')) {
    if (activeBadge) activeBadge.classList.remove('hidden');
    if (downloadBtn) downloadBtn.style.display = 'none';
    if (subtitleText) subtitleText.textContent = 'Version Play Store / Native Active';
    if (statusText) {
      statusText.innerHTML = '<span class="text-emerald-300 font-bold">✅ Application Native Active :</span> Le suivi GPS en continu, l\'écran éteint dans la poche et les alertes d\'arrière-plan sont pleinement fonctionnels.';
    }
  } else {
    if (activeBadge) activeBadge.classList.add('hidden');
    if (downloadBtn) downloadBtn.style.display = 'flex';
    if (subtitleText) subtitleText.textContent = 'Suivi GPS matériel écran éteint (Bouton Power)';
    if (statusText) {
      statusText.textContent = "Pour éteindre complètement l'écran avec le bouton physique Power sans aucune coupure GPS par Android :";
    }
  }
}

function closeProfileModal() {
  const profileModal = document.getElementById('profile-modal');
  if (profileModal) profileModal.classList.add('hidden');
  closeAllDrawers(); // Ferme également le panneau participants pour revenir directement sur la carte
}

// ============================================================================
// GESTION DES ESPACES PUBLICITAIRES : ADMOB & AMAZON PARTENAIRES
// ============================================================================
function renderTrackAdBanner() {
  const container = document.getElementById('tracks-modal-ad-banner');
  if (!container) return;
  const items = MONETIZATION_CONFIG.amazon.trackSuggestions;
  if (!items || items.length === 0) return;
  const item = items[currentTrackAdIndex % items.length];
  currentTrackAdIndex++;

  const queryUrl = `https://www.amazon.fr/s?k=${encodeURIComponent(item.searchQuery)}&tag=${encodeURIComponent(MONETIZATION_CONFIG.amazon.tag)}`;

  container.innerHTML = `
    <div class="rando-ad-banner-left">
      <span class="rando-ad-icon">${item.icon}</span>
      <div class="rando-ad-text-wrap">
        <span class="rando-ad-tag">✨ Sponsorisé • ${item.badge}</span>
        <h5 class="rando-ad-title">${item.title}</h5>
        <p class="rando-ad-desc">${item.desc}</p>
      </div>
    </div>
    <a href="${queryUrl}" target="_blank" rel="noopener sponsored" class="rando-ad-btn">
      <span>${item.btnText}</span>
      <span>→</span>
    </a>
  `;
}

function renderProfileAdBanner() {
  const container = document.getElementById('profile-modal-ad-banner');
  if (!container) return;
  const items = MONETIZATION_CONFIG.amazon.profileSuggestions;
  if (!items || items.length === 0) return;
  const item = items[currentProfileAdIndex % items.length];
  currentProfileAdIndex++;

  const queryUrl = `https://www.amazon.fr/s?k=${encodeURIComponent(item.searchQuery)}&tag=${encodeURIComponent(MONETIZATION_CONFIG.amazon.tag)}`;

  container.innerHTML = `
    <div class="rando-ad-banner-left">
      <span class="rando-ad-icon">${item.icon}</span>
      <div class="rando-ad-text-wrap">
        <span class="rando-ad-tag">🔋 Sponsorisé • ${item.badge}</span>
        <h5 class="rando-ad-title">${item.title}</h5>
        <p class="rando-ad-desc">${item.desc}</p>
      </div>
    </div>
    <a href="${queryUrl}" target="_blank" rel="noopener sponsored" class="rando-ad-btn">
      <span>${item.btnText}</span>
      <span>→</span>
    </a>
  `;
}

function checkAndDisplayAppOpenAd() {
  // Entièrement désactivé : Ne jamais afficher d'interstitiel bloquant au démarrage
  const modal = document.getElementById('app-open-ad-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

function closeAppOpenAd() {
  const modal = document.getElementById('app-open-ad-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

function openProfileModal() {
  const profileModal = document.getElementById('profile-modal');
  if (!profileModal) return;
  // Caler le profil fermement en haut sans déplacement (drag & drop désactivé pour fluidité tactile)
  profileModal.style.transform = '';
  const innerCard = profileModal.querySelector('div');
  if (innerCard) {
    innerCard.style.transform = '';
    innerCard.style.left = '';
    innerCard.style.top = '';
  }
  updateProfileUI();
  renderBatteryUI();
  renderBatteryChart();
  updatePocketModeButtonVisibility();
  renderProfileAdBanner();
  profileModal.classList.remove('hidden');
  profileModal.style.display = 'flex';
  bringWindowToFront(profileModal);
  pushModalState('profile-modal');
  const bodyEl = document.getElementById('profile-modal-body');
  if (bodyEl) bodyEl.scrollTop = 0;
  setTimeout(() => {
    try { renderBatteryChart(); } catch (e) {}
  }, 100);
}

function saveUserProfile() {
  const name = document.getElementById('input-user-name').value.trim();
  const role = document.getElementById('input-user-role').value;
  const duration = parseFloat(document.getElementById('input-share-duration').value);
  const trackId = document.getElementById('input-user-track').value;
  const soundToggle = document.getElementById('toggle-offtrack-sound');

  if (name) state.myUser.name = name;
  if (role) state.myUser.role = role;
  if (role === 'QG' && (!state.myUser.icon || state.myUser.icon === '🌲' || state.myUser.icon === '🥾')) {
    state.myUser.icon = '🏛️';
    state.myUser.color = '#b91c1c';
  }
  state.myUser.assignedTrackId = trackId || 'auto';
  state.shareDurationHours = Math.min(ABSOLUTE_MAX_HOURS, Math.max(1, isNaN(duration) ? 8 : duration));

  if (soundToggle) {
    setOffTrackSoundEnabled(soundToggle.checked);
  }

  localStorage.setItem('rando_user_name', state.myUser.name);
  localStorage.setItem('rando_user_role', state.myUser.role);
  localStorage.setItem('rando_user_icon', state.myUser.icon);
  localStorage.setItem('rando_user_color', state.myUser.color);
  localStorage.setItem('rando_user_track', state.myUser.assignedTrackId);
  localStorage.setItem('rando_share_duration', String(state.shareDurationHours));

  updateProfileUI();
  syncNativeAndroidSession();
  saveHikeSessionToStorage();
  createOrUpdateUserMarker(state.myUser);
  deduplicateUsersByName();
  renderUsersList();
  closeProfileModal();
  broadcastMyPosition();
  publishMessage({
    type: 'user_updated',
    user: state.myUser
  });
  showToast(`Profil enregistré : ${state.myUser.name} (${state.myUser.icon})`, 'success');
}

// ============================================================================
// SERVICE WORKER & PWA
// ============================================================================
function initPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js?v=111')
      .then((reg) => {
        console.log('[PWA] Service Worker v111 actif:', reg.scope);
        // Forcer la vérification immédiate des mises à jour
        if (reg.update) reg.update();
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('[PWA] Nouvelle version installée, rechargement automatique...');
                window.location.reload();
              }
            });
          }
        });
      })
      .catch((err) => console.log('[PWA] Erreur Service Worker:', err));
  }

  if (navigator.getBattery) {
    navigator.getBattery().then((battery) => {
      state.myUser.battery = Math.round(battery.level * 100);
      updateBatteryTelemetry();
      battery.addEventListener('levelchange', () => {
        state.myUser.battery = Math.round(battery.level * 100);
        updateBatteryTelemetry();
        // Optimisation batterie : Ne pas réveiller le modem 4G/LTE à chaque perte de 1%.
        // La valeur sera transmise naturellement au prochain point GPS planifié.
      });
    }).catch(() => {});
  }
}

// ============================================================================
// MONITORING PASSIF DE LA BATTERIE (-X%/h & AUTONOMIE RESTANTE ESTIMÉE)
// ============================================================================
function updateBatteryTelemetry() {
  const currentLevel = state.myUser.battery;
  if (typeof currentLevel !== 'number' || isNaN(currentLevel)) return;

  const now = Date.now();
  if (!state.batteryTracking) {
    state.batteryTracking = {
      startLevel: currentLevel,
      startTime: now,
      lastLevel: currentLevel,
      lastTime: now,
      ratePerHour: null,
      estHoursLeft: null
    };
  }

  if (state.batteryTracking.startLevel === null || !state.batteryTracking.startTime) {
    state.batteryTracking.startLevel = currentLevel;
    state.batteryTracking.startTime = now;
  }

  state.batteryTracking.lastLevel = currentLevel;
  state.batteryTracking.lastTime = now;

  const elapsedHours = (now - state.batteryTracking.startTime) / 3600000;
  // Calcul significatif dès 1 minute (0.016 h) ou dès la première perte de 1%
  const drop = state.batteryTracking.startLevel - currentLevel;
  if (elapsedHours >= 0.016 || drop > 0) {
    if (drop > 0) {
      const rate = drop / Math.max(elapsedHours, 0.008);
      state.batteryTracking.ratePerHour = Math.round(rate * 10) / 10;
      if (rate > 0.05) {
        state.batteryTracking.estHoursLeft = Math.round((currentLevel / rate) * 10) / 10;
      }
    } else if (drop < 0) {
      state.batteryTracking.ratePerHour = -1; // En charge
      state.batteryTracking.estHoursLeft = null;
    } else {
      state.batteryTracking.ratePerHour = 0.0;
      state.batteryTracking.estHoursLeft = 24.0;
    }
  }

  renderBatteryUI();
  recordBatteryHistorySample(currentLevel, state.batteryTracking ? state.batteryTracking.ratePerHour : null);
}

function getScreenState() {
  if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.isScreenOn === 'function') {
    try {
      return window.AndroidBridge.isScreenOn() ? 'allume' : 'eteint';
    } catch (e) {}
  }
  return (typeof document !== 'undefined' && document.visibilityState === 'visible') ? 'allume' : 'eteint';
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const currentScreen = getScreenState();
    if (state.myUser && typeof state.myUser.battery === 'number') {
      recordBatteryHistorySample(state.myUser.battery, state.batteryTracking ? state.batteryTracking.ratePerHour : null, currentScreen);
    }
    const profileModal = document.getElementById('profile-modal');
    if (profileModal && !profileModal.classList.contains('hidden')) {
      renderBatteryChart();
    }
  });
}

function computeBatteryScreenBreakdown(history) {
  let timeOnMs = 0;
  let timeOffMs = 0;
  let dropOn = 0;
  let dropOff = 0;

  if (Array.isArray(history) && history.length >= 2) {
    for (let i = 0; i < history.length - 1; i++) {
      const p0 = history[i];
      const p1 = history[i + 1];
      const dt = Math.max(0, p1.timestamp - p0.timestamp);
      const cappedDt = Math.min(dt, 21600000); // Plafond 6h par intervalle en cas de suspension prolongée
      const dDrop = Math.max(0, p0.level - p1.level);
      const screen = p0.screen || 'allume';

      if (screen === 'eteint') {
        timeOffMs += cappedDt;
        dropOff += dDrop;
      } else {
        timeOnMs += cappedDt;
        dropOn += dDrop;
      }
    }
  }

  const hoursOn = timeOnMs / 3600000;
  const hoursOff = timeOffMs / 3600000;
  const rateOn = hoursOn >= 0.016 ? (dropOn / hoursOn) : null;
  const rateOff = hoursOff >= 0.016 ? (dropOff / hoursOff) : null;

  const dropTotal = (Array.isArray(history) && history.length >= 2)
    ? Math.max(0, history[0].level - history[history.length - 1].level)
    : (dropOn + dropOff);
  const timeTotalMs = timeOnMs + timeOffMs;
  const hoursTotal = timeTotalMs / 3600000;
  const rateTotal = hoursTotal >= 0.016
    ? (dropTotal / hoursTotal)
    : (state.batteryTracking ? state.batteryTracking.ratePerHour : null);

  const overallRateStr = (rateTotal !== null && rateTotal !== undefined)
    ? `-${rateTotal.toFixed(1)}%/h`
    : (state.batteryTracking && typeof state.batteryTracking.ratePerHour === 'number'
        ? `-${state.batteryTracking.ratePerHour.toFixed(1)}%/h`
        : '--%/h');

  let remainingHoursStr = '--';
  if (rateTotal && rateTotal > 0 && Array.isArray(history) && history.length > 0) {
    remainingHoursStr = String(Math.round(history[history.length - 1].level / rateTotal));
  } else if (state.batteryTracking && state.batteryTracking.remainingHours) {
    remainingHoursStr = String(state.batteryTracking.remainingHours);
  }

  const formatDuration = (ms) => {
    const totalMin = Math.round(ms / 60000);
    if (totalMin < 60) return `${totalMin}min`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}h${m > 0 ? (m < 10 ? '0' + m : m) : ''}`;
  };

  return {
    timeOnMs,
    timeOffMs,
    timeTotalMs,
    dropOn,
    dropOff,
    dropTotal,
    rateOn,
    rateOff,
    rateTotal,
    overallRateStr,
    remainingHoursStr,
    rateOnStr: (rateOn !== null) ? `-${rateOn.toFixed(1)}%/h` : '--%/h',
    rateOffStr: (rateOff !== null) ? `-${rateOff.toFixed(1)}%/h` : '--%/h',
    detailOnStr: `-${dropOn}% • ${formatDuration(timeOnMs)}`,
    detailOffStr: `-${dropOff}% • ${formatDuration(timeOffMs)}`,
    detailTotalStr: `-${dropTotal}% • ${formatDuration(timeTotalMs)}`
  };
}

function loadBatteryHistoryFromStorage() {
  try {
    const raw = localStorage.getItem('rando_battery_history_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        state.batteryHistory = parsed.map(p => ({
          ...p,
          screen: p.screen || 'allume'
        }));
      }
    }
  } catch (e) {
    if (!Array.isArray(state.batteryHistory)) state.batteryHistory = [];
  }
  return Array.isArray(state.batteryHistory) ? state.batteryHistory : [];
}

function recordBatteryHistorySample(level, rate, screenOpt) {
  if (typeof level !== 'number' || isNaN(level)) return;
  const now = Date.now();
  if (!Array.isArray(state.batteryHistory)) state.batteryHistory = [];
  const last = state.batteryHistory[state.batteryHistory.length - 1];
  const currentScreen = screenOpt || getScreenState();

  // Enregistrer si premier point, variation de niveau %, changement d'état écran, ou si au moins 60s écoulées
  if (!last || last.level !== level || last.screen !== currentScreen || (now - last.timestamp >= 60000)) {
    const d = new Date(now);
    const timeStr = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dateStr = d.toLocaleDateString('fr-FR');
    state.batteryHistory.push({
      timestamp: now,
      dateStr: dateStr,
      timeStr: timeStr,
      level: level,
      rate: (typeof rate === 'number') ? rate : null,
      screen: currentScreen
    });
    // Plafond à 1440 points (24h de randonnée à raison d'1 point/minute)
    if (state.batteryHistory.length > 1440) {
      state.batteryHistory = state.batteryHistory.slice(-1440);
    }
    try {
      localStorage.setItem('rando_battery_history_v1', JSON.stringify(state.batteryHistory.slice(-500)));
    } catch(e) {}

    // Mise à jour continue si la modale profil est ouverte
    const profileModal = document.getElementById('profile-modal');
    if (profileModal && !profileModal.classList.contains('hidden')) {
      renderBatteryChart();
    }
  }
}

// ============================================================================
// MODÈLE DE TÉLÉPHONE & OUTILS DE DESSIN CANVAS SUR FOND BLANC
// ============================================================================
function getDeviceModelName() {
  if (window.AndroidBridge && typeof window.AndroidBridge.getDeviceModel === 'function') {
    try {
      const dev = window.AndroidBridge.getDeviceModel();
      if (dev && dev.trim()) return dev.trim();
    } catch(e) {}
  }
  try {
    const ua = navigator.userAgent || '';
    const match = ua.match(/Android[^;]+;\s*([^;\)]+?)\s*(?:Build|[;\)])/i);
    if (match && match[1]) {
      const clean = match[1].trim();
      if (clean && !/^(wv|K|Mobile)$/i.test(clean)) {
        return clean;
      }
    }
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Macintosh/i.test(ua)) return 'Mac';
    if (/Windows/i.test(ua)) return 'PC Windows';
    if (/Linux/i.test(ua)) return 'Linux';
  } catch(e) {}
  return 'Smartphone';
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFallbackLogo(ctx, x, y, size) {
  ctx.save();
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, x, y, size, size, 14);
  ctx.fill();
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size * 0.35, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#10b981';
  ctx.font = `bold ${Math.round(size * 0.36)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RT', x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

function buildBatteryExportCanvas(history, breakdown, deviceModel) {
  const width = 1200;
  const height = 840;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Fond blanc pur
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  let displayHistory = (Array.isArray(history) && history.length > 0)
    ? history
    : (Array.isArray(state.batteryHistory) && state.batteryHistory.length > 0 ? state.batteryHistory : null);

  if (!displayHistory || displayHistory.length === 0) {
    displayHistory = loadBatteryHistoryFromStorage();
  }
  if (!displayHistory || displayHistory.length === 0) {
    const curLevel = (state.myUser && typeof state.myUser.battery === 'number') ? state.myUser.battery : 97;
    const curTime = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    displayHistory = [{
      timeStr: curTime,
      level: curLevel,
      rate: 0,
      screen: getScreenState(),
      timestamp: Date.now()
    }];
  }

  const b = (breakdown && breakdown.dropTotal !== undefined) ? breakdown : computeBatteryScreenBreakdown(displayHistory);
  const firstPoint = displayHistory[0];
  const lastPoint = displayHistory[displayHistory.length - 1];
  const startLevel = firstPoint.level != null ? firstPoint.level : 100;
  const currentLevel = lastPoint.level != null ? lastPoint.level : startLevel;
  const drop = Math.max(0, startLevel - currentLevel);
  const totalDropVal = (b && b.dropTotal !== undefined && b.dropTotal !== null) ? b.dropTotal : drop;

  const startDateObj = new Date(firstPoint.timestamp || Date.now());
  const dateFormatted = startDateObj.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric'
  });
  const startTime = firstPoint.timeStr || '00:00';
  const endTime = lastPoint.timeStr || startTime;

  // Header : Logo + "Appli RandoTracker by JLDApps"
  const headerY = 30;
  const logoImg = document.querySelector('img[src*="logo.png"]');
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    try {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.08)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, 40, headerY, 64, 64, 14);
      ctx.fill();
      ctx.restore();
      ctx.drawImage(logoImg, 42, headerY + 2, 60, 60);
    } catch(e) {
      drawFallbackLogo(ctx, 40, headerY, 64);
    }
  } else {
    drawFallbackLogo(ctx, 40, headerY, 64);
  }

  // Textes Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Appli RandoTracker by JLDApps', 120, headerY + 36);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Sécurité, Partage GPS Outdoor & Télémesure Batterie • https://randotracker.jldapps.fr', 120, headerY + 58);

  // Badge en haut à droite
  ctx.save();
  ctx.fillStyle = '#f1f5f9';
  roundRect(ctx, width - 260, headerY + 12, 220, 38, 19);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(width - 240, headerY + 31, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('Rapport Télémesure Autonomie', width - 225, headerY + 35);
  ctx.restore();

  // Séparateur fin
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, headerY + 76);
  ctx.lineTo(width - 40, headerY + 76);
  ctx.stroke();

  // 2. Titre demandé expressément par l'utilisateur :
  // "Suivi de la décharge du téléphone [marque et modèle] le [date] entre heure début et heure de fin"
  const titleY = headerY + 115;
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  roundRect(ctx, 40, titleY - 26, width - 80, 52, 12);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const mainTitleText = `Suivi de la décharge du téléphone ${deviceModel} le ${dateFormatted} entre ${startTime} et ${endTime}`;
  ctx.fillText(mainTitleText, 60, titleY + 6);
  ctx.restore();

  // 3. Cartes KPIs / Résumé (4 cartes en ligne avec distinction nette des 3 consommations)
  const cardY = titleY + 44;
  const cardH = 86;
  const cardGap = 16;
  const cardW = (width - 80 - (cardGap * 3)) / 4;

  const cards = [
    {
      title: '1. DÉCHARGE TOTALE',
      val: `-${totalDropVal}%`,
      sub: `Vitesse: ${b.overallRateStr} • Reste: ~${b.remainingHoursStr}h`,
      subColor: totalDropVal > 0 ? '#b91c1c' : '#059669',
      valColor: '#0f172a',
      badge: `${startLevel}% ➔ ${currentLevel}%`,
      borderColor: '#cbd5e1',
      bgColor: '#f8fafc'
    },
    {
      title: '2. CONSO ÉCRAN ALLUMÉ',
      val: `-${b.dropOn}%`,
      sub: `Vitesse: ${b.rateOnStr} • ${b.detailOnStr.split('•')[1] ? b.detailOnStr.split('•')[1].trim() : '0min'}`,
      subColor: '#b45309',
      valColor: '#d97706',
      badge: '🔆 Écran Allumé',
      borderColor: '#fed7aa',
      bgColor: '#fffbeb'
    },
    {
      title: '3. CONSO ÉCRAN ÉTEINT',
      val: `-${b.dropOff}%`,
      sub: `Vitesse: ${b.rateOffStr} • ${b.detailOffStr.split('•')[1] ? b.detailOffStr.split('•')[1].trim() : '0min'}`,
      subColor: '#0369a1',
      valColor: '#0284c7',
      badge: '🌙 En Veille',
      borderColor: '#bae6fd',
      bgColor: '#f0f9ff'
    },
    {
      title: '4. TÉLÉMÉTRIE MATÉRIELLE',
      val: deviceModel,
      sub: `${displayHistory.length} mesures horodatées (${startTime} ➔ ${endTime})`,
      subColor: '#047857',
      valColor: '#065f46',
      badge: '📱 Terminal Testé',
      borderColor: '#a7f3d0',
      bgColor: '#ecfdf5'
    }
  ];

  cards.forEach((c, idx) => {
    const cx = 40 + idx * (cardW + cardGap);
    ctx.save();
    ctx.fillStyle = c.bgColor || '#f8fafc';
    roundRect(ctx, cx, cardY, cardW, cardH, 10);
    ctx.fill();
    ctx.strokeStyle = c.borderColor || '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Titre de la carte
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(c.title, cx + 12, cardY + 20);

    // Badge d'état
    if (c.badge) {
      ctx.fillStyle = c.valColor;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(c.badge, cx + cardW - 12, cardY + 20);
      ctx.textAlign = 'left';
    }

    // Valeur principale
    ctx.fillStyle = c.valColor;
    ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(c.val, cx + 12, cardY + 50);

    // Sous-titre explicatif
    ctx.fillStyle = c.subColor;
    ctx.font = '600 11px sans-serif';
    ctx.fillText(c.sub, cx + 12, cardY + 72);
    ctx.restore();
  });

  // 4. Cadre Graphique sur Fond Blanc
  const chartBoxY = cardY + cardH + 18;
  const chartBoxH = height - chartBoxY - 45;
  const chartBoxW = width - 80;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 40, chartBoxY, chartBoxW, chartBoxH, 12);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // En-tête du graphique avec distinction explicite des 3 composantes
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13.5px sans-serif';
  ctx.fillText(`COURBE DE DÉCHARGE TEMPORELLE (${displayHistory.length} mesures enregistrées)`, 58, chartBoxY + 25);

  // Légende en haut à droite avec les 3 composantes bien distinctes
  const legX = width - 530;
  // 1. Total
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(legX, chartBoxY + 21);
  ctx.lineTo(legX + 20, chartBoxY + 21);
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(`⚡ Total: -${totalDropVal}% (${b.overallRateStr})`, legX + 26, chartBoxY + 25);

  // 2. Allumé
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(legX + 195, chartBoxY + 21, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  ctx.fillText(`🔆 Allumé: -${b.dropOn}% (${b.rateOnStr})`, legX + 206, chartBoxY + 25);

  // 3. Éteint
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(legX + 375, chartBoxY + 21, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0369a1';
  ctx.fillText(`🌙 Éteint: -${b.dropOff}% (${b.rateOffStr})`, legX + 386, chartBoxY + 25);

  // Zone de tracé interne
  const plotLeft = 100;
  const plotRight = width - 70;
  const plotTop = chartBoxY + 45;
  const plotBottom = chartBoxY + chartBoxH - 45;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  // Échelle dynamique des ordonnées : commence à min - 10 et termine à max
  const allLevels = displayHistory.map(p => (typeof p.level === 'number' && !isNaN(p.level)) ? p.level : 100);
  const rawMin = allLevels.length > 0 ? Math.min(...allLevels) : 90;
  const rawMax = allLevels.length > 0 ? Math.max(...allLevels) : 100;
  const yMin = Math.max(0, Math.round(rawMin - 10));
  let yMax = Math.min(100, Math.round(rawMax));
  if (yMax <= yMin) yMax = Math.min(100, yMin + 10);
  const yRange = yMax - yMin;

  // Lignes Y et graduations bien réparties entre yMin et yMax
  const yStepsSet = new Set();
  const stepCount = Math.min(5, Math.max(2, Math.floor(yRange / 2) || 1));
  for (let i = 0; i <= stepCount; i++) {
    yStepsSet.add(Math.round(yMin + (i / stepCount) * yRange));
  }
  const ySteps = Array.from(yStepsSet).sort((a, b) => a - b);

  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'right';
  ySteps.forEach(val => {
    const fracY = (val - yMin) / (yRange || 1);
    const yPos = plotBottom - fracY * plotHeight;
    ctx.strokeStyle = (val === yMin) ? '#cbd5e1' : '#f1f5f9';
    ctx.lineWidth = (val === yMin) ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, yPos);
    ctx.lineTo(plotRight, yPos);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.fillText(`${val}%`, plotLeft - 10, yPos + 4);
  });
  ctx.textAlign = 'left';

  // Tracé des points et de la courbe
  if (displayHistory.length > 0) {
    const coords = displayHistory.map((p, idx) => {
      const frac = (displayHistory.length > 1) ? (idx / (displayHistory.length - 1)) : 0.5;
      const x = plotLeft + frac * plotWidth;
      const lvl = Math.max(0, Math.min(100, (p.level != null ? p.level : 100)));
      const fracY = Math.max(0, Math.min(1, (lvl - yMin) / (yRange || 1)));
      const y = plotBottom - fracY * plotHeight;
      return { x, y, level: lvl, screen: p.screen, timeStr: p.timeStr };
    });

    if (coords.length === 1) {
      // Cas 1 seule mesure : dessine une ligne guide horizontale nette sur tout le graphique
      const singleY = coords[0].y;
      ctx.save();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(plotLeft, singleY);
      ctx.lineTo(plotRight, singleY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(plotLeft + plotWidth / 2, singleY, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 12px sans-serif';
      ctx.textAlign = 'center';
      const textY = (singleY - 14 < plotTop) ? (singleY + 22) : (singleY - 14);
      ctx.fillText(`Mesure initiale : ${coords[0].level}% (${coords[0].timeStr}) • La courbe complète se dessine au fil de la marche`, plotLeft + plotWidth / 2, textY);
      ctx.fillText(coords[0].timeStr, plotLeft + plotWidth / 2, plotBottom + 20);
      ctx.restore();
    } else {
      // Cas >= 2 mesures : tracé complet continu avec mise en valeur Allumé / Éteint

      // A. Remplissage dégradé sous la courbe
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(coords[0].x, plotBottom);
      coords.forEach(pt => ctx.lineTo(pt.x, pt.y));
      ctx.lineTo(coords[coords.length - 1].x, plotBottom);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
      grad.addColorStop(0.5, 'rgba(2, 132, 199, 0.08)');
      grad.addColorStop(1, 'rgba(2, 132, 199, 0.01)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // B. Ligne continue totale globale en arrière-plan (trajectoire complète)
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(coords[0].x, coords[0].y);
      for (let i = 1; i < coords.length; i++) {
        ctx.lineTo(coords[i].x, coords[i].y);
      }
      ctx.stroke();
      ctx.restore();

      // C. Tracé segmenté par état d'écran (Orange Vif = Allumé, Bleu Azur = Éteint)
      for (let i = 0; i < coords.length - 1; i++) {
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const isOff = (p1.screen === 'eteint');
        ctx.save();
        ctx.strokeStyle = isOff ? '#0284c7' : '#d97706';
        ctx.lineWidth = isOff ? 3.5 : 4.5; // Plus épais pour Allumé afin de bien le distinguer
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }

      // D. Dessin des points de mesure avec pastilles bicolores
      const maxDots = 70;
      const dotStep = coords.length > maxDots ? Math.ceil(coords.length / maxDots) : 1;
      for (let i = 0; i < coords.length; i += dotStep) {
        const pt = coords[i];
        const isOff = (pt.screen === 'eteint');
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isOff ? 4 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isOff ? '#0284c7' : '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // E. Frise chronologique d'état d'écran sous la courbe (Timeline Bar)
      const barY = plotBottom + 8;
      const barH = 7;
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('État écran :', plotLeft - 68, barY + 6);

      for (let i = 0; i < coords.length - 1; i++) {
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const isOff = (p1.screen === 'eteint');
        ctx.fillStyle = isOff ? '#0284c7' : '#f59e0b';
        ctx.fillRect(p1.x, barY, Math.max(2, p2.x - p1.x), barH);
      }

      // F. Graduations X (Heures) sous la frise
      ctx.fillStyle = '#64748b';
      ctx.font = '600 11px sans-serif';
      ctx.textAlign = 'center';
      const xTickCount = Math.min(8, coords.length);
      const xStep = Math.max(1, Math.floor((coords.length - 1) / (xTickCount - 1 || 1)));
      const drawnIndices = new Set();
      for (let i = 0; i < coords.length; i += xStep) {
        drawnIndices.add(i);
      }
      drawnIndices.add(coords.length - 1);
      drawnIndices.forEach(idx => {
        const pt = coords[idx];
        if (pt) {
          ctx.fillText(pt.timeStr, pt.x, plotBottom + 30);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pt.x, plotBottom);
          ctx.lineTo(pt.x, plotBottom + 5);
          ctx.stroke();
        }
      });
      ctx.textAlign = 'left';
    }
  }
  ctx.restore();

  // 5. Footer officiel
  const footerY = height - 16;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 11.5px sans-serif';
  ctx.fillText('Appli RandoTracker by JLDApps • Sécurité & Partage de position en randonnée • https://randotracker.jldapps.fr', 42, footerY);

  const exportDateStr = `Exporté le ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  ctx.textAlign = 'right';
  ctx.fillText(exportDateStr, width - 42, footerY);
  ctx.textAlign = 'left';

  return canvas;
}

function renderBatteryChart() {
  const canvas = document.getElementById('battery-history-chart');
  if (!canvas) return;
  const history = Array.isArray(state.batteryHistory) ? state.batteryHistory : [];
  const countEl = document.getElementById('battery-history-count');
  const startEl = document.getElementById('battery-metric-start');
  const currEl = document.getElementById('battery-metric-current');
  const dropEl = document.getElementById('battery-metric-drop');
  const rateEl = document.getElementById('battery-metric-rate');

  if (countEl) countEl.textContent = `${history.length} point${history.length > 1 ? 's' : ''}`;

  if (history.length > 0) {
    const first = history[0];
    const last = history[history.length - 1];
    const totalDrop = first.level - last.level;
    const elapsedHours = (last.timestamp - first.timestamp) / 3600000;
    const avgRate = elapsedHours >= 0.016 ? (totalDrop / elapsedHours) : (state.batteryTracking ? state.batteryTracking.ratePerHour : 0);

    if (startEl) startEl.textContent = `${first.level}%`;
    if (currEl) currEl.textContent = `${last.level}%`;
    if (dropEl) dropEl.textContent = `${totalDrop >= 0 ? '-' : '+'}${Math.abs(totalDrop)}%`;
    if (rateEl) {
      if (avgRate === null || avgRate === undefined) rateEl.textContent = '--%/h';
      else if (avgRate === -1) rateEl.textContent = '⚡ Charge';
      else rateEl.textContent = `${avgRate > 0 ? '-' : ''}${Math.abs(avgRate).toFixed(1)}%/h`;
    }
  } else if (state.myUser && typeof state.myUser.battery === 'number') {
    if (startEl) startEl.textContent = `${state.myUser.battery}%`;
    if (currEl) currEl.textContent = `${state.myUser.battery}%`;
    if (dropEl) dropEl.textContent = '0%';
    if (rateEl) rateEl.textContent = '0.0%/h';
  }

  // Décomposition Écran allumé / Écran éteint
  const breakdown = computeBatteryScreenBreakdown(history);
  const rateOnEl = document.getElementById('battery-metric-rate-on');
  const detailOnEl = document.getElementById('battery-metric-detail-on');
  const rateOffEl = document.getElementById('battery-metric-rate-off');
  const detailOffEl = document.getElementById('battery-metric-detail-off');

  if (rateOnEl) rateOnEl.textContent = breakdown.rateOnStr;
  if (detailOnEl) detailOnEl.textContent = breakdown.detailOnStr;
  if (rateOffEl) rateOffEl.textContent = breakdown.rateOffStr;
  if (detailOffEl) detailOffEl.textContent = breakdown.detailOffStr;

  if (typeof Chart === 'undefined') return;

  if (state.batteryChartInstance) {
    try { state.batteryChartInstance.destroy(); } catch(e) {}
    state.batteryChartInstance = null;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Si pas encore d'historique, afficher au moins le point courant
  const displayHistory = (history.length > 0) ? history : [{
    timeStr: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    level: (state.myUser && typeof state.myUser.battery === 'number') ? state.myUser.battery : 90,
    rate: 0,
    screen: getScreenState()
  }];

  // Échantillonnage si trop de points pour la lisibilité
  let step = 1;
  if (displayHistory.length > 80) step = Math.ceil(displayHistory.length / 80);
  const sampled = [];
  for (let i = 0; i < displayHistory.length; i += step) {
    sampled.push(displayHistory[i]);
  }
  if (sampled[sampled.length - 1] !== displayHistory[displayHistory.length - 1]) {
    sampled.push(displayHistory[displayHistory.length - 1]);
  }

  const labels = sampled.map(p => p.timeStr);
  const dataValues = sampled.map(p => p.level);

  // Échelle dynamique : commence à min - 10 et termine à max
  const allLevels = sampled.map(p => (typeof p.level === 'number' && !isNaN(p.level)) ? p.level : 100);
  const rawMin = allLevels.length > 0 ? Math.min(...allLevels) : 90;
  const rawMax = allLevels.length > 0 ? Math.max(...allLevels) : 100;
  const chartYMin = Math.max(0, Math.round(rawMin - 10));
  let chartYMax = Math.min(100, Math.round(rawMax));
  if (chartYMax <= chartYMin) chartYMax = Math.min(100, chartYMin + 10);

  const gradient = ctx.createLinearGradient(0, 0, 0, 140);
  gradient.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
  gradient.addColorStop(1, 'rgba(56, 189, 248, 0.05)');

  // Plugin pour fond sombre plein (garantit un rendu net lors de l'export PNG)
  const darkBackgroundPlugin = {
    id: 'customDarkBackground',
    beforeDraw: (chart) => {
      const { ctx: c, width, height } = chart;
      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.restore();
    }
  };

  state.batteryChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Batterie (%)',
        data: dataValues,
        borderColor: '#f59e0b',
        borderWidth: 2.5,
        backgroundColor: gradient,
        fill: true,
        tension: 0.25,
        segment: {
          borderColor: ctxSegment => {
            const p = sampled[ctxSegment.p0DataIndex];
            return (p && p.screen === 'eteint') ? '#38bdf8' : '#f59e0b';
          }
        },
        pointRadius: sampled.length > 30 ? (sampled.length > 80 ? 0 : 2) : 3.5,
        pointHoverRadius: 5,
        pointBackgroundColor: sampled.map(p => (p && p.screen === 'eteint') ? '#38bdf8' : '#f59e0b'),
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.5
      }]
    },
    plugins: [darkBackgroundPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: {
        padding: { top: 6, bottom: 4, left: 6, right: 6 }
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          align: 'end',
          labels: {
            color: '#cbd5e1',
            font: { size: 9, weight: 'bold' },
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 6,
            generateLabels: () => [
              { text: '🔆 Écran allumé', fillStyle: '#f59e0b', strokeStyle: '#f59e0b', lineWidth: 1, hidden: false, index: 0, pointStyle: 'circle' },
              { text: '🌙 Écran éteint', fillStyle: '#38bdf8', strokeStyle: '#38bdf8', lineWidth: 1, hidden: false, index: 1, pointStyle: 'circle' }
            ]
          }
        },
        title: {
          display: true,
          text: `RandoTracker - Décharge Batterie (${getDeviceModelName()})`,
          color: '#f8fafc',
          font: { size: 11, weight: 'bold' },
          padding: { top: 4, bottom: 2 }
        },
        subtitle: {
          display: true,
          text: `⚡ Total: ${breakdown.overallRateStr || '--%/h'} (-${breakdown.dropTotal !== undefined ? breakdown.dropTotal : 0}%)   |   🔆 Allumé: ${breakdown.rateOnStr} (${breakdown.detailOnStr})   |   🌙 Éteint: ${breakdown.rateOffStr} (${breakdown.detailOffStr})`,
          color: '#94a3b8',
          font: { size: 8.5 },
          padding: { bottom: 6 }
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.95)',
          titleColor: '#94a3b8',
          bodyColor: '#38bdf8',
          borderColor: 'rgba(56, 189, 248, 0.4)',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            title: (items) => `Heure : ${items[0].label}`,
            label: (item) => {
              const p = sampled[item.dataIndex];
              const scr = (p && p.screen === 'eteint') ? '🌙 Écran éteint' : '🔆 Écran allumé';
              return [`Niveau : ${item.parsed.y}%`, `État : ${scr}`];
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(51, 65, 85, 0.3)' },
          ticks: {
            color: '#64748b',
            font: { size: 9 },
            maxTicksLimit: 6
          }
        },
        y: {
          min: chartYMin,
          max: chartYMax,
          grid: { color: 'rgba(51, 65, 85, 0.3)' },
          ticks: {
            color: '#64748b',
            font: { size: 9 },
            precision: 0,
            callback: (val) => `${Math.round(val)}%`
          }
        }
      }
    }
  });
}

function exportBatteryChartPng() {
  const canvas = document.getElementById('battery-history-chart');
  if (!canvas) {
    showToast('Aucun graphique disponible à exporter', 'info');
    return;
  }
  renderBatteryChart();

  // 1. Récupération robuste et prioritaire de l'historique complet
  let history = (Array.isArray(state.batteryHistory) && state.batteryHistory.length > 0)
    ? state.batteryHistory
    : loadBatteryHistoryFromStorage();

  if (!history || history.length === 0) {
    history = loadBatteryHistoryFromStorage();
  }
  if (!history || history.length === 0) {
    if (state.myUser && typeof state.myUser.battery === 'number') {
      recordBatteryHistorySample(state.myUser.battery, 0);
      history = state.batteryHistory;
    }
  }

  const breakdown = computeBatteryScreenBreakdown(history);
  const deviceModel = getDeviceModelName();

  let dataUrl = '';
  // 1. Génération de la fiche graphique soignée sur fond blanc (logo, titre avec modèle/date/heures, KPIs et courbe)
  try {
    const exportCanvas = buildBatteryExportCanvas(history, breakdown, deviceModel);
    if (exportCanvas) {
      dataUrl = exportCanvas.toDataURL('image/png');
    }
  } catch (errExport) {
    console.warn('[ExportChart] buildBatteryExportCanvas warning:', errExport);
  }

  // 2. Repli de secours sur le canvas direct si besoin
  if (!dataUrl) {
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch(e) {
      console.error('[ExportChart] toDataURL failed:', e);
      showToast('Erreur génération graphique', 'error');
      return;
    }
  }

  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const fileName = `RandoTracker_Batterie_${dateStr}.png`;

  (async () => {
    // 1. Si on est dans l'appli Android native avec le pont Java (v1.4.25+) :
    // Envoi DIRECT dans le dossier Téléchargements du smartphone via MediaStore
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFileToDownloads === 'function') {
      try {
        const base64 = dataUrl.split(',')[1];
        window.AndroidBridge.saveFileToDownloads(base64, fileName, 'image/png');
        showToast(`Graphique envoyé dans Téléchargements`, 'success');
        return;
      } catch(err) {
        console.warn('[ExportChart] saveFileToDownloads error:', err);
      }
    }

    // 2. Partage natif mobile via Web Share API avec fichier (fonctionne immédiatement sur mobile / PWA / WebView)
    const arr = dataUrl.split(',');
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    const blob = new Blob([u8arr], { type: 'image/png' });

    if (navigator.canShare) {
      try {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `RandoTracker - Graphique Batterie ${dateStr}`,
            text: `Graphique de décharge de batterie RandoTracker (${fileName})`
          });
          showToast('Graphique partagé / enregistré avec succès !', 'success');
          return;
        }
      } catch (e) {
        if (e.name !== 'AbortError') {
          console.warn('[ExportChart Share]', e);
        } else {
          return;
        }
      }
    }

    // 3. Si on est dans un navigateur classique (PC desktop) :
    try {
      const octetBlob = new Blob([u8arr], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(octetBlob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 2000);
      showToast(`Graphique envoyé dans Téléchargements`, 'success');
    } catch(e) {
      console.error('[ExportChart] Download error:', e);
      showToast('Erreur lors du téléchargement du graphique', 'error');
    }
  })();
}

function exportBatteryCsv() {
  const history = Array.isArray(state.batteryHistory) ? state.batteryHistory : [];
  if (history.length === 0) {
    if (state.myUser && typeof state.myUser.battery === 'number') {
      recordBatteryHistorySample(state.myUser.battery, 0);
    } else {
      showToast('Aucune donnée de batterie à exporter pour le moment', 'info');
      return;
    }
  }
  const currentHistory = Array.isArray(state.batteryHistory) && state.batteryHistory.length > 0 ? state.batteryHistory : [];
  const breakdown = computeBatteryScreenBreakdown(currentHistory);
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const fileName = `RandoTracker_Batterie_${dateStr}.csv`;

  const rows = [
    '# RandoTracker - Telemetrie et Analyse Decharge Batterie',
    `# Date export : ${now.toLocaleDateString('fr-FR')} ${now.toLocaleTimeString('fr-FR')}`,
    `# BILAN ECRAN ALLUME : Vitesse ${breakdown.rateOnStr} (Perte ${breakdown.detailOnStr})`,
    `# BILAN ECRAN ETEINT : Vitesse ${breakdown.rateOffStr} (Perte ${breakdown.detailOffStr})`,
    'Date,Heure,Batterie_Pourcent,Vitesse_Decharge_PctHeure,Etat_Ecran'
  ];
  currentHistory.forEach(p => {
    const date = p.dateStr || new Date(p.timestamp).toLocaleDateString('fr-FR');
    const time = p.timeStr || new Date(p.timestamp).toLocaleTimeString('fr-FR');
    const rate = (typeof p.rate === 'number') ? p.rate.toFixed(1) : '';
    const screenLabel = (p.screen === 'eteint') ? 'Ecran Eteint' : 'Ecran Allume';
    rows.push(`${date},${time},${p.level},${rate},${screenLabel}`);
  });
  const csvContent = rows.join('\r\n');

  (async () => {
    // 1. Si on est dans l'appli Android native avec le pont Java (v1.4.25+) :
    // Envoi DIRECT dans le dossier Téléchargements du smartphone via MediaStore
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFileToDownloads === 'function') {
      try {
        const base64 = btoa(unescape(encodeURIComponent(csvContent)));
        window.AndroidBridge.saveFileToDownloads(base64, fileName, 'text/csv');
        showToast(`Fichier CSV envoyé dans Téléchargements`, 'success');
        return;
      } catch(err) {
        console.warn('[ExportCsv] saveFileToDownloads error:', err);
      }
    }

    // 2. Partage natif mobile via Web Share API avec fichier (fonctionne immédiatement sur mobile / PWA / WebView)
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    if (navigator.canShare) {
      try {
        const file = new File([blob], fileName, { type: 'text/csv' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `RandoTracker - Télémétrie Batterie ${dateStr}`,
            text: `Fichier d'analyse de décharge batterie RandoTracker (${fileName})`
          });
          showToast('Fichier CSV partagé / enregistré avec succès !', 'success');
          return;
        }
      } catch (e) {
        if (e.name !== 'AbortError') {
          console.warn('[ExportCsv Share]', e);
        } else {
          return;
        }
      }
    }

    // 3. Si on est dans un navigateur classique (PC desktop) :
    try {
      const octetBlob = new Blob([csvContent], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(octetBlob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 2000);
      showToast(`Fichier CSV envoyé dans Téléchargements`, 'success');
    } catch(e) {
      console.error('[ExportCsv] Download error:', e);
      showToast('Erreur lors du téléchargement du fichier CSV', 'error');
    }
  })();
}

function confirmResetBatteryHistory() {
  if (!confirm('Voulez-vous réinitialiser l\'historique de décharge batterie ?')) return;
  state.batteryHistory = [];
  try { localStorage.removeItem('rando_battery_history_v1'); } catch(e) {}
  if (state.myUser && typeof state.myUser.battery === 'number') {
    recordBatteryHistorySample(state.myUser.battery, 0);
  }
  renderBatteryChart();
  showToast('Historique de batterie réinitialisé', 'info');
}

function getBatteryStatusLabel(short = false) {
  const lvl = (typeof state.myUser.battery === 'number') ? state.myUser.battery : 90;
  const bt = state.batteryTracking;

  if (!bt || bt.ratePerHour === null || bt.ratePerHour === undefined) {
    return short ? `${lvl}%` : `${lvl}% (Calcul en cours...)`;
  }

  if (bt.ratePerHour === -1) {
    return short ? `⚡ ${lvl}% (Charge)` : `⚡ ${lvl}% (En charge)`;
  }

  if (bt.ratePerHour === 0.0) {
    return short ? `${lvl}% (<1%/h)` : `${lvl}% (<1%/h • Reste >24h)`;
  }

  const rateStr = `-${bt.ratePerHour.toFixed(1)}%/h`;
  const hrs = Math.floor(bt.estHoursLeft || 0);
  const mins = Math.round(((bt.estHoursLeft || 0) % 1) * 60);
  const restStr = hrs > 0 ? `${hrs}h${mins > 0 ? String(mins).padStart(2, '0') : ''}` : `${mins}min`;

  return short ? `${lvl}% (${rateStr})` : `${lvl}% (${rateStr} • Reste ~${restStr})`;
}

function renderBatteryUI() {
  const label = getBatteryStatusLabel(false);
  const myBatteryStat = document.getElementById('my-battery-stat');
  if (myBatteryStat) {
    myBatteryStat.textContent = label;
  }
  const pocketBattery = document.getElementById('pocket-battery');
  if (pocketBattery) {
    pocketBattery.textContent = `🔋 ${label}`;
  }
  const profileBattery = document.getElementById('profile-battery-stat');
  if (profileBattery) {
    profileBattery.textContent = `🔋 ${label}`;
  }
  checkAndRenderBatteryOptimizationStatus();
}

function checkAndRenderBatteryOptimizationStatus() {
  const card = document.getElementById('android-battery-opt-card');
  if (!card) return;

  const isNative = !!(window.IS_NATIVE_ANDROID_APP || (typeof AndroidBridge !== 'undefined'));
  if (!isNative) {
    card.classList.add('hidden');
    return;
  }

  let isIgnored = true;
  if (window.AndroidBridge && typeof window.AndroidBridge.isBatteryOptimizationIgnored === 'function') {
    try {
      isIgnored = window.AndroidBridge.isBatteryOptimizationIgnored();
    } catch (e) {
      isIgnored = true;
    }
  }

  card.classList.remove('hidden');

  if (isIgnored) {
    card.className = 'rounded-xl p-3 bg-emerald-950/40 border border-emerald-500/40 text-xs flex items-center justify-between gap-2 shadow-sm';
    card.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="text-lg">✅</span>
        <div class="min-w-0">
          <div class="text-[11px] font-black text-emerald-300 uppercase">Batterie arrière-plan : Non restreinte</div>
          <div class="text-[10px] text-emerald-400/80 font-medium">Suivi continu en poche garanti sans coupure par Android.</div>
        </div>
      </div>
      <button type="button" onclick="openNativeBatterySettings()" class="text-[10px] text-slate-300 hover:text-white px-2.5 py-1 rounded-lg bg-slate-850 hover:bg-slate-750 border border-slate-700 shrink-0 cursor-pointer active:scale-95 transition">
        Vérifier
      </button>
    `;
  } else {
    card.className = 'rounded-xl p-3 bg-amber-950/50 border-2 border-amber-500/80 text-xs flex flex-col gap-2 shadow-md';
    card.innerHTML = `
      <div class="flex items-start gap-2.5">
        <span class="text-xl shrink-0">⚠️</span>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-black text-amber-300 uppercase">Optimisation batterie active (Pixel / Android)</div>
          <p class="text-[11px] text-slate-200 mt-0.5 leading-snug font-medium">
            Votre téléphone est en mode <b>« Optimisée »</b>. Android risque d'endormir le GPS et de couper les messages quand votre écran est éteint dans la poche.
          </p>
        </div>
      </div>
      <button type="button" onclick="requestNativeDisableBatteryOptimization()" class="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg transition active:scale-95 cursor-pointer">
        <i data-lucide="zap" class="w-4 h-4"></i>
        <span>Régler la batterie sur « Non restreinte »</span>
      </button>
    `;
  }
  if (window.lucide) window.lucide.createIcons();
}

function requestNativeDisableBatteryOptimization() {
  if (window.AndroidBridge && typeof window.AndroidBridge.requestDisableBatteryOptimization === 'function') {
    try {
      window.AndroidBridge.requestDisableBatteryOptimization();
    } catch (e) {
      openNativeBatterySettings();
    }
  } else {
    openNativeBatterySettings();
  }
}

function openNativeBatterySettings() {
  if (window.AndroidBridge && typeof window.AndroidBridge.openBatterySettings === 'function') {
    try {
      window.AndroidBridge.openBatterySettings();
    } catch (e) {}
  }
}

async function autoPromptBatteryOptimizationIfNeeded() {
  const isNative = !!(window.IS_NATIVE_ANDROID_APP || (typeof AndroidBridge !== 'undefined'));
  if (!isNative) return;
  if (window.AndroidBridge && typeof window.AndroidBridge.isBatteryOptimizationIgnored === 'function') {
    try {
      if (window.AndroidBridge.isBatteryOptimizationIgnored()) return;
    } catch (e) { return; }
  }
  if (sessionStorage.getItem('rando_battery_opt_prompted')) return;
  sessionStorage.setItem('rando_battery_opt_prompted', 'true');

  const ok = await showConfirmDialog({
    title: '🔋 Suivi en poche & Batterie (Pixel / Android)',
    message: 'Pour que RandoTracker continue d\'enregistrer votre trace et de transmettre votre position au groupe lorsque votre écran est éteint dans la poche, réglez la batterie sur « Non restreinte ».\n\nVoulez-vous ouvrir le réglage en 1 clic ?',
    confirmText: '⚡ Régler sur « Non restreinte »',
    cancelText: 'Plus tard',
    isDanger: false
  });

  if (ok) {
    requestNativeDisableBatteryOptimization();
  }
}

window.autoPromptBatteryOptimizationIfNeeded = autoPromptBatteryOptimizationIfNeeded;
window.checkAndRenderBatteryOptimizationStatus = checkAndRenderBatteryOptimizationStatus;
window.requestNativeDisableBatteryOptimization = requestNativeDisableBatteryOptimization;
window.openNativeBatterySettings = openNativeBatterySettings;
window.updateBatteryTelemetry = updateBatteryTelemetry;
window.getBatteryStatusLabel = getBatteryStatusLabel;
window.renderBatteryUI = renderBatteryUI;

// Rafraîchissement automatique passif du calcul d'autonomie (toutes les 30s)
setInterval(updateBatteryTelemetry, 30000);

// ============================================================================
// INITIALISATION DE LA CARTE AVEC MOTEUR CANVAS ULTRA-RAPIDE
// ============================================================================
function initMap() {
  const savedLat = parseFloat(localStorage.getItem('rando_last_lat'));
  const savedLon = parseFloat(localStorage.getItem('rando_last_lon'));
  const hasSavedPos = !isNaN(savedLat) && !isNaN(savedLon) && !(Math.abs(savedLat - 45.8960) < 0.02 && Math.abs(savedLon - 6.1680) < 0.02);
  const initialCenter = hasSavedPos ? [savedLat, savedLon] : [46.603354, 1.888334];
  const initialZoom = hasSavedPos ? 14 : 6;

  state.map = L.map('map', {
    center: initialCenter,
    zoom: initialZoom,
    zoomControl: false,
    preferCanvas: true,
    fadeAnimation: true,
    rotate: true,
    touchRotate: true,
    rotateControl: false
  });

  state.mapBearing = 0;
  if (state.map && typeof state.map.on === 'function') {
    state.map.on('rotate', function() {
      const bearing = (typeof state.map.getBearing === 'function') ? state.map.getBearing() : 0;
      state.mapBearing = bearing;
      updateCompassRotation(bearing);
    });

    // Double-clic souris / desktop : réaligner le Nord en haut si la carte est tournée
    state.map.on('dblclick', (e) => {
      if (Date.now() - lastMapNorthResetTime < 500) return;
      if (isMapRotated()) {
        if (e && e.originalEvent && typeof e.originalEvent.preventDefault === 'function') {
          e.originalEvent.preventDefault();
        }
        resetMapNorth();
      }
    });
  }
  initMapDoubleTapNorthReset();

  L.control.zoom({ position: 'bottomright' }).addTo(state.map);

  // Échelle métrique dynamique (50m, 100m, 1km...) en bas à gauche de la carte
  L.control.scale({
    imperial: false,
    metric: true,
    position: 'bottomleft',
    maxWidth: 140
  }).addTo(state.map);

  // 1. Fond IGN Géoplateforme TOP 25 officiel (SCAN 25® & Cartes IGN multi-échelles)
  state.layers.ign = L.tileLayer(
    'https://data.geopf.fr/private/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.MAPS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image%2Fjpeg&apikey=ign_scan_ws',
    {
      maxZoom: 19,
      maxNativeZoom: 18,
      attribution: '&copy; <a href="https://www.ign.fr/" target="_blank">IGN France</a> - Carte TOPO 25 (SCAN 25®)',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // Repli automatique dalle par dalle vers Plan IGN V2 si une dalle SCAN 25 n'est pas disponible
  state.layers.ign.on('tileerror', function(error) {
    if (error && error.tile && error.coords) {
      const c = error.coords;
      error.tile.src = `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX=${c.z}&TILEROW=${c.y}&TILECOL=${c.x}`;
    }
  });

  // 2. Fond IGN España (MTN Topographique 1:25 000 / CNIG Espagne) - Optimisé
  state.layers.ign_es = L.tileLayer(
    'https://www.ign.es/wmts/mapa-raster?service=WMTS&request=GetTile&version=1.0.0&layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg',
    {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.ign.es/" target="_blank">IGN España / CNIG</a>',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 3. Fond UK Ordnance Survey / Topo (Sentiers & Relief Royaume-Uni) - Optimisé avec support OS Data Hub
  initOrdnanceSurveyLayer();

  // 4. Fond Swisstopo (Carte Nationale Suisse Alpin Topo) - Optimisé
  state.layers.swisstopo = L.tileLayer(
    'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.swisstopo.admin.ch/" target="_blank">swisstopo</a>',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 5. Fond OpenTopoMap (Courbes de niveau & Sentiers Monde) - Optimisé
  state.layers.opentopo = L.tileLayer(
    'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 17,
      attribution: '&copy; OpenTopoMap',
      subdomains: 'abc',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 6. Fond IGN Orthophoto (Photos Aériennes Satellite France) - Optimisé
  state.layers.satellite = L.tileLayer(
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    {
      maxZoom: 19,
      attribution: '&copy; IGN Satellite',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 7. Fond Esri World Imagery (Satellite Haute Résolution Monde) - Optimisé
  state.layers.esri_satellite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 8. Fond OpenStreetMap standard - Optimisé
  state.layers.osm = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  // 9. Calque de Surimpression : Pentes Fortes de Montagne IGN (> 30° / 35° / 40° / 45°)
  state.layers.slopes = L.tileLayer(
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    {
      maxZoom: 18,
      opacity: 0.65,
      zIndex: 10,
      attribution: '&copy; IGN Pentes Montagne',
      updateWhenIdle: true,
      updateInterval: 150,
      keepBuffer: 1
    }
  );

  state.layers.ign.addTo(state.map);

  // Restauration du calque de pentes de montagne
  const slopesToggle = document.getElementById('toggle-slopes-layer');
  const savedSlopes = localStorage.getItem('rando_show_slopes') === 'true';
  if (savedSlopes) {
    state.layers.slopes.addTo(state.map);
    if (slopesToggle) slopesToggle.checked = true;
  }
  if (slopesToggle) {
    slopesToggle.addEventListener('change', (e) => {
      if (e.target.checked) {
        state.layers.slopes.addTo(state.map);
        localStorage.setItem('rando_show_slopes', 'true');
        showToast('🏔️ Pentes fortes IGN (> 30°) activées', 'info');
      } else {
        state.map.removeLayer(state.layers.slopes);
        localStorage.setItem('rando_show_slopes', 'false');
        showToast('Pentes fortes IGN masquées', 'info');
      }
    });
  }

  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 200);

  // Restauration visuelle de la trace enregistrée si des points existent en mémoire
  if (state.recording && state.recording.points && state.recording.points.length > 0 && !state.recording.layer) {
    const latlngs = state.recording.points.map(p => [p.lat, p.lon]);
    state.recording.layer = L.polyline(latlngs, {
      color: '#f43f5e',
      weight: 4,
      opacity: 0.9,
      lineJoin: 'round',
      lineCap: 'round'
    }).addTo(state.map);
  }

  // Clic droit ou appui long tactile sur la carte : Marquer un repère à cette coordonnée
  state.map.on('contextmenu', (e) => {
    if (e && e.latlng) {
      openWaypointModal({ lat: e.latlng.lat, lon: e.latlng.lng });
    }
  });

  // Débrayage naturel du suivi automatique lors d'un déplacement manuel de la carte (glisser tactile / souris)
  state.map.on('dragstart', () => {
    if (state.isMapFollowingUser) {
      state.isMapFollowingUser = false;
      updateRecenterButtonUi();
    }
  });

  // Rafraîchir les icônes & activer le déplacement tactile/souris et zoom des popups
  state.map.on('popupopen', (e) => {
    document.body.classList.add('has-active-popup');
    const searchContainer = document.getElementById('city-search-container');
    if (searchContainer) {
      searchContainer.classList.add('search-hidden-by-popup');
    }

    if (window.lucide && lucide.createIcons) {
      lucide.createIcons();
    }
    if (e && e.popup) {
      const popupEl = e.popup.getElement();
      if (popupEl) {
        bringWindowToFront(popupEl);
        makePopupDraggable(popupEl);
        makeElementPinchZoomable(popupEl);
        if (typeof L !== 'undefined' && L.DomEvent) {
          L.DomEvent.disableClickPropagation(popupEl);
          L.DomEvent.disableScrollPropagation(popupEl);
        }
        applySavedPopupZoom(popupEl);
      }
    }
  });

  state.map.on('popupclose', () => {
    document.body.classList.remove('has-active-popup');
    const searchContainer = document.getElementById('city-search-container');
    if (searchContainer) {
      searchContainer.classList.remove('search-hidden-by-popup');
    }
  });

  // Support Glisser-Déposer direct de fichiers GPX sur la carte
  const mapDiv = document.getElementById('map');
  mapDiv.addEventListener('dragover', (e) => e.preventDefault());
  mapDiv.addEventListener('drop', async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    let added = 0;
    for (const file of files) {
      if (file.name.toLowerCase().endsWith('.gpx')) {
        try {
          const text = await file.text();
          const parsed = parseGpxContent(text, file.name);
          addTrackToState(parsed);
          added++;
        } catch (err) {
          showToast(`Erreur GPX : ${err.message}`, 'error');
        }
      }
    }
    if (added > 0) {
      saveHikeSessionToStorage();
      fitAllTracks();
    }
  });
}

function setBaseLayer(layerKey) {
  if (!state.layers[layerKey]) return;

  if (state.layers[state.activeLayerName]) {
    state.map.removeLayer(state.layers[state.activeLayerName]);
  }

  state.layers[layerKey].addTo(state.map);
  state.activeLayerName = layerKey;

  // Maintenir le calque de pentes de montagne au-dessus
  if (state.layers.slopes && state.map.hasLayer(state.layers.slopes)) {
    state.layers.slopes.bringToFront();
  }

  const names = {
    ign: 'IGN TOP 25 France',
    ign_es: 'IGN España',
    uk_topo: 'UK Ordnance',
    swisstopo: 'Swisstopo',
    opentopo: 'OpenTopoMap',
    satellite: 'IGN Satellite',
    esri_satellite: 'Esri Satellite',
    osm: 'OSM Standard'
  };

  const label = document.getElementById('active-layer-label');
  if (label) label.textContent = names[layerKey] || 'Fond de Carte';

  document.querySelectorAll('.layer-opt-btn').forEach(btn => {
    const isThis = btn.getAttribute('data-layer') === layerKey;
    const check = btn.querySelector('.layer-check');
    if (isThis) {
      btn.classList.add('border-emerald-500', 'bg-emerald-600/25');
      btn.classList.remove('border-slate-700', 'bg-slate-800');
      if (check) check.classList.remove('hidden');
    } else {
      btn.classList.remove('border-emerald-500', 'bg-emerald-600/25');
      btn.classList.add('border-slate-700', 'bg-slate-800');
      if (check) check.classList.add('hidden');
    }
  });
}

// ============================================================================
// GESTION DU FOND ORDNANCE SURVEY UK (OFFICIEL OS DATA HUB & SECOURS OPENTOPO)
// ============================================================================
const DEFAULT_OS_API_KEY = 'E5c4VX6vG0L4FANTJzfnlocpeW8em8Km';

function initOrdnanceSurveyLayer() {
  const osKey = (localStorage.getItem('rando_os_api_key') || DEFAULT_OS_API_KEY).trim();
  if (state.layers.uk_topo && state.map && state.map.hasLayer(state.layers.uk_topo)) {
    state.map.removeLayer(state.layers.uk_topo);
  }

  if (osKey) {
    // Flux officiel Ordnance Survey Maps API (ZXY Web Mercator Outdoor 3857) avec secours OpenTopoMap transparent
    state.layers.uk_topo = L.tileLayer(
      `https://api.os.uk/maps/raster/v1/zxy/Outdoor_3857/{z}/{x}/{y}.png?key=${encodeURIComponent(osKey)}`,
      {
        maxZoom: 20,
        attribution: '&copy; <a href="https://www.ordnancesurvey.co.uk/" target="_blank">Ordnance Survey</a> (OS Maps Outdoor) & OpenTopoMap UK',
        updateWhenIdle: true,
        updateInterval: 150,
        keepBuffer: 1
      }
    );

    // Repli automatique dalle par dalle si la clé n'est pas activée sur le projet OS Data Hub
    state.layers.uk_topo.on('tileerror', function(error) {
      if (error && error.tile && error.coords) {
        const c = error.coords;
        error.tile.src = `https://a.tile.opentopomap.org/${c.z}/${c.x}/${c.y}.png`;
      }
    });
  } else {
    // Flux topographique OpenTopoMap UK (Secours gratuit sans clé)
    state.layers.uk_topo = L.tileLayer(
      'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 17,
        attribution: '&copy; <a href="https://www.ordnancesurvey.co.uk/" target="_blank">Ordnance Survey OpenData</a> & OpenTopoMap UK',
        subdomains: 'abc',
        updateWhenIdle: true,
        updateInterval: 150,
        keepBuffer: 1
      }
    );
  }

  if (state.activeLayerName === 'uk_topo' && state.map) {
    state.layers.uk_topo.addTo(state.map);
  }
}

function saveOrdnanceSurveyApiKey(key) {
  const cleanKey = (key || '').trim();
  if (cleanKey) {
    localStorage.setItem('rando_os_api_key', cleanKey);
    showToast('🔑 Clé Ordnance Survey enregistrée ! Fond OS Outdoor activé.', 'success');
  } else {
    localStorage.removeItem('rando_os_api_key');
    showToast('Mode libre OpenTopo UK activé (sans clé).', 'info');
  }
  initOrdnanceSurveyLayer();
  updateOsApiKeyUI();
}

function updateOsApiKeyUI() {
  const input = document.getElementById('os-api-key-input');
  const badge = document.getElementById('os-key-status-badge');
  const customKey = (localStorage.getItem('rando_os_api_key') || '').trim();
  const effectiveKey = customKey || DEFAULT_OS_API_KEY;
  if (input) input.value = effectiveKey;
  if (badge) {
    if (effectiveKey) {
      badge.textContent = '🟢 Clé OS Active (OS Maps Outdoor)';
      badge.className = 'text-[10px] font-black text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/40';
    } else {
      badge.textContent = '🌐 Mode Libre OpenTopo (Sans clé)';
      badge.className = 'text-[10px] font-black text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/40';
    }
  }
}

// ============================================================================
// AUTO-DÉTECTION DU PAYS ET COMMUTATION INTELLIGENTE DU FOND DE CARTE
// ============================================================================
function detectCountry(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
    return 'FR';
  }

  // 1. ROYAUME-UNI (UK : Angleterre, Écosse, Pays de Galles, Irlande du Nord)
  if (lat >= 49.8 && lat <= 60.9 && lon >= -8.6 && lon <= 1.8) {
    return 'UK';
  }

  // 2. SUISSE (CH)
  if (lat >= 45.8 && lat <= 47.85 && lon >= 5.95 && lon <= 10.5) {
    return 'CH';
  }

  // 3. ESPAGNE (ES)
  // Îles Canaries
  if (lat >= 27.0 && lat <= 29.8 && lon >= -18.5 && lon <= -13.0) return 'ES';
  // Îles Baléares (Majorque, Minorque, Ibiza, Formentera)
  if (lat >= 38.5 && lat <= 40.5 && lon >= 1.0 && lon <= 4.6) return 'ES';
  // Espagne Nord-Ouest (Galice, Asturies, Cantabrie)
  if (lat >= 41.8 && lat <= 43.9 && lon >= -9.5 && lon <= -1.8) return 'ES';
  // Espagne Nord-Est / Pyrénées espagnoles (Aragon, Catalogne, Navarre)
  if (lat >= 40.0 && lat <= 42.85 && lon >= -1.8 && lon <= 3.4) return 'ES';
  // Reste de l'Espagne continentale
  if (lat >= 35.8 && lat <= 42.0 && lon >= -9.5 && lon <= 3.5) {
    if (lon < -6.8 && lat >= 37.0 && lat <= 42.0) return 'OTHER'; // Portugal
    return 'ES';
  }

  // 4. FRANCE (FR)
  // DROM-COM
  if (lat >= -21.5 && lat <= -20.8 && lon >= 55.1 && lon <= 56.0) return 'FR'; // La Réunion
  if (lat >= 15.8 && lat <= 16.6 && lon >= -61.9 && lon <= -61.0) return 'FR'; // Guadeloupe
  if (lat >= 14.3 && lat <= 14.9 && lon >= -61.3 && lon <= -60.7) return 'FR'; // Martinique
  if (lat >= 2.0 && lat <= 6.0 && lon >= -55.0 && lon <= -51.0) return 'FR';   // Guyane
  if (lat >= -13.1 && lat <= -12.5 && lon >= 45.0 && lon <= 45.4) return 'FR'; // Mayotte
  // Corse
  if (lat >= 41.3 && lat <= 43.1 && lon >= 8.5 && lon <= 9.6) return 'FR';
  // France Métropolitaine
  if (lat >= 42.3 && lat <= 51.2 && lon >= -5.2 && lon <= 8.3) {
    return 'FR';
  }

  return 'OTHER';
}

function autoSelectMapLayerForCoords(lat, lon, reason = 'gps') {
  const country = detectCountry(lat, lon);
  const current = state.activeLayerName;

  if (country === 'UK') {
    if (current !== 'uk_topo' && current !== 'satellite') {
      setBaseLayer('uk_topo');
      const prefix = reason === 'gpx' ? '🇬🇧 Trace au Royaume-Uni' : '🇬🇧 Position au Royaume-Uni';
      showToast(`${prefix} : Fond UK Ordnance / Topo activé`, 'info');
    }
  } else if (country === 'ES') {
    if (current !== 'ign_es' && current !== 'satellite') {
      setBaseLayer('ign_es');
      const prefix = reason === 'gpx' ? '🇪🇸 Trace en Espagne' : '🇪🇸 Position en Espagne';
      showToast(`${prefix} : Fond IGN España (MTN Topo) activé`, 'info');
    }
  } else if (country === 'CH') {
    if (current !== 'swisstopo' && current !== 'satellite') {
      setBaseLayer('swisstopo');
      const prefix = reason === 'gpx' ? '🇨🇭 Trace en Suisse' : '🇨🇭 Position en Suisse';
      showToast(`${prefix} : Fond Swisstopo activé`, 'info');
    }
  } else if (country === 'FR') {
    if (current === 'ign_es' || current === 'uk_topo' || current === 'swisstopo') {
      setBaseLayer('ign');
      const prefix = reason === 'gpx' ? '🇫🇷 Trace en France' : '🇫🇷 Position en France';
      showToast(`${prefix} : Fond IGN TOP 25 France activé`, 'info');
    }
  } else {
    // Zone internationale (Italie, etc.)
    if (current === 'ign' || current === 'ign_es' || current === 'uk_topo' || current === 'swisstopo') {
      setBaseLayer('opentopo');
      const prefix = reason === 'gpx' ? '🏔️ Trace internationale' : '🏔️ Position internationale';
      showToast(`${prefix} : Fond OpenTopoMap activé`, 'info');
    }
  }
}

// ============================================================================
// CALCULS GÉODÉSIQUES & PARSING GPX OPTIMISÉ
// ============================================================================
function calculateDistance(lat1, lon1, lat2, lon2) {
  if (lat1 === null || lat1 === undefined || isNaN(lat1) ||
      lon1 === null || lon1 === undefined || isNaN(lon1) ||
      lat2 === null || lat2 === undefined || isNaN(lat2) ||
      lon2 === null || lon2 === undefined || isNaN(lon2)) {
    return 0;
  }
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function resolveGpxWaypointIconAndName(rawName, sym, type) {
  const nameStr = String(rawName || '').trim();
  const knownEmojis = ['💧', '🅿️', '⛰️', '⚠️', '🏕️', '⛺', '☕', '🚻', '📸', '🥾', '🌲', '🍽️', '🚩', '📍', '🚰', '⚡'];
  let matchedEmoji = null;
  let cleanName = nameStr;

  for (const em of knownEmojis) {
    if (nameStr.startsWith(em)) {
      matchedEmoji = em;
      const remainder = nameStr.slice(em.length).trim();
      if (remainder) cleanName = remainder;
      break;
    }
  }
  if (matchedEmoji) {
    return { icon: matchedEmoji, cleanName };
  }

  const haystack = `${sym || ''} ${type || ''} ${nameStr}`.toLowerCase();
  let icon = '📍';
  if (/water|eau|source|fontaine|drinking/.test(haystack)) icon = '💧';
  else if (/parking|stationnement/.test(haystack)) icon = '🅿️';
  else if (/summit|peak|sommet|\bcol\b|\bpic\b|belvédère|belvedere/.test(haystack)) icon = '⛰️';
  else if (/danger|warning|attention|prudence/.test(haystack)) icon = '⚠️';
  else if (/camp|bivouac|refuge|abri|cabane|gîte|gite/.test(haystack)) icon = '🏕️';
  else if (/restaurant|picnic|pique-nique|pause|café|cafe|auberge/.test(haystack)) icon = '☕';
  else if (/restroom|toilet|\bwc\b/.test(haystack)) icon = '🚻';
  else if (/scenic|view|vue|panorama|photo/.test(haystack)) icon = '📸';
  else if (/trailhead|départ|depart|start/.test(haystack)) icon = '🥾';
  else if (/forest|forêt|foret|bois/.test(haystack)) icon = '🌲';

  return { icon, cleanName };
}
window.resolveGpxWaypointIconAndName = resolveGpxWaypointIconAndName;

function parseGpxContent(xmlText, fileName) {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
  const trackId = 'track_' + Math.random().toString(36).substr(2, 9);

  const getXmlTagText = (parent, tagName) => {
    if (!parent) return '';
    if (typeof parent.getElementsByTagNameNS === 'function') {
      const els = parent.getElementsByTagNameNS('*', tagName);
      if (els && els.length > 0 && els[0].textContent) {
        return els[0].textContent.trim();
      }
    }
    const el = parent.querySelector ? parent.querySelector(tagName) : null;
    return (el && el.textContent) ? el.textContent.trim() : '';
  };

  let name = fileName.replace(/\.gpx$/i, '');
  const nameNode = xmlDoc.querySelector('trk > name') || xmlDoc.querySelector('metadata > name');
  if (nameNode && nameNode.textContent.trim()) {
    name = nameNode.textContent.trim();
  }

  // Extraction des waypoints (<wpt>)
  const wptNodes = (typeof xmlDoc.getElementsByTagNameNS === 'function')
    ? Array.from(xmlDoc.getElementsByTagNameNS('*', 'wpt'))
    : Array.from(xmlDoc.querySelectorAll('wpt'));

  const parsedWaypoints = [];
  wptNodes.forEach((wptEl, idx) => {
    const lat = parseFloat(wptEl.getAttribute('lat'));
    const lon = parseFloat(wptEl.getAttribute('lon'));
    if (isNaN(lat) || isNaN(lon)) return;

    const eleRaw = getXmlTagText(wptEl, 'ele');
    const eleVal = eleRaw ? parseFloat(eleRaw) : NaN;
    const rawWptName = getXmlTagText(wptEl, 'name') || `WP ${idx + 1}`;
    const sym = getXmlTagText(wptEl, 'sym');
    const wptType = getXmlTagText(wptEl, 'type');
    const rawDesc = getXmlTagText(wptEl, 'desc') || getXmlTagText(wptEl, 'cmt');
    const cleanDesc = rawDesc
      ? rawDesc.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240)
      : '';
    const { icon, cleanName } = resolveGpxWaypointIconAndName(rawWptName, sym, wptType);

    parsedWaypoints.push({
      id: `gpx_wpt_${trackId}_${idx}`,
      name: cleanName || `WP ${idx + 1}`,
      icon,
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      ele: !isNaN(eleVal) ? Math.round(eleVal) : 0,
      desc: cleanDesc,
      sym,
      source: 'gpx',
      trackId,
      trackName: name
    });
  });

  let trkpts = Array.from(xmlDoc.querySelectorAll('trkpt, rtept'));
  if (trkpts.length === 0 && typeof xmlDoc.getElementsByTagNameNS === 'function') {
    trkpts = Array.from(xmlDoc.getElementsByTagNameNS('*', 'trkpt'));
    if (trkpts.length === 0) {
      trkpts = Array.from(xmlDoc.getElementsByTagNameNS('*', 'rtept'));
    }
  }
  if (trkpts.length === 0 && parsedWaypoints.length === 0) {
    throw new Error('Aucun point de trace (<trkpt>, <rtept> ou <wpt>) trouvé dans ce fichier GPX.');
  }

  const totalRawPts = trkpts.length;
  const stepRatio = totalRawPts > MAX_POINTS_PER_TRACK ? Math.ceil(totalRawPts / MAX_POINTS_PER_TRACK) : 1;

  const rawPoints = [];
  let totalDistance = 0;
  let eleGain = 0;
  let minEle = Infinity;
  let maxEle = -Infinity;

  let prevLat = null;
  let prevLon = null;
  let prevEle = null;

  for (let i = 0; i < totalRawPts; i++) {
    const pt = trkpts[i];
    const lat = parseFloat(pt.getAttribute('lat'));
    const lon = parseFloat(pt.getAttribute('lon'));
    const eleText = getXmlTagText(pt, 'ele');
    const hasEle = eleText !== '';
    const ele = hasEle ? parseFloat(eleText) : 0;

    if (!isNaN(lat) && !isNaN(lon)) {
      if (prevLat !== null && prevLon !== null) {
        const dist = calculateDistance(prevLat, prevLon, lat, lon);
        totalDistance += dist;
        if (hasEle && !isNaN(ele) && prevEle !== null) {
          const diff = ele - prevEle;
          if (diff > 0.5) eleGain += diff;
        }
      }

      if (hasEle && !isNaN(ele)) {
        if (ele < minEle) minEle = ele;
        if (ele > maxEle) maxEle = ele;
      }

      if (i === 0 || i === (totalRawPts - 1) || (i % stepRatio === 0)) {
        rawPoints.push({
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          ele: Math.round(ele),
          distanceFromStart: Number(totalDistance.toFixed(2))
        });
      }

      prevLat = lat;
      prevLon = lon;
      prevEle = ele;
    }
  }

  return {
    id: trackId,
    name: name,
    points: rawPoints,
    waypoints: parsedWaypoints,
    totalDistance: totalDistance,
    eleGain: Math.round(eleGain),
    minEle: minEle === Infinity ? 0 : Math.round(minEle),
    maxEle: maxEle === -Infinity ? 0 : Math.round(maxEle),
    visible: true
  };
}

// ============================================================================
// GESTION DES JUSQU'À 5 TRACES GPX
// ============================================================================
function addTrackToState(track, options = {}) {
  if (!state.isOrganizer && !(options && options.fromRoomSync)) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    return false;
  }
  if (state.tracks.length >= MAX_TRACKS) {
    alert(`Limite de ${MAX_TRACKS} traces atteinte. Supprimez une trace pour en ajouter une autre.`);
    return false;
  }

  const colorIndex = state.tracks.length % TRACK_COLORS.length;
  track.color = TRACK_COLORS[colorIndex];

  if (Array.isArray(track.waypoints) && track.waypoints.length > 0) {
    state.waypointsVisible = true;
  }

  state.tracks.push(track);
  renderTrackOnMap(track);
  renderAllWaypoints();
  renderQuickTracksBar();
  fitAllTracks();
  saveHikeSessionToStorage();
  updateProfileUI(); // Met à jour le sélecteur de trace

  // Auto-détection du pays de la trace GPX
  if (track.points && track.points.length > 0) {
    const p0 = track.points[0];
    autoSelectMapLayerForCoords(p0.lat, p0.lon, 'gpx');
  } else if (track.waypoints && track.waypoints.length > 0) {
    const w0 = track.waypoints[0];
    autoSelectMapLayerForCoords(w0.lat, w0.lon, 'gpx');
  }

  const wpSuffix = (Array.isArray(track.waypoints) && track.waypoints.length > 0)
    ? ` • ${track.waypoints.length} WP`
    : '';
  showToast(`Trace ajoutée : ${track.name} (${track.totalDistance.toFixed(1)} km${wpSuffix})`, 'success');

  // Synchroniser immédiatement la trace avec tous les invités du salon
  clearTrackSyncRetries();
  pendingTrackRequestFromInvite = null;
  publishSyncTracks();

  return true;
}

function renderTrackOnMap(track) {
  const layerGroup = L.layerGroup();
  const latlngs = Array.isArray(track.points) ? track.points.map(p => [p.lat, p.lon]) : [];

  if (latlngs.length > 0) {
    const borderPolyline = L.polyline(latlngs, {
      color: '#0f172a',
      weight: 8,
      opacity: 0.85,
      smoothFactor: 1.2,
      lineCap: 'round',
      lineJoin: 'round'
    });

    const mainPolyline = L.polyline(latlngs, {
      color: track.color.hex,
      weight: 6,
      opacity: 0.98,
      smoothFactor: 1.2,
      lineCap: 'round',
      lineJoin: 'round'
    });

    mainPolyline.bindPopup(`
    <div class="space-y-2.5 p-1 min-w-[260px] max-w-[320px] overflow-hidden box-border">
      <!-- Barre de déplacement & Zoom de la fenêtre popup -->
      <div class="popup-drag-bar flex items-center justify-between text-[11px] font-bold text-slate-300">
        <span class="flex items-center gap-1.5 cursor-grab shrink-0">
          <span class="text-emerald-400 font-mono text-sm leading-none">⠿</span>
          <span class="font-black text-slate-100">Déplacer</span>
        </span>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="adjustPopupZoom(this, -0.15)" class="popup-zoom-btn" title="Réduire la taille">A-</button>
          <span class="popup-zoom-level-badge text-[10px] font-mono text-emerald-400 px-1 font-black">100%</span>
          <button type="button" onclick="adjustPopupZoom(this, 0.15)" class="popup-zoom-btn" title="Agrandir la taille">A+</button>
        </div>
        <span class="text-[10px] text-slate-400 uppercase tracking-wider font-semibold truncate hidden sm:inline">Trace</span>
      </div>

      <div class="flex items-center gap-2.5 pb-2 border-b-2 border-slate-700">
        <span class="w-5 h-5 rounded-full shadow-lg shrink-0 border-2 border-white" style="background-color: ${track.color.hex}"></span>
        <h4 class="font-black text-base sm:text-lg text-white truncate leading-tight flex-1 min-w-0" title="${track.name}">${track.name}</h4>
      </div>
      <div class="grid grid-cols-2 gap-2 text-sm text-slate-200">
        <div class="bg-slate-900/90 p-2 sm:p-2.5 rounded-2xl border border-slate-800 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] font-bold text-slate-400 block uppercase tracking-wide truncate">Distance</span>
          <b class="text-white text-sm sm:text-base mt-0.5 font-mono truncate">${track.totalDistance.toFixed(1)} km</b>
        </div>
        <div class="bg-slate-900/90 p-2 sm:p-2.5 rounded-2xl border border-slate-800 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] font-bold text-slate-400 block uppercase tracking-wide truncate">Dénivelé +</span>
          <b class="text-emerald-400 text-sm sm:text-base mt-0.5 font-mono truncate">+${track.eleGain} m</b>
        </div>
        <div class="bg-slate-900/90 p-2 sm:p-2.5 rounded-2xl border border-slate-800 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] font-bold text-slate-400 block uppercase tracking-wide truncate">Alt. Min</span>
          <b class="text-white text-sm sm:text-base mt-0.5 font-mono truncate">${track.minEle} m</b>
        </div>
        <div class="bg-slate-900/90 p-2 sm:p-2.5 rounded-2xl border border-slate-800 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] font-bold text-slate-400 block uppercase tracking-wide truncate">Alt. Max</span>
          <b class="text-white text-sm sm:text-base mt-0.5 font-mono truncate">${track.maxEle} m</b>
        </div>
      </div>
      <button onclick="openElevationDrawer('${track.id}')" class="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl active:scale-95 transition">
        <span>📈 Profil Altimétrique</span>
      </button>
    </div>
  `);

    // Clic sur la trace : passer au tout premier plan pour faciliter la lecture
    mainPolyline.on('click', () => {
      if (track._borderPolyline) track._borderPolyline.bringToFront();
      mainPolyline.bringToFront();
    });

    track._borderPolyline = borderPolyline;
    track._mainPolyline = mainPolyline;

    layerGroup.addLayer(borderPolyline);
    layerGroup.addLayer(mainPolyline);
  } else {
    track._borderPolyline = null;
    track._mainPolyline = null;
  }

  // Marqueur Départ GÉANT
  if (track.points.length > 0) {
    const startPt = track.points[0];
    const startIcon = L.divIcon({
      className: 'start-marker',
      html: `<div class="w-11 h-11 rounded-full bg-emerald-500 border-3 border-white flex items-center justify-center text-sm font-black text-white shadow-2xl">D</div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });
    const startMarker = L.marker([startPt.lat, startPt.lon], { icon: startIcon }).bindTooltip(`Départ : ${track.name}`, { direction: 'top' });
    layerGroup.addLayer(startMarker);
  }

  // Marqueur Arrivée GÉANT
  if (track.points.length > 1) {
    const endPt = track.points[track.points.length - 1];
    const endIcon = L.divIcon({
      className: 'end-marker',
      html: `<div class="w-11 h-11 rounded-full bg-slate-900 border-3 border-white flex items-center justify-center text-xl font-black text-white shadow-2xl">🏁</div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });
    const endMarker = L.marker([endPt.lat, endPt.lon], { icon: endIcon }).bindTooltip(`Arrivée : ${track.name}`, { direction: 'top' });
    layerGroup.addLayer(endMarker);
  }

  if (track.visible) {
    layerGroup.addTo(state.map);
  }

  state.trackLayers.set(track.id, layerGroup);
  updateAllTrackOffsets();
}

/**
 * Ajuste les décalages parallèles (offsets) de toutes les traces visibles.
 * Permet d'afficher côte-à-côte les parcours ayant des tronçons communs sans qu'aucun ne soit masqué.
 */
function updateAllTrackOffsets() {
  const visibleTracks = (state.tracks || []).filter(t => t.visible);
  const total = visibleTracks.length;
  // Décalage en pixels entre tracés parallèles pour rendre tous les tronçons communs visibles
  const step = 4.5;

  visibleTracks.forEach((t, index) => {
    const offset = total <= 1 ? 0 : (index - (total - 1) / 2) * step;
    if (t._borderPolyline && typeof t._borderPolyline.setOffset === 'function') {
      t._borderPolyline.setOffset(offset);
    }
    if (t._mainPolyline && typeof t._mainPolyline.setOffset === 'function') {
      t._mainPolyline.setOffset(offset);
    }
  });
}

// ============================================================================
// GESTION ET CHARGEMENT DES FICHIERS GPX (COMPATIBLE NATIVE & WEB)
// ============================================================================
function readTextFromFile(file) {
  return new Promise((resolve, reject) => {
    if (typeof file.text === 'function') {
      file.text().then(resolve).catch(() => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Lecture du fichier impossible'));
        reader.readAsText(file);
      });
    } else {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Lecture du fichier impossible'));
      reader.readAsText(file);
    }
  });
}

async function handleGpxFileInput(inputEl) {
  if (!state.isOrganizer) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    if (inputEl) { try { inputEl.value = ''; } catch (e) {} }
    return;
  }
  if (!inputEl) return;
  const files = Array.from(inputEl.files || []);
  if (!files.length) return;
  let countAdded = 0;
  for (const file of files) {
    if (state.tracks.length >= MAX_TRACKS) {
      alert(`Limite de ${MAX_TRACKS} traces GPX atteinte.`);
      break;
    }
    try {
      const text = await readTextFromFile(file);
      const parsed = parseGpxContent(text, file.name);
      addTrackToState(parsed);
      countAdded++;
    } catch (err) {
      console.error(`Erreur import GPX (${file.name}):`, err);
      alert(`Erreur dans ${file.name} : ${err.message}`);
    }
  }
  try {
    inputEl.value = '';
  } catch (err) {}
  if (countAdded > 0) {
    saveHikeSessionToStorage();
    fitAllTracks();
    renderTracksModalContent();
    renderQuickTracksBar();
  }
}
window.handleGpxFileInput = handleGpxFileInput;

function triggerGpxPicker(e) {
  if (!state.isOrganizer) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    return;
  }
  const input = document.getElementById('gpx-file-input') || document.getElementById('gpx-file-input-empty');
  if (input) {
    try {
      input.value = '';
    } catch (err) {}
    input.click();
  }
}
window.triggerGpxPicker = triggerGpxPicker;

// ============================================================================
// SYNCHRONISATION DES TRACES GPX AVEC LES INVITÉS QR CODE (COMPRESSION MQTT)
// ============================================================================
function prepareTracksForMqtt(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const maxPtsPerTrack = Math.min(750, Math.max(200, Math.floor(750 / Math.max(1, tracks.length))));
  return tracks.map(t => {
    normalizeTrackMetrics(t);
    let pts = Array.isArray(t.points) ? t.points : [];
    // Sous-échantillonnage adaptatif selon le nombre de traces pour rester compact en MQTT
    if (pts.length > maxPtsPerTrack) {
      const step = Math.ceil(pts.length / maxPtsPerTrack);
      pts = pts.filter((_, idx) => idx % step === 0 || idx === pts.length - 1);
    }
    return {
      id: t.id,
      name: t.name,
      totalDistance: t.totalDistance,
      eleGain: Math.round(t.eleGain || 0),
      minEle: Math.round(t.minEle || 0),
      maxEle: Math.round(t.maxEle || 0),
      color: t.color,
      points: pts.map(p => ({
        lat: Number(Number(p.lat).toFixed(5)),
        lon: Number(Number(p.lon).toFixed(5)),
        ele: Math.round(Number(p.ele) || 0),
        distanceFromStart: Number((Number(p.distanceFromStart) || 0).toFixed(2))
      })),
      waypoints: Array.isArray(t.waypoints)
        ? t.waypoints.slice(0, 100).map(w => ({
            id: w.id,
            name: w.name,
            icon: w.icon,
            lat: Number(w.lat.toFixed(5)),
            lon: Number(w.lon.toFixed(5)),
            ele: Math.round(w.ele || 0),
            desc: (w.desc || '').slice(0, 120),
            source: 'gpx',
            trackId: t.id,
            trackName: t.name
          }))
        : []
    };
  });
}
window.prepareTracksForMqtt = prepareTracksForMqtt;

let lastSyncTracksMeta = { room: '', idsKey: '', peerId: '', sentAt: 0 };

function publishSyncTracks(options = {}) {
  if (!state.tracks || state.tracks.length === 0) return false;
  const roomNorm = sanitizeRoomCode(state.roomCode) || 'RANDO-2026';
  const peerId = (options && options.peerId) ? String(options.peerId) : '';
  const idsKey = state.tracks
    .map(t => `${t.id}:${(t.color && t.color.hex) || ''}:${Math.round(t.eleGain || 0)}`)
    .join('|');
  const now = Date.now();
  const coalesceMs = Number(options && options.coalesceMs) || 0;

  if (!(options && options.forceSync) && coalesceMs > 0 && peerId &&
      lastSyncTracksMeta.room === roomNorm &&
      lastSyncTracksMeta.idsKey === idsKey &&
      lastSyncTracksMeta.peerId === peerId &&
      (now - lastSyncTracksMeta.sentAt) < coalesceMs) {
    return false;
  }

  const compactTracks = prepareTracksForMqtt(state.tracks);
  const payload = {
    type: 'sync_tracks',
    from: state.myUser.id,
    tracks: compactTracks
  };
  if (options && options.forceSync) {
    payload.forceSync = true;
  }
  publishMessage(payload);
  if (peerId) {
    lastSyncTracksMeta = { room: roomNorm, idsKey, peerId, sentAt: now };
  }
  return true;
}
window.publishSyncTracks = publishSyncTracks;

function broadcastTracksToRoom() {
  if (!state.isOrganizer) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    return;
  }
  if ((!state.tracks || state.tracks.length === 0) && (!state.waypoints || state.waypoints.length === 0)) {
    showToast("⚠️ Aucun parcours GPX ni repère à diffuser.", "warn");
    return;
  }
  if (state.tracks && state.tracks.length > 0) {
    publishSyncTracks({ forceSync: true });
  }
  if (state.waypoints && state.waypoints.length > 0) {
    state.waypoints.forEach(wpt => {
      publishMessage({
        type: "share_waypoint",
        waypoint: wpt
      });
    });
  }
  showToast("📡 Données et repères diffusés au groupe !", "success");
}
window.broadcastTracksToRoom = broadcastTracksToRoom;

function requestTracksFromRoom(options = {}) {
  const silent = !!(options && options.silent);
  publishMessage({
    type: 'request_tracks',
    from: state.myUser.id,
    requesterName: state.myUser.name
  });
  if (!silent) {
    showToast('📥 Demande de parcours envoyée au groupe...', 'info');
  }
}
window.requestTracksFromRoom = requestTracksFromRoom;

// ============================================================================
// GESTIONNAIRE DES PARCOURS & TRACES GPX (MODALE & SÉLECTEUR HEADER)
// ============================================================================
function openTracksModal() {
  const modal = document.getElementById('tracks-modal');
  if (!modal) return;
  // Caler fermement en haut sans déplacement (drag & drop désactivé pour fluidité tactile)
  modal.style.transform = '';
  delete modal.dataset.interactiveActive;
  const innerCard = modal.querySelector('div');
  if (innerCard) {
    innerCard.style.transform = '';
    innerCard.style.left = '';
    innerCard.style.top = '';
    innerCard.style.cursor = 'default';
    innerCard.classList.remove('draggable-header-handle');
    delete innerCard.dataset.dragX;
    delete innerCard.dataset.dragY;
    delete innerCard.dataset.interactiveActive;
  }
  try { syncNativeRecordedPoints(); } catch (e) {}
  renderTracksModalContent();
  renderTrackAdBanner();
  updateRecorderUI();
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  bringWindowToFront(modal);
  pushModalState('tracks-modal');
  const bodyEl = document.getElementById('tracks-modal-body');
  if (bodyEl) bodyEl.scrollTop = 0;
}

function closeTracksModal() {
  const modal = document.getElementById('tracks-modal');
  if (modal) modal.classList.add('hidden');
}

// ============================================================================
// GESTIONNAIRE DES FONDS DE CARTE (MODALE & SÉLECTEUR HEADER)
// ============================================================================
function openLayerModal() {
  const layerModal = document.getElementById('layer-modal');
  if (!layerModal) return;
  if (typeof updateOsApiKeyUI === 'function') updateOsApiKeyUI();
  layerModal.classList.remove('hidden');
  layerModal.style.display = 'flex';
  bringWindowToFront(layerModal);
  pushModalState('layer-modal');
}

function closeLayerModal() {
  const layerModal = document.getElementById('layer-modal');
  if (layerModal) layerModal.classList.add('hidden');
}

function renderQuickTracksBar() {
  // 1. Mettre à jour le sélecteur de trace compact dans le Header
  const headerDot = document.getElementById('header-track-dot');
  const headerLabel = document.getElementById('header-track-label');

  if (headerLabel && headerDot) {
    if (state.tracks.length === 0) {
      headerDot.style.backgroundColor = '#94a3b8';
      headerLabel.textContent = state.isOrganizer ? '+ Traces (0)' : 'Traces (0)';
    } else if (state.tracks.length === 1) {
      headerDot.style.backgroundColor = state.tracks[0].color.hex || '#10b981';
      headerLabel.textContent = `${state.tracks[0].name} (${state.tracks[0].totalDistance.toFixed(1)} km)`;
    } else {
      headerDot.style.backgroundColor = state.tracks[0].color.hex || '#10b981';
      headerLabel.textContent = `${state.tracks.length} Traces (${state.tracks[0].name}...)`;
    }
  }

  // 2. Mettre à jour le contenu de la modale de gestion des traces
  renderTracksModalContent();
}

function renderTracksModalContent() {
  const list = document.getElementById('tracks-modal-list');
  const countLabel = document.getElementById('tracks-modal-count-label');
  const adminActions = document.getElementById('tracks-modal-admin-actions');
  const clearBtn = document.getElementById('tracks-modal-clear-btn');
  const guestBanner = document.getElementById('tracks-modal-guest-banner');
  const broadcastBtn = document.getElementById('btn-broadcast-tracks');
  const requestBtn = document.getElementById('btn-request-tracks');

  if (countLabel) {
    countLabel.textContent = `${state.tracks.length} parcours chargé(s) (max ${MAX_TRACKS})`;
  }

  if (guestBanner) {
    guestBanner.classList.toggle('hidden', Boolean(state.isOrganizer));
  }
  if (broadcastBtn) {
    broadcastBtn.classList.toggle('hidden', !state.isOrganizer);
  }
  if (requestBtn) {
    requestBtn.classList.toggle('col-span-2', !state.isOrganizer);
  }

  if (adminActions) {
    if (state.isOrganizer && state.tracks.length > 0 && state.tracks.length < MAX_TRACKS) {
      adminActions.classList.remove('hidden');
    } else {
      adminActions.classList.add('hidden');
    }
  }

  if (clearBtn) {
    if (state.isOrganizer && state.tracks.length > 0) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }

  if (!list) return;

  if (state.tracks.length === 0) {
    list.innerHTML = `
      <div class="text-center py-8 px-4 bg-slate-800/60 rounded-3xl border border-slate-700/80 text-slate-300 text-sm flex flex-col items-center gap-3 shadow-inner">
        <div class="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center shadow-inner text-2xl">
          🗺️
        </div>
        <div>
          <div class="font-black text-white text-base">Aucun parcours GPX chargé</div>
          <div class="text-xs text-slate-400 mt-1 font-semibold">
            ${state.isOrganizer ? 'Chargez 1 à 5 fichiers GPX pour vos différents groupes de marcheurs.' : 'En attente de la transmission des parcours de la randonnée...'}
          </div>
        </div>
        ${state.isOrganizer ? `
          <button type="button" id="load-first-gpx-btn" onclick="triggerGpxPicker(event)" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg active:scale-95 transition cursor-pointer">
            <i data-lucide="upload-cloud" class="w-5 h-5 pointer-events-none"></i>
            <span class="pointer-events-none">📂 Charger un fichier GPX</span>
          </button>
        ` : ''}
      </div>
    `;
    lucide.createIcons();
    return;
  }

  list.innerHTML = state.tracks.map((track) => `
    <div class="track-card-item ${track.visible ? 'is-visible-track' : 'is-hidden-track'} p-4 shadow-xl flex flex-col gap-3">
      <!-- Ligne 1 : Pastille Cliquable, Nom, Métadonnées et Statut -->
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <!-- Pastille de couleur interactive : clic pour faire défiler les couleurs -->
          <button type="button" onclick="cycleTrackColor('${track.id}')" class="relative group p-1 rounded-2xl bg-slate-800 hover:bg-slate-700 border-2 border-slate-600 hover:border-white transition active:scale-90 shrink-0 shadow-md" title="Cliquer pour changer la couleur de cette trace (${track.color.name || 'Couleur'})">
            <span class="w-6 h-6 rounded-full border-2 border-white block shadow" style="background-color: ${track.color.hex};"></span>
            <span class="absolute -bottom-1 -right-1 w-4 h-4 bg-slate-900 border border-slate-600 rounded-full flex items-center justify-center text-[9px] shadow">🎨</span>
          </button>
          <div class="min-w-0 flex-1">
            <div class="font-black text-white text-base truncate leading-tight">${track.name}</div>
            <div class="flex items-center flex-wrap gap-2 mt-1 text-xs">
              <span class="font-mono font-black text-emerald-400 bg-emerald-950/80 border border-emerald-500/40 px-2 py-0.5 rounded-lg">${track.totalDistance.toFixed(1)} km</span>
              <span class="font-mono font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded-lg">+${Math.round(track.eleGain || 0)}m D+</span>
              ${(Array.isArray(track.waypoints) && track.waypoints.length > 0) ? `<span class="font-mono font-bold text-amber-300 bg-amber-950/70 border border-amber-500/40 px-2 py-0.5 rounded-lg">📍 ${track.waypoints.length} WP</span>` : ''}
              <span class="text-slate-400 text-[11px] font-bold">(${track.color.name || 'Couleur'})</span>
            </div>
          </div>
        </div>

        <button onclick="toggleTrackVisibility('${track.id}')" class="px-3 py-1.5 rounded-xl ${track.visible ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50' : 'bg-slate-800 text-slate-400 border border-slate-700'} text-xs font-black transition active:scale-95 shrink-0" title="Afficher ou masquer cette trace sur la carte">
          ${track.visible ? '👁️ Visible' : '🙈 Masquée'}
        </button>
      </div>

      <!-- Ligne 2 : Sélecteur direct de couleur (Palette 10 teintes Outdoor) -->
      <div class="flex items-center gap-1.5 pt-2 pb-1 border-t border-slate-800/80 overflow-x-auto">
        <span class="text-[10px] text-slate-400 font-black uppercase shrink-0">Couleur :</span>
        <div class="flex items-center gap-1.5 shrink-0">
          ${TRACK_COLORS.map(c => `
            <button type="button" onclick="setTrackColor('${track.id}', '${c.hex}')" class="w-6 h-6 rounded-full border-2 ${track.color.hex.toLowerCase() === c.hex.toLowerCase() ? 'border-white scale-110 ring-2 ring-emerald-400 shadow-lg' : 'border-slate-700 opacity-75 hover:opacity-100 hover:scale-110'} transition active:scale-90 shrink-0" style="background-color: ${c.hex};" title="Choisir la couleur ${c.name}">
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Ligne 3 : Actions Rapides -->
      <div class="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
        <button onclick="zoomToTrack('${track.id}'); closeTracksModal();" class="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-blue-300 hover:text-white font-black text-xs flex items-center justify-center gap-1.5 border border-slate-700 transition active:scale-95" title="Centrer la carte sur cette trace">
          <i data-lucide="maximize" class="w-4 h-4 text-blue-400"></i>
          <span>Centrer</span>
        </button>
        <button onclick="openElevationDrawer('${track.id}'); closeTracksModal();" class="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-emerald-300 hover:text-white font-black text-xs flex items-center justify-center gap-1.5 border border-slate-700 transition active:scale-95" title="Voir le profil altimétrique">
          <i data-lucide="bar-chart-2" class="w-4 h-4 text-emerald-400"></i>
          <span>Dénivelé</span>
        </button>
        ${state.isOrganizer ? `
          <button onclick="removeTrack('${track.id}')" class="py-2 px-2 rounded-xl bg-red-950/40 hover:bg-red-900/60 text-red-300 hover:text-white font-black text-xs flex items-center justify-center gap-1.5 border border-red-500/40 transition active:scale-95" title="Supprimer cette trace">
            <i data-lucide="trash-2" class="w-4 h-4 text-red-400"></i>
            <span>Supprimer</span>
          </button>
        ` : `
          <button onclick="zoomToTrack('${track.id}'); closeTracksModal();" class="py-2 px-2 rounded-xl bg-slate-800/80 text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-700">
            <span>Trace active</span>
          </button>
        `}
      </div>
    </div>
  `).join('');

  lucide.createIcons();
}

// ============================================================================
// ENREGISTREUR DE TRACE GPS EN DIRECT (TRACK RECORDER & EXPORT GPX 1.1)
// ============================================================================
const MAX_RECORDING_ACCURACY_METERS = 25;
const MAX_GROUP_RECORDING_ACCURACY_METERS = 35;
const GROUP_SEGMENT_GAP_MS = 180000; // 3 min de coupure réseau => nouveau <trkseg>
const MAX_RECORDING_SPEED_KMH = 22;
const RECORDING_ELE_HYSTERESIS_M = 4.0;
let recorderTimerInterval = null;
let lastGroupStorageSaveTime = 0;

/** Retourne la liste des traces de groupe enregistrées (>= 1 point), triée par prénom. */
function getRecordedGroupTrackList() {
  const mapObj = (state.recording && state.recording.groupTracks && typeof state.recording.groupTracks === 'object')
    ? state.recording.groupTracks
    : {};
  return Object.values(mapObj)
    .filter(gt => gt && Array.isArray(gt.points) && gt.points.length > 0)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
}

/** Change le mode d'enregistrement ('self' ou 'group'). Mode 'group' réservé à l'Organisateur. */
function setRecordingMode(mode) {
  if (!state.recording) return;
  if (mode === 'group' && !state.isOrganizer) {
    state.recording.mode = 'self';
    showToast('🔒 Mode Tout le groupe réservé à l\'Organisateur', 'info');
    updateRecorderUI();
    return;
  }
  state.recording.mode = (mode === 'group') ? 'group' : 'self';
  if (state.recording.mode === 'group' && state.recording.isActive && !state.recording.isPaused) {
    seedConnectedGroupTracks(false);
  }
  updateRecorderUI();
  saveRecordedTrackToStorage();
}

/** Enregistre un point MQTT d'un autre randonneur (sans jamais dessiner de polyligne sur la carte). */
function addPointToGroupRecordedTrack(user, options = {}) {
  if (!state.isOrganizer || !state.recording || state.recording.mode !== 'group') return false;
  if (!state.recording.isActive || state.recording.isPaused) return false;
  if (!user || !user.id || (state.myUser && user.id === state.myUser.id)) return false;

  const lat = Number(user.lat);
  const lon = Number(user.lon);
  if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return false;

  const acc = (typeof user.accuracy === 'number' && !isNaN(user.accuracy)) ? user.accuracy : null;
  if (acc !== null && acc > MAX_GROUP_RECORDING_ACCURACY_METERS) return false;

  if (!state.recording.groupTracks || typeof state.recording.groupTracks !== 'object') {
    state.recording.groupTracks = {};
  }
  const existingKeys = Object.keys(state.recording.groupTracks);
  if (!state.recording.groupTracks[user.id] && existingKeys.length >= (MAX_USERS - 1)) {
    return false;
  }

  let entry = state.recording.groupTracks[user.id];
  if (!entry) {
    entry = {
      id: user.id,
      name: user.name || 'Marcheur',
      color: user.color || '#38bdf8',
      icon: user.icon || '🥾',
      points: [],
      totalDistance: 0,
      eleGain: 0,
      eleLoss: 0,
      lastPoint: null,
      pendingSegmentBreak: false
    };
    state.recording.groupTracks[user.id] = entry;
  } else {
    if (user.name) entry.name = user.name;
    if (user.color) entry.color = user.color;
    if (user.icon) entry.icon = user.icon;
  }

  const opts = (options && typeof options === 'object') ? options : {};
  const ts = (typeof opts.timestamp === 'number' && !isNaN(opts.timestamp))
    ? opts.timestamp
    : ((typeof user.lastSeen === 'number' && !isNaN(user.lastSeen)) ? user.lastSeen : Date.now());
  const prev = entry.lastPoint;
  const isSegBreak = Boolean((opts.segBreak || entry.pendingSegmentBreak || (prev && (ts - prev.time) > GROUP_SEGMENT_GAP_MS)) && entry.points.length > 0);

  if (prev && !isSegBreak) {
    if (Math.abs(ts - (prev.time || 0)) < 1500) return false;
    const distKm = calculateDistance(prev.lat, prev.lon, lat, lon);
    const minStepKm = Math.max(0.004, acc !== null ? (acc * 0.45) / 1000 : 0.005);
    if (distKm < minStepKm) return false;
    const dtSec = (ts - (prev.time || ts)) / 1000;
    if (dtSec > 0 && dtSec < 120 && (distKm / (dtSec / 3600)) > MAX_RECORDING_SPEED_KMH) return false;
  }

  const eleVal = (typeof user.ele === 'number' && !isNaN(user.ele)) ? Math.round(user.ele * 10) / 10 : null;
  const pt = {
    lat,
    lon,
    ele: eleVal,
    rawEle: eleVal,
    time: ts,
    src: 'mqtt'
  };
  if (acc !== null) pt.acc = acc;
  if (isSegBreak) {
    pt.segBreak = true;
  }
  entry.pendingSegmentBreak = false;
  entry.points.push(pt);

  const recomputed = recomputeRecordedTrackMetrics(entry.points);
  entry.points = recomputed.points;
  entry.totalDistance = recomputed.totalDistance;
  entry.eleGain = recomputed.eleGain;
  entry.eleLoss = recomputed.eleLoss;
  entry.lastPoint = recomputed.lastPoint;

  updateRecorderUI();
  const now = Date.now();
  if (now - lastGroupStorageSaveTime >= 3000) {
    lastGroupStorageSaveTime = now;
    saveRecordedTrackToStorage();
  }
  return true;
}

/** Amorçage initial / reprise après pause de tous les randonneurs déjà connectés. */
function seedConnectedGroupTracks(markSegmentBreak = false) {
  if (!state.isOrganizer || !state.recording || state.recording.mode !== 'group') return;
  if (markSegmentBreak && state.recording.groupTracks && typeof state.recording.groupTracks === 'object') {
    Object.values(state.recording.groupTracks).forEach(entry => {
      if (entry && Array.isArray(entry.points) && entry.points.length > 0) {
        entry.pendingSegmentBreak = true;
      }
    });
  }
  const now = Date.now();
  if (state.otherUsers && typeof state.otherUsers.values === 'function') {
    for (const u of state.otherUsers.values()) {
      if (u && (!u.lastSeen || (now - u.lastSeen < GROUP_SEGMENT_GAP_MS))) {
        addPointToGroupRecordedTrack(u, { segBreak: markSegmentBreak });
      }
    }
  }
}

/**
 * Estime l'ondulation du géoïde EGM96 (h_ellipsoïde - H_MSL, en mètres) en Europe de l'Ouest
 * via une grille bilinéaire 4x4 calibrée pour la France métropolitaine.
 */
function estimateGeoidUndulationMeters(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return 0;
  if (lat < 35.0 || lat > 60.0 || lon < -11.0 || lon > 20.0) return 0;
  const lats = [41.0, 44.5, 48.0, 51.5];
  const lons = [-5.0, 0.0, 5.0, 10.0];
  const grid = [
    [51.0, 49.0, 48.0, 47.0], // 41.0°N
    [50.4, 48.6, 48.5, 49.8], // 44.5°N
    [50.6, 45.4, 44.6, 47.6], // 48.0°N
    [52.0, 44.2, 43.5, 42.0]  // 51.5°N
  ];
  const cLat = Math.max(lats[0], Math.min(lats[lats.length - 1], lat));
  const cLon = Math.max(lons[0], Math.min(lons[lons.length - 1], lon));
  let i = 0;
  while (i < lats.length - 2 && cLat > lats[i + 1]) i++;
  let j = 0;
  while (j < lons.length - 2 && cLon > lons[j + 1]) j++;
  const ty = (cLat - lats[i]) / (lats[i + 1] - lats[i]);
  const tx = (cLon - lons[j]) / (lons[j + 1] - lons[j]);
  const n00 = grid[i][j], n01 = grid[i][j + 1];
  const n10 = grid[i + 1][j], n11 = grid[i + 1][j + 1];
  const top = (1 - tx) * n00 + tx * n01;
  const bot = (1 - tx) * n10 + tx * n11;
  return Math.round(((1 - ty) * top + ty * bot) * 10) / 10;
}

function applyOfflineGeoidIfNeeded(ele, lat, lon, msl) {
  if (typeof ele !== 'number' || isNaN(ele)) return null;
  if (msl === false) {
    return Math.round((ele - estimateGeoidUndulationMeters(lat, lon)) * 10) / 10;
  }
  return Math.round(ele * 10) / 10;
}

/** Découpe les points enregistrés en segments multi-polylignes selon segBreak (pause/reprise). */
function buildRecordedTrackSegments(points) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const segments = [];
  let current = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!pt || typeof pt.lat !== 'number' || typeof pt.lon !== 'number' || isNaN(pt.lat) || isNaN(pt.lon)) continue;
    if (pt.segBreak && current.length > 0) {
      segments.push(current);
      current = [];
    }
    current.push([pt.lat, pt.lon]);
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

/** Recale les altitudes d'une trace en France métropolitaine sur le MNT officiel IGN (data.geopf.fr). */
async function recalibrateRecordedTrackWithIgnMnt(points, options = {}) {
  if (!Array.isArray(points) || points.length === 0) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (typeof fetch !== 'function') return false;

  const isLocalHost = (typeof window !== 'undefined' && window.location &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));
  if (isLocalHost && !options.forceIgnMnt) return false;

  // Vérifier que les points sont dans l'emprise France métropolitaine
  const inMetroFrance = points.every(p =>
    p && typeof p.lat === 'number' && typeof p.lon === 'number' &&
    p.lat >= 41.0 && p.lat <= 51.5 && p.lon >= -5.5 && p.lon <= 10.0
  );
  if (!inMetroFrance) return false;

  const chunkSize = 250;
  const newElevations = new Array(points.length).fill(null);
  let validCount = 0;

  for (let start = 0; start < points.length; start += chunkSize) {
    const chunk = points.slice(start, start + chunkSize);
    const lonsParam = chunk.map(p => Number(p.lon).toFixed(6)).join('|');
    const latsParam = chunk.map(p => Number(p.lat).toFixed(6)).join('|');
    const body = `lon=${encodeURIComponent(lonsParam)}&lat=${encodeURIComponent(latsParam)}&resource=ign_rge_alti_wld&zonly=true`;

    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 1500) : null;
    try {
      const resp = await fetch('https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: controller ? controller.signal : undefined
      });
      if (!resp || !resp.ok) return false;
      const json = await resp.json();
      const arr = json && Array.isArray(json.elevations) ? json.elevations : null;
      if (!arr || arr.length !== chunk.length) return false;
      for (let k = 0; k < arr.length; k++) {
        const entry = arr[k];
        const z = (typeof entry === 'number') ? entry : (entry && typeof entry.z === 'number' ? entry.z : NaN);
        if (typeof z === 'number' && !isNaN(z) && z > -500 && z < 9000) {
          newElevations[start + k] = Math.round(z * 10) / 10;
          validCount++;
        }
      }
    } catch (e) {
      return false;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  if (validCount < Math.ceil(points.length * 0.8)) return false;

  for (let i = 0; i < points.length; i++) {
    if (newElevations[i] !== null) {
      points[i].rawEle = newElevations[i];
      points[i].ele = newElevations[i];
      points[i].msl = true;
      points[i].geoidApplied = true;
      points[i].eleSource = 'ign';
    }
  }
  return true;
}

function hasNativeTrackRecorder() {
  return Boolean(
    window.AndroidBridge &&
    typeof window.AndroidBridge.setNativeRecordingState === 'function' &&
    typeof window.AndroidBridge.getNativeRecordedPoints === 'function'
  );
}

function shouldAllowWebFallbackPoint() {
  if (!hasNativeTrackRecorder()) return true;
  const rec = state.recording || {};
  const refTs = rec.lastNativePointAt || rec.startTime || 0;
  return refTs > 0 && (Date.now() - refTs > 35000);
}

function syncNativeRecordingState() {
  if (window.AndroidBridge && typeof window.AndroidBridge.setNativeRecordingState === 'function') {
    try {
      const rec = state.recording || {};
      window.AndroidBridge.setNativeRecordingState(Boolean(rec.isActive), Boolean(rec.isPaused));
    } catch (e) {
      console.warn('[NativeRecorder] Erreur sync état:', e);
    }
  }
}

function recomputeRecordedTrackMetrics(points) {
  if (!Array.isArray(points) || points.length === 0) {
    return { points: [], totalDistance: 0, eleGain: 0, eleLoss: 0, lastPoint: null };
  }

  // Normalisation initiale & préservation rawEle/src/msl/acc/segBreak pour idempotence
  const normalized = [];
  for (const pt of points) {
    if (!pt || typeof pt.lat !== 'number' || typeof pt.lon !== 'number' || isNaN(pt.lat) || isNaN(pt.lon)) continue;
    const rawEleInput = (typeof pt.rawEle === 'number' && !isNaN(pt.rawEle))
      ? Math.round(pt.rawEle * 10) / 10
      : ((typeof pt.ele === 'number' && !isNaN(pt.ele)) ? Math.round(pt.ele * 10) / 10 : null);
    let mslFlag = (typeof pt.msl === 'boolean') ? pt.msl : undefined;
    let geoidApplied = Boolean(pt.geoidApplied);
    let rawEleVal = rawEleInput;
    if (rawEleVal !== null && mslFlag === false && !geoidApplied) {
      rawEleVal = applyOfflineGeoidIfNeeded(rawEleVal, Number(pt.lat), Number(pt.lon), false);
      mslFlag = true;
      geoidApplied = true;
    }
    const item = {
      lat: Number(pt.lat),
      lon: Number(pt.lon),
      ele: rawEleVal,
      rawEle: rawEleVal,
      time: Number(pt.time) || Date.now(),
      src: pt.src === 'native' ? 'native' : (pt.src === 'mqtt' ? 'mqtt' : 'web')
    };
    if (typeof pt.acc === 'number' && !isNaN(pt.acc)) item.acc = pt.acc;
    if (typeof mslFlag === 'boolean') item.msl = mslFlag;
    if (geoidApplied) item.geoidApplied = true;
    if (pt.segBreak) item.segBreak = true;
    if (pt.eleSource) item.eleSource = pt.eleSource;
    normalized.push(item);
  }
  normalized.sort((a, b) => a.time - b.time);

  // Passe 0 : priorité au flux natif pour éviter l'entrelacement WebView / Service natif
  const nativeTimes = normalized.filter(p => p.src === 'native').map(p => p.time);
  const dedupedBySource = nativeTimes.length > 0
    ? normalized.filter(p => p.src === 'native' || p.segBreak || !nativeTimes.some(nt => Math.abs(p.time - nt) <= 12000))
    : normalized;

  // Passe 1 : filtre anti-bruit adaptatif et vitesse pédestre réaliste (<= 22 km/h), sans casser segBreak
  const pass1 = [];
  for (const pt of dedupedBySource) {
    if (pass1.length > 0 && !pt.segBreak) {
      const prev = pass1[pass1.length - 1];
      if (Math.abs(pt.time - prev.time) < 1500) continue;
      const distKm = calculateDistance(prev.lat, prev.lon, pt.lat, pt.lon);
      const minStepKm = Math.max(0.004, (typeof pt.acc === 'number' && !isNaN(pt.acc)) ? (pt.acc * 0.45) / 1000 : 0.005);
      if (distKm < minStepKm) continue;
      const dtSec = (pt.time - prev.time) / 1000;
      if (dtSec > 0 && dtSec < 120 && (distKm / (dtSec / 3600)) > MAX_RECORDING_SPEED_KMH) continue;
    }
    pass1.push(Object.assign({}, pt));
  }

  // Passe 2 : élagage itératif des pics 1 point (ping-pong) et 2 points (triangles urbains) intra-segment
  let cur = pass1;
  for (let iter = 0; iter < 3; iter++) {
    if (cur.length < 3) break;
    let dropped = 0;

    if (!cur[1].segBreak) {
      const d01M = calculateDistance(cur[0].lat, cur[0].lon, cur[1].lat, cur[1].lon) * 1000;
      const d12M = calculateDistance(cur[1].lat, cur[1].lon, cur[2].lat, cur[2].lon) * 1000;
      const dt01Sec = (cur[1].time - cur[0].time) / 1000;
      if (d01M > 45 && dt01Sec < 60 && d12M < 25) {
        cur = cur.slice(1);
        dropped++;
        if (cur.length < 3) break;
      }
    }

    const next = [cur[0]];
    for (let i = 1; i < cur.length; i++) {
      // Pic 1 point (a -> b -> c) : priorité aux pics simples pour ne pas absorber un point sain adjacent
      if (i < cur.length - 1 && !cur[i].segBreak && !cur[i + 1].segBreak) {
        const a = next[next.length - 1];
        const b = cur[i];
        const c = cur[i + 1];
        const dAB = calculateDistance(a.lat, a.lon, b.lat, b.lon) * 1000;
        const dBC = calculateDistance(b.lat, b.lon, c.lat, c.lon) * 1000;
        const dAC = calculateDistance(a.lat, a.lon, c.lat, c.lon) * 1000;
        const dtAC = (c.time - a.time) / 1000;
        if (dAB > 8 && dBC > 8 && dAC < 0.45 * (dAB + dBC) && dtAC < 90) {
          dropped++;
          continue;
        }
      }
      // Pic 2 points (a -> b1 -> b2 -> c) : les deux sommets b1 et b2 doivent être éloignés de a et c
      if (i < cur.length - 2 && !cur[i].segBreak && !cur[i + 1].segBreak && !cur[i + 2].segBreak) {
        const a = next[next.length - 1];
        const b1 = cur[i];
        const b2 = cur[i + 1];
        const c = cur[i + 2];
        const dAB1 = calculateDistance(a.lat, a.lon, b1.lat, b1.lon) * 1000;
        const dAB2 = calculateDistance(a.lat, a.lon, b2.lat, b2.lon) * 1000;
        const dB1B2 = calculateDistance(b1.lat, b1.lon, b2.lat, b2.lon) * 1000;
        const dB1C = calculateDistance(b1.lat, b1.lon, c.lat, c.lon) * 1000;
        const dB2C = calculateDistance(b2.lat, b2.lon, c.lat, c.lon) * 1000;
        const dAC = calculateDistance(a.lat, a.lon, c.lat, c.lon) * 1000;
        const dtAC = (c.time - a.time) / 1000;
        if (dAC < 22 && dAB1 > 12 && dAB2 > 12 && dB1C > 12 && dB2C > 12 && dAC < 0.35 * (dAB1 + dB1B2 + dB2C) && dtAC < 75) {
          dropped += 2;
          i++; // saute b1 et b2
          continue;
        }
      }
      next.push(cur[i]);
    }
    cur = next;
    if (dropped === 0) break;
  }

  // Passe 3 : lissage médian glissant 5 points intra-segment + distance et D+/D- intra-segment (hystérésis 4 m)
  const segBounds = cur.map(() => 0);
  let segIdCounter = 0;
  for (let i = 0; i < cur.length; i++) {
    if (i > 0 && cur[i].segBreak) segIdCounter++;
    segBounds[i] = segIdCounter;
  }

  const clean = cur.map((pt, idx) => {
    const mySeg = segBounds[idx];
    const win = [];
    for (let j = Math.max(0, idx - 2); j <= Math.min(cur.length - 1, idx + 2); j++) {
      if (segBounds[j] !== mySeg) continue;
      const re = cur[j].rawEle;
      if (typeof re === 'number' && !isNaN(re)) win.push(re);
    }
    let smoothedEle = pt.rawEle;
    if (win.length > 0) {
      win.sort((x, y) => x - y);
      smoothedEle = Math.round(win[Math.floor(win.length / 2)] * 10) / 10;
    }
    const out = {
      lat: Number(pt.lat),
      lon: Number(pt.lon),
      ele: smoothedEle,
      rawEle: pt.rawEle,
      time: pt.time,
      src: pt.src
    };
    if (typeof pt.acc === 'number' && !isNaN(pt.acc)) out.acc = pt.acc;
    if (typeof pt.msl === 'boolean') out.msl = pt.msl;
    if (pt.geoidApplied) out.geoidApplied = true;
    if (pt.segBreak) out.segBreak = true;
    if (pt.eleSource) out.eleSource = pt.eleSource;
    return out;
  });

  let totalDist = 0;
  let eleGain = 0;
  let eleLoss = 0;
  let eleRef = null;

  for (let i = 0; i < clean.length; i++) {
    const pt = clean[i];
    if (i > 0 && !pt.segBreak) {
      totalDist += calculateDistance(clean[i - 1].lat, clean[i - 1].lon, pt.lat, pt.lon);
    }
    if (typeof pt.ele === 'number' && !isNaN(pt.ele)) {
      if (eleRef === null || pt.segBreak) {
        eleRef = pt.ele;
      } else if (pt.ele - eleRef >= RECORDING_ELE_HYSTERESIS_M) {
        eleGain += (pt.ele - eleRef);
        eleRef = pt.ele;
      } else if (eleRef - pt.ele >= RECORDING_ELE_HYSTERESIS_M) {
        eleLoss += (eleRef - pt.ele);
        eleRef = pt.ele;
      }
    } else if (pt.segBreak) {
      eleRef = null;
    }
  }

  return {
    points: clean,
    totalDistance: totalDist,
    eleGain,
    eleLoss,
    lastPoint: clean.length > 0 ? clean[clean.length - 1] : null
  };
}

function applyRecomputedRecordingState(recomputed) {
  if (!state.recording || !recomputed) return;
  state.recording.points = recomputed.points;
  state.recording.totalDistance = recomputed.totalDistance;
  state.recording.eleGain = recomputed.eleGain;
  state.recording.eleLoss = recomputed.eleLoss;
  state.recording.lastPoint = recomputed.lastPoint;

  if (state.map) {
    const segments = buildRecordedTrackSegments(recomputed.points);
    if (segments.length > 0) {
      const geom = segments.length === 1 ? segments[0] : segments;
      if (state.recording.layer) {
        state.recording.layer.setLatLngs(geom);
      } else {
        state.recording.layer = L.polyline(geom, {
          color: '#f43f5e',
          weight: 4,
          opacity: 0.9,
          lineJoin: 'round',
          lineCap: 'round'
        }).addTo(state.map);
      }
    } else if (state.recording.layer) {
      try { state.map.removeLayer(state.recording.layer); } catch (e) {}
      state.recording.layer = null;
    }
  }
}

function syncNativeRecordedPoints() {
  if (!window.AndroidBridge || typeof window.AndroidBridge.getNativeRecordedPoints !== 'function') {
    return 0;
  }
  try {
    const raw = window.AndroidBridge.getNativeRecordedPoints();
    if (!raw || raw === '[]') return 0;
    const nativePts = JSON.parse(raw);
    if (!Array.isArray(nativePts) || nativePts.length === 0) return 0;

    let consumedPendingBreak = false;
    const validNativePts = nativePts.filter(p => {
      if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number' || isNaN(p.lat) || isNaN(p.lon)) return false;
      if (typeof p.acc === 'number' && !isNaN(p.acc) && p.acc > MAX_RECORDING_ACCURACY_METERS) return false;
      return true;
    }).map(p => {
      const eleVal = (typeof p.ele === 'number' && !isNaN(p.ele)) ? Math.round(p.ele * 10) / 10 : null;
      const ptObj = {
        lat: Number(p.lat),
        lon: Number(p.lon),
        ele: eleVal,
        rawEle: eleVal,
        time: Number(p.time) || Date.now(),
        src: 'native'
      };
      if (typeof p.acc === 'number' && !isNaN(p.acc)) ptObj.acc = p.acc;
      if (typeof p.msl === 'boolean') ptObj.msl = p.msl;
      if (p.seg || (state.recording.pendingSegmentBreak && !consumedPendingBreak)) {
        ptObj.segBreak = true;
        consumedPendingBreak = true;
      }
      return ptObj;
    });
    if (consumedPendingBreak) {
      state.recording.pendingSegmentBreak = false;
    }

    if (validNativePts.length === 0) {
      if (typeof window.AndroidBridge.clearNativeRecordedPoints === 'function') {
        try { window.AndroidBridge.clearNativeRecordedPoints(); } catch (e) {}
      }
      return 0;
    }

    state.recording.lastNativePointAt = Date.now();
    const existing = Array.isArray(state.recording.points) ? state.recording.points : [];
    const combined = [...existing, ...validNativePts].sort((a, b) => (a.time || 0) - (b.time || 0));
    const merged = recomputeRecordedTrackMetrics(combined);
    const addedCount = Math.max(0, merged.points.length - existing.length);

    applyRecomputedRecordingState(merged);

    if (typeof window.AndroidBridge.clearNativeRecordedPoints === 'function') {
      try { window.AndroidBridge.clearNativeRecordedPoints(); } catch (e) {}
    }

    updateRecorderUI();
    saveRecordedTrackToStorage();
    return addedCount;
  } catch (e) {
    console.warn('[NativeRecorder] Erreur fusion points natifs:', e);
    return 0;
  }
}

let recorderTimerTicks = 0;

function startRecorderTimer() {
  if (recorderTimerInterval) clearInterval(recorderTimerInterval);
  recorderTimerTicks = 0;
  recorderTimerInterval = setInterval(() => {
    recorderTimerTicks++;
    if (recorderTimerTicks % 3 === 0 && state.recording && state.recording.isActive && !state.recording.isPaused) {
      try { syncNativeRecordedPoints(); } catch (e) {}
    }
    updateRecorderUI();
  }, 1000);
}

function stopRecorderTimer() {
  if (recorderTimerInterval) {
    clearInterval(recorderTimerInterval);
    recorderTimerInterval = null;
  }
}

function startOrResumeTrackRecording() {
  if (state.recording && state.recording.isActive && state.recording.isPaused) {
    resumeTrackRecording();
  } else {
    startTrackRecording();
  }
}

function toggleTrackRecording() {
  if (!state.recording.isActive) {
    startTrackRecording();
  } else if (!state.recording.isPaused) {
    pauseTrackRecording();
  } else {
    resumeTrackRecording();
  }
}

function startTrackRecording() {
  if (!state.isTrackingGps) {
    startGpsWatch(true);
  }
  state.recording.isActive = true;
  state.recording.isPaused = false;
  if (!state.recording.startTime) {
    state.recording.startTime = Date.now();
  }
  state.recording.pauseTime = null;

  // Si le service natif n'est pas actif (Web/PWA), ajouter la position courante si disponible
  if (!hasNativeTrackRecorder() && state.myUser && state.myUser.lat !== null && state.myUser.lon !== null && (!state.recording.points || state.recording.points.length === 0)) {
    addPointToRecordedTrack(state.myUser.lat, state.myUser.lon, state.myUser.ele, Date.now(), state.myUser.accuracy, 'web', { fromBrowserGps: true });
  }

  // Repère visuel immédiat 🚩 Départ sur la carte
  if (state.map && state.myUser && state.myUser.lat !== null && state.myUser.lon !== null && !state.recording.startMarker) {
    try {
      const startIcon = L.divIcon({
        className: 'custom-start-marker',
        html: `<div class="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-black text-[11px] shadow-lg border-2 border-white flex items-center gap-1 whitespace-nowrap"><span class="text-xs">🚩</span><span>Départ</span></div>`,
        iconSize: [70, 24],
        iconAnchor: [35, 24]
      });
      state.recording.startMarker = L.marker([state.myUser.lat, state.myUser.lon], { icon: startIcon, zIndexOffset: 2000 }).addTo(state.map);
    } catch (e) {}
  }

  startRecorderTimer();
  if (state.isOrganizer && state.recording.mode === 'group') {
    seedConnectedGroupTracks(false);
  }
  updateRecorderUI();
  saveRecordedTrackToStorage();
  syncNativeRecordingState();
  showToast(state.isOrganizer && state.recording.mode === 'group' ? '🔴 Enregistrement du groupe démarré' : '🔴 Enregistrement de trace démarré', 'success');
}

function pauseTrackRecording() {
  if (!state.recording.isActive) return;
  state.recording.isPaused = true;
  state.recording.pauseTime = Date.now();
  stopRecorderTimer();
  updateRecorderUI();
  saveRecordedTrackToStorage();
  syncNativeRecordingState();
  showToast('⏸️ Enregistrement mis en pause', 'info');
}

function resumeTrackRecording() {
  if (!state.recording.isActive) return;
  if (state.recording.pauseTime) {
    state.recording.accumulatedPausedMs = (state.recording.accumulatedPausedMs || 0) + (Date.now() - state.recording.pauseTime);
    state.recording.pauseTime = null;
  }
  state.recording.isPaused = false;
  if (Array.isArray(state.recording.points) && state.recording.points.length > 0) {
    state.recording.pendingSegmentBreak = true;
  }

  // Ajouter la position courante si disponible (hors mode service natif pour éviter doublons/sauts)
  if (!hasNativeTrackRecorder() && state.myUser && state.myUser.lat !== null && state.myUser.lon !== null) {
    addPointToRecordedTrack(state.myUser.lat, state.myUser.lon, state.myUser.ele, Date.now(), state.myUser.accuracy, 'web', { fromBrowserGps: true, segBreak: Boolean(state.recording.pendingSegmentBreak) });
  }

  startRecorderTimer();
  if (state.isOrganizer && state.recording.mode === 'group') {
    seedConnectedGroupTracks(true);
  }
  updateRecorderUI();
  saveRecordedTrackToStorage();
  syncNativeRecordingState();
  showToast('▶️ Enregistrement repris', 'success');
}

function stopTrackRecording() {
  if (!state.recording.isActive && !state.recording.isPaused) return;
  syncNativeRecordedPoints();
  if (Array.isArray(state.recording.points) && state.recording.points.length > 0) {
    applyRecomputedRecordingState(recomputeRecordedTrackMetrics(state.recording.points));
  }
  state.recording.isActive = false;
  state.recording.isPaused = false;
  stopRecorderTimer();
  updateRecorderUI();
  saveRecordedTrackToStorage();
  syncNativeRecordingState();
  showToast('⏹️ Enregistrement arrêté. Trace prête pour l\'export GPX !', 'info');
}

function addPointToRecordedTrack(lat, lon, ele, timestamp, accuracy = null, source = 'web', options = {}) {
  if (lat === null || lon === null || isNaN(lat) || isNaN(lon)) return;
  if (!state.recording) return;
  if (typeof accuracy === 'number' && !isNaN(accuracy) && accuracy > MAX_RECORDING_ACCURACY_METERS) {
    return;
  }

  const now = timestamp || Date.now();
  const last = state.recording.lastPoint;
  const opts = (options && typeof options === 'object') ? options : {};
  const isSegBreak = Boolean((opts.segBreak || state.recording.pendingSegmentBreak) && state.recording.points && state.recording.points.length > 0);

  if (last && !isSegBreak) {
    if (Math.abs(now - (last.time || 0)) < 1500) {
      return;
    }
    const distKm = calculateDistance(last.lat, last.lon, lat, lon);
    // Filtrage anti-bruit adaptatif (min 4 m / 0.45 * précision)
    const minStepKm = Math.max(0.004, (typeof accuracy === 'number' && !isNaN(accuracy)) ? (accuracy * 0.45) / 1000 : 0.005);
    if (distKm < minStepKm) {
      return;
    }
    // Filtrage anti-saut GPS aberrants (> 22 km/h en randonnée)
    const dtSec = (now - (last.time || now)) / 1000;
    const dtHours = dtSec / 3600;
    if (dtSec > 0 && dtSec < 120 && dtHours > 0 && (distKm / dtHours) > MAX_RECORDING_SPEED_KMH) {
      return;
    }

    state.recording.totalDistance = (state.recording.totalDistance || 0) + distKm;

    if (typeof ele === 'number' && typeof last.ele === 'number' && !isNaN(ele) && !isNaN(last.ele)) {
      const dEle = ele - last.ele;
      if (dEle >= RECORDING_ELE_HYSTERESIS_M) {
        state.recording.eleGain = (state.recording.eleGain || 0) + dEle;
      } else if (dEle <= -RECORDING_ELE_HYSTERESIS_M) {
        state.recording.eleLoss = (state.recording.eleLoss || 0) + Math.abs(dEle);
      }
    }
  }

  let mslFlag;
  if (typeof opts.msl === 'boolean') {
    mslFlag = opts.msl;
  } else if (source === 'web' && opts.fromBrowserGps === true && typeof navigator !== 'undefined') {
    mslFlag = !/Android/i.test(navigator.userAgent || '');
  }

  const eleVal = (typeof ele === 'number' && !isNaN(ele)) ? Math.round(ele * 10) / 10 : null;
  const point = {
    lat: Number(lat),
    lon: Number(lon),
    ele: eleVal,
    rawEle: eleVal,
    time: now,
    src: source === 'native' ? 'native' : 'web'
  };
  if (typeof accuracy === 'number' && !isNaN(accuracy)) point.acc = accuracy;
  if (typeof mslFlag === 'boolean') point.msl = mslFlag;
  if (isSegBreak) {
    point.segBreak = true;
    state.recording.pendingSegmentBreak = false;
  }

  if (!state.recording.points) {
    state.recording.points = [];
  }
  state.recording.points.push(point);
  state.recording.lastPoint = point;

  if (state.recording.points.length >= 3 || isSegBreak) {
    applyRecomputedRecordingState(recomputeRecordedTrackMetrics(state.recording.points));
  } else if (state.map) {
    const segments = buildRecordedTrackSegments(state.recording.points);
    const geom = segments.length === 1 ? segments[0] : segments;
    if (state.recording.layer) {
      state.recording.layer.setLatLngs(geom);
    } else if (segments.length > 0) {
      state.recording.layer = L.polyline(geom, {
        color: '#f43f5e',
        weight: 4,
        opacity: 0.9,
        lineJoin: 'round',
        lineCap: 'round'
      }).addTo(state.map);
    }
  }

  updateRecorderUI();
  saveRecordedTrackToStorage();
}

function updateRecorderUI() {
  if (!state.recording) return;

  const rec = state.recording;
  const distEl = document.getElementById('recorder-distance-display');
  const eleEl = document.getElementById('recorder-elegain-display');
  const ptsEl = document.getElementById('recorder-points-display');
  const timeEl = document.getElementById('recorder-time-display');
  const statusDot = document.getElementById('recorder-status-dot');
  const statusTitle = document.getElementById('recorder-status-title');
  const toggleBtn = document.getElementById('btn-recorder-toggle');
  const toggleIcon = document.getElementById('btn-recorder-toggle-icon');
  const toggleLabel = document.getElementById('btn-recorder-toggle-label');
  const exportBtn = document.getElementById('btn-recorder-export');
  const resetBtn = document.getElementById('btn-recorder-reset');
  const livePill = document.getElementById('record-live-pill');
  const livePillText = document.getElementById('record-live-pill-text');

  // Calcul du temps écoulé
  let elapsedMs = 0;
  if (rec.startTime) {
    if (rec.isPaused && rec.pauseTime) {
      elapsedMs = rec.pauseTime - rec.startTime - (rec.accumulatedPausedMs || 0);
    } else {
      elapsedMs = Date.now() - rec.startTime - (rec.accumulatedPausedMs || 0);
    }
  }
  if (elapsedMs < 0) elapsedMs = 0;

  const totalSec = Math.floor(elapsedMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  const numPoints = rec.points ? rec.points.length : 0;
  const numWpt = (Array.isArray(state.waypoints)) ? state.waypoints.length : 0;
  const totalDist = rec.totalDistance || 0;
  const totalEle = rec.eleGain || 0;
  const isOrg = Boolean(state.isOrganizer);
  const isGroupMode = Boolean(isOrg && rec.mode === 'group');
  const groupEntries = isOrg ? getRecordedGroupTrackList() : [];
  const hasGroupPts = groupEntries.length > 0;
  const exportableHikersCount = (numPoints > 0 ? 1 : 0) + (isGroupMode ? groupEntries.length : 0);

  // Sélecteur Solo / Groupe (Organisateur uniquement)
  const modeSelector = document.getElementById('recorder-mode-selector');
  const modeSelfBtn = document.getElementById('btn-recorder-mode-self');
  const modeGroupBtn = document.getElementById('btn-recorder-mode-group');
  const groupCountEl = document.getElementById('recorder-group-connected-count');
  const groupSummaryEl = document.getElementById('recorder-group-summary');
  const connectedCount = 1 + (state.otherUsers ? state.otherUsers.size : 0);
  if (modeSelector) modeSelector.classList.toggle('hidden', !isOrg);
  if (groupCountEl) groupCountEl.textContent = String(connectedCount);
  if (modeSelfBtn && modeGroupBtn) {
    modeSelfBtn.className = !isGroupMode
      ? 'py-1.5 px-2 rounded-lg bg-rose-600 text-white font-black text-[11px] flex items-center justify-center gap-1 transition cursor-pointer'
      : 'py-1.5 px-2 rounded-lg bg-transparent text-slate-300 hover:text-white font-black text-[11px] flex items-center justify-center gap-1 transition cursor-pointer';
    modeGroupBtn.className = isGroupMode
      ? 'py-1.5 px-2 rounded-lg bg-sky-600 text-white font-black text-[11px] flex items-center justify-center gap-1 transition cursor-pointer'
      : 'py-1.5 px-2 rounded-lg bg-transparent text-slate-300 hover:text-white font-black text-[11px] flex items-center justify-center gap-1 transition cursor-pointer';
  }
  if (groupSummaryEl) {
    if (isGroupMode && (rec.isActive || hasGroupPts || numPoints > 0)) {
      const rows = [];
      const myNameSafe = escapeXml((state.myUser && state.myUser.name) || 'Moi');
      const myColor = (state.myUser && state.myUser.color) || '#f43f5e';
      rows.push(`<div class="flex items-center justify-between text-[11px] px-1.5 py-1 rounded-lg bg-slate-800/80"><span class="flex items-center gap-1.5 min-w-0 font-bold text-white"><span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background:${myColor}"></span><span class="truncate">${myNameSafe} (Moi)</span></span><span class="font-mono text-[10px] text-slate-300 shrink-0">${totalDist.toFixed(2)} km • +${Math.round(totalEle)}m • ${numPoints} pt${numPoints > 1 ? 's' : ''}</span></div>`);
      groupEntries.forEach(gt => {
        const gName = escapeXml(gt.name || 'Marcheur');
        const gColor = gt.color || '#38bdf8';
        const gPts = gt.points.length;
        rows.push(`<div class="flex items-center justify-between text-[11px] px-1.5 py-1 rounded-lg bg-slate-800/60"><span class="flex items-center gap-1.5 min-w-0 font-bold text-slate-200"><span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background:${gColor}"></span><span class="truncate">${gName}</span></span><span class="font-mono text-[10px] text-sky-300 shrink-0">${(gt.totalDistance || 0).toFixed(2)} km • +${Math.round(gt.eleGain || 0)}m • ${gPts} pt${gPts > 1 ? 's' : ''}</span></div>`);
      });
      groupSummaryEl.innerHTML = rows.join('');
      groupSummaryEl.classList.remove('hidden');
    } else {
      groupSummaryEl.classList.add('hidden');
      groupSummaryEl.innerHTML = '';
    }
  }

  if (timeEl) timeEl.textContent = timeStr;
  if (distEl) distEl.textContent = `${totalDist.toFixed(2)} km`;
  if (eleEl) eleEl.textContent = `+${Math.round(totalEle)} m`;
  if (ptsEl) {
    if (numWpt > 0) {
      ptsEl.textContent = `${numPoints} pt${numPoints > 1 ? 's' : ''} • ${numWpt} rep.`;
    } else {
      ptsEl.textContent = `${numPoints} pt${numPoints > 1 ? 's' : ''}`;
    }
  }

  // Statut & Boutons
  const startBtn = document.getElementById('btn-recorder-start');
  const startIcon = document.getElementById('btn-recorder-start-icon');
  const startLabel = document.getElementById('btn-recorder-start-label');
  const pauseBtn = document.getElementById('btn-recorder-pause');
  const stopBtn = document.getElementById('btn-recorder-stop');

  if (!rec.isActive) {
    if (statusDot) {
      statusDot.className = 'inline-block w-3 h-3 rounded-full bg-slate-500';
    }
    if (statusTitle) statusTitle.textContent = (numPoints > 0 || numWpt > 0 || (isGroupMode && hasGroupPts)) ? (isGroupMode && hasGroupPts ? `Traces groupe (${Math.max(1, exportableHikersCount)})` : 'Trace / Repères en mémoire') : 'Enregistreur de trace';
    if (startBtn) {
      startBtn.classList.remove('hidden');
      if (startIcon) startIcon.textContent = '▶️';
      if (startLabel) startLabel.textContent = numPoints > 0 ? 'Reprendre' : 'Démarrer';
    }
    if (pauseBtn) pauseBtn.classList.add('hidden');
    if (stopBtn) stopBtn.classList.add('hidden');
    if (toggleBtn) {
      toggleBtn.className = 'flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow transition active:scale-95 cursor-pointer';
    }
    if (toggleIcon) toggleIcon.textContent = '🔴';
    if (toggleLabel) toggleLabel.textContent = numPoints > 0 ? 'Reprendre la trace' : 'Démarrer l\'enregistrement';
  } else if (rec.isPaused) {
    if (statusDot) {
      statusDot.className = 'inline-block w-3 h-3 rounded-full bg-amber-400';
    }
    if (statusTitle) statusTitle.textContent = 'Enregistrement en pause';
    if (startBtn) {
      startBtn.classList.remove('hidden');
      if (startIcon) startIcon.textContent = '▶️';
      if (startLabel) startLabel.textContent = 'Reprendre';
    }
    if (pauseBtn) pauseBtn.classList.add('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
    if (toggleBtn) {
      toggleBtn.className = 'flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow transition active:scale-95 cursor-pointer';
    }
    if (toggleIcon) toggleIcon.textContent = '▶️';
    if (toggleLabel) toggleLabel.textContent = 'Reprendre';
  } else {
    // Actif & En cours
    if (statusDot) {
      statusDot.className = 'inline-block w-3 h-3 rounded-full bg-rose-500 animate-pulse';
    }
    if (statusTitle) statusTitle.textContent = isGroupMode ? `Enregistrement groupe (${Math.max(1, exportableHikersCount)})` : 'Enregistrement actif';
    if (startBtn) startBtn.classList.add('hidden');
    if (pauseBtn) pauseBtn.classList.remove('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
    if (toggleBtn) {
      toggleBtn.className = 'flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow transition active:scale-95 cursor-pointer';
    }
    if (toggleIcon) toggleIcon.textContent = '⏸️';
    if (toggleLabel) toggleLabel.textContent = 'Mettre en pause';
  }

  // Affichage export / effacer
  const exportLabelEl = document.getElementById('btn-recorder-export-label');
  if (exportLabelEl) {
    exportLabelEl.textContent = (isGroupMode && hasGroupPts)
      ? `💾 Exporter les GPX (${Math.max(1, exportableHikersCount)})`
      : '💾 Exporter GPX';
  }
  if (exportBtn) {
    if (numPoints > 0 || numWpt > 0 || (isGroupMode && hasGroupPts)) {
      exportBtn.classList.remove('hidden');
    } else {
      exportBtn.classList.add('hidden');
    }
  }
  if (resetBtn) {
    if (numPoints > 0 || (isGroupMode && hasGroupPts)) {
      resetBtn.classList.remove('hidden');
    } else {
      resetBtn.classList.add('hidden');
    }
  }

  // Pilule flottante sur la carte (#record-live-pill)
  if (livePill) {
    if (rec.isActive) {
      livePill.classList.remove('hidden');
      if (rec.isPaused) {
        livePill.className = 'absolute bottom-16 left-3 z-20 px-3 py-2 rounded-2xl bg-amber-950/95 hover:bg-amber-900 text-amber-300 hover:text-white font-black text-xs flex items-center gap-2 border-2 border-amber-500 shadow-2xl backdrop-blur-md transition active:scale-95 cursor-pointer';
        if (livePillText) livePillText.textContent = isGroupMode ? `PAUSE GROUPE (${Math.max(1, exportableHikersCount)})` : `PAUSE ${totalDist.toFixed(2)} km`;
      } else {
        livePill.className = 'absolute bottom-16 left-3 z-20 px-3 py-2 rounded-2xl bg-rose-950/95 hover:bg-rose-900 text-rose-300 hover:text-white font-black text-xs flex items-center gap-2 border-2 border-rose-500 shadow-2xl backdrop-blur-md transition active:scale-95 cursor-pointer animate-pulse';
        if (livePillText) livePillText.textContent = isGroupMode ? `REC GROUPE (${Math.max(1, exportableHikersCount)}) • ${totalDist.toFixed(2)} km` : `REC ${totalDist.toFixed(2)} km`;
      }
    } else if (numPoints > 0 || (isGroupMode && hasGroupPts)) {
      livePill.classList.remove('hidden');
      livePill.className = 'absolute bottom-16 left-3 z-20 px-3 py-2 rounded-2xl bg-slate-900/95 hover:bg-slate-800 text-rose-400 hover:text-white font-black text-xs flex items-center gap-2 border-2 border-rose-500/60 shadow-2xl backdrop-blur-md transition active:scale-95 cursor-pointer';
      if (livePillText) livePillText.textContent = (isGroupMode && hasGroupPts) ? `GROUPE (${Math.max(1, exportableHikersCount)}) • ${totalDist.toFixed(2)} km` : `TRACE ${totalDist.toFixed(2)} km`;
    } else {
      livePill.classList.add('hidden');
    }
  }

  // Bandeau d'avertissement doux pour les anciennes versions natives (<= 1.4.26)
  const legacyBanner = document.getElementById('recorder-legacy-native-banner');
  if (legacyBanner) {
    const isLegacyNative = Boolean(window.AndroidBridge) && typeof window.AndroidBridge.setNativeRecordingState !== 'function';
    legacyBanner.classList.toggle('hidden', !isLegacyNative);
  }
}

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeGpxFilePart(str, fallback = 'Rando') {
  const cleaned = String(str || '').replace(/[/\\?%*:|"<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function buildSingleGpx11Xml({ fileName, trackTitle, authorName, points, totalDistance, eleGain, waypoints, now }) {
  const safeNow = now || new Date();
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<gpx version="1.1" creator="RandoTracker - https://randotracker.jldaussy.fr"\n`;
  xml += `  xmlns="http://www.topografix.com/GPX/1/1"\n`;
  xml += `  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n`;
  xml += `  xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">\n`;
  xml += `  <metadata>\n`;
  xml += `    <name>${escapeXml(String(fileName || 'trace.gpx').replace('.gpx', ''))}</name>\n`;
  xml += `    <time>${safeNow.toISOString()}</time>\n`;
  xml += `  </metadata>\n`;

  // 1. Insertion des Waypoints créés (<wpt>) conformément au schéma officiel GPX 1.1
  if (Array.isArray(waypoints) && waypoints.length > 0) {
    for (let i = 0; i < waypoints.length; i++) {
      const wpt = waypoints[i];
      if (wpt.lat === null || wpt.lon === null || isNaN(wpt.lat) || isNaN(wpt.lon)) continue;
      const latStr = Number(wpt.lat).toFixed(6);
      const lonStr = Number(wpt.lon).toFixed(6);
      xml += `  <wpt lat="${latStr}" lon="${lonStr}">\n`;
      if (typeof wpt.ele === 'number' && !isNaN(wpt.ele) && wpt.ele > 0) {
        xml += `    <ele>${Number(wpt.ele).toFixed(1)}</ele>\n`;
      }
      if (wpt.time) {
        xml += `    <time>${new Date(wpt.time).toISOString()}</time>\n`;
      }
      const rawName = wpt.name || 'Repère';
      const cleanName = (wpt.icon && !rawName.includes(wpt.icon)) ? `${wpt.icon} ${rawName}` : rawName;
      xml += `    <name>${escapeXml(cleanName)}</name>\n`;

      const descParts = [];
      if (wpt.cityName) descParts.push(`Commune : ${wpt.cityName}`);
      if (wpt.author) descParts.push(`Auteur : ${wpt.author}`);
      if (descParts.length > 0) {
        const descText = escapeXml(descParts.join(' - '));
        xml += `    <desc>${descText}</desc>\n`;
        xml += `    <cmt>${descText}</cmt>\n`;
      }

      let sym = 'Waypoint';
      if (wpt.icon === '💧') sym = 'Water Source';
      else if (wpt.icon === '☕') sym = 'Restaurant';
      else if (wpt.icon === '🏕️' || wpt.icon === '⛺') sym = 'Campground';
      else if (wpt.icon === '⚠️') sym = 'Danger Area';
      else if (wpt.icon === '📸') sym = 'Scenic Area';
      else if (wpt.icon === '⛰️') sym = 'Summit';
      else if (wpt.icon === '🥾') sym = 'Trailhead';
      else if (wpt.icon === '🚻') sym = 'Restroom';
      else if (wpt.icon) sym = 'Flag';
      xml += `    <sym>${sym}</sym>\n`;
      xml += `    <type>Waypoint</type>\n`;
      xml += `  </wpt>\n`;
    }
  }

  // 2. Insertion du tracé GPS enregistré (<trk>)
  if (Array.isArray(points) && points.length > 0) {
    xml += `  <trk>\n`;
    xml += `    <name>${escapeXml(trackTitle)}</name>\n`;
    const wptCountStr = (Array.isArray(waypoints) && waypoints.length > 0) ? ` (${waypoints.length} repère(s))` : '';
    xml += `    <desc>Trace enregistrée par ${escapeXml(authorName || 'Randonneur')} avec RandoTracker (${(totalDistance || 0).toFixed(2)} km, +${Math.round(eleGain || 0)}m)${escapeXml(wptCountStr)}</desc>\n`;
    xml += `    <type>Hiking</type>\n`;
    xml += `    <trkseg>\n`;

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.segBreak && i > 0) {
        xml += `    </trkseg>\n`;
        xml += `    <trkseg>\n`;
      }
      const latStr = Number(pt.lat).toFixed(6);
      const lonStr = Number(pt.lon).toFixed(6);
      xml += `      <trkpt lat="${latStr}" lon="${lonStr}">\n`;
      if (typeof pt.ele === 'number' && !isNaN(pt.ele)) {
        xml += `        <ele>${pt.ele.toFixed(1)}</ele>\n`;
      }
      const ptIso = pt.time ? new Date(pt.time).toISOString() : safeNow.toISOString();
      xml += `        <time>${ptIso}</time>\n`;
      xml += `      </trkpt>\n`;
    }

    xml += `    </trkseg>\n`;
    xml += `  </trk>\n`;
  }

  xml += `</gpx>\n`;
  return xml;
}

function encodeUtf8ToBase64(text) {
  const utf8Bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < utf8Bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, utf8Bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function exportRecordedGpx(options = {}) {
  syncNativeRecordedPoints();
  if (state.recording && Array.isArray(state.recording.points) && state.recording.points.length > 0) {
    try {
      await recalibrateRecordedTrackWithIgnMnt(state.recording.points, options);
    } catch (e) {}
    applyRecomputedRecordingState(recomputeRecordedTrackMetrics(state.recording.points));
    updateRecorderUI();
    saveRecordedTrackToStorage();
  }
  const points = (state.recording && Array.isArray(state.recording.points)) ? state.recording.points : [];
  const waypoints = Array.isArray(state.waypoints) ? state.waypoints : [];
  const isGroupExport = Boolean(state.isOrganizer && state.recording && state.recording.mode === 'group');
  const groupEntries = isGroupExport ? getRecordedGroupTrackList() : [];

  if (points.length === 0 && waypoints.length === 0 && groupEntries.length === 0) {
    showToast('Aucun point ni repère à exporter', 'info');
    return;
  }

  const now = new Date();
  const Y = now.getFullYear();
  const M = String(now.getMonth() + 1).padStart(2, '0');
  const D = String(now.getDate()).padStart(2, '0');
  const H = String(now.getHours()).padStart(2, '0');
  const MN = String(now.getMinutes()).padStart(2, '0');
  const timestampStr = `${Y}${M}${D}${H}${MN}`;

  // Résolution de la commune de départ
  let rawCity = '';
  if (state.myUser && state.myUser.cityName && state.myUser.cityName !== 'Recherche...' && state.myUser.cityName !== 'Zone internationale') {
    rawCity = state.myUser.cityName;
  } else if (points.length > 0) {
    try {
      rawCity = await fetchCityName(points[0].lat, points[0].lon);
    } catch (e) {}
  } else if (groupEntries.length > 0 && groupEntries[0].points.length > 0) {
    try {
      rawCity = await fetchCityName(groupEntries[0].points[0].lat, groupEntries[0].points[0].lon);
    } catch (e) {}
  }
  if (!rawCity && waypoints.length > 0 && waypoints[0].cityName) {
    rawCity = waypoints[0].cityName;
  }
  const cleanCity = sanitizeGpxFilePart(rawCity, 'Rando');

  // --- EXPORT GROUPE EN 1 CLIC : 1 FICHIER .GPX PAR MARCHEUR ---
  if (isGroupExport && groupEntries.length > 0) {
    const usedNames = new Map();
    const reserveUniqueName = (rawName) => {
      const base = sanitizeGpxFilePart(rawName, 'Marcheur');
      const key = base.toLowerCase();
      const count = (usedNames.get(key) || 0) + 1;
      usedNames.set(key, count);
      return count === 1 ? base : `${base} (${count})`;
    };

    const gpxItems = [];
    if (points.length > 0 || waypoints.length > 0) {
      const myName = reserveUniqueName((state.myUser && state.myUser.name) || 'Organisateur');
      const myDist = (state.recording && typeof state.recording.totalDistance === 'number') ? state.recording.totalDistance : 0;
      const myGain = (state.recording && typeof state.recording.eleGain === 'number') ? Math.round(state.recording.eleGain) : 0;
      const myEleStr = myGain > 0 ? `+${myGain}m` : `${myGain}m`;
      const myFileName = `${timestampStr} - ${myName} - ${cleanCity} - ${myDist.toFixed(1)}km - ${myEleStr}.gpx`;
      const myTitle = `${myName} - ${cleanCity} - ${myDist.toFixed(1)}km - ${myEleStr}`;
      const gpxXml = buildSingleGpx11Xml({
        fileName: myFileName,
        trackTitle: myTitle,
        authorName: myName,
        points,
        totalDistance: myDist,
        eleGain: myGain,
        waypoints,
        now
      });
      gpxItems.push({ fileName: myFileName, xml: gpxXml });
    }

    for (const gt of groupEntries) {
      try {
        await recalibrateRecordedTrackWithIgnMnt(gt.points, options);
      } catch (e) {}
      const recomputed = recomputeRecordedTrackMetrics(gt.points);
      gt.points = recomputed.points;
      gt.totalDistance = recomputed.totalDistance;
      gt.eleGain = recomputed.eleGain;
      gt.eleLoss = recomputed.eleLoss;
      gt.lastPoint = recomputed.lastPoint;

      const hikerName = reserveUniqueName(gt.name || 'Marcheur');
      const hDist = gt.totalDistance || 0;
      const hGain = Math.round(gt.eleGain || 0);
      const hEleStr = hGain > 0 ? `+${hGain}m` : `${hGain}m`;
      const hFileName = `${timestampStr} - ${hikerName} - ${cleanCity} - ${hDist.toFixed(1)}km - ${hEleStr}.gpx`;
      const hTitle = `${hikerName} - ${cleanCity} - ${hDist.toFixed(1)}km - ${hEleStr}`;
      const gpxXml = buildSingleGpx11Xml({
        fileName: hFileName,
        trackTitle: hTitle,
        authorName: hikerName,
        points: gt.points,
        totalDistance: hDist,
        eleGain: hGain,
        waypoints,
        now
      });
      gpxItems.push({ fileName: hFileName, xml: gpxXml });
    }
    saveRecordedTrackToStorage();

    // 1. Android natif : enregistrement direct de tous les fichiers dans Téléchargements
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFileToDownloads === 'function') {
      try {
        for (const item of gpxItems) {
          window.AndroidBridge.saveFileToDownloads(encodeUtf8ToBase64(item.xml), item.fileName, 'application/gpx+xml');
        }
        showToast(`✅ ${gpxItems.length} fichiers GPX enregistrés dans Téléchargements`, 'success');
        return;
      } catch (err) {
        console.warn('[GPX Group Export Native]', err);
      }
    }

    // 2. Web Share API multi-fichiers
    let sharedGroup = false;
    if (navigator.canShare) {
      try {
        const files = gpxItems.map(item => new File([new Blob([item.xml], { type: 'application/gpx+xml;charset=utf-8' })], item.fileName, { type: 'application/gpx+xml' }));
        if (navigator.canShare({ files })) {
          await navigator.share({
            files,
            title: `Traces GPX Groupe (${gpxItems.length}) - ${timestampStr}`,
            text: `Voici les ${gpxItems.length} traces GPX enregistrées avec RandoTracker (${cleanCity}).`
          });
          sharedGroup = true;
          showToast(`✅ ${gpxItems.length} fichiers GPX partagés avec succès !`, 'success');
        }
      } catch (e) {
        if (e.name === 'AbortError') return;
        console.warn('[GPX Group Export Share]', e);
      }
    }

    // 3. Fallback navigateur Desktop : téléchargements successifs espacés de 300ms
    if (!sharedGroup) {
      try {
        gpxItems.forEach((item, idx) => {
          setTimeout(() => {
            try {
              const octetBlob = new Blob([item.xml], { type: 'application/octet-stream' });
              const url = URL.createObjectURL(octetBlob);
              const a = document.createElement('a');
              a.style.display = 'none';
              a.href = url;
              a.download = item.fileName;
              document.body.appendChild(a);
              a.click();
              setTimeout(() => {
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
              }, 1500);
            } catch (err) {
              console.error('[GPX Group Download Item]', err);
            }
          }, idx * 300);
        });
        showToast(`✅ Export lancé : ${gpxItems.length} fichiers GPX dans Téléchargements`, 'success');
      } catch (e) {
        console.error('[GPX Group Export Download]', e);
        showToast('Erreur lors du téléchargement des fichiers GPX', 'error');
      }
    }
    return;
  }

  // --- EXPORT SOLO (COMPORTEMENT INCHANGÉ) ---
  const totalDist = (state.recording && typeof state.recording.totalDistance === 'number') ? state.recording.totalDistance : 0;
  const distStr = `${totalDist.toFixed(1)}km`;
  const eleGain = (state.recording && typeof state.recording.eleGain === 'number') ? Math.round(state.recording.eleGain) : 0;
  const eleStr = eleGain > 0 ? `+${eleGain}m` : `${eleGain}m`;

  const fileName = `${timestampStr} - ${cleanCity} - ${distStr} - ${eleStr}.gpx`;
  const trackTitle = `${cleanCity} - ${distStr} - ${eleStr}`;

  const gpxXml = buildSingleGpx11Xml({
    fileName,
    trackTitle,
    authorName: (state.myUser && state.myUser.name) || 'Randonneur',
    points,
    totalDistance: totalDist,
    eleGain,
    waypoints,
    now
  });

  const blob = new Blob([gpxXml], { type: 'application/gpx+xml;charset=utf-8' });
  const wptTextSummary = waypoints.length > 0 ? ` et ${waypoints.length} repère(s)` : '';

  // 1. Si on est dans l'appli Android native avec le pont Java : envoi DIRECT dans Téléchargements via MediaStore
  if (window.AndroidBridge && typeof window.AndroidBridge.saveFileToDownloads === 'function') {
    try {
      window.AndroidBridge.saveFileToDownloads(encodeUtf8ToBase64(gpxXml), fileName, 'application/gpx+xml');
      showToast(`Fichier GPX enregistré dans Téléchargements : ${fileName}`, 'success');
      return;
    } catch (err) {
      console.warn('[GPX Export Native]', err);
    }
  }

  // 2. Partage natif mobile via Web Share API avec fichier
  let shared = false;
  if (navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: 'application/gpx+xml' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Trace & Repères GPX RandoTracker - ${timestampStr}`,
          text: `Voici ma trace de randonnée (${(state.recording.totalDistance || 0).toFixed(2)} km, +${Math.round(state.recording.eleGain || 0)}m)${wptTextSummary} enregistrée avec RandoTracker.`
        });
        shared = true;
        showToast('Trace et repères GPX partagés avec succès !', 'success');
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.warn('[GPX Export Share]', e);
      } else {
        return;
      }
    }
  }

  // 3. Téléchargement direct navigateur (fallback)
  if (!shared) {
    try {
      const octetBlob = new Blob([gpxXml], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(octetBlob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);
      showToast(`Fichier GPX envoyé dans Téléchargements : ${fileName}`, 'success');
    } catch (e) {
      console.error('[GPX Export Download]', e);
      showToast('Erreur lors du téléchargement du fichier GPX', 'error');
    }
  }
}

async function confirmResetRecordedTrack() {
  const hasOwnPts = Boolean(state.recording && Array.isArray(state.recording.points) && state.recording.points.length > 0);
  const hasGroupPts = getRecordedGroupTrackList().length > 0;
  if (!hasOwnPts && !hasGroupPts) return;
  const confirmed = await showConfirmDialog({
    title: 'Effacer l’enregistrement ?',
    message: hasGroupPts
      ? 'Voulez-vous supprimer votre trace et les traces enregistrées du groupe ? Cette action est irréversible.'
      : 'Voulez-vous réinitialiser et supprimer la trace enregistrée en cours ? Cette action est irréversible.',
    confirmText: 'Oui, effacer',
    cancelText: 'Non, garder',
    isDanger: true
  });
  if (confirmed) {
    resetTrackRecording();
  }
}

function resetTrackRecording() {
  stopRecorderTimer();
  const prevMode = (state.isOrganizer && state.recording && state.recording.mode === 'group') ? 'group' : 'self';
  if (state.recording.layer && state.map) {
    try {
      state.map.removeLayer(state.recording.layer);
    } catch (e) {}
  }
  if (state.recording.startMarker && state.map) {
    try {
      state.map.removeLayer(state.recording.startMarker);
    } catch (e) {}
    state.recording.startMarker = null;
  }
  state.recording = {
    isActive: false,
    isPaused: false,
    startTime: null,
    pauseTime: null,
    accumulatedPausedMs: 0,
    points: [],
    totalDistance: 0.0,
    eleGain: 0,
    eleLoss: 0,
    lastPoint: null,
    lastNativePointAt: null,
    pendingSegmentBreak: false,
    mode: prevMode,
    groupTracks: {},
    layer: null,
    startMarker: null
  };
  try {
    localStorage.removeItem('rando_recorded_track_v1');
  } catch (e) {}
  if (window.AndroidBridge && typeof window.AndroidBridge.clearNativeRecordedPoints === 'function') {
    try { window.AndroidBridge.clearNativeRecordedPoints(); } catch (e) {}
  }
  syncNativeRecordingState();
  updateRecorderUI();
  showToast('Trace enregistrée effacée', 'info');
}

function saveRecordedTrackToStorage() {
  if (!state.recording) return;
  try {
    const dataToSave = {
      isActive: state.recording.isActive,
      isPaused: state.recording.isPaused,
      startTime: state.recording.startTime,
      pauseTime: state.recording.pauseTime,
      accumulatedPausedMs: state.recording.accumulatedPausedMs,
      totalDistance: state.recording.totalDistance,
      eleGain: state.recording.eleGain,
      eleLoss: state.recording.eleLoss,
      points: state.recording.points,
      mode: state.isOrganizer && state.recording.mode === 'group' ? 'group' : 'self',
      groupTracks: state.recording.groupTracks || {}
    };
    localStorage.setItem('rando_recorded_track_v1', JSON.stringify(dataToSave));
  } catch (e) {
    console.warn('[Save Recorded Track]', e);
  }
}

function loadRecordedTrackFromStorage() {
  try {
    const raw = localStorage.getItem('rando_recorded_track_v1');
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.points)) return;
    const savedGroupTracks = (data.groupTracks && typeof data.groupTracks === 'object') ? data.groupTracks : {};
    const hasSavedGroupPts = Object.values(savedGroupTracks).some(gt => gt && Array.isArray(gt.points) && gt.points.length > 0);
    if (data.points.length === 0 && !hasSavedGroupPts && !data.isActive && !data.isPaused) return;

    state.recording.isActive = !!data.isActive;
    state.recording.isPaused = !!data.isPaused;
    state.recording.startTime = data.startTime || Date.now();
    state.recording.pauseTime = data.pauseTime || null;
    state.recording.accumulatedPausedMs = data.accumulatedPausedMs || 0;
    state.recording.totalDistance = data.totalDistance || 0;
    state.recording.eleGain = data.eleGain || 0;
    state.recording.eleLoss = data.eleLoss || 0;
    state.recording.points = data.points;
    state.recording.lastPoint = data.points.length > 0 ? data.points[data.points.length - 1] : null;
    state.recording.mode = (state.isOrganizer && data.mode === 'group') ? 'group' : 'self';
    state.recording.groupTracks = savedGroupTracks;

    // Restaurer le tracé Leaflet sur la carte si disponible (multi-segments si pause/reprise)
    if (state.map && state.recording.points.length > 0) {
      const segments = buildRecordedTrackSegments(state.recording.points);
      const geom = segments.length === 1 ? segments[0] : segments;
      if (state.recording.layer) {
        state.recording.layer.setLatLngs(geom);
      } else if (segments.length > 0) {
        state.recording.layer = L.polyline(geom, {
          color: '#f43f5e',
          weight: 4,
          opacity: 0.9,
          lineJoin: 'round',
          lineCap: 'round'
        }).addTo(state.map);
      }
    }

    if (state.recording.isActive && !state.recording.isPaused) {
      startRecorderTimer();
    }
    syncNativeRecordingState();
    updateRecorderUI();
  } catch (e) {
    console.warn('[Load Recorded Track]', e);
  }
}

function setTrackColor(trackId, colorHex) {
  const track = state.tracks.find(t => t.id === trackId);
  if (!track) return;

  const foundColor = TRACK_COLORS.find(c => c.hex.toLowerCase() === colorHex.toLowerCase());
  track.color = foundColor || {
    name: 'Personnalisée',
    hex: colorHex,
    border: colorHex,
    bgClass: 'bg-emerald-500'
  };

  // 1. Mettre à jour le calque Leaflet de la trace
  const oldLayer = state.trackLayers.get(trackId);
  if (oldLayer) {
    state.map.removeLayer(oldLayer);
    state.trackLayers.delete(trackId);
  }
  renderTrackOnMap(track);

  // 2. Mettre à jour l'en-tête et la modale
  renderQuickTracksBar();
  saveHikeSessionToStorage();

  // 3. Mettre à jour le profil altimétrique si ouvert sur cette trace
  if (typeof elevationProfileState !== 'undefined' && elevationProfileState.trackId === trackId) {
    const colorDot = document.getElementById('ele-drawer-color');
    if (colorDot) colorDot.style.backgroundColor = track.color.hex;
    renderElevationChart();
  }

  // 4. Mettre à jour mon profil si cette trace est assignée
  updateProfileUI();

  // 5. Synchroniser immédiatement avec le groupe MQTT (organisateur uniquement)
  if (state.isOrganizer) {
    publishSyncTracks();
  }

  showToast(`Couleur changée : ${track.color.name} 🎨`, 'success');
}

function cycleTrackColor(trackId) {
  const track = state.tracks.find(t => t.id === trackId);
  if (!track) return;

  const currentIdx = TRACK_COLORS.findIndex(c => c.hex.toLowerCase() === (track.color.hex || '').toLowerCase());
  const nextIdx = (currentIdx + 1) % TRACK_COLORS.length;
  setTrackColor(trackId, TRACK_COLORS[nextIdx].hex);
}

function toggleTrackVisibility(trackId) {
  const track = state.tracks.find(t => t.id === trackId);
  const layer = state.trackLayers.get(trackId);
  if (!track || !layer) return;

  track.visible = !track.visible;
  if (track.visible) {
    layer.addTo(state.map);
  } else {
    state.map.removeLayer(layer);
  }
  updateAllTrackOffsets();
  renderAllWaypoints();
  saveHikeSessionToStorage();
  renderQuickTracksBar();
}

function removeTrack(trackId, options = {}) {
  if (!state.isOrganizer && !(options && options.force)) {
    showToast('🔒 Mode invité QR Code : seul l\'organisateur peut modifier les traces GPX.', 'info');
    return;
  }
  const index = state.tracks.findIndex(t => t.id === trackId);
  if (index === -1) return;

  const layer = state.trackLayers.get(trackId);
  if (layer) {
    state.map.removeLayer(layer);
    state.trackLayers.delete(trackId);
  }

  state.tracks.splice(index, 1);
  updateAllTrackOffsets();
  renderAllWaypoints();
  saveHikeSessionToStorage();
  updateProfileUI();
  renderQuickTracksBar();
}

function renderMultiTracksBar() {
  const bar = document.getElementById('multi-tracks-bar');
  if (!bar) return;
  if (!state.tracks || state.tracks.length <= 1) {
    bar.classList.add('hidden');
    bar.style.display = 'none';
    return;
  }
  bar.classList.remove('hidden');
  bar.style.display = 'flex';
  bar.innerHTML = `
    <div class="flex items-center gap-1.5 p-1 bg-slate-900/95 backdrop-blur-md border-2 border-slate-700/90 rounded-2xl shadow-2xl overflow-x-auto max-w-full">
      <span class="text-[10px] font-black uppercase text-slate-400 px-2 shrink-0">Traces :</span>
      ${state.tracks.map((t, idx) => `
        <button type="button" onclick="zoomToTrack('${t.id}')" class="px-2.5 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 transition active:scale-95 shrink-0 ${state.activeFocusedTrackId === t.id ? 'bg-emerald-500 text-slate-950 shadow-md ring-2 ring-white' : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'}" title="Centrer sur la trace : ${t.name}">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${t.color ? t.color.hex : '#10b981'};"></span>
          <span class="truncate max-w-[110px]">${t.name}</span>
          <span class="text-[10px] font-mono opacity-80">${t.totalDistance.toFixed(1)}km</span>
        </button>
      `).join('')}
      <button type="button" onclick="fitAllTracks()" class="px-2 py-1 rounded-xl text-xs font-black bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 shrink-0" title="Voir toutes les traces ensemble">
        Toutes
      </button>
      <button type="button" onclick="recenterMapOnUser()" class="px-2 py-1 rounded-xl text-xs font-black bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 border border-emerald-500/50 shrink-0 flex items-center gap-1" title="Sortir et revenir au suivi de ma position GPS">
        <span>🎯 Sortir</span>
      </button>
    </div>
  `;
}
window.renderMultiTracksBar = renderMultiTracksBar;

function zoomToTrack(trackId) {
  const track = state.tracks.find(t => t.id === trackId);
  if (!track || track.points.length === 0) return;

  state.activeFocusedTrackId = trackId;
  if (track._borderPolyline) track._borderPolyline.bringToFront();
  if (track._mainPolyline) track._mainPolyline.bringToFront();

  const latlngs = track.points.map(p => [p.lat, p.lon]);
  const bounds = L.latLngBounds(latlngs);
  state.isMapFollowingUser = false;
  updateRecenterButtonUi();
  state.map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
  renderMultiTracksBar();
  showToast(`🗺️ Centré sur la trace : ${track.name} (Sortir par le bouton GPS)`, 'info');
}

function fitAllTracks() {
  state.activeFocusedTrackId = null;
  const allPoints = [];
  state.tracks.forEach(t => {
    if (t.visible && t.points) {
      t.points.forEach(p => allPoints.push([p.lat, p.lon]));
    }
    if (t.visible && Array.isArray(t.waypoints)) {
      t.waypoints.forEach(w => {
        if (typeof w.lat === 'number' && typeof w.lon === 'number') {
          allPoints.push([w.lat, w.lon]);
        }
      });
    }
  });

  state.isMapFollowingUser = false;
  updateRecenterButtonUi();
  renderMultiTracksBar();

  if (allPoints.length > 0 && state.map) {
    const bounds = L.latLngBounds(allPoints);
    state.map.fitBounds(bounds, { padding: [50, 50] });
    showToast(`🗺️ Vue d'ensemble des parcours (Sortir par le bouton GPS)`, 'info');
  } else if (state.isTrackingGps && state.map && state.myUser.lat !== null && state.myUser.lon !== null && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon)) {
    state.map.setView([state.myUser.lat, state.myUser.lon], 15, { animate: true });
  }
}

// ============================================================================
// PROFIL ALTIMÉTRIQUE INTERACTIF, ZOOMABLE (1x à 12x) & PLEIN ÉCRAN
// ============================================================================
const elevationProfileState = {
  trackId: null,
  zoomLevel: 1, // 1, 1.5, 2, 3, 5, 8, 12
  zoomSteps: [1, 1.5, 2, 3, 5, 8, 12],
  windowStartPct: 0, // 0 à 100%
  windowEndPct: 100, // 0 à 100%
  activePoints: [],
  allPoints: [],
  userProgress: null,
  isExpanded: false
};

function getUserProgressOnTrack(track, user) {
  if (!track || !track.points || track.points.length === 0) return null;
  if (!user || user.lat === null || user.lon === null || isNaN(user.lat) || isNaN(user.lon)) return null;

  let closestIndex = 0;
  let minDistance = Infinity;
  for (let i = 0; i < track.points.length; i++) {
    const pt = track.points[i];
    const dist = calculateDistance(user.lat, user.lon, pt.lat, pt.lon);
    if (dist < minDistance) {
      minDistance = dist;
      closestIndex = i;
    }
  }

  // Si l'utilisateur est à plus de 1.5 km de ce tracé (consultation hors zone), pas de ligne parasite
  if (minDistance > 1.5) {
    return null;
  }

  const closestPt = track.points[closestIndex];
  const distFromStart = closestPt.distanceFromStart || 0;
  const totalDist = track.totalDistance || (track.points[track.points.length - 1].distanceFromStart || 1);
  const remainingDist = Math.max(0, totalDist - distFromStart);
  const isOffTrack = minDistance > 0.05; // > 50 m

  let remainingEleGain = 0;
  for (let i = closestIndex; i < track.points.length - 1; i++) {
    const diff = (track.points[i + 1].ele || 0) - (track.points[i].ele || 0);
    if (diff > 0.5) remainingEleGain += diff;
  }

  return {
    closestIndex,
    closestPt,
    distFromStart,
    totalDist,
    remainingDist,
    remainingEleGain: Math.round(remainingEleGain),
    minDistance,
    isOffTrack,
    ele: (user.ele !== null && !isNaN(user.ele) && user.ele > -100) ? user.ele : closestPt.ele
  };
}

function openElevationDrawer(trackId) {
  const track = state.tracks.find(t => t.id === trackId);
  if (!track || track.points.length === 0) return;

  elevationProfileState.trackId = trackId;
  elevationProfileState.allPoints = track.points;
  elevationProfileState.zoomLevel = 1;
  elevationProfileState.windowStartPct = 0;
  elevationProfileState.windowEndPct = 100;

  const drawer = document.getElementById('elevation-drawer');
  const title = document.getElementById('ele-drawer-title');
  const colorDot = document.getElementById('ele-drawer-color');

  if (title) title.textContent = `${track.name}`;
  if (colorDot) colorDot.style.backgroundColor = track.color.hex || '#10b981';

  if (drawer) {
    drawer.classList.remove('hidden');
    makeElementInteractive(drawer);
  }
  pushModalState('elevation-drawer');

  renderElevationChart();
}

function renderElevationChart() {
  const track = state.tracks.find(t => t.id === elevationProfileState.trackId);
  if (!track) return;
  normalizeTrackMetrics(track);
  if (Array.isArray(track.points) && track.points.length > 0) {
    elevationProfileState.allPoints = track.points;
  }
  if (!elevationProfileState.allPoints || elevationProfileState.allPoints.length === 0) return;

  const totalPts = elevationProfileState.allPoints.length;
  const startIdx = Math.max(0, Math.floor((elevationProfileState.windowStartPct / 100) * (totalPts - 1)));
  const endIdx = Math.min(totalPts - 1, Math.ceil((elevationProfileState.windowEndPct / 100) * (totalPts - 1)));
  
  const visiblePoints = elevationProfileState.allPoints.slice(startIdx, Math.max(startIdx + 2, endIdx + 1));
  elevationProfileState.activePoints = visiblePoints;

  // Calcul des métadonnées sur la portion active
  const firstPt = visiblePoints[0];
  const lastPt = visiblePoints[visiblePoints.length - 1];
  const firstDist = Number(firstPt.distanceFromStart) || 0;
  const lastDist = Number(lastPt.distanceFromStart) || 0;
  const segDist = Math.max(0.05, (lastDist - firstDist));
  
  let segEleGain = 0;
  let segMinEle = Infinity;
  let segMaxEle = -Infinity;

  for (let i = 0; i < visiblePoints.length; i++) {
    const p = visiblePoints[i];
    if (p.ele < segMinEle) segMinEle = p.ele;
    if (p.ele > segMaxEle) segMaxEle = p.ele;
    if (i > 0) {
      const diff = p.ele - visiblePoints[i - 1].ele;
      if (diff > 0.5) segEleGain += diff;
    }
  }
  if (segMinEle === Infinity) segMinEle = 0;
  if (segMaxEle === -Infinity) segMaxEle = 0;

  const avgSlope = (segEleGain / (segDist * 1000)) * 100;

  // Mise à jour des cartes métriques
  const distEl = document.getElementById('ele-stat-dist');
  const gainEl = document.getElementById('ele-stat-gain');
  const minmaxEl = document.getElementById('ele-stat-minmax');
  const slopeEl = document.getElementById('ele-stat-slope');
  const rangeTextEl = document.getElementById('ele-drawer-range-text');
  const zoomBadge = document.getElementById('ele-zoom-badge');

  if (distEl) distEl.textContent = `${segDist.toFixed(1)} km`;
  if (gainEl) gainEl.textContent = `+${Math.round(segEleGain)} m`;
  if (minmaxEl) minmaxEl.textContent = `${Math.round(segMinEle)} / ${Math.round(segMaxEle)} m`;
  if (slopeEl) slopeEl.textContent = `${avgSlope.toFixed(1)} %`;
  if (rangeTextEl) rangeTextEl.textContent = `${firstDist.toFixed(1)} km → ${lastDist.toFixed(1)} km (${segDist.toFixed(1)} km)`;
  
  if (zoomBadge) {
    if (elevationProfileState.zoomLevel === 1) {
      zoomBadge.textContent = 'Zoom 1x (Tout)';
      zoomBadge.className = 'text-[11px] font-black px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0';
    } else {
      zoomBadge.textContent = `Zoom ${elevationProfileState.zoomLevel}x`;
      zoomBadge.className = 'text-[11px] font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0 animate-pulse';
    }
  }

  // Mise à jour de la minimap / scrubber
  const minimapViewport = document.getElementById('ele-minimap-viewport');
  if (minimapViewport) {
    const leftPct = elevationProfileState.windowStartPct;
    const widthPct = Math.max(4, elevationProfileState.windowEndPct - elevationProfileState.windowStartPct);
    minimapViewport.style.left = `${leftPct}%`;
    minimapViewport.style.width = `${widthPct}%`;
  }

  // État des boutons Pan
  const panLeftBtn = document.getElementById('ele-pan-left-btn');
  const panRightBtn = document.getElementById('ele-pan-right-btn');
  if (panLeftBtn) panLeftBtn.disabled = (elevationProfileState.windowStartPct <= 0.1);
  if (panRightBtn) panRightBtn.disabled = (elevationProfileState.windowEndPct >= 99.9);

  // Échantillonnage pour le tracé graphique (max 120 points pour fluidité 60fps)
  const maxChartPts = 120;
  const chartStep = Math.max(1, Math.floor(visiblePoints.length / maxChartPts));
  const labels = [];
  const elevationData = [];
  const sampledIndices = [];

  for (let i = 0; i < visiblePoints.length; i += chartStep) {
    const pt = visiblePoints[i];
    labels.push((Number(pt.distanceFromStart) || 0).toFixed(1) + ' km');
    elevationData.push(pt.ele);
    sampledIndices.push(startIdx + i);
  }

  // Toujours inclure le dernier point
  const lastSampledPt = visiblePoints[visiblePoints.length - 1];
  const lastSampledLabel = (Number(lastSampledPt.distanceFromStart) || 0).toFixed(1) + ' km';
  if (labels[labels.length - 1] !== lastSampledLabel) {
    labels.push(lastSampledLabel);
    elevationData.push(lastSampledPt.ele);
    sampledIndices.push(endIdx);
  }

  if (state.chartInstance) {
    state.chartInstance.destroy();
  }

  const userProgress = getUserProgressOnTrack(track, state.myUser);
  elevationProfileState.userProgress = userProgress;

  // Plugin de rendu de la position temps réel sur la courbe altimétrique (trait vertical + balise)
  const userElevationMarkerPlugin = {
    id: 'userElevationMarker',
    afterDraw: (chart) => {
      const activeUserProgress = elevationProfileState.userProgress;
      if (!activeUserProgress) return;
      const userDistKm = activeUserProgress.distFromStart;

      // Si le marcheur est hors de la plage zoomée visible, ne rien tracer
      if (userDistKm < firstDist || userDistKm > lastDist) return;

      const xScale = chart.scales.x;
      const yScale = chart.scales.y;
      if (!xScale || !yScale) return;

      let pixelX = null;
      let curveY = null;

      for (let i = 0; i < sampledIndices.length - 1; i++) {
        const d0 = Number(elevationProfileState.allPoints[sampledIndices[i]].distanceFromStart) || 0;
        const d1 = Number(elevationProfileState.allPoints[sampledIndices[i + 1]].distanceFromStart) || 0;
        if (userDistKm >= d0 && userDistKm <= d1) {
          const t = (d1 > d0) ? (userDistKm - d0) / (d1 - d0) : 0;
          const x0 = xScale.getPixelForValue(i);
          const x1 = xScale.getPixelForValue(i + 1);
          pixelX = x0 + t * (x1 - x0);

          const y0 = yScale.getPixelForValue(elevationData[i]);
          const y1 = yScale.getPixelForValue(elevationData[i + 1]);
          curveY = y0 + t * (y1 - y0);
          break;
        }
      }

      if (pixelX === null) {
        if (Math.abs(userDistKm - lastDist) <= 0.15) {
          const lastIdx = labels.length - 1;
          pixelX = xScale.getPixelForValue(lastIdx);
          curveY = yScale.getPixelForValue(elevationData[lastIdx]);
        } else if (Math.abs(userDistKm - firstDist) <= 0.15) {
          pixelX = xScale.getPixelForValue(0);
          curveY = yScale.getPixelForValue(elevationData[0]);
        }
      }

      if (pixelX === null || isNaN(pixelX)) return;

      const chartArea = chart.chartArea;
      const topY = chartArea.top;
      const bottomY = chartArea.bottom;
      const ctx = chart.ctx;
      ctx.save();

      // Ombre portée subtile pour détacher le trait du fond
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.moveTo(pixelX, topY + 22);
      ctx.lineTo(pixelX, bottomY);
      ctx.stroke();

      // Trait vertical pointillé haute visibilité (Ambre vif #f59e0b ou Rouge #ef4444)
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = activeUserProgress.isOffTrack ? '#ef4444' : '#f59e0b';
      ctx.moveTo(pixelX, topY + 22);
      ctx.lineTo(pixelX, bottomY);
      ctx.stroke();

      // Point lumineux sur la courbe altimétrique
      if (curveY !== null && !isNaN(curveY)) {
        ctx.beginPath();
        ctx.setLineDash([]);
        ctx.arc(pixelX, curveY, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = activeUserProgress.isOffTrack ? '#ef4444' : '#f59e0b';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pixelX, curveY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
      }

      // Badge Pilule au sommet : "📍 Vous (XXXm)"
      ctx.setLineDash([]);
      const userEle = Math.round(activeUserProgress.ele);
      const badgeText = activeUserProgress.isOffTrack ? `⚠️ Vous (${userEle}m)` : `📍 Vous (${userEle}m)`;
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      const textMetrics = ctx.measureText(badgeText);
      const textWidth = textMetrics.width;
      const badgeW = textWidth + 16;
      const badgeH = 20;
      let badgeX = pixelX - badgeW / 2;
      if (badgeX < chartArea.left + 4) badgeX = chartArea.left + 4;
      if (badgeX + badgeW > chartArea.right - 4) badgeX = chartArea.right - badgeW - 4;
      const badgeY = topY + 2;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;

      ctx.fillStyle = activeUserProgress.isOffTrack ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 10);
      } else {
        ctx.rect(badgeX, badgeY, badgeW, badgeH);
      }
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = '#020617';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2);

      ctx.restore();
    }
  };

  const canvas = document.getElementById('elevation-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height || 180);
  gradient.addColorStop(0, (track.color.hex || '#10b981') + 'cc');
  gradient.addColorStop(1, (track.color.hex || '#10b981') + '08');

  state.chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Altitude (m)',
        data: elevationData,
        borderColor: track.color.hex || '#10b981',
        borderWidth: 3,
        backgroundColor: gradient,
        fill: true,
        tension: 0.25,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#ffffff',
        pointHoverBorderColor: track.color.hex || '#10b981',
        pointHoverBorderWidth: 2.5
      }]
    },
    plugins: [userElevationMarkerPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        intersect: false,
        mode: 'index'
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleColor: '#94a3b8',
          bodyColor: '#f8fafc',
          bodyFont: { weight: 'bold', size: 14 },
          borderColor: 'rgba(255, 255, 255, 0.25)',
          borderWidth: 1.5,
          padding: 10,
          displayColors: false,
          callbacks: {
            title: (items) => `Position : ${items[0].label}`,
            label: (item) => `Altitude : ${Math.round(item.raw)} m`
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
          ticks: { color: '#94a3b8', font: { size: 11, weight: 'bold' }, maxTicksLimit: 6 }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
          ticks: { color: '#94a3b8', font: { size: 11, weight: 'bold' } }
        }
      },
      onHover: (event, activeElements) => {
        if (activeElements && activeElements.length > 0) {
          const sampleIdx = activeElements[0].index;
          if (sampleIdx < sampledIndices.length) {
            const rawIdx = sampledIndices[sampleIdx];
            if (rawIdx < elevationProfileState.allPoints.length) {
              const pt = elevationProfileState.allPoints[rawIdx];
              updateHoverMapMarker(pt.lat, pt.lon);
            }
          }
        }
      }
    }
  });

  updateElevationUserPositionUI(userProgress);
}

function updateElevationUserPositionUI(userProgress) {
  const posInfoEl = document.getElementById('ele-drawer-user-pos-info');
  if (!posInfoEl) return;

  if (userProgress) {
    const userEle = Math.round(userProgress.ele);
    const distDone = userProgress.distFromStart.toFixed(1);
    const distLeft = userProgress.remainingDist.toFixed(1);
    const dPlusLeft = userProgress.remainingEleGain;
    if (userProgress.isOffTrack) {
      const distOff = Math.round(userProgress.minDistance * 1000);
      posInfoEl.innerHTML = `<span class="text-amber-400 font-bold">⚠️ Écart tracé (${distOff}m)</span> • <span class="text-slate-200 font-mono font-bold">km ${distDone} (${userEle}m)</span> • Reste : ${distLeft}km (+${dPlusLeft}m)`;
    } else {
      posInfoEl.innerHTML = `<span class="text-emerald-400 font-bold">📍 Vous êtes au km ${distDone} (${userEle}m)</span> • Reste : <span class="text-slate-200 font-bold">${distLeft} km</span> (+${dPlusLeft}m D+)`;
    }
    delete posInfoEl.dataset.showingHint;
  } else if (posInfoEl.dataset.showingHint !== '1') {
    posInfoEl.innerHTML = `<i data-lucide="mouse-pointer" class="w-3 h-3 text-emerald-400 shrink-0"></i><span>Touchez ou survolez la courbe pour voir l'altitude et le point GPS sur la carte</span>`;
    posInfoEl.dataset.showingHint = '1';
    if (window.lucide && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }
  }
}

function refreshElevationUserMarker() {
  const eleDrawer = document.getElementById('elevation-drawer');
  if (!eleDrawer || eleDrawer.classList.contains('hidden') || !elevationProfileState.trackId) return;
  const track = state.tracks.find(t => t.id === elevationProfileState.trackId);
  if (!track || !Array.isArray(track.points) || track.points.length === 0) return;

  const userProgress = getUserProgressOnTrack(track, state.myUser);
  elevationProfileState.userProgress = userProgress;
  updateElevationUserPositionUI(userProgress);

  if (state.chartInstance && typeof state.chartInstance.update === 'function') {
    try {
      state.chartInstance.update('none');
    } catch (e) {
      renderElevationChart();
    }
  } else {
    renderElevationChart();
  }
}
window.refreshElevationUserMarker = refreshElevationUserMarker;

function zoomInElevation() {
  const steps = elevationProfileState.zoomSteps;
  const currentIdx = steps.indexOf(elevationProfileState.zoomLevel);
  const nextIdx = Math.min(steps.length - 1, (currentIdx === -1 ? 0 : currentIdx) + 1);
  setElevationZoomLevel(steps[nextIdx]);
}

function zoomOutElevation() {
  const steps = elevationProfileState.zoomSteps;
  const currentIdx = steps.indexOf(elevationProfileState.zoomLevel);
  const nextIdx = Math.max(0, (currentIdx === -1 ? 0 : currentIdx) - 1);
  setElevationZoomLevel(steps[nextIdx]);
}

function resetElevationZoom() {
  setElevationZoomLevel(1);
}

function setElevationZoomLevel(newLevel) {
  elevationProfileState.zoomLevel = newLevel;

  if (newLevel === 1) {
    elevationProfileState.windowStartPct = 0;
    elevationProfileState.windowEndPct = 100;
  } else {
    const currentCenter = (elevationProfileState.windowStartPct + elevationProfileState.windowEndPct) / 2;
    const windowWidth = 100 / newLevel;
    let start = currentCenter - (windowWidth / 2);
    let end = currentCenter + (windowWidth / 2);

    if (start < 0) {
      end += -start;
      start = 0;
    }
    if (end > 100) {
      start -= (end - 100);
      end = 100;
    }
    elevationProfileState.windowStartPct = Math.max(0, start);
    elevationProfileState.windowEndPct = Math.min(100, end);
  }

  renderElevationChart();
}

function panElevation(direction) {
  if (elevationProfileState.zoomLevel <= 1) return;

  const windowWidth = elevationProfileState.windowEndPct - elevationProfileState.windowStartPct;
  const step = windowWidth * 0.35 * direction;

  let newStart = elevationProfileState.windowStartPct + step;
  let newEnd = elevationProfileState.windowEndPct + step;

  if (newStart < 0) {
    newStart = 0;
    newEnd = windowWidth;
  }
  if (newEnd > 100) {
    newEnd = 100;
    newStart = 100 - windowWidth;
  }

  elevationProfileState.windowStartPct = Math.max(0, newStart);
  elevationProfileState.windowEndPct = Math.min(100, newEnd);

  renderElevationChart();
}

function handleElevationMinimapClick(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const clickX = event.clientX - rect.left;
  const clickPct = (clickX / rect.width) * 100;

  if (elevationProfileState.zoomLevel <= 1) {
    elevationProfileState.zoomLevel = 2;
  }

  const windowWidth = 100 / elevationProfileState.zoomLevel;
  let start = clickPct - (windowWidth / 2);
  let end = clickPct + (windowWidth / 2);

  if (start < 0) {
    end += -start;
    start = 0;
  }
  if (end > 100) {
    start -= (end - 100);
    end = 100;
  }

  elevationProfileState.windowStartPct = Math.max(0, start);
  elevationProfileState.windowEndPct = Math.min(100, end);

  renderElevationChart();
}

function fitMapToZoomedSection() {
  if (!elevationProfileState.activePoints || elevationProfileState.activePoints.length === 0) return;

  const latlngs = elevationProfileState.activePoints.map(p => [p.lat, p.lon]);
  const bounds = L.latLngBounds(latlngs);
  state.map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
  showToast('🎯 Carte cadrée sur la section zoomée', 'success');
}

function toggleElevationFullscreen() {
  const drawer = document.getElementById('elevation-drawer');
  const icon = document.getElementById('ele-fullscreen-icon');
  if (!drawer) return;

  elevationProfileState.isExpanded = !elevationProfileState.isExpanded;

  if (elevationProfileState.isExpanded) {
    drawer.classList.add('is-fullscreen');
    if (icon) {
      icon.setAttribute('data-lucide', 'minimize-2');
    }
  } else {
    drawer.classList.remove('is-fullscreen');
    if (icon) {
      icon.setAttribute('data-lucide', 'maximize-2');
    }
  }

  setTimeout(() => {
    if (state.chartInstance) {
      state.chartInstance.resize();
    }
    lucide.createIcons();
  }, 100);
}

function closeElevationDrawer() {
  const drawer = document.getElementById('elevation-drawer');
  const icon = document.getElementById('ele-fullscreen-icon');
  if (drawer) {
    drawer.classList.add('hidden');
    drawer.classList.remove('is-fullscreen');
    elevationProfileState.isExpanded = false;
    if (icon) {
      icon.setAttribute('data-lucide', 'maximize-2');
    }
  }
  if (state.hoverMarker) {
    state.map.removeLayer(state.hoverMarker);
    state.hoverMarker = null;
  }
}

function updateHoverMapMarker(lat, lon) {
  if (!state.hoverMarker) {
    const icon = L.divIcon({
      className: 'hover-pin',
      html: '<div class="w-6 h-6 rounded-full bg-white border-4 border-emerald-500 shadow-2xl animate-ping"></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    state.hoverMarker = L.marker([lat, lon], { icon: icon }).addTo(state.map);
  } else {
    state.hoverMarker.setLatLng([lat, lon]);
  }
}

// ============================================================================
// SUIVI DES RANDONNEURS SUR LA CARTE AVEC DÉCALAGE ANTI-SUPERPOSITION (COLOCALISATION)
// ============================================================================
function getUserColocalizationOffset(user) {
  if (!user || typeof user.lat !== 'number' || typeof user.lon !== 'number') {
    return { dx: 0, dy: 0 };
  }

  // Rassembler tous les marcheurs valides actifs présents sur la carte
  const allUsers = [state.myUser, ...Array.from(state.otherUsers.values())]
    .filter(u => u && typeof u.lat === 'number' && typeof u.lon === 'number');

  // Trouver ceux qui sont colocalisés (à moins de 6 mètres)
  const cluster = allUsers.filter(u => {
    const d = calculateDistance(user.lat, user.lon, u.lat, u.lon);
    return d < 0.006; // 6 mètres
  });

  if (cluster.length <= 1) {
    return { dx: 0, dy: 0 };
  }

  // Tri stable et déterministe (par id)
  cluster.sort((a, b) => (a.id || '').localeCompare(b.id || ''));
  const idx = cluster.findIndex(u => u.id === user.id);
  if (idx === -1) return { dx: 0, dy: 0 };

  const N = cluster.length;
  if (N === 2) {
    // 2 marcheurs colocalisés : éventail côte à côte gauche / droite (-24px / +24px)
    const dx = (idx === 0) ? -24 : 24;
    return { dx, dy: 0 };
  }

  // 3 marcheurs ou plus : rosace circulaire équilibrée (rayon 28px)
  const radius = 28;
  const angle = (2 * Math.PI * idx) / N - (Math.PI / 2);
  const dx = Math.round(Math.cos(angle) * radius);
  const dy = Math.round(Math.sin(angle) * radius);
  return { dx, dy };
}

function refreshColocalizedMarkers(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return;
  const allUsers = [state.myUser, ...Array.from(state.otherUsers.values())];
  allUsers.forEach(u => {
    if (u && typeof u.lat === 'number' && typeof u.lon === 'number') {
      const d = calculateDistance(lat, lon, u.lat, u.lon);
      if (d < 0.006) {
        const off = getUserColocalizationOffset(u);
        const pin = document.getElementById(`marker-${u.id}`);
        if (pin) {
          pin.style.transform = (off.dx !== 0 || off.dy !== 0) ? `translate(${off.dx}px, ${off.dy}px)` : '';
        }
      }
    }
  });
}

function generateUserPopupHtml(userId) {
  const isMe = (userId === state.myUser.id);
  const user = isMe ? state.myUser : state.otherUsers.get(userId);
  if (!user) return '';

  const now = Date.now();
  const timeSinceSeenMs = now - (user.lastSeen || now);
  const isZoneBlanche = !isMe && timeSinceSeenMs > 2 * 60 * 1000;
  const minSinceSeen = Math.max(1, Math.round(timeSinceSeenMs / 60000));

  // Rôle spécifique uniquement si Guide / Serre-file / Secours / QG
  let roleBadge = '';
  if (user.role) {
    const r = user.role.toLowerCase();
    if (r.includes('guide')) roleBadge = '👑 ';
    else if (r.includes('serre-file')) roleBadge = '🛡️ ';
    else if (r.includes('secours') || r.includes('sécurité') || r.includes('pc')) roleBadge = '🚑 ';
    else if (r.includes('qg') || r.includes('commandement')) roleBadge = '🏛️ ';
  }

  // Nom affiché : pour "Moi", si le prénom n'a pas encore été personnalisé, afficher "Moi"
  let rawName = (user.name || '').trim();
  let displayName = rawName;
  if (isMe && (!rawName || rawName.toLowerCase() === 'randonneur' || rawName.toLowerCase() === 'marcheur')) {
    displayName = 'Moi';
  } else if (!rawName) {
    displayName = isMe ? 'Moi' : 'Randonneur';
  }

  const hasMePos = typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
  const hasUserPos = typeof user.lat === 'number' && typeof user.lon === 'number' && !isNaN(user.lat) && !isNaN(user.lon);
  const distFromMe = isMe ? 0 : ((hasMePos && hasUserPos) ? calculateDistance(state.myUser.lat, state.myUser.lon, user.lat, user.lon) : null);
  const distFromMeStr = distFromMe === null ? '--' : (distFromMe < 1 ? `${Math.round(distFromMe * 1000)} m` : `${distFromMe.toFixed(1)} km`);
  const progress = computeTrackProgress(user);

  // Récupérer tous les autres membres du groupe pour calculer les distances directes à vol d'oiseau
  const allGroupUsers = [state.myUser, ...Array.from(state.otherUsers.values())];
  const otherGroupMembers = allGroupUsers.filter(p => p && p.id !== user.id && typeof p.lat === 'number' && typeof p.lon === 'number');

  // Calcul rigoureux et transparent de l'écart réel à la trace GPX
  let ecartDisplayVal = '--';
  let ecartDisplayColor = 'text-slate-400';
  let ecartStatusTag = '';
  let isFarFromTrack = false;

  if (progress && typeof progress.distanceToTrack === 'number') {
    const dMeters = Math.round(progress.distanceToTrack * 1000);
    if (dMeters < 30) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-emerald-400';
      ecartStatusTag = 'Sur tracé';
    } else if (dMeters < 150) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-emerald-300';
      ecartStatusTag = 'Proche';
    } else if (dMeters < 1000) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-amber-400';
      ecartStatusTag = 'Écart';
      isFarFromTrack = true;
    } else {
      ecartDisplayVal = `${(progress.distanceToTrack).toFixed(1)} km`;
      ecartDisplayColor = 'text-rose-400';
      ecartStatusTag = 'Hors circuit';
      isFarFromTrack = true;
    }
  } else if (!isMe) {
    ecartDisplayVal = distFromMeStr;
    ecartDisplayColor = 'text-blue-400';
    ecartStatusTag = 'Dist. / Vous';
  }

  const userHasPos = (typeof user.lat === 'number' && typeof user.lon === 'number' && !isNaN(user.lat) && !isNaN(user.lon));
  const userDD = userHasPos ? formatDD(user.lat, user.lon) : 'Position en cours...';
  const userDMS = userHasPos ? formatDMS(user.lat, user.lon) : '--';
  const userUTM = userHasPos ? formatUTM(user.lat, user.lon) : '--';

  // Si le nom de la ville est absent ou était un pays par erreur ("France"), forcer la résolution
  if (user.cityName === 'France' || user.cityName === 'Espagne' || user.cityName === 'Suisse' || user.cityName === 'Royaume-Uni' || user.cityName === 'Zone internationale') {
    user.cityName = null;
  }

  if (userHasPos && !user.cityName) {
    fetchCityName(user.lat, user.lon).then(city => {
      if (city) {
        user.cityName = city;
        const updateCityInDom = () => {
          const cityEl = document.getElementById(`user-popup-city-${user.id}`);
          if (cityEl) cityEl.textContent = city;
        };
        updateCityInDom();
        setTimeout(updateCityInDom, 150);
        setTimeout(updateCityInDom, 500);
      }
    });
  }

  return `
    <div id="user-popup-content-${user.id}" class="p-1.5 space-y-2.5 min-w-[260px] max-w-[320px] overflow-hidden box-border cursor-grab select-none">
      <!-- Barre de déplacement & Zoom de la fenêtre popup -->
      <div class="popup-drag-bar flex items-center justify-between text-[11px] font-bold text-slate-300">
        <span class="flex items-center gap-1.5 cursor-grab shrink-0">
          <span class="text-emerald-400 font-mono text-sm leading-none">⠿</span>
          <span class="font-black text-slate-100">Glissez pour déplacer</span>
        </span>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="adjustPopupZoom(this, -0.15)" class="popup-zoom-btn" title="Réduire la taille">A-</button>
          <span class="popup-zoom-level-badge text-[10px] font-mono text-emerald-400 px-1 font-black">100%</span>
          <button type="button" onclick="adjustPopupZoom(this, 0.15)" class="popup-zoom-btn" title="Agrandir la taille">A+</button>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="text-[10px] text-slate-400 uppercase tracking-wider font-semibold truncate hidden sm:inline">${isMe ? 'Moi' : 'Profil'}</span>
          <button type="button" onclick="if(state.map) state.map.closePopup();" class="w-6 h-6 rounded-lg bg-slate-800 hover:bg-red-600/90 text-slate-300 hover:text-white flex items-center justify-center font-black text-xs transition active:scale-95 border border-slate-700/60 ml-0.5" title="Fermer la fiche">✕</button>
        </div>
      </div>

      <!-- En-tête Participant GÉANT -->
      <div class="flex items-center gap-2.5 pb-2.5 border-b-2 border-slate-700/80">
        <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl font-black text-white shadow-xl shrink-0 border-2 border-white/80 overflow-hidden" style="background-color: ${user.color || '#059669'}">
          ${formatAvatarHtml(user.icon || '🌲')}
        </div>
        <div class="min-w-0 flex-1">
          <div class="font-black text-base sm:text-lg text-white truncate leading-tight">${displayName} ${isMe ? '<span class="text-xs text-emerald-400 font-bold ml-1">(Moi)</span>' : ''}</div>
          <div class="flex items-center gap-1.5 mt-1 flex-wrap text-xs">
            <span class="px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 font-bold border border-slate-700 text-[11px] truncate">${user.role || 'Randonneur'}</span>
            ${!isMe ? `<span id="user-popup-dist-me-${user.id}" class="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/40 text-[11px] truncate">📍 ${distFromMeStr}</span>` : ''}
            ${progress ? `<span id="user-popup-eta-short-${user.id}" class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-black border border-amber-500/40 text-[11px] shrink-0">ETA ${progress.etaShort}</span>` : ''}
            ${isZoneBlanche ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-black border border-amber-500/40 text-[11px] truncate">🌲 ${minSinceSeen}m</span>` : ''}
          </div>
        </div>
      </div>

      <!-- Grille 4 Cartes Statistiques Haut Contraste -->
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">Vitesse Moy.</span>
          <span id="user-popup-speed-${user.id}" class="text-sm sm:text-base font-black text-white mt-0.5 font-mono truncate">${(user.movingAvgSpeed && user.movingAvgSpeed > 0 ? user.movingAvgSpeed : (user.speed || 0)).toFixed(1)} <span class="text-[10px] font-bold text-slate-400">km/h</span></span>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">Altitude</span>
          <span id="user-popup-ele-${user.id}" class="text-sm sm:text-base font-black text-white mt-0.5 font-mono truncate">${Math.round(user.ele || 0)} <span class="text-[10px] font-bold text-slate-400">m</span></span>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <span class="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">Batterie</span>
          <span id="user-popup-battery-${user.id}" class="text-sm sm:text-base font-black mt-0.5 font-mono truncate ${user.battery < 20 ? 'text-red-400' : 'text-emerald-400'}">${user.battery || 90}%</span>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col min-w-0 overflow-hidden shadow-inner">
          <div class="flex items-center justify-between">
            <span class="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">Écart Trace</span>
            ${ecartStatusTag ? `<span id="user-popup-ecart-tag-${user.id}" class="text-[9px] font-black uppercase px-1 py-0.2 rounded shrink-0 ${isFarFromTrack ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'}">${ecartStatusTag}</span>` : ''}
          </div>
          <span id="user-popup-ecart-${user.id}" class="text-sm sm:text-base font-black ${ecartDisplayColor} mt-0.5 font-mono truncate">${ecartDisplayVal}</span>
        </div>
      </div>

      <!-- Coordonnées GPS, DMS, UTM & Ville du Randonneur -->
      ${userHasPos ? `
        <div class="p-2.5 rounded-2xl bg-slate-950/95 border border-emerald-500/50 space-y-1 text-xs font-mono shadow-inner">
          <div class="flex items-center justify-between pb-1 border-b border-slate-800 text-[11px] font-black font-sans uppercase">
            <span class="text-emerald-400 flex items-center gap-1 font-bold">📍 Position & Coordonnées</span>
            <button type="button" onclick="copyUserCoords('${user.id}')" class="py-0.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold active:scale-95 transition cursor-pointer" title="Copier les coordonnées du randonneur">📋 Copier</button>
          </div>
          <div class="flex items-baseline justify-between gap-2 text-sky-300 font-sans">
            <span class="text-[10px] font-black uppercase text-slate-400 shrink-0">Ville :</span>
            <span class="font-bold text-right select-all" id="user-popup-city-${user.id}">${user.cityName || 'Recherche...'}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2 text-white">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DD) :</span>
            <span id="user-popup-dd-${user.id}" class="font-bold text-right select-all">${userDD}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2 text-emerald-300">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DMS) :</span>
            <span id="user-popup-dms-${user.id}" class="font-bold text-right select-all">${userDMS}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2 text-amber-300">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">UTM :</span>
            <span id="user-popup-utm-${user.id}" class="font-bold text-right select-all">${userUTM}</span>
          </div>
        </div>
      ` : ''}

      <!-- Distances directes aux autres marcheurs (à vol d'oiseau) -->
      ${otherGroupMembers.length > 0 ? `
        <div class="p-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 space-y-1.5 shadow-inner">
          <div class="text-[11px] font-black text-slate-300 uppercase tracking-wider flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <span class="text-blue-400">📏</span>
              <span>Distances aux autres marcheurs</span>
            </span>
            <span class="text-[9px] text-slate-400 font-semibold">(vol d'oiseau)</span>
          </div>
          <div id="user-popup-distances-${user.id}" class="space-y-1 max-h-[130px] overflow-y-auto pr-0.5 custom-scrollbar">
            ${otherGroupMembers.map(p => {
              const d = calculateDistance(user.lat, user.lon, p.lat, p.lon);
              const dStr = d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(2)} km`;
              const isPMe = (p.id === state.myUser.id);
              const pName = (isPMe && (!p.name || p.name.toLowerCase() === 'randonneur' || p.name.toLowerCase() === 'marcheur')) ? 'Moi' : (p.name || 'Marcheur');
              return `
                <div class="flex items-center justify-between py-1 px-2 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs">
                  <div class="flex items-center gap-2 truncate max-w-[170px]">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style="background-color: ${p.color || '#10b981'};"></span>
                    <span class="font-bold text-slate-200 truncate flex items-center gap-1"><span class="w-4 h-4 inline-flex items-center justify-center shrink-0 overflow-hidden">${formatAvatarHtml(p.icon || '🥾')}</span> <span>${pName}</span> ${isPMe ? '<span class="text-[10px] text-emerald-400 font-bold">(Moi)</span>' : ''}</span>
                  </div>
                  <span class="font-mono font-black text-blue-400 text-xs shrink-0">${dStr}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Progression & ETA de Trace -->
      ${progress ? `
        <div class="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2 shadow-inner">
          <div class="flex items-center justify-between">
            <span class="font-black text-sm text-slate-200 flex items-center gap-2 truncate max-w-[170px]">
              <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${progress.trackColor};"></span>
              <span class="truncate">${progress.trackName}</span>
            </span>
            <span id="user-popup-progress-pct-${user.id}" class="font-mono font-black text-emerald-400 text-sm">${progress.progressPct}%</span>
          </div>
          <div class="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div id="user-popup-progress-bar-${user.id}" class="h-full rounded-full transition-all duration-300" style="width: ${progress.progressPct}%; background-color: ${progress.trackColor};"></div>
          </div>
          <div class="flex items-center justify-between text-xs text-slate-300 pt-0.5">
            <span id="user-popup-progress-rem-${user.id}" class="font-bold">Reste ${progress.remainingDist.toFixed(1)} km <span class="text-slate-400">(+${progress.remainingEleGain}m D+)</span></span>
          </div>
          ${isFarFromTrack ? `
            <div class="bg-amber-500/15 border border-amber-500/35 rounded-xl px-2.5 py-1.5 text-xs text-amber-200 flex items-center justify-between">
              <span class="font-bold">⚠️ Hors circuit (${ecartDisplayVal})</span>
              <span class="text-[11px] text-amber-300 font-mono">Départ à ${(progress.distToStart || progress.distanceToTrack).toFixed(1)} km</span>
            </div>
          ` : ''}
          <div class="bg-amber-500/15 border border-amber-500/35 rounded-xl px-2.5 py-1.5 flex items-center justify-between">
            <span class="text-xs font-bold text-amber-200">Arrivée estimée :</span>
            <span id="user-popup-eta-${user.id}" class="text-sm font-black text-amber-300 font-mono">${progress.etaString}</span>
          </div>
        </div>
      ` : ''}

      ${user.isSos ? `
        <div class="p-3 rounded-2xl bg-red-600/30 border-2 border-red-500 text-red-200 text-sm font-black flex items-center gap-2.5 shadow-lg animate-pulse">
          <i data-lucide="alert-triangle" class="w-6 h-6 text-red-400 shrink-0"></i>
          <span>🚨 ALERTE SOS SIGNALÉE !</span>
        </div>
      ` : ''}

      <div class="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 flex items-center justify-between font-semibold">
        <span>${isZoneBlanche ? '🌲 Zone blanche (dernière pos.)' : '🟢 Signal GPS direct'}</span>
        <span id="user-popup-lastseen-${user.id}" class="${isZoneBlanche ? 'text-amber-300 font-bold' : 'text-slate-200'}">${new Date(user.lastSeen || now).toLocaleTimeString()} ${isZoneBlanche ? `(il y a ${minSinceSeen} min)` : ''}</span>
      </div>

      ${(isMe && userHasPos) ? `
        <div class="pt-2 border-t border-slate-700/80">
          <button type="button" id="btn-suricate-my-pos" onclick="reportSuricateAtMyPosition()" class="w-full py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 hover:text-white border border-amber-500/60 font-black text-xs flex items-center justify-center gap-2 transition active:scale-95 shadow-md cursor-pointer" title="Copier mes coordonnées exactes et ouvrir le signalement Suricate">
            <span>🛡️</span>
            <span>Signaler sur Suricate (ma position)</span>
          </button>
        </div>
      ` : ''}

      ${(!isMe) ? `
        <div class="pt-2 border-t border-slate-700/80">
          <button onclick="deleteParticipant('${user.id}')" class="w-full py-2.5 px-3 rounded-xl bg-red-600/20 hover:bg-red-600/35 text-red-300 hover:text-white border border-red-500/50 hover:border-red-400 font-black text-xs flex items-center justify-center gap-2 transition active:scale-95 shadow-md" title="Supprimer ce marcheur de la session">
            <i data-lucide="user-x" class="w-4 h-4 text-red-400"></i>
            <span>Supprimer ce marcheur</span>
          </button>
        </div>
      ` : ''}
    </div>
  `;
}

function copyUserCoords(userId) {
  const isMe = (userId === state.myUser.id);
  const user = isMe ? state.myUser : state.otherUsers.get(userId);
  if (!user || typeof user.lat !== 'number' || typeof user.lon !== 'number' || isNaN(user.lat) || isNaN(user.lon)) {
    showToast('❌ Position du randonneur indisponible', 'error');
    return;
  }
  const name = user.name || (isMe ? 'Moi' : 'Randonneur');
  const dd = formatDD(user.lat, user.lon);
  const dms = formatDMS(user.lat, user.lon);
  const utm = formatUTM(user.lat, user.lon);
  const city = user.cityName ? `📍 Commune : ${user.cityName}\n` : '';
  const text = `🥾 RANDONNEUR : ${name}\n${city}1. GPS (DD) : ${dd}\n2. GPS (DMS) : ${dms}\n3. UTM (WGS84) : ${utm}`;
  copyToClipboard(text, `📋 Coordonnées de ${name} copiées !`, 'Coordonnées du randonneur :');
}
window.copyUserCoords = copyUserCoords;

function updateUserPopupInPlace(userId, marker) {
  const container = document.getElementById(`user-popup-content-${userId}`);
  if (!container) {
    if (marker && marker.isPopupOpen && marker.isPopupOpen()) {
      marker.setPopupContent(generateUserPopupHtml(userId));
      if (window.lucide && lucide.createIcons) lucide.createIcons();
    }
    return;
  }

  const user = (userId === state.myUser.id) ? state.myUser : state.otherUsers.get(userId);
  if (!user) return;

  const isMe = (user.id === state.myUser.id);
  const now = Date.now();
  const timeSinceSeenMs = now - (user.lastSeen || now);
  const isZoneBlanche = !isMe && timeSinceSeenMs > 2 * 60 * 1000;
  const minSinceSeen = Math.max(1, Math.round(timeSinceSeenMs / 60000));
  const progress = computeTrackProgress(user);

  let distFromMe = null;
  if (!isMe && typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' &&
      typeof user.lat === 'number' && typeof user.lon === 'number') {
    distFromMe = calculateDistance(state.myUser.lat, state.myUser.lon, user.lat, user.lon);
  }
  const distFromMeStr = distFromMe === null ? '--' : (distFromMe < 1 ? `${Math.round(distFromMe * 1000)} m` : `${distFromMe.toFixed(1)} km`);

  // 1. Vitesse
  const speedEl = document.getElementById(`user-popup-speed-${userId}`);
  if (speedEl) {
    const spd = (user.movingAvgSpeed && user.movingAvgSpeed > 0 ? user.movingAvgSpeed : (user.speed || 0)).toFixed(1);
    speedEl.innerHTML = `${spd} <span class="text-[10px] font-bold text-slate-400">km/h</span>`;
  }

  // 2. Altitude
  const eleEl = document.getElementById(`user-popup-ele-${userId}`);
  if (eleEl) {
    eleEl.innerHTML = `${Math.round(user.ele || 0)} <span class="text-[10px] font-bold text-slate-400">m</span>`;
  }

  // 3. Batterie
  const batEl = document.getElementById(`user-popup-battery-${userId}`);
  if (batEl) {
    if (userId === state.myUser.id) {
      batEl.textContent = getBatteryStatusLabel(false);
    } else {
      batEl.textContent = `${user.battery || 90}%`;
    }
    batEl.className = `text-sm sm:text-base font-black mt-0.5 font-mono truncate ${user.battery < 20 ? 'text-red-400' : 'text-emerald-400'}`;
  }

  // 4. Écart Trace
  let ecartDisplayVal = '--';
  let ecartDisplayColor = 'text-slate-400';
  let ecartStatusTag = '';
  let isFarFromTrack = false;
  if (progress && typeof progress.distanceToTrack === 'number') {
    const dMeters = Math.round(progress.distanceToTrack * 1000);
    if (dMeters < 30) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-emerald-400';
      ecartStatusTag = 'Sur tracé';
    } else if (dMeters < 150) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-emerald-300';
      ecartStatusTag = 'Proche';
    } else if (dMeters < 1000) {
      ecartDisplayVal = `${dMeters} m`;
      ecartDisplayColor = 'text-amber-400';
      ecartStatusTag = 'Écart';
      isFarFromTrack = true;
    } else {
      ecartDisplayVal = `${(progress.distanceToTrack).toFixed(1)} km`;
      ecartDisplayColor = 'text-rose-400';
      ecartStatusTag = 'Hors circuit';
      isFarFromTrack = true;
    }
  } else if (!isMe) {
    ecartDisplayVal = distFromMeStr;
    ecartDisplayColor = 'text-blue-400';
    ecartStatusTag = 'Dist. / Vous';
  }

  const ecartEl = document.getElementById(`user-popup-ecart-${userId}`);
  if (ecartEl) {
    ecartEl.textContent = ecartDisplayVal;
    ecartEl.className = `text-sm sm:text-base font-black ${ecartDisplayColor} mt-0.5 font-mono truncate`;
  }
  const ecartTagEl = document.getElementById(`user-popup-ecart-tag-${userId}`);
  if (ecartTagEl) {
    ecartTagEl.textContent = ecartStatusTag;
    ecartTagEl.className = `text-[9px] font-black uppercase px-1 py-0.2 rounded shrink-0 ${isFarFromTrack ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'}`;
  }

  // 5. Coordonnées
  const userHasPos = (typeof user.lat === 'number' && typeof user.lon === 'number' && !isNaN(user.lat) && !isNaN(user.lon));
  if (userHasPos) {
    const ddEl = document.getElementById(`user-popup-dd-${userId}`);
    if (ddEl) ddEl.textContent = formatDD(user.lat, user.lon);
    const dmsEl = document.getElementById(`user-popup-dms-${userId}`);
    if (dmsEl) dmsEl.textContent = formatDMS(user.lat, user.lon);
    const utmEl = document.getElementById(`user-popup-utm-${userId}`);
    if (utmEl) utmEl.textContent = formatUTM(user.lat, user.lon);
  }

  // 6. Ville
  const cityEl = document.getElementById(`user-popup-city-${userId}`);
  if (cityEl && user.cityName) {
    cityEl.textContent = user.cityName;
  }

  // 7. Distance / Vous (dans le badge d'en-tête)
  const distMeEl = document.getElementById(`user-popup-dist-me-${userId}`);
  if (distMeEl) {
    distMeEl.textContent = `📍 ${distFromMeStr}`;
  }

  // 8. Progression & ETA
  if (progress) {
    const pctEl = document.getElementById(`user-popup-progress-pct-${userId}`);
    if (pctEl) pctEl.textContent = `${progress.progressPct}%`;
    const barEl = document.getElementById(`user-popup-progress-bar-${userId}`);
    if (barEl) barEl.style.width = `${progress.progressPct}%`;
    const remEl = document.getElementById(`user-popup-progress-rem-${userId}`);
    if (remEl) remEl.innerHTML = `Reste ${progress.remainingDist.toFixed(1)} km <span class="text-slate-400">(+${progress.remainingEleGain}m D+)</span>`;
    const etaEl = document.getElementById(`user-popup-eta-${userId}`);
    if (etaEl) etaEl.textContent = progress.etaString;
    const etaShortEl = document.getElementById(`user-popup-eta-short-${userId}`);
    if (etaShortEl) etaShortEl.textContent = `ETA ${progress.etaShort}`;
  }

  // 9. Dernier signal
  const lastSeenEl = document.getElementById(`user-popup-lastseen-${userId}`);
  if (lastSeenEl) {
    lastSeenEl.textContent = `${new Date(user.lastSeen || now).toLocaleTimeString()} ${isZoneBlanche ? `(il y a ${minSinceSeen} min)` : ''}`;
  }
}
window.updateUserPopupInPlace = updateUserPopupInPlace;

function refreshActiveUserPopups() {
  state.userMarkers.forEach((marker, userId) => {
    if (marker && marker.isPopupOpen && marker.isPopupOpen()) {
      updateUserPopupInPlace(userId, marker);
    }
  });
}

function createOrUpdateUserMarker(user) {
  if (!user || user.lat === null || user.lat === undefined || isNaN(user.lat) ||
      user.lon === null || user.lon === undefined || isNaN(user.lon)) {
    return;
  }
  if (!state.map) return;
  let marker = state.userMarkers.get(user.id);
  const isMe = user.id === state.myUser.id;
  const now = Date.now();
  const timeSinceSeenMs = now - (user.lastSeen || now);
  const isZoneBlanche = !isMe && timeSinceSeenMs > 2 * 60 * 1000;
  const minSinceSeen = Math.max(1, Math.round(timeSinceSeenMs / 60000));

  const sosClass = user.isSos ? 'is-sos' : '';
  const liveClass = (!user.isSos && !isZoneBlanche) ? 'is-live' : '';
  
  // Rôle spécifique uniquement si Guide / Serre-file / Secours / QG (pas d'icône redondante pour les marcheurs standards)
  let roleBadge = '';
  if (user.role) {
    const r = user.role.toLowerCase();
    if (r.includes('guide')) roleBadge = '👑 ';
    else if (r.includes('serre-file')) roleBadge = '🛡️ ';
    else if (r.includes('secours') || r.includes('sécurité') || r.includes('pc')) roleBadge = '🚑 ';
    else if (r.includes('qg') || r.includes('commandement')) roleBadge = '🏛️ ';
  }

  // Nom affiché : pour "Moi", si le prénom n'a pas encore été personnalisé, afficher "Moi"
  let rawName = (user.name || '').trim();
  let displayName = rawName;
  if (isMe && (!rawName || rawName.toLowerCase() === 'randonneur' || rawName.toLowerCase() === 'marcheur')) {
    displayName = 'Moi';
  } else if (!rawName) {
    displayName = isMe ? 'Moi' : 'Randonneur';
  }

  const offset = getUserColocalizationOffset(user);
  const transformStyle = (offset.dx !== 0 || offset.dy !== 0) ? `transform: translate(${offset.dx}px, ${offset.dy}px);` : '';

  const html = `
    <div class="user-marker-pin" id="marker-${user.id}" style="${transformStyle}">
      <div class="user-avatar-bubble ${liveClass} ${sosClass}" style="background-color: ${user.color || '#059669'}; ${isZoneBlanche ? 'opacity: 0.85; filter: saturate(0.8);' : ''}">
        ${formatAvatarHtml(user.icon || '🥾')}
      </div>
      <div class="user-label-tag" style="${isZoneBlanche ? 'border-color: #f59e0b; background: rgba(15,23,42,0.95);' : ''}">
        ${roleBadge ? `<span>${roleBadge}</span>` : ''}
        <span>${displayName}</span>
        ${user.isSos ? '<span class="text-red-400 font-black ml-1 animate-pulse">SOS</span>' : ''}
        ${isZoneBlanche ? '<span class="text-[10px] text-amber-300 font-black ml-1">🌲 ' + minSinceSeen + 'm</span>' : ''}
      </div>
    </div>
  `;

  const customIcon = L.divIcon({
    className: 'custom-user-leaflet-icon',
    html: html,
    iconSize: [70, 90],
    iconAnchor: [35, 55],
    popupAnchor: [0, -55]
  });

  const popupOptions = {
    autoPan: true,
    autoPanPaddingTopLeft: (typeof L !== 'undefined' && L.point) ? L.point(16, 95) : [16, 95],
    autoPanPaddingBottomRight: (typeof L !== 'undefined' && L.point) ? L.point(16, 100) : [16, 100],
    autoPanPadding: [16, 95],
    closeButton: true
  };

  if (!marker) {
    marker = L.marker([user.lat, user.lon], { icon: customIcon }).addTo(state.map);
    state.userMarkers.set(user.id, marker);
    marker.bindPopup(() => generateUserPopupHtml(user.id), popupOptions);
    marker.on('click', (e) => {
      if (e && e.originalEvent) L.DomEvent.stopPropagation(e);
      openUserDetailModal(user.id);
    });
  } else {
    marker.setLatLng([user.lat, user.lon]);
    marker.setIcon(customIcon);
    marker.bindPopup(() => generateUserPopupHtml(user.id), popupOptions);
    marker.off('click');
    marker.on('click', (e) => {
      if (e && e.originalEvent) L.DomEvent.stopPropagation(e);
      openUserDetailModal(user.id);
    });
    if (marker.isPopupOpen && marker.isPopupOpen()) {
      updateUserPopupInPlace(user.id, marker);
    }
  }

  // Actualiser instantanément la disposition des autres marcheurs colocalisés proches
  setTimeout(() => refreshColocalizedMarkers(user.lat, user.lon), 50);
}

function removeUserMarker(userId) {
  const marker = state.userMarkers.get(userId);
  if (marker) {
    state.map.removeLayer(marker);
    state.userMarkers.delete(userId);
  }
}

// ============================================================================
// MODALE DÉTAILLÉE DU RANDONNEUR (PLEINE PAGE CALÉE EN HAUT SANS DÉPLACEMENT)
// ============================================================================
function openUserDetailModal(userId) {
  const modal = document.getElementById('user-detail-modal');
  if (!modal) return;

  const isMe = (userId === state.myUser.id);
  const user = isMe ? state.myUser : state.otherUsers.get(userId);
  if (!user) return;

  state.selectedDetailUserId = userId;

  const avatarEl = document.getElementById('user-detail-avatar');
  const nameEl = document.getElementById('user-detail-name');
  const roleEl = document.getElementById('user-detail-role');
  const statusBadgeEl = document.getElementById('user-detail-status-badge');
  const bodyEl = document.getElementById('user-detail-modal-body');

  const now = Date.now();
  const timeSinceSeenMs = now - (user.lastSeen || now);
  const isZoneBlanche = !isMe && timeSinceSeenMs > 2 * 60 * 1000;
  const minSinceSeen = Math.max(1, Math.round(timeSinceSeenMs / 60000));

  let rawName = (user.name || '').trim();
  let displayName = rawName;
  if (isMe && (!rawName || rawName.toLowerCase() === 'randonneur' || rawName.toLowerCase() === 'marcheur')) {
    displayName = 'Moi';
  } else if (!rawName) {
    displayName = isMe ? 'Moi' : 'Randonneur';
  }

  if (avatarEl) {
    avatarEl.style.backgroundColor = user.color || '#059669';
    avatarEl.innerHTML = formatAvatarHtml(user.icon || '🥾');
  }

  if (nameEl) {
    nameEl.textContent = displayName + (isMe ? ' (Moi)' : '');
  }

  if (roleEl) {
    roleEl.textContent = user.role || 'Randonneur';
  }

  if (statusBadgeEl) {
    if (user.isSos) {
      statusBadgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-red-600 text-white animate-pulse';
      statusBadgeEl.textContent = '🚨 SOS ACTIF';
    } else if (isZoneBlanche) {
      statusBadgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/25 text-amber-300 border border-amber-500/50';
      statusBadgeEl.textContent = `🌲 Signal il y a ${minSinceSeen}m`;
    } else {
      statusBadgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
      statusBadgeEl.textContent = '🟢 En Direct';
    }
  }

  if (bodyEl) {
    let rawHtml = generateUserPopupHtml(userId);
    // Nettoyer la barre de drag "⠿ Glissez pour déplacer" car la modale est fixe calée en haut
    rawHtml = rawHtml.replace(/<div class="popup-drag-bar[\s\S]*?<\/div>\s*<\/div>/i, '');
    bodyEl.innerHTML = rawHtml;
    bodyEl.scrollTop = 0;
  }

  // Caler fermement en haut sans déplacement (drag & drop désactivé)
  modal.style.transform = '';
  const innerCard = modal.querySelector('div');
  if (innerCard) {
    innerCard.style.transform = '';
    innerCard.style.left = '';
    innerCard.style.top = '';
  }

  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  bringWindowToFront(modal);
  pushModalState('user-detail-modal');
  if (window.lucide) window.lucide.createIcons();
}

function closeUserDetailModal() {
  const modal = document.getElementById('user-detail-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

function centerOnUserFromDetailModal() {
  const userId = state.selectedDetailUserId;
  closeUserDetailModal();
  if (userId) {
    centerOnUser(userId);
  }
}

// ============================================================================
// DÉDUPLICATION AUTOMATIQUE INTELLIGENTE DES RANDONNEURS (ANTI-DOUBLONS GHOSTS & ACCENTS)
// ============================================================================
function normalizeHikerName(name) {
  if (!name) return '';
  return name
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function deduplicateUsersByName() {
  const genericNormalized = new Set(['randonneur', 'marcheur', 'participant', 'guide', 'guidedetete', 'animateur', '']);
  const byNormName = new Map();
  const myNorm = normalizeHikerName(state.myUser ? state.myUser.name : '');

  // Purger les marqueurs orphelins sur la carte Leaflet
  const activeIds = new Set([state.myUser.id, ...Array.from(state.otherUsers.keys())]);
  state.userMarkers.forEach((marker, markerId) => {
    if (!activeIds.has(markerId) || (typeof dismissedUserIds !== 'undefined' && dismissedUserIds.has(markerId))) {
      if (state.map && state.map.hasLayer(marker)) {
        state.map.removeLayer(marker);
      }
      state.userMarkers.delete(markerId);
    }
  });

  state.otherUsers.forEach((user, id) => {
    // 0. Si mon propre ID s'est retrouvé dans otherUsers ou si l'utilisateur a été supprimé
    if (id === state.myUser.id || user.id === state.myUser.id || (typeof dismissedUserIds !== 'undefined' && (dismissedUserIds.has(id) || dismissedUserIds.has(user.id)))) {
      removeUserMarker(id);
      state.otherUsers.delete(id);
      return;
    }

    if (!user.name || !user.name.trim()) {
      user.name = 'Randonneur';
    }

    const uNorm = normalizeHikerName(user.name);

    // 0bis. Si un participant dans otherUsers a le même nom que MOI (ex: clone de "Jean-Luc"),
    // c'est obligatoirement un fantôme de moi-même (autre onglet, APK ou session résiduelle).
    // On l'élimine immédiatement pour ne jamais afficher de double de soi-même !
    if (myNorm && uNorm && myNorm === uNorm && !genericNormalized.has(uNorm)) {
      removeUserMarker(id);
      state.otherUsers.delete(id);
      return;
    }

    // Si c'est un nom personnalisé (non-générique) et qu'il existe déjà un autre participant avec ce même nom exact,
    // fusionner pour garder la session la plus récente (gestion des reconnexions)
    if (uNorm && !genericNormalized.has(uNorm)) {
      if (byNormName.has(uNorm)) {
        const existing = byNormName.get(uNorm);
        const existingTime = existing.lastSeen || 0;
        const thisTime = user.lastSeen || 0;

        // Conserver la session la plus fraîche/active
        if (thisTime >= existingTime) {
          removeUserMarker(existing.id);
          state.otherUsers.delete(existing.id);
          byNormName.set(uNorm, user);
        } else {
          removeUserMarker(id);
          state.otherUsers.delete(id);
        }
      } else {
        byNormName.set(uNorm, user);
      }
    }
  });
}

function renderUsersList() {
  const container = document.getElementById('users-list-container');
  if (!container) return;

  const now = Date.now();
  const maxAgeMs = 5 * 3600 * 1000; // 5 heures de rétention pour préserver le suivi en zone blanche

  // 1. Dédupliquer automatiquement par nom avant le rendu
  deduplicateUsersByName();

  // 2. Nettoyer les expirés > 5h
  state.otherUsers.forEach((user, id) => {
    if (now - (user.lastSeen || 0) > maxAgeMs) {
      removeUserMarker(id);
      state.otherUsers.delete(id);
    }
  });

  const allUsers = [state.myUser, ...Array.from(state.otherUsers.values())].slice(0, MAX_USERS);
  const totalCount = allUsers.length;

  const panelBadge = document.getElementById('users-badge');
  const navBadge = document.getElementById('nav-users-badge');
  if (panelBadge) panelBadge.textContent = `${totalCount}/${MAX_USERS}`;
  if (navBadge) navBadge.textContent = totalCount;

  const mySpeedStat = document.getElementById('my-speed-stat');
  const myEleStat = document.getElementById('my-ele-stat');
  const myBatteryStat = document.getElementById('my-battery-stat');

  const displayMySpeed = (state.myUser.movingAvgSpeed && state.myUser.movingAvgSpeed > 0)
    ? state.myUser.movingAvgSpeed.toFixed(1)
    : (state.myUser.speed || 0).toFixed(1);
  if (mySpeedStat) mySpeedStat.textContent = `${displayMySpeed} km/h`;
  if (myEleStat) myEleStat.textContent = `${Math.round(state.myUser.ele || 0)} m`;
  if (myBatteryStat) myBatteryStat.textContent = getBatteryStatusLabel(false);

  // Mettre à jour l'ETA de "Moi"
  const myProgress = computeTrackProgress(state.myUser);
  const myNameEta = document.getElementById('my-name-eta');
  if (myNameEta) {
    if (myProgress) {
      myNameEta.textContent = `• ETA ${myProgress.etaShort}`;
    } else {
      myNameEta.textContent = '• ETA --:--';
    }
  }

  const myEtaCard = document.getElementById('my-eta-card');
  if (myEtaCard) {
    if (myProgress) {
      myEtaCard.classList.remove('hidden');
      document.getElementById('my-track-dot').style.backgroundColor = myProgress.trackColor;
      document.getElementById('my-track-label').textContent = myProgress.trackName;
      document.getElementById('my-progress-pct').textContent = `${myProgress.progressPct}%`;
      document.getElementById('my-progress-bar').style.width = `${myProgress.progressPct}%`;
      document.getElementById('my-progress-bar').style.backgroundColor = myProgress.trackColor;
      document.getElementById('my-remaining-dist').textContent = `${myProgress.remainingDist.toFixed(1)} km`;
      document.getElementById('my-remaining-ele').textContent = `(+${myProgress.remainingEleGain}m D+)`;
      document.getElementById('my-eta-time').textContent = myProgress.etaString;
    } else {
      myEtaCard.classList.add('hidden');
    }
  }

  const otherUsersList = Array.from(state.otherUsers.values());

  if (otherUsersList.length === 0) {
    container.innerHTML = `
      <div class="text-center py-6 px-4 bg-slate-800/60 rounded-3xl border border-slate-700/80 text-slate-300 text-sm flex flex-col items-center gap-3 shadow-xl">
        <div class="w-14 h-14 rounded-2xl bg-blue-500/20 border border-blue-400/40 text-blue-400 flex items-center justify-center shadow-inner">
          <i data-lucide="users" class="w-8 h-8"></i>
        </div>
        <div>
          <div class="font-black text-white text-base">Vous êtes seul sur ce salon</div>
          <div class="text-xs text-slate-400 mt-1 font-semibold">Invitez vos compagnons pour les voir en direct sur la carte avec leur vitesse, progression et ETA.</div>
        </div>
        <button onclick="openInviteModal()" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-sm flex items-center justify-center gap-2.5 shadow-lg active:scale-95 transition">
          <i data-lucide="qr-code" class="w-5 h-5"></i>
          <span>📲 Afficher le QR Code d'invitation</span>
        </button>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  container.innerHTML = otherUsersList.map(u => {
    const hasMePos = typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
    const hasUserPos = typeof u.lat === 'number' && typeof u.lon === 'number' && !isNaN(u.lat) && !isNaN(u.lon);
    const dist = (hasMePos && hasUserPos) ? calculateDistance(state.myUser.lat, state.myUser.lon, u.lat, u.lon) : null;
    const distStr = dist === null ? '--' : (dist < 1 ? `${Math.round(dist * 1000)} m` : `${dist.toFixed(1)} km`);
    const timeSinceMs = now - (u.lastSeen || now);
    const isZoneBlanche = timeSinceMs > 2 * 60 * 1000;
    const minAgo = Math.max(1, Math.round(timeSinceMs / 60000));
    const progress = computeTrackProgress(u);

    return `
      <div class="p-4 rounded-3xl bg-slate-800/95 border-2 ${u.isSos ? 'border-red-500 bg-red-950/40 shadow-red-500/20' : isZoneBlanche ? 'border-amber-500/50 bg-slate-850' : 'border-slate-700'} hover:border-slate-500 transition flex flex-col gap-3 cursor-pointer active:scale-98 shadow-xl" onclick="centerOnUser('${u.id}')">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3.5 min-w-0 flex-1">
            <div class="w-14 h-14 rounded-full flex items-center justify-center text-3xl font-black text-white shrink-0 shadow-lg relative border-2 border-white/90 overflow-hidden" style="background-color: ${u.color || '#3b82f6'}; ${isZoneBlanche ? 'opacity: 0.85;' : ''}">
              ${formatAvatarHtml(u.icon || '🥾')}
              ${u.isSos ? '<span class="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 border-2 border-white animate-ping"></span>' : ''}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="font-black text-lg sm:text-xl text-white truncate">${u.name}</span>
                ${u.isSos ? '<span class="text-xs font-black px-2.5 py-0.5 rounded-full bg-red-600 text-white animate-pulse">SOS</span>' : ''}
                ${isZoneBlanche ? `<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">🌲 Zone blanche (${minAgo} min)</span>` : '<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">🟢 Direct</span>'}
              </div>
              <div class="flex items-center gap-2 text-xs sm:text-sm mt-1 flex-wrap">
                <span class="text-slate-300 font-bold truncate">${u.role}</span>
                <span class="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-black border border-amber-500/40 shrink-0">ETA ${progress ? progress.etaShort : '--:--'}</span>
              </div>
            </div>
          </div>

          <div class="text-right shrink-0 flex flex-col items-end">
            <div class="font-black text-lg sm:text-xl text-blue-400 font-mono">${distStr}</div>
            ${timeSinceMs > 15000 ? `<div class="text-[10px] text-slate-400 font-bold">${timeSinceMs > 60000 ? `(il y a ${minAgo} min)` : `(il y a ${Math.round(timeSinceMs / 1000)}s)`}</div>` : ''}
            <div class="text-xs text-slate-300 font-black flex items-center gap-1.5 mt-1">
              <span>${(u.movingAvgSpeed && u.movingAvgSpeed > 0 ? u.movingAvgSpeed : (u.speed || 0)).toFixed(1)} km/h ${u.isAutoPaused ? '⏸️' : ''}</span>
              <span class="text-slate-500">•</span>
              <span class="${u.battery < 20 ? 'text-red-400' : 'text-emerald-400'}">${u.battery}% 🔋</span>
            </div>
            <button onclick="event.stopPropagation(); deleteParticipant('${u.id}')" class="mt-2 px-2.5 py-1 rounded-xl bg-red-600/20 hover:bg-red-600/40 border border-red-500/50 text-red-300 hover:text-white font-black text-xs flex items-center gap-1.5 transition active:scale-95 shadow-sm cursor-pointer" title="Supprimer ce marcheur">
              <i data-lucide="user-x" class="w-3.5 h-3.5 text-red-400"></i>
              <span>Supprimer</span>
            </button>
          </div>
        </div>

        ${progress ? `
          <div class="pt-2.5 border-t border-slate-700/80 flex flex-col gap-2 text-xs">
            <div class="flex items-center justify-between text-slate-200">
              <span class="font-black text-sm flex items-center gap-2 truncate max-w-[200px]">
                <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${progress.trackColor};"></span>
                <span class="truncate">${progress.trackName}</span>
              </span>
              <span class="font-black text-emerald-400 font-mono text-sm">${progress.progressPct}%</span>
            </div>
            <div class="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-700">
              <div class="h-full rounded-full transition-all duration-300" style="width: ${progress.progressPct}%; background-color: ${progress.trackColor};"></div>
            </div>
            <div class="flex items-center justify-between text-xs text-slate-300">
              <span class="font-bold">Reste ${progress.remainingDist.toFixed(1)} km (+${progress.remainingEleGain}m D+)</span>
              <span class="text-amber-300 font-black text-xs font-mono">Arrivée : ${progress.etaString}</span>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  lucide.createIcons();
  renderAnnouncementHistory();
}

function centerOnUser(userId) {
  let user = userId === state.myUser.id ? state.myUser : state.otherUsers.get(userId);
  if (!user) return;

  if (user.lat === null || user.lat === undefined || isNaN(user.lat) ||
      user.lon === null || user.lon === undefined || isNaN(user.lon)) {
    showToast(`Position de ${user.name || 'ce marcheur'} en attente du GPS...`, 'info');
    return;
  }

  state.isMapFollowingUser = (userId === state.myUser.id);
  updateRecenterButtonUi();

  if (state.map) {
    state.map.setView([user.lat, user.lon], 16, { animate: true });
  }
  const marker = state.userMarkers.get(userId);
  if (marker) marker.openPopup();
  closeAllDrawers();
}

// ============================================================================
// TIROIR DES PARTICIPANTS (AVEC GESTION TACTILE & BACKDROP)
// ============================================================================
function toggleUsersDrawer() {
  const usersPanel = document.getElementById('users-panel');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!usersPanel) return;

  closeEmergencyModal();

  if (state.activeDrawer === 'users' && !usersPanel.classList.contains('drawer-closed')) {
    closeAllDrawers();
  } else {
    usersPanel.classList.remove('drawer-closed');
    usersPanel.classList.add('drawer-open');
    if (backdrop) backdrop.classList.remove('hidden');
    state.activeDrawer = 'users';
    const navUsers = document.getElementById('nav-btn-users');
    if (navUsers) navUsers.classList.add('text-indigo-400');
    pushModalState('users-panel');
  }
}

function onNavGpsClick() {
  closeAllDrawers();
  closeEmergencyModal();
  try { autoPromptBatteryOptimizationIfNeeded(); } catch(e) {}
  state.activeFocusedTrackId = null;
  state.isMapFollowingUser = true;
  updateRecenterButtonUi();
  renderMultiTracksBar();
  if (state.isTrackingGps && state.myUser.lat && state.myUser.lon) {
    if (state.map) {
      state.map.setView([state.myUser.lat, state.myUser.lon], Math.max(state.map.getZoom(), 16), { animate: true });
    }
    showToast(`🎯 Suivi automatique continu activé (${state.myUser.cityName || 'Ma position'})`, 'info');
  } else {
    state.gpsStartTime = Date.now();
    geolocateCurrentLocation();
  }
}

function onNavTracesClick() {
  closeAllDrawers();
  closeEmergencyModal();
  if (state.tracks.length === 0) {
    openTracksModal();
    return;
  }
  if (state.tracks.length === 1) {
    zoomToTrack(state.tracks[0].id);
    return;
  }
  // S'il y a plusieurs traces : alterner d'une trace à la suivante
  state.currentTrackFocusIndex = ((state.currentTrackFocusIndex ?? -1) + 1) % (state.tracks.length + 1);
  if (state.currentTrackFocusIndex < state.tracks.length) {
    const t = state.tracks[state.currentTrackFocusIndex];
    zoomToTrack(t.id);
  } else {
    fitAllTracks();
  }
}

function openDrawer(panelName) {
  const usersPanel = document.getElementById('users-panel');
  const backdrop = document.getElementById('drawer-backdrop');
  if (panelName === 'users' && usersPanel) {
    closeEmergencyModal();
    usersPanel.classList.remove('drawer-closed');
    usersPanel.classList.add('drawer-open');
    if (backdrop) backdrop.classList.remove('hidden');
    state.activeDrawer = 'users';
    const navUsers = document.getElementById('nav-btn-users');
    if (navUsers) navUsers.classList.add('text-indigo-400');
    pushModalState('users-panel');
  }
}

function closeAllDrawers() {
  const usersPanel = document.getElementById('users-panel');
  const backdrop = document.getElementById('drawer-backdrop');
  if (usersPanel) {
    usersPanel.classList.add('drawer-closed');
    usersPanel.classList.remove('drawer-open');
  }
  if (backdrop) backdrop.classList.add('hidden');
  const navUsers = document.getElementById('nav-btn-users');
  if (navUsers) navUsers.classList.remove('text-indigo-400');
  state.activeDrawer = null;
}

// ============================================================================
// GÉOLOCALISATION GPS AUTOMATIQUE AVEC DURÉE LIMITE (MAX 8H/24H)
// ============================================================================
function checkGpsExpiry() {
  if (!state.isTrackingGps || !state.gpsStartTime) return;

  const elapsedMs = Date.now() - state.gpsStartTime;
  const maxMs = (state.shareDurationHours || 8) * 3600 * 1000;

  if (elapsedMs >= maxMs) {
    stopGpsWatch();
    showToast(`⏳ Durée maximale atteinte (${state.shareDurationHours || 8}h). Arrêt automatique du suivi.`, 'info');
    if (window.AndroidBridge && typeof window.AndroidBridge.closeApp === 'function') {
      window.AndroidBridge.closeApp();
    }
  }
}

// ============================================================================
// ALERTE SONORE & VIBRATION EN CAS DE SORTIE DE TRACE GPX (OFF-TRACK)
// ============================================================================
function playOffTrackAlertSound() {
  // Vérifier si l'utilisateur a désactivé les alertes pour les sorties de trace
  if (!isOffTrackSoundEnabled()) {
    console.log('[Audio] Alerte sonore et vibration sortie de trace désactivées par l\'utilisateur');
    return;
  }

  if (navigator.vibrate) {
    try {
      navigator.vibrate([300, 150, 300, 150, 300]);
    } catch (e) {}
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = (typeof audioContextKeeper !== 'undefined' && audioContextKeeper && audioContextKeeper.state !== 'closed') ? audioContextKeeper : new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      // 3 Bips distinctifs d'alerte sécurité (440Hz -> 660Hz -> 440Hz)
      const tones = [440, 660, 440];
      tones.forEach((f, i) => {
        const t = now + (i * 0.18);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.35, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.14);
      });
    }
  } catch (e) {
    console.warn('[Audio] Alerte hors-trace:', e);
  }
}


let gpsCurrentHighAccuracy = true;
let gpsRetryTimer = null;
let gpsHighAccUpgradeTimer = null;
let gpsLastBroadcastPos = null;
let gpsConsecutiveErrors = 0;
let gpsUserStoppedManually = false;
let gpsPollInFlight = false;
let lastGpsRewatchTime = 0;

function startGpsWatch(useHighAccuracy = true) {
  gpsUserStoppedManually = false;
  gpsCurrentHighAccuracy = Boolean(useHighAccuracy);
  if (gpsRetryTimer) {
    clearTimeout(gpsRetryTimer);
    gpsRetryTimer = null;
  }
  if (gpsHighAccUpgradeTimer) {
    clearTimeout(gpsHighAccUpgradeTimer);
    gpsHighAccUpgradeTimer = null;
  }

  const navBubble = document.getElementById('nav-gps-bubble');
  const navIcon = document.getElementById('nav-gps-icon');
  const navLabel = document.getElementById('nav-gps-label');

  if (navLabel) navLabel.textContent = 'Recherche...';
  if (navBubble) navBubble.className = 'rounded-full bg-amber-500/30 border-3 sm:border-4 border-amber-400 flex items-center justify-center shadow-2xl transition animate-pulse';
  if (navIcon) navIcon.className = 'text-amber-300 stroke-[2.8] animate-spin';

  if (!state.gpsStartTime) {
    state.gpsStartTime = Date.now();
  }

  if (!state.expiryCheckInterval) {
    state.expiryCheckInterval = setInterval(checkGpsExpiry, 60000);
  }

  const onPositionSuccess = (pos) => {
    checkGpsExpiry();
    if (!state.isTrackingGps && state.gpsStartTime && (Date.now() - state.gpsStartTime >= state.shareDurationHours * 3600 * 1000)) {
      return;
    }

    gpsConsecutiveErrors = 0;
    const now = Date.now();
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    const rawSpeed = (typeof pos.coords.speed === 'number' && !isNaN(pos.coords.speed) && pos.coords.speed >= 0)
      ? (pos.coords.speed * 3.6)
      : 0.0;

    let stepDist = 0;
    let dtSec = 0;
    if (state.lastGpsPos && state.lastGpsTimestamp) {
      dtSec = (now - state.lastGpsTimestamp) / 1000;
      stepDist = calculateDistance(state.lastGpsPos.lat, state.lastGpsPos.lon, lat, lon);
    }

    if (!state.lastSpeedAnchorPos || !state.lastSpeedAnchorTime) {
      state.lastSpeedAnchorPos = { lat, lon };
      state.lastSpeedAnchorTime = now;
    }
    const anchorDist = calculateDistance(state.lastSpeedAnchorPos.lat, state.lastSpeedAnchorPos.lon, lat, lon);
    const dtAnchorSec = (now - state.lastSpeedAnchorTime) / 1000;

    // Détermination de la vitesse instantanée réelle (y compris intervalles > 35s ou multi-ticks lents)
    let instantSpeed = rawSpeed;
    if (instantSpeed < 0.6) {
      if (stepDist > 0.003 && dtSec > 0 && dtSec < 180) {
        const derivedSpeed = (stepDist / (dtSec / 3600));
        if (derivedSpeed < 20) instantSpeed = derivedSpeed;
      } else if (anchorDist > 0.004 && dtAnchorSec > 0 && dtAnchorSec < 180) {
        const anchorDerivedSpeed = (anchorDist / (dtAnchorSec / 3600));
        if (anchorDerivedSpeed < 20) instantSpeed = anchorDerivedSpeed;
      }
    }
    if (anchorDist > 0.004 || dtAnchorSec >= 6) {
      state.lastSpeedAnchorPos = { lat, lon };
      state.lastSpeedAnchorTime = now;
    }

    // Seuil de détection de marche active vs arrêt / pause (1.0 km/h)
    const isMoving = instantSpeed >= 1.0;

    let justResumed = false;
    if (dtSec > 0 && dtSec < 180) {
      const dtMs = dtSec * 1000;
      const wasPaused = state.myUser.isAutoPaused;
      if (isMoving) {
        state.myUser.isAutoPaused = false;
        state.myUser.movingTimeMs = (state.myUser.movingTimeMs || 0) + dtMs;
        state.myUser.movingDistance = (state.myUser.movingDistance || 0) + stepDist;
        if (wasPaused) {
          justResumed = true;
        }
      } else {
        state.myUser.isAutoPaused = true;
        state.myUser.pausedTimeMs = (state.myUser.pausedTimeMs || 0) + dtMs;
      }

      // Calcul Vitesse Moyenne en Déplacement (Moving Average Speed)
      if ((state.myUser.movingTimeMs || 0) >= 3000) {
        state.myUser.movingAvgSpeed = state.myUser.movingDistance / (state.myUser.movingTimeMs / 3600000);
      } else if (isMoving && instantSpeed > 0) {
        state.myUser.movingAvgSpeed = instantSpeed;
      }
    }

    state.lastGpsPos = { lat, lon };
    state.lastGpsTimestamp = now;

    if (!gpsCurrentHighAccuracy && !gpsHighAccUpgradeTimer) {
      gpsHighAccUpgradeTimer = setTimeout(() => {
        gpsHighAccUpgradeTimer = null;
        if (!gpsUserStoppedManually && state.isTrackingGps && !gpsCurrentHighAccuracy) {
          console.log('[GPS] Remontée automatique vers haute précision satellite...');
          startGpsWatch(true);
        }
      }, 25000);
    }

    state.isTrackingGps = true;
    updateBatteryTelemetry();
    state.myUser.lat = lat;
    state.myUser.lon = lon;
    state.myUser.ele = pos.coords.altitude !== null && !isNaN(pos.coords.altitude) ? Math.round(pos.coords.altitude) : state.myUser.ele;
    state.myUser.speed = isMoving ? instantSpeed : 0.0;
    state.myUser.movingAvgSpeed = state.myUser.movingAvgSpeed || (isMoving ? instantSpeed : 0.0);
    state.myUser.accuracy = pos.coords.accuracy || 10;
    if (typeof pos.coords.heading === 'number' && !isNaN(pos.coords.heading) && pos.coords.heading >= 0) {
      state.myUser.heading = pos.coords.heading;
      if (!compassListenerActive || compassLastHeading === null) {
        updateCompassDisplay(Math.round(pos.coords.heading), 'gps');
      }
    }

    // Enregistrement de trace GPS en direct (priorité source native 1.4.27+ pour éviter entrelacement/sauts)
    if (state.recording && state.recording.isActive && !state.recording.isPaused && shouldAllowWebFallbackPoint()) {
      addPointToRecordedTrack(lat, lon, state.myUser.ele, now, pos.coords.accuracy, 'web', { fromBrowserGps: true });
    }

    try {
      localStorage.setItem('rando_last_lat', String(lat));
      localStorage.setItem('rando_last_lon', String(lon));
    } catch (e) {}

    if (state.nearbyPoi && (state.nearbyPoi.waterActive || state.nearbyPoi.toiletsActive || state.nearbyPoi.daeActive)) {
      updateNearbyPoiDistances();
    }

    const accStr = `±${Math.round(pos.coords.accuracy)}m`;
    const pauseTag = state.myUser.isAutoPaused ? ' ⏸️' : '';
    if (navLabel) navLabel.textContent = `GPS (${accStr})${pauseTag}`;
    if (navBubble) navBubble.className = 'rounded-full bg-emerald-600 border-3 sm:border-4 border-white flex items-center justify-center shadow-2xl transition animate-pulse';
    if (navIcon) navIcon.className = 'text-white stroke-[2.8]';

    if (!state.accuracyCircle) {
      state.accuracyCircle = L.circle([state.myUser.lat, state.myUser.lon], {
        radius: pos.coords.accuracy || 20,
        color: '#10b981',
        fillColor: '#10b981',
        fillOpacity: 0.16,
        weight: 2
      }).addTo(state.map);
    } else {
      state.accuracyCircle.setLatLng([state.myUser.lat, state.myUser.lon]);
      state.accuracyCircle.setRadius(pos.coords.accuracy || 20);
    }

    // Détection de sortie de trace GPX (Off-Track Alert)
    const progress = computeTrackProgress(state.myUser);
    if (progress && typeof progress.distanceToTrack === 'number') {
      const distM = Math.round(progress.distanceToTrack * 1000);
      if (distM > 50) {
        state.offTrackCounter = (state.offTrackCounter || 0) + 1;
        if (state.offTrackCounter >= 2 && (now - (state.lastOffTrackAlertTime || 0) > 35000)) {
          playOffTrackAlertSound();
          showToast(`⚠️ ALERTE : Vous quittez la trace (${distM} m d'écart) !`, 'error');
          state.lastOffTrackAlertTime = now;
          state.wasOffTrackAlerted = true;
        }
      } else if (distM <= 30) {
        if (state.wasOffTrackAlerted && state.offTrackCounter >= 2) {
          showToast('✅ De retour sur la trace !', 'success');
        }
        state.offTrackCounter = 0;
        state.wasOffTrackAlerted = false;
      }
    }

    // Annonce automatique de fin de randonnée au groupe (1 seule fois par session)
    if (progress && (progress.progressPct >= 99 || (progress.distFromStart > 0.3 && progress.remainingDist < 0.05))) {
      if (!state.hasSentArrivalAnnouncement) {
        state.hasSentArrivalAnnouncement = true;
        try { sessionStorage.setItem('rando_arrival_sent_' + state.roomCode, 'true'); } catch (e) {}
        const senderName = state.myUser.name || 'Randonneur';
        const arrivalText = 'Je suis arrivé à la fin de la randonnée. Je vous attends 😉';
        publishMessage({
          type: 'broadcast_announcement',
          author: senderName,
          role: state.myUser.role || 'Randonneur',
          icon: state.myUser.icon || '🥾',
          color: state.myUser.color || '#059669',
          text: arrivalText,
          urgency: 'info',
          senderId: state.myUser.id,
          timestamp: Date.now()
        });
        showToast('🏁 Vous êtes arrivé à la fin de la randonnée ! Message envoyé au groupe.', 'success');
      }
    }

    const movedSinceBroadcastM = (gpsLastBroadcastPos && typeof gpsLastBroadcastPos.lat === 'number' && typeof gpsLastBroadcastPos.lon === 'number')
      ? (calculateDistance(gpsLastBroadcastPos.lat, gpsLastBroadcastPos.lon, lat, lon) * 1000)
      : 999999;
    const shouldForceBroadcast = Boolean(
      justResumed ||
      !gpsLastBroadcastPos ||
      (movedSinceBroadcastM >= 12 && (now - lastMqttBroadcastTime >= 3000))
    );
    broadcastMyPosition(shouldForceBroadcast);

    const emergencyModal = document.getElementById('emergency-modal');
    if (emergencyModal && !emergencyModal.classList.contains('hidden')) {
      updateEmergencyModalGpsData();
    }

    // Rafraîchissement dynamique du repère sur le profil de dénivelé si ouvert
    const eleDrawer = document.getElementById('elevation-drawer');
    if (eleDrawer && !eleDrawer.classList.contains('hidden') && elevationProfileState.trackId) {
      const nowTs = Date.now();
      if (!state.lastElevationGpsRender || (nowTs - state.lastElevationGpsRender > 2500)) {
        state.lastElevationGpsRender = nowTs;
        refreshElevationUserMarker();
      }
    }

    const waypointModal = document.getElementById('waypoint-modal');
    if (waypointModal && !waypointModal.classList.contains('hidden') && !pendingWaypointCoords) {
      updateWaypointModalCoords();
    }

    const announcementModal = document.getElementById('announcement-modal');
    if (announcementModal && !announcementModal.classList.contains('hidden')) {
      updateAnnouncementModalGpsHeader();
    }

    // Résolution automatique de la commune si non encore résolue ou déplacement significatif (> 400m)
    if (lat && lon) {
      const lastCityLat = state.lastCityResolvedLat;
      const lastCityLon = state.lastCityResolvedLon;
      const needCityFetch = !state.myUser.cityName ||
        state.myUser.cityName === 'France' || state.myUser.cityName === 'Espagne' || state.myUser.cityName === 'Suisse' || state.myUser.cityName === 'Royaume-Uni' || state.myUser.cityName === 'Zone internationale' ||
        (lastCityLat && lastCityLon && calculateDistance(lastCityLat, lastCityLon, lat, lon) > 0.4);

      if (needCityFetch) {
        state.lastCityResolvedLat = lat;
        state.lastCityResolvedLon = lon;
        fetchCityName(lat, lon).then(city => {
          if (city) {
            state.myUser.cityName = city;
            state.lastResolvedCity = city;
            const input = document.getElementById('city-search-input');
            if (input && (!input.value || input.value === 'Ma position' || input.value === 'Recherche...')) {
              input.value = city;
              const clearBtn = document.getElementById('city-search-clear-btn');
              if (clearBtn) clearBtn.classList.remove('hidden');
            }
            const myCityEl = document.getElementById(`user-popup-city-${state.myUser.id}`);
            if (myCityEl) myCityEl.textContent = city;
            const emCityEl = document.getElementById('emergency-gps-city');
            if (emCityEl) emCityEl.textContent = city;
            const dictCity = document.getElementById('dictate-city');
            if (dictCity) dictCity.textContent = city;
          }
        });
      }
    }

    if (!state.hasAutoCenteredGps) {
      state.map.setView([state.myUser.lat, state.myUser.lon], 16, { animate: true });
      state.hasAutoCenteredGps = true;
      state.isMapFollowingUser = true;
      updateRecenterButtonUi();
      const cityTag = state.myUser.cityName ? ` - ${state.myUser.cityName}` : '';
      showToast(`Position GPS trouvée (${accStr})${cityTag}`, 'success');
    } else if (state.isMapFollowingUser && state.map) {
      // Option 1 : Suivi automatique intelligent et fluide pendant la marche
      state.map.panTo([state.myUser.lat, state.myUser.lon], {
        animate: true,
        duration: 0.6,
        easeLinearity: 0.25
      });
      updateRecenterButtonUi();
    }

    if (!state.hasAutoDetectedGpsCountry) {
      autoSelectMapLayerForCoords(state.myUser.lat, state.myUser.lon, 'gps');
      state.hasAutoDetectedGpsCountry = true;
    }
  };

  const onPositionError = (err) => {
    console.warn(`[GPS] Erreur (highAcc=${useHighAccuracy}):`, err.code, err.message);

    if (err.code === 1) {
      stopGpsWatch({ manual: false, sendLeft: false });
      showToast("Autorisation GPS refusée. Veuillez autoriser la localisation dans les réglages de votre navigateur.", 'warning');
      return;
    }

    // Ne jamais tuer le suivi en cas de simple dépassement de délai (code 3) ou perte temporaire (code 2)
    if (err.code === 3) {
      const stale = !state.lastGpsTimestamp || (Date.now() - state.lastGpsTimestamp > 15000);
      if (useHighAccuracy && stale) {
        startGpsWatch(false);
        return;
      }
      if (!useHighAccuracy && !gpsHighAccUpgradeTimer) {
        gpsHighAccUpgradeTimer = setTimeout(() => {
          gpsHighAccUpgradeTimer = null;
          if (!gpsUserStoppedManually) startGpsWatch(true);
        }, 20000);
      }
      return;
    }

    if (err.code === 2) {
      gpsConsecutiveErrors++;
      if (useHighAccuracy) {
        startGpsWatch(false);
        return;
      }
      if (!gpsRetryTimer) {
        const retryDelayMs = Math.min(30000, 8000 * gpsConsecutiveErrors);
        gpsRetryTimer = setTimeout(() => {
          gpsRetryTimer = null;
          if (!gpsUserStoppedManually) startGpsWatch(true);
        }, retryDelayMs);
      }
      if (gpsConsecutiveErrors <= 2) {
        showToast("Signal GPS temporairement indisponible, recherche en cours...", 'warning');
      }
      return;
    }

    if (useHighAccuracy) {
      startGpsWatch(false);
      return;
    }

    if (!gpsRetryTimer) {
      gpsRetryTimer = setTimeout(() => {
        gpsRetryTimer = null;
        if (!gpsUserStoppedManually) startGpsWatch(true);
      }, 15000);
    }
  };

  navigator.geolocation.getCurrentPosition(
    onPositionSuccess,
    (err) => { console.warn('[GPS] getCurrentPosition initial:', err.code, err.message); },
    {
      enableHighAccuracy: useHighAccuracy,
      timeout: 15000,
      maximumAge: 30000 // Retour immédiat du cache récent sans rétrograder watchPosition en cas de timeout
    }
  );

  if (state.gpsWatchId !== null) {
    navigator.geolocation.clearWatch(state.gpsWatchId);
  }
  state.gpsWatchId = navigator.geolocation.watchPosition(onPositionSuccess, onPositionError, {
    enableHighAccuracy: useHighAccuracy,
    timeout: 20000,
    maximumAge: 5000
  });

  // 1. Activer le battement de cœur d'arrière-plan Web Worker & Forçage matériel 3.5s
  startGpsWorkerHeartbeat(onPositionSuccess);

  // 2. Activer le maintien d'activité média système (pour écran éteint dans la poche)
  startBackgroundKeepAlive();

  // 3. Activer le maintien d'écran allumé (pour téléphone dans la poche écran allumé)
  requestWakeLock();
}

// ============================================================================
// GARDIEN DE VEILLE ÉCRAN & GESTION WAKELOCK (POCHE ÉCRAN ALLUMÉ)
// ============================================================================
let screenWakeLock = null;
let isWakeLockRequested = false;

async function requestWakeLock() {
  // Sur Android natif en mode poche, relâcher le WakeLock d'écran pour permettre l'extinction totale
  if (state.isInPocketMode && window.IS_NATIVE_ANDROID_APP) {
    releaseWakeLock();
    return;
  }
  isWakeLockRequested = true;
  if ('wakeLock' in navigator) {
    try {
      if (screenWakeLock && !screenWakeLock.released) return;
      screenWakeLock = await navigator.wakeLock.request('screen');
      screenWakeLock.addEventListener('release', () => {
        screenWakeLock = null;
        // Si le GPS tourne toujours et que l'écran/onglet est visible, ré-enclencher immédiatement
        if (isWakeLockRequested && state.isTrackingGps && document.visibilityState === 'visible' && !state.isInPocketMode) {
          setTimeout(requestWakeLock, 500);
        }
      });
      console.log('[WakeLock] Maintien écran actif et sécurisé');
    } catch (err) {
      console.warn('[WakeLock] Non activé:', err);
    }
  }
}

function releaseWakeLock() {
  isWakeLockRequested = false;
  if (screenWakeLock) {
    try {
      screenWakeLock.release();
    } catch (e) {}
    screenWakeLock = null;
  }
}

// ============================================================================
// MAINTIEN D'ARRIÈRE-PLAN AUDIO & MEDIASESSION (POCHE ÉCRAN ÉTEINT / DOZE MODE)
// ============================================================================
let silentAudioKeeper = null;
let silentAudioBlobUrl = null;
let audioContextKeeper = null;
let audioOscillator = null;
let isAudioUnlocked = false;

function createSilentAudioBlobUrl() {
  if (silentAudioBlobUrl) return silentAudioBlobUrl;
  try {
    const sampleRate = 8000;
    const numSamples = sampleRate * 2; // 2 secondes de silence PCM
    const buffer = new ArrayBuffer(44 + numSamples);
    const view = new DataView(buffer);

    function writeString(offset, string) {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    }
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + numSamples, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM Format
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true); // 8-bit
    writeString(36, 'data');
    view.setUint32(40, numSamples, true);
    for (let i = 0; i < numSamples; i++) {
      view.setUint8(44 + i, 128); // 128 = valeur neutre silence en 8-bit
    }
    const blob = new Blob([buffer], { type: 'audio/wav' });
    silentAudioBlobUrl = URL.createObjectURL(blob);
    return silentAudioBlobUrl;
  } catch (e) {
    return 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  }
}

function unlockAndStartKeepAlive() {
  // Dans l'application native Android, le service d'arrière-plan natif (Foreground Service)
  // possède son propre WakeLock système et gère l'activité sans nécessiter de maintien audio.
  if (window.IS_NATIVE_ANDROID_APP) {
    return;
  }
  if (isAudioUnlocked) {
    if (audioContextKeeper && audioContextKeeper.state === 'suspended') {
      audioContextKeeper.resume().catch(() => {});
    }
    if (silentAudioKeeper && silentAudioKeeper.paused) {
      silentAudioKeeper.play().catch(() => {});
    }
    return;
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!audioContextKeeper) {
        audioContextKeeper = new AudioCtx();
      }
      if (audioContextKeeper.state === 'suspended') {
        audioContextKeeper.resume().catch(() => {});
      }
      if (!audioOscillator) {
        try {
          audioOscillator = audioContextKeeper.createOscillator();
          const gainNode = audioContextKeeper.createGain();
          gainNode.gain.value = 0.00001; // Ultra-faible inaudible mais actif pour garder le sous-système audio Android éveillé
          audioOscillator.connect(gainNode);
          gainNode.connect(audioContextKeeper.destination);
          audioOscillator.start();
        } catch (e) {}
      }
    }

    if (!silentAudioKeeper) {
      const audioUrl = createSilentAudioBlobUrl();
      silentAudioKeeper = new Audio(audioUrl);
      silentAudioKeeper.loop = true;
      silentAudioKeeper.volume = 0.001; // Inaudible mais actif pour le système
    }
    const playPromise = silentAudioKeeper.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        isAudioUnlocked = true;
        console.log('[KeepAlive] Moteur audio et maintien d\'arrière-plan déverrouillé avec succès');
      }).catch((err) => {
        isAudioUnlocked = false;
        console.warn('[KeepAlive] Lecture audio différée (interaction requise):', err);
      });
    } else {
      isAudioUnlocked = true;
    }

    if (!window.IS_NATIVE_ANDROID_APP && state.isTrackingGps && !screenWakeLock && document.visibilityState === 'visible') {
      requestWakeLock();
    }

    // Enregistrement MediaSession Système pour empêcher Android d'endormir le JS
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'RandoTracker • Suivi GPS en direct',
          artist: `Groupe : ${state.roomCode} (${state.myUser.name})`,
          album: 'Position partagée en direct dans la poche',
          artwork: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }
          ]
        });
        navigator.mediaSession.playbackState = 'playing';

        navigator.mediaSession.setActionHandler('play', () => {
          if (silentAudioKeeper) silentAudioKeeper.play().catch(() => {});
          if (audioContextKeeper && audioContextKeeper.state === 'suspended') audioContextKeeper.resume().catch(() => {});
          navigator.mediaSession.playbackState = 'playing';
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          if (silentAudioKeeper) silentAudioKeeper.play().catch(() => {});
          navigator.mediaSession.playbackState = 'playing';
        });
      } catch (e) {
        console.warn('[MediaSession] Non disponible:', e);
      }
    }
  } catch (e) {
    console.warn('[KeepAlive] Erreur initialisation audio:', e);
  }
}

// Auto-déverrouillage instantané sur le moindre toucher ou interaction utilisateur
['click', 'touchstart', 'touchend', 'pointerdown', 'keydown'].forEach(evt => {
  window.addEventListener(evt, unlockAndStartKeepAlive, { passive: true });
});

function startBackgroundKeepAlive() {
  // Dans l'application native Android, le service d'arrière-plan natif (Foreground Service)
  // possède son propre WakeLock système et gère l'activité sans nécessiter de maintien audio.
  if (window.IS_NATIVE_ANDROID_APP) {
    return;
  }
  unlockAndStartKeepAlive();
}

function stopBackgroundKeepAlive() {
  if (silentAudioKeeper) {
    try {
      silentAudioKeeper.pause();
    } catch (e) {}
  }
  if (audioContextKeeper && audioContextKeeper.state === 'running') {
    try {
      audioContextKeeper.suspend().catch(() => {});
    } catch (e) {}
  }
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch (e) {}
  }
}

// ============================================================================
// CHRONOMÈTRE D'ARRIÈRE-PLAN WEB WORKER & DUAL-ENGINE GPS WATCHDOG (CADENCE OPTIMISÉE)
// ============================================================================
let gpsHeartbeatWorker = null;
let gpsForcedInterval = null;

function startGpsWorkerHeartbeat(onSuccessCallback) {
  stopGpsWorkerHeartbeat();

  // Dans l'application native Android, le service natif Foreground Service se charge
  // du polling matériel et du broadcast MQTT. Pas de boucle redondante en JS.
  if (window.IS_NATIVE_ANDROID_APP) {
    return;
  }

  try {
    const workerScript = `
      let timer = null;
      self.onmessage = function(e) {
        if (e.data === 'start') {
          if (timer) clearInterval(timer);
          timer = setInterval(function() {
            self.postMessage('tick');
          }, 7000);
        } else if (e.data === 'stop') {
          if (timer) clearInterval(timer);
          timer = null;
        }
      };
    `;
    const blob = new Blob([workerScript], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    gpsHeartbeatWorker = new Worker(workerUrl);
    gpsHeartbeatWorker.onmessage = function(e) {
      if (e.data === 'tick' && state.isTrackingGps) {
        const now = Date.now();
        const lastTime = state.lastGpsTimestamp || 0;

        // 1. Interrogation matérielle GPS si aucun point récent (< 7s)
        if (now - lastTime >= 7000 && navigator.geolocation && !gpsPollInFlight) {
          gpsPollInFlight = true;
          navigator.geolocation.getCurrentPosition(
            (p) => { gpsPollInFlight = false; onSuccessCallback(p); },
            (err) => { gpsPollInFlight = false; console.warn('[GPS Worker Heartbeat] Refresh matériel passif:', err.code); },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
          );
        }

        // 1bis. Réarmer silencieusement watchPosition s'il s'est figé en onglet visible (> 35s sans point)
        if (document.visibilityState === 'visible' && lastTime > 0 && (now - lastTime >= 35000) && (now - lastGpsRewatchTime >= 35000) && !gpsUserStoppedManually) {
          lastGpsRewatchTime = now;
          console.log('[GPS Worker] Relance watchPosition figé (> 35s)...');
          startGpsWatch(true);
        }

        // 2. Reconnexion automatique MQTT si déconnecté en arrière-plan
        if (!mqttClient || !mqttClient.connected) {
          console.log('[GPS Worker Heartbeat] MQTT déconnecté, reconnexion immédiate...');
          initMqttSync();
        } else if (state.lastGpsPos) {
          // 3. Maintien d'émission réseau MQTT en arrière-plan vers les autres marcheurs (sans masquer un GPS figé)
          broadcastMyPosition(false, { isHeartbeatOnly: true });
        }

        // 4. Maintien Audio
        if (audioContextKeeper && audioContextKeeper.state === 'suspended') {
          audioContextKeeper.resume().catch(() => {});
        }
        if (silentAudioKeeper && silentAudioKeeper.paused) {
          silentAudioKeeper.play().catch(() => {});
        }

        // 5. Gardien WakeLock si l'écran est resté allumé
        if (document.visibilityState === 'visible' && !screenWakeLock) {
          requestWakeLock();
        }
      }
    };
    gpsHeartbeatWorker.postMessage('start');
  } catch (e) {
    console.warn('[GPS Worker] Fallback standard timer:', e);
  }

  // Fallback thread principal à 7000ms au cas où Web Worker est désactivé
  startGpsForcedWatchdog(onSuccessCallback);
}

function stopGpsWorkerHeartbeat() {
  if (gpsHeartbeatWorker) {
    try {
      gpsHeartbeatWorker.postMessage('stop');
      gpsHeartbeatWorker.terminate();
    } catch (e) {}
    gpsHeartbeatWorker = null;
  }
  stopGpsForcedWatchdog();
}

function startGpsForcedWatchdog(onSuccessCallback) {
  if (gpsForcedInterval) clearInterval(gpsForcedInterval);
  if (window.IS_NATIVE_ANDROID_APP) return;

  gpsForcedInterval = setInterval(() => {
    if (state.isTrackingGps && navigator.geolocation) {
      const now = Date.now();
      const lastTime = state.lastGpsTimestamp || 0;
      if (now - lastTime >= 7000 && !gpsPollInFlight) {
        gpsPollInFlight = true;
        navigator.geolocation.getCurrentPosition(
          (p) => { gpsPollInFlight = false; onSuccessCallback(p); },
          (e) => { gpsPollInFlight = false; console.warn('[GPS Watchdog] Polling passif:', e.code); },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
        );
      }
      if (document.visibilityState === 'visible' && lastTime > 0 && (now - lastTime >= 35000) && (now - lastGpsRewatchTime >= 35000) && !gpsUserStoppedManually) {
        lastGpsRewatchTime = now;
        startGpsWatch(true);
      }
    }
  }, 7000);
}

function stopGpsForcedWatchdog() {
  if (gpsForcedInterval) {
    clearInterval(gpsForcedInterval);
    gpsForcedInterval = null;
  }
}

function stopGpsWatch(options = {}) {
  const manual = (options && options.manual !== undefined) ? Boolean(options.manual) : true;
  const sendLeft = (options && options.sendLeft !== undefined) ? Boolean(options.sendLeft) : true;

  if (manual) {
    gpsUserStoppedManually = true;
  }
  if (gpsRetryTimer) {
    clearTimeout(gpsRetryTimer);
    gpsRetryTimer = null;
  }
  if (gpsHighAccUpgradeTimer) {
    clearTimeout(gpsHighAccUpgradeTimer);
    gpsHighAccUpgradeTimer = null;
  }

  if (state.gpsWatchId !== null) {
    navigator.geolocation.clearWatch(state.gpsWatchId);
    state.gpsWatchId = null;
  }
  if (state.accuracyCircle) {
    state.map.removeLayer(state.accuracyCircle);
    state.accuracyCircle = null;
  }
  if (state.expiryCheckInterval) {
    clearInterval(state.expiryCheckInterval);
    state.expiryCheckInterval = null;
  }

  stopGpsWorkerHeartbeat();
  stopBackgroundKeepAlive();
  releaseWakeLock();

  if (sendLeft && typeof publishMessage === 'function') {
    try {
      publishMessage({
        type: 'user_left',
        from: state.myUser.id,
        user: state.myUser
      });
    } catch (e) {}
  }

  state.isTrackingGps = false;
  state.gpsStartTime = null;

  const navBubble = document.getElementById('nav-gps-bubble');
  const navIcon = document.getElementById('nav-gps-icon');
  const navLabel = document.getElementById('nav-gps-label');

  if (navLabel) navLabel.textContent = 'Mon GPS';
  if (navBubble) navBubble.className = 'rounded-full bg-slate-800 border-3 sm:border-4 border-slate-600 flex items-center justify-center shadow-xl transition';
  if (navIcon) navIcon.className = 'text-slate-300 stroke-[2]';
}

function toggleGps() {
  if (state.isTrackingGps) {
    stopGpsWatch();
    showToast('GPS désactivé', 'info');
  } else {
    if (!navigator.geolocation) {
      alert("La géolocalisation n'est pas supportée par votre navigateur.");
      return;
    }
    state.gpsStartTime = Date.now();
    startGpsWatch(true);
  }
}

// ============================================================================
// MODE POCHE ÉCO-ÉNERGIE & ANTI-VEILLE TACTILE (POUR NAVIGATEURS MOBILES)
// ============================================================================
let pocketModeInterval = null;

function enterPocketMode() {
  const overlay = document.getElementById('pocket-mode-overlay');
  if (!overlay) return;

  state.isInPocketMode = true;

  // 1. S'assurer que le suivi GPS est bien démarré
  if (!state.isTrackingGps) {
    state.gpsStartTime = Date.now();
    startGpsWatch(true);
  }

  // 2. Maintien de l'écran / Veille :
  // Sur Android natif, le Foreground Service assure le suivi matériel; on autorise l'extinction complète.
  // Sur Web PWA standard, le WakeLock maintient la page active.
  if (window.IS_NATIVE_ANDROID_APP) {
    releaseWakeLock();
  } else {
    requestWakeLock();
    startBackgroundKeepAlive();
  }

  // Couper les capteurs boussole énergivores pendant le mode poche
  stopCompassListener();

  // 3. Afficher l'écran noir ultra-économe
  overlay.classList.remove('hidden');
  overlay.style.display = 'flex';
  pushModalState('pocket-mode-overlay');

  // 4. Mettre à jour l'horloge et la télémétrie en direct (timer économe 4s au lieu de 1s)
  updatePocketModeTelemetry();
  if (pocketModeInterval) clearInterval(pocketModeInterval);
  pocketModeInterval = setInterval(updatePocketModeTelemetry, 4000);
  if (typeof updateQrGuestPocketBanner === 'function') updateQrGuestPocketBanner();

  showToast('🔒 Mode Poche activé : Écran noir économe & touches sécurisées', 'success');
}

let pocketHoldTimer = null;
let pocketHoldStartTime = 0;
const POCKET_HOLD_DURATION_MS = 1800; // 1.8 secondes pour déverrouiller

function startPocketHoldUnlock(e) {
  if (e && e.cancelable) {
    e.preventDefault();
  }
  if (pocketHoldTimer) return;

  pocketHoldStartTime = Date.now();
  const progressBar = document.getElementById('pocket-unlock-progress');
  const unlockText = document.getElementById('pocket-unlock-text');
  const unlockIcon = document.getElementById('pocket-unlock-icon');

  if (unlockText) unlockText.textContent = 'Maintenir appuyé...';
  if (unlockIcon) unlockIcon.classList.add('animate-pulse');

  // Retour haptique immédiat à l'appui
  if (window.AndroidBridge && typeof window.AndroidBridge.vibratePhone === 'function') {
    window.AndroidBridge.vibratePhone(35);
  } else if (navigator.vibrate) {
    try { navigator.vibrate(35); } catch (err) {}
  }

  pocketHoldTimer = setInterval(() => {
    const elapsed = Date.now() - pocketHoldStartTime;
    const pct = Math.min(100, Math.round((elapsed / POCKET_HOLD_DURATION_MS) * 100));

    if (progressBar) progressBar.style.width = `${pct}%`;

    if (elapsed >= POCKET_HOLD_DURATION_MS) {
      // Déverrouillage complété avec succès
      clearInterval(pocketHoldTimer);
      pocketHoldTimer = null;
      if (progressBar) progressBar.style.width = '100%';

      if (window.AndroidBridge && typeof window.AndroidBridge.vibratePhone === 'function') {
        window.AndroidBridge.vibratePhone(80);
      } else if (navigator.vibrate) {
        try { navigator.vibrate([50, 40, 70]); } catch (err) {}
      }

      exitPocketMode();
    }
  }, 25);
}

function cancelPocketHoldUnlock(e) {
  if (pocketHoldTimer) {
    clearInterval(pocketHoldTimer);
    pocketHoldTimer = null;
  }
  const progressBar = document.getElementById('pocket-unlock-progress');
  const unlockText = document.getElementById('pocket-unlock-text');
  const unlockIcon = document.getElementById('pocket-unlock-icon');

  if (progressBar) progressBar.style.width = '0%';
  if (unlockText) unlockText.textContent = 'Maintenir 2s pour déverrouiller';
  if (unlockIcon) unlockIcon.classList.remove('animate-pulse');
}

function exitPocketMode() {
  state.isInPocketMode = false;
  cancelPocketHoldUnlock();
  const overlay = document.getElementById('pocket-mode-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.style.display = 'none';
  }
  if (pocketModeInterval) {
    clearInterval(pocketModeInterval);
    pocketModeInterval = null;
  }
  if (state.isTrackingGps) {
    requestWakeLock();
  }
  const largeCompass = document.getElementById('large-compass-overlay');
  if (largeCompass && !largeCompass.classList.contains('hidden')) {
    initCompassListener();
  }
  showToast('🔓 Écran déverrouillé', 'info');
  if (typeof updateQrGuestPocketBanner === 'function') updateQrGuestPocketBanner();
  ensureBarsVisible();
}

function updatePocketModeTelemetry() {
  const overlay = document.getElementById('pocket-mode-overlay');
  if (!overlay || overlay.classList.contains('hidden')) return;

  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const clockEl = document.getElementById('pocket-clock');
  if (clockEl) clockEl.textContent = `${hours}:${minutes}`;

  const dateEl = document.getElementById('pocket-date');
  if (dateEl) {
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    dateEl.textContent = now.toLocaleDateString('fr-FR', options);
  }

  const speedEl = document.getElementById('pocket-speed');
  const distEl = document.getElementById('pocket-dist');
  const eleEl = document.getElementById('pocket-ele');
  const batteryEl = document.getElementById('pocket-battery');
  const roomEl = document.getElementById('pocket-room');
  const gpsStatusEl = document.getElementById('pocket-gps-status');

  const speedVal = (state.myUser.movingAvgSpeed && state.myUser.movingAvgSpeed > 0)
    ? state.myUser.movingAvgSpeed.toFixed(1)
    : (state.myUser.speed || 0).toFixed(1);
  if (speedEl) speedEl.textContent = `${speedVal} km/h`;

  const distVal = state.myUser.movingDistance || 0;
  if (distEl) distEl.textContent = `${distVal.toFixed(1)} km`;

  if (eleEl) eleEl.textContent = `${Math.round(state.myUser.ele || 0)} m`;
  if (batteryEl) batteryEl.textContent = `🔋 ${getBatteryStatusLabel(false)}`;
  if (roomEl) roomEl.textContent = `👥 ${state.roomCode}`;

  if (gpsStatusEl) {
    const acc = state.myUser.accuracy ? ` (±${Math.round(state.myUser.accuracy)}m)` : '';
    gpsStatusEl.textContent = `GPS Actif${acc} • Suivi en Poche`;
  }
}

/**
 * Affiche ou masque les déclencheurs du Mode Poche.
 * - Sur le Web (Safari iPhone, Chrome Android invité) : Le bouton s'affiche pour permettre le suivi continu en poche sans coupure.
 * - Dans l'app Android native installée : Masqué car le Foreground Service natif gère déjà le suivi écran éteint.
 */
function updatePocketModeButtonVisibility() {
  const btn = document.getElementById('btn-enter-pocket-mode');
  const profileBtn = document.getElementById('btn-profile-pocket-mode');
  const isNative = !!(window.IS_NATIVE_ANDROID_APP || (typeof AndroidBridge !== 'undefined'));

  if (btn) {
    if (isNative) {
      btn.classList.add('hidden');
      btn.style.display = 'none';
    } else {
      btn.classList.remove('hidden');
      btn.style.display = 'flex';
    }
  }

  if (profileBtn) {
    if (isNative) {
      profileBtn.classList.add('hidden');
      profileBtn.style.display = 'none';
    } else {
      profileBtn.classList.remove('hidden');
      profileBtn.style.display = 'flex';
    }
  }
  updateQrGuestPocketBanner();
}

function updateQrGuestPocketBanner() {
  const banner = document.getElementById('qr-guest-pocket-banner');
  if (!banner) return;
  const isNative = Boolean(window.IS_NATIVE_ANDROID_APP || typeof window.AndroidBridge !== 'undefined');
  let dismissed = false;
  try {
    dismissed = sessionStorage.getItem('rando_qr_pocket_banner_dismissed') === '1';
  } catch (e) {}
  const shouldShow = Boolean(state.isQrGuest && !state.isInPocketMode && !isNative && !dismissed);
  banner.classList.toggle('hidden', !shouldShow);
  banner.style.display = shouldShow ? 'flex' : 'none';
}

function dismissQrPocketBanner() {
  try { sessionStorage.setItem('rando_qr_pocket_banner_dismissed', '1'); } catch (e) {}
  updateQrGuestPocketBanner();
}

function activatePocketFromBanner() {
  enterPocketMode();
}

// ============================================================================
// INVITATION DES PARTICIPANTS (QR CODE + WHATSAPP / SMS)
// ============================================================================
function getInviteUrl() {
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  const room = sanitizeRoomCode(state.roomCode) || 'RANDO-2026';
  return `${origin}${pathname}?room=${encodeURIComponent(room)}`;
}

function openInviteModal() {
  const modal = document.getElementById('invite-modal');
  const urlDisplay = document.getElementById('invite-room-url');
  const qrcodeContainer = document.getElementById('qrcode');
  const inviteUrl = getInviteUrl();

  if (urlDisplay) urlDisplay.textContent = inviteUrl;
  if (qrcodeContainer) {
    qrcodeContainer.innerHTML = '';
    try {
      if (typeof QRCode !== 'undefined') {
        new QRCode(qrcodeContainer, {
          text: inviteUrl,
          width: 220,
          height: 220,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: QRCode.CorrectLevel.H
        });
      } else {
        qrcodeContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(inviteUrl)}" alt="QR Code" class="w-[220px] h-[220px] rounded-xl" />`;
      }
    } catch (e) {
      qrcodeContainer.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(inviteUrl)}" alt="QR Code" class="w-[220px] h-[220px] rounded-xl" />`;
    }
  }

  if (modal) {
    modal.classList.remove('hidden');
    pushModalState('invite-modal');
  }
}

async function shareInviteLink() {
  const inviteUrl = getInviteUrl();
  const title = `RandoTracker - Salon ${state.roomCode}`;
  const text = `Rejoins notre randonnée en direct sur la carte IGN/Topo (Salon ${state.roomCode}) :`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: title,
        text: text,
        url: inviteUrl
      });
      showToast('Invitation partagée !', 'success');
      return;
    } catch (err) {}
  }

  copyInviteLink();
}

function copyInviteLink() {
  const inviteUrl = getInviteUrl();
  if (navigator.clipboard) {
    navigator.clipboard.writeText(inviteUrl).then(() => {
      showToast('Lien copié dans le presse-papier !', 'success');
    }).catch(() => {
      prompt('Copiez ce lien d\'invitation :', inviteUrl);
    });
  } else {
    prompt('Copiez ce lien d\'invitation :', inviteUrl);
  }
}

// ============================================================================
// SCANNER QR CODE INTÉGRÉ (CAMÉRA) & REJOINDRE SALON & SAISIE PRÉNOM
// ============================================================================
let html5QrCodeScanner = null;
let selectedPromptIcon = '🐺';
let selectedPromptColor = '#9333ea';

function openQrScanner() {
  const modal = document.getElementById('qr-scan-modal');
  if (modal) {
    modal.classList.remove('hidden');
    pushModalState('qr-scan-modal');
  }

  const inviteModal = document.getElementById('invite-modal');
  if (inviteModal) inviteModal.classList.add('hidden');
  const roomModal = document.getElementById('room-modal');
  if (roomModal) roomModal.classList.add('hidden');

  if (typeof Html5Qrcode === 'undefined') {
    showToast('Chargement du module caméra...', 'info');
    setTimeout(startCameraScanner, 800);
    return;
  }
  startCameraScanner();
}

function startCameraScanner() {
  const qrReaderEl = document.getElementById('qr-reader-view');
  if (!qrReaderEl || typeof Html5Qrcode === 'undefined') return;

  if (html5QrCodeScanner) {
    try {
      html5QrCodeScanner.stop().then(() => {
        html5QrCodeScanner.clear();
        html5QrCodeScanner = null;
        launchCamera();
      }).catch(() => {
        html5QrCodeScanner = null;
        launchCamera();
      });
      return;
    } catch (e) {
      html5QrCodeScanner = null;
    }
  }
  launchCamera();
}

function launchCamera() {
  try {
    html5QrCodeScanner = new Html5Qrcode("qr-reader-view");
    const config = {
      fps: 10,
      qrbox: { width: 250, height: 250 },
      aspectRatio: 1.0
    };

    html5QrCodeScanner.start(
      { facingMode: "environment" },
      config,
      (decodedText) => {
        console.log('[QR Scanner] QR Code détecté:', decodedText);
        onQrCodeScanned(decodedText);
      },
      (errorMessage) => {
        // Balayage en cours
      }
    ).catch(err => {
      console.warn('[QR Scanner] Caméra arrière indisponible, essai caméra par défaut:', err);
      html5QrCodeScanner.start(
        { facingMode: "user" },
        config,
        (decodedText) => {
          onQrCodeScanned(decodedText);
        },
        () => {}
      ).catch(e => {
        console.error('[QR Scanner] Échec total accès caméra:', e);
        showToast('Impossible d\'accéder à la caméra. Autorisez l\'accès ou saisissez le code.', 'error');
      });
    });
  } catch (err) {
    console.error('[QR Scanner] Erreur start camera:', err);
  }
}

function closeQrScanner() {
  const modal = document.getElementById('qr-scan-modal');
  if (modal) modal.classList.add('hidden');

  if (html5QrCodeScanner) {
    try {
      html5QrCodeScanner.stop().then(() => {
        html5QrCodeScanner.clear();
        html5QrCodeScanner = null;
      }).catch(() => {
        html5QrCodeScanner = null;
      });
    } catch (e) {
      html5QrCodeScanner = null;
    }
  }
}

function onQrCodeScanned(decodedText) {
  if (!decodedText) return;
  closeQrScanner();

  let roomCode = null;
  try {
    if (decodedText.includes('room=')) {
      const url = new URL(decodedText, window.location.origin);
      roomCode = url.searchParams.get('room');
      if (!roomCode && url.hash && url.hash.includes('room=')) {
        const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
        roomCode = hashParams.get('room');
      }
    } else if (decodedText.includes('#room=')) {
      roomCode = decodedText.split('#room=')[1].split('&')[0];
    } else if (/^[A-Za-z0-9_-]{3,24}$/.test(decodedText.trim())) {
      roomCode = decodedText.trim();
    }
  } catch (e) {
    const match = decodedText.match(/[?&#]room=([A-Za-z0-9_-]+)/i);
    if (match) roomCode = match[1];
  }

  if (roomCode) {
    showToast(`📸 QR Code lu : Salon ${sanitizeRoomCode(roomCode) || roomCode}`, 'success');
    joinRoomDirectly(roomCode, { fromInvite: true });
  } else {
    showToast(`QR Code détecté : ${decodedText.substring(0, 30)}...`, 'info');
  }
}

function sanitizeRoomCode(rawCode) {
  if (!rawCode) return '';
  let s = String(rawCode).trim().toUpperCase();
  try {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  } catch (e) {}
  return s.replace(/[^A-Z0-9_-]/g, '_');
}
window.sanitizeRoomCode = sanitizeRoomCode;

let trackSyncRetryTimers = [];
let pendingTrackRequestFromInvite = null;

function clearTrackSyncRetries() {
  trackSyncRetryTimers.forEach(t => clearTimeout(t));
  trackSyncRetryTimers = [];
}

function scheduleTrackSyncRetries(forceInviteRequest = false) {
  clearTrackSyncRetries();
  const targetRoom = sanitizeRoomCode(state.roomCode);
  if (!targetRoom) return;

  [2500, 6500].forEach(delayMs => {
    const timer = setTimeout(() => {
      if (sanitizeRoomCode(state.roomCode) !== targetRoom) return;
      if (!mqttClient || !mqttClient.connected) return;
      if (state.tracks.length === 0 || (forceInviteRequest && pendingTrackRequestFromInvite === targetRoom)) {
        console.log(`[MQTT] Relance automatique demande de traces (${delayMs}ms) pour ${targetRoom}...`);
        requestTracksFromRoom({ silent: true });
      }
      if (delayMs >= 6500 && pendingTrackRequestFromInvite === targetRoom) {
        pendingTrackRequestFromInvite = null;
      }
    }, delayMs);
    trackSyncRetryTimers.push(timer);
  });
}

function joinRoomDirectly(newRoomCode, options = {}) {
  if (!newRoomCode) return;
  const sanitized = sanitizeRoomCode(newRoomCode);
  if (!sanitized) return;

  const previousRoom = sanitizeRoomCode(state.roomCode);
  const isRoomChanged = sanitized !== previousRoom;
  const preserveTracks = !!(options && options.preserveTracks);
  const fromInvite = (options && options.fromInvite !== undefined) ? Boolean(options.fromInvite) : !preserveTracks;
  const forceReconnect = !!(options && options.forceReconnect);

  console.log('[Room] Rejoint le salon:', sanitized, isRoomChanged ? `(ancien: ${previousRoom})` : '(salon identique)');

  clearTrackSyncRetries();
  if (fromInvite) {
    pendingTrackRequestFromInvite = sanitized;
    setUserOrganizerRole(false, sanitized);
  } else {
    pendingTrackRequestFromInvite = null;
    if (preserveTracks) {
      setUserOrganizerRole(true);
    }
  }

  if (isRoomChanged) {
    // Nettoyer la file d'attente MQTT de l'ancien salon
    pendingMqttQueue = [];

    // Nettoyer les anciens participants de l'ancien salon
    state.otherUsers.forEach((u, id) => removeUserMarker(id));
    state.otherUsers.clear();
    localStorage.removeItem(`rando_users_${state.roomCode}`);
    localStorage.removeItem(`rando_users_${previousRoom}`);

    // Si on rejoint un autre salon via invitation/QR code, ne pas garder les traces d'un ancien salon
    if (fromInvite && state.tracks.length > 0) {
      state.tracks.forEach(t => {
        const l = state.trackLayers.get(t.id);
        if (l && state.map) state.map.removeLayer(l);
      });
      state.tracks = [];
      state.trackLayers.clear();
      if (state.myUser) state.myUser.assignedTrackId = 'auto';
      if (typeof renderAllWaypoints === 'function') {
        try { renderAllWaypoints(); } catch (e) {}
      }
      renderQuickTracksBar();
      updateProfileUI();
    }

    state.roomCode = sanitized;
    updateRoomDisplay();
    loadSavedOtherUsersFromStorage();
    loadWaypointsFromStorage();

    // Réinitialiser le BroadcastChannel local sur le nouveau salon
    if (state.broadcastChannel) {
      try { state.broadcastChannel.close(); } catch (e) {}
    }
    try {
      state.broadcastChannel = new BroadcastChannel(`rando_${state.roomCode}`);
      state.broadcastChannel.onmessage = (event) => handleIncomingMessage(event.data);
    } catch (e) {}

    syncNativeAndroidSession();
    saveHikeSessionToStorage();
  } else {
    syncNativeAndroidSession();
  }

  if (!gpsUserStoppedManually && state.gpsWatchId === null && typeof navigator !== 'undefined' && navigator.geolocation) {
    startGpsWatch(true);
  }

  // Fermer les modales ouvertes
  const modalsToClose = ['room-modal', 'invite-modal', 'qr-scan-modal'];
  modalsToClose.forEach(mId => {
    const el = document.getElementById(mId);
    if (el) el.classList.add('hidden');
  });

  // Relancer la synchronisation MQTT uniquement si le salon a changé, si reconnect forcé, ou si client absent/déconnecté
  if (isRoomChanged || forceReconnect || !mqttClient || mqttConnectedRoom !== sanitized) {
    if (mqttClient) {
      try { mqttClient.end(true); } catch (e) {}
      mqttClient = null;
    }
    mqttConnectedRoom = null;
    initMqttSync();
  } else if (mqttClient.connected) {
    if (state.tracks.length === 0 || fromInvite) {
      requestTracksFromRoom({ silent: true });
      scheduleTrackSyncRetries(fromInvite);
    }
  }

  // Vérifier et demander le prénom si générique
  checkAndPromptUserName();

  showToast(`✅ Connecté au salon : ${state.roomCode}`, 'success');
}

function checkAndPromptUserName() {
  // Mode non-bloquant : Ne jamais ouvrir automatiquement de modale bloquante au démarrage
}

function openNamePromptModal() {
  const modal = document.getElementById('name-prompt-modal');
  const input = document.getElementById('input-prompt-user-name');
  if (input) {
    const current = (state.myUser.name || '').trim();
    input.value = (!['animateur', 'randonneur', 'participant', 'marcheur', 'guide', 'guide de tête', 'guide de tete'].includes(current.toLowerCase())) ? current : '';
    setTimeout(() => input.focus(), 300);
  }
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    pushModalState('name-prompt-modal');
  }
}

function closeNamePromptModal() {
  const modal = document.getElementById('name-prompt-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

function savePromptUserName() {
  const input = document.getElementById('input-prompt-user-name');
  const enteredName = input ? input.value.trim() : '';
  if (enteredName) {
    state.myUser.name = enteredName;
  } else {
    state.myUser.name = 'Randonneur';
  }
  state.myUser.icon = selectedPromptIcon || '🥾';
  state.myUser.color = selectedPromptColor || '#10b981';
  state.myUser.role = 'Randonneur';

  localStorage.setItem('rando_user_name', state.myUser.name);
  localStorage.setItem('rando_user_icon', state.myUser.icon);
  localStorage.setItem('rando_user_color', state.myUser.color);
  localStorage.setItem('rando_user_role', state.myUser.role);

  updateProfileUI();
  syncNativeAndroidSession();
  createOrUpdateUserMarker(state.myUser);
  deduplicateUsersByName();
  renderUsersList();
  broadcastMyPosition();
  publishMessage({
    type: 'user_updated',
    user: state.myUser
  });
  closeNamePromptModal();
  showToast(`Bienvenue ${state.myUser.name} ! Profil mis à jour.`, 'success');
}

// ============================================================================
// ============================================================================
// SYNCHRONISATION EN TEMPS RÉEL (MQTT 4G/5G/Wi-Fi & BroadcastChannel)
// ============================================================================
let mqttClient = null;
let mqttConnectedRoom = null;
const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];
let currentBrokerIndex = 0;
let mqttErrorCount = 0;

function initRealtimeSync() {
  const urlParams = new URLSearchParams(window.location.search);
  const roomParam = urlParams.get('room') || (window.location.hash ? window.location.hash.replace(/^#room=/, '').replace(/^#/, '') : null);
  if (roomParam) {
    const cleanParamRoom = sanitizeRoomCode(decodeURIComponent(roomParam));
    if (cleanParamRoom) {
      state.roomCode = cleanParamRoom;
      localStorage.setItem('rando_room_code', state.roomCode);
    }
  } else {
    const savedRoom = localStorage.getItem('rando_room_code');
    const cleanSavedRoom = sanitizeRoomCode(savedRoom);
    if (cleanSavedRoom) state.roomCode = cleanSavedRoom;
  }
  updateRoomDisplay();
  loadSavedOtherUsersFromStorage();
  loadWaypointsFromStorage();

  try {
    state.broadcastChannel = new BroadcastChannel(`rando_${state.roomCode}`);
    state.broadcastChannel.onmessage = (event) => handleIncomingMessage(event.data);
  } catch (e) {}

  initMqttSync();
}

function updateRoomDisplay() {
  const badge = document.getElementById('active-room-name');
  const input = document.getElementById('input-room-code');
  if (badge) badge.textContent = state.roomCode;
  if (input) input.value = state.roomCode;
  localStorage.setItem('rando_room_code', state.roomCode);
}

function updateConnectionStatus(isConnected) {
  const hint = document.getElementById('group-status-hint');
  if (hint) {
    if (isConnected) {
      hint.innerHTML = `<span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse mr-1.5"></span>4G Direct`;
      hint.className = 'text-xs text-emerald-400 font-bold flex items-center';
    } else {
      hint.innerHTML = `<span class="inline-block w-2.5 h-2.5 rounded-full bg-amber-400 mr-1.5"></span>Connexion...`;
      hint.className = 'text-xs text-amber-400 font-bold flex items-center';
    }
  }
}

function initMqttSync() {
  if (typeof mqtt === 'undefined') {
    console.warn('[MQTT] Chargement du client MQTT...');
    setTimeout(initMqttSync, 1000);
    return;
  }

  const sanitizedRoom = sanitizeRoomCode(state.roomCode) || 'RANDO-2026';

  if (mqttClient && mqttClient.connected && mqttConnectedRoom === sanitizedRoom) {
    return;
  }

  if (mqttClient) {
    try { mqttClient.end(true); } catch (e) {}
    mqttClient = null;
  }
  mqttConnectedRoom = null;

  const topic = `randotracker/v1/rooms/${sanitizedRoom}/events`;
  const clientId = `rando_${state.myUser.id}_${Math.random().toString(36).substr(2, 6)}`;

  const brokerUrl = MQTT_BROKERS[currentBrokerIndex];
  console.log(`[MQTT] Connexion au broker (${brokerUrl}) [Salon: ${state.roomCode}]...`);

  try {
    const client = mqtt.connect(brokerUrl, {
      clientId: clientId,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: 2000,
      keepalive: 15
    });
    mqttClient = client;
    mqttConnectedRoom = sanitizedRoom;

    client.on('connect', () => {
      if (client !== mqttClient) return;
      console.log('[MQTT] Connecté avec succès au salon:', state.roomCode, 'sur', brokerUrl);
      mqttErrorCount = 0;
      updateConnectionStatus(true);
      client.subscribe([topic], { qos: 1 }, (err) => {
        if (!err && client === mqttClient) {
          console.log(`[MQTT] Abonné au topic : ${topic}`);

          // Nettoyer tout ancien message retained résiduel
          const announceTopic = `randotracker/v1/rooms/${sanitizedRoom}/announcement`;
          try { client.publish(announceTopic, '', { retain: true, qos: 0 }); } catch (e) {}
          
          // 1. Annoncer notre arrivée dans le salon
          publishMessage({
            type: 'user_joined',
            user: state.myUser,
            hasTracks: state.tracks.length > 0
          });

          // 1bis. Si une position GPS a déjà été acquise avant la connexion MQTT, la diffuser aussitôt
          if (state.myUser && typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon)) {
            broadcastMyPosition(true);
          }

          // 2. Demander la présence immédiate de tous les membres déjà présents
          publishMessage({
            type: 'request_presence',
            from: state.myUser.id
          });

          // 3. Si nous avons déjà des traces chargées (hors arrivée sur invitation QR), les envoyer immédiatement ;
          // sinon (ou si arrivée par QR code), demander automatiquement les traces au groupe avec relance
          const wantsInviteSync = (pendingTrackRequestFromInvite === sanitizedRoom);
          if (state.tracks.length > 0 && !wantsInviteSync) {
            publishSyncTracks();
          }
          if (state.tracks.length === 0 || wantsInviteSync) {
            requestTracksFromRoom({ silent: true });
            scheduleTrackSyncRetries(wantsInviteSync);
          }

          // 4. Vider et expédier les messages prioritaires en attente (annonces, SOS)
          flushPendingMqttMessages();
        }
      });
    });

    client.on('message', (t, message) => {
      if (client !== mqttClient) return;
      try {
        const data = JSON.parse(message.toString());
        handleIncomingMessage(data);
      } catch (e) {
        console.warn('[MQTT] Erreur message:', e);
      }
    });

    client.on('error', (err) => {
      if (client !== mqttClient) return;
      console.warn('[MQTT] Erreur:', brokerUrl, err);
      mqttErrorCount++;
      if (mqttErrorCount >= 2) {
        currentBrokerIndex = (currentBrokerIndex + 1) % MQTT_BROKERS.length;
        console.log('[MQTT] Basculement vers broker alternatif:', MQTT_BROKERS[currentBrokerIndex]);
        mqttErrorCount = 0;
        setTimeout(initMqttSync, 1000);
      }
      updateConnectionStatus(false);
    });

    client.on('offline', () => {
      if (client !== mqttClient) return;
      console.log('[MQTT] Hors-ligne');
      updateConnectionStatus(false);
    });

    client.on('reconnect', () => {
      if (client !== mqttClient) return;
      console.log('[MQTT] Reconnexion...');
    });
  } catch (e) {
    console.warn('[MQTT] Erreur initialisation:', e);
    updateConnectionStatus(false);
  }
}

let pendingMqttQueue = [];

function flushPendingMqttMessages() {
  if (!mqttClient || !mqttClient.connected) return;
  if (!pendingMqttQueue || pendingMqttQueue.length === 0) return;
  console.log(`[MQTT Queue] Expédition de ${pendingMqttQueue.length} message(s) prioritaire(s) en attente...`);
  while (pendingMqttQueue.length > 0) {
    const item = pendingMqttQueue.shift();
    try {
      mqttClient.publish(item.topic, item.msgStr, { qos: item.qos || 1 });
      console.log('[MQTT Queue] Message expédié:', item.topic);
    } catch (e) {
      console.warn('[MQTT Queue] Erreur envoi différé:', e);
      break;
    }
  }
}

function publishMessage(payload) {
  try {
    const sanitizedRoom = sanitizeRoomCode(state.roomCode) || 'RANDO-2026';
    payload.senderId = state.myUser.id;
    payload.room = sanitizedRoom;
    payload.timestamp = payload.timestamp || Date.now();

    const msgStr = JSON.stringify(payload);
    const topic = `randotracker/v1/rooms/${sanitizedRoom}/events`;
    const isPriority = (
      payload.type === 'broadcast_announcement' ||
      payload.type === 'group_sos_alert' ||
      payload.type === 'sync_tracks' ||
      payload.type === 'request_tracks' ||
      payload.type === 'user_left'
    );
    const qos = isPriority ? 1 : 0;

    if (mqttClient && mqttClient.connected) {
      mqttClient.publish(topic, msgStr, { qos: qos });
    } else if (isPriority) {
      pendingMqttQueue.push({ topic, msgStr, qos });
      if (pendingMqttQueue.length > 20) pendingMqttQueue.shift();
      console.warn('[PublishMessage] MQTT déconnecté. Message prioritaire mis en file d\'attente:', payload.type);
      if (!mqttClient || mqttClient.disconnected) {
        try { initMqttSync(); } catch(e) {}
      }
    }

    if (state.broadcastChannel) {
      try { state.broadcastChannel.postMessage(payload); } catch (e) {}
    }
  } catch (e) {
    console.warn('[PublishMessage] Erreur:', e);
  }
}

let lastMqttBroadcastTime = 0;
let pendingBroadcastTimeout = null;

function broadcastMyPosition(forceNow = false, options = {}) {
  try {
    const now = Date.now();
    const isHeartbeatOnly = Boolean(options && options.isHeartbeatOnly);
    const gpsIsRecent = Boolean(state.lastGpsTimestamp && (now - state.lastGpsTimestamp < 90000));
    if (!isHeartbeatOnly || gpsIsRecent) {
      state.myUser.lastSeen = now;
    }
    createOrUpdateUserMarker(state.myUser);
    renderUsersList();
    refreshActiveUserPopups();

    // Envoi direct et continu de la position vers le broker MQTT (Web + Natif)

    // Calcul de la cadence adaptative :
    // 1. Haute urgence / Alerte (SOS ou >50m sortie de trace) : 2.5 secondes (2500ms)
    // 2. Pause / Stationnaire (< 0.8 km/h ou auto-pause) : 45 secondes (45000ms Eco-Pause), sauf si déplacement >= 12m
    // 3. Déplacement normal à pied : 8.0 secondes (Cadence optimale marcheur ~8s / 7000-8000ms)
    let minCadenceMs = 8000;
    const isStationary = state.myUser.isAutoPaused || (typeof state.myUser.speed === 'number' && state.myUser.speed < 0.8 && (!state.lastGpsPos || state.myUser.speed <= 0.2));
    const isUrgent = state.myUser.isSos || state.wasOffTrackAlerted || (state.offTrackCounter && state.offTrackCounter >= 2);
    const hasValidCoords = Boolean(
      typeof state.myUser.lat === 'number' && !isNaN(state.myUser.lat) &&
      typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lon)
    );
    const movedSinceBroadcastM = (hasValidCoords && gpsLastBroadcastPos && typeof gpsLastBroadcastPos.lat === 'number' && typeof gpsLastBroadcastPos.lon === 'number')
      ? (calculateDistance(gpsLastBroadcastPos.lat, gpsLastBroadcastPos.lon, state.myUser.lat, state.myUser.lon) * 1000)
      : 0;

    if (isUrgent) {
      minCadenceMs = 2500;
    } else if (isStationary) {
      minCadenceMs = 45000;
    } else {
      minCadenceMs = 8000;
    }
    if (movedSinceBroadcastM >= 12) {
      minCadenceMs = Math.min(minCadenceMs, 5000);
    }

    const elapsed = now - lastMqttBroadcastTime;
    if (!forceNow && elapsed < minCadenceMs) {
      if (!pendingBroadcastTimeout) {
        pendingBroadcastTimeout = setTimeout(() => {
          pendingBroadcastTimeout = null;
          broadcastMyPosition(false);
        }, minCadenceMs - elapsed);
      }
      return;
    }

    if (pendingBroadcastTimeout) {
      clearTimeout(pendingBroadcastTimeout);
      pendingBroadcastTimeout = null;
    }

    const isMqttConnected = Boolean(mqttClient && mqttClient.connected);
    if (!isMqttConnected) {
      // Ne pas figer lastMqttBroadcastTime ni gpsLastBroadcastPos si MQTT est déconnecté
      if (state.broadcastChannel) {
        try {
          state.broadcastChannel.postMessage({
            type: 'update_position',
            user: state.myUser,
            senderId: state.myUser.id,
            room: sanitizeRoomCode(state.roomCode) || 'RANDO-2026',
            timestamp: now
          });
        } catch (e) {}
      }
      if (!mqttClient || mqttClient.disconnected) {
        try { initMqttSync(); } catch (e) {}
      }
      return;
    }

    lastMqttBroadcastTime = now;
    if (hasValidCoords) {
      gpsLastBroadcastPos = { lat: state.myUser.lat, lon: state.myUser.lon };
    }

    publishMessage({
      type: 'update_position',
      user: state.myUser
    });
  } catch (e) {
    console.warn('[BroadcastMyPosition] Erreur:', e);
  }
}

function mergeIncomingUser(user) {
  if (!user || !user.id) return user;
  const existing = state.otherUsers.get(user.id);
  const hasIncomingPos = typeof user.lat === 'number' && !isNaN(user.lat) && typeof user.lon === 'number' && !isNaN(user.lon);
  const hasExistingPos = existing && typeof existing.lat === 'number' && !isNaN(existing.lat) && typeof existing.lon === 'number' && !isNaN(existing.lon);
  const merged = existing ? Object.assign({}, existing, user) : Object.assign({}, user);
  if (!hasIncomingPos && hasExistingPos) {
    merged.lat = existing.lat;
    merged.lon = existing.lon;
    if (existing.ele !== undefined && existing.ele !== null) merged.ele = existing.ele;
    if (existing.accuracy !== undefined && existing.accuracy !== null) merged.accuracy = existing.accuracy;
  }
  merged.lastSeen = Date.now();
  merged._lastStaleBadgeRender = 0;
  return merged;
}

function isSameNameCloneUser(user) {
  if (!user || !user.name) return false;
  const myNorm = normalizeHikerName(state.myUser ? state.myUser.name : '');
  const uNorm = normalizeHikerName(user.name);
  const genericNormalized = new Set(['randonneur', 'marcheur', 'participant', 'guide', 'guidedetete', 'animateur', '']);
  return Boolean(myNorm && uNorm && myNorm === uNorm && !genericNormalized.has(uNorm));
}

function handleIncomingMessage(data) {
  try {
    if (!data || !data.type) return;
    if (data.senderId === state.myUser.id) return; // Ignore nos propres messages
    if (data.room && sanitizeRoomCode(data.room) !== sanitizeRoomCode(state.roomCode)) return;

    if (data.type === 'request_presence') {
      // Un participant demande la liste des présents : répondre immédiatement
      publishMessage({
        type: 'respond_presence',
        user: state.myUser
      });
      // Si nous avons des traces, les transmettre (avec anti-rafale 1s par pair)
      if (state.tracks.length > 0) {
        publishSyncTracks({ coalesceMs: 1000, peerId: data.senderId || data.from || '' });
      }
    } else if (data.type === 'user_joined') {
      const user = data.user;
      if (user && user.id !== state.myUser.id) {
        if (typeof dismissedUserIds !== 'undefined' && dismissedUserIds.has(user.id)) return;
        const isClone = isSameNameCloneUser(user);
        if (!isClone) {
          const mergedUser = mergeIncomingUser(user);
          state.otherUsers.set(mergedUser.id, mergedUser);
          if (state.isOrganizer && state.recording && state.recording.mode === 'group' && state.recording.isActive && !state.recording.isPaused) {
            addPointToGroupRecordedTrack(mergedUser);
          }
          deduplicateUsersByName();
          createOrUpdateUserMarker(mergedUser);
          saveOtherUsersToStorage();
          renderUsersList();
          refreshActiveUserPopups();
          showToast(`👋 ${mergedUser.name || 'Un marcheur'} a rejoint la rando !`, 'info');

          // Répondre IMMÉDIATEMENT au nouvel arrivant avec notre présence
          publishMessage({
            type: 'respond_presence',
            user: state.myUser
          });
        }

        // Toujours transmettre les traces GPX chargées au nouvel appareil (y compris un 2e appareil avec le même prénom)
        if (state.tracks.length > 0) {
          publishSyncTracks({ coalesceMs: 1000, peerId: data.senderId || user.id || '' });
        }
      }
    } else if (data.type === 'respond_presence' || data.type === 'update_position' || data.type === 'user_updated') {
      const user = data.user;
      if (user && user.id !== state.myUser.id) {
        if (typeof dismissedUserIds !== 'undefined' && dismissedUserIds.has(user.id)) return;
        if (isSameNameCloneUser(user)) {
          return; // Ignore les marqueurs d'un clone de soi-même
        }
        if (state.otherUsers.size < (MAX_USERS - 1) || state.otherUsers.has(user.id)) {
          const mergedUser = mergeIncomingUser(user);
          state.otherUsers.set(mergedUser.id, mergedUser);
          if (state.isOrganizer && state.recording && state.recording.mode === 'group' && state.recording.isActive && !state.recording.isPaused) {
            addPointToGroupRecordedTrack(mergedUser);
          }
          deduplicateUsersByName();
          createOrUpdateUserMarker(mergedUser);
          saveOtherUsersToStorage();
          renderUsersList();
          refreshActiveUserPopups();
        }
      }
    } else if (data.type === 'request_tracks') {
      if (state.tracks && state.tracks.length > 0) {
        console.log('[MQTT] Demande de parcours reçue de', data.from);
        publishSyncTracks();
      }
      if (state.waypoints && state.waypoints.length > 0) {
        state.waypoints.forEach(wpt => {
          publishMessage({
            type: "share_waypoint",
            waypoint: wpt
          });
        });
      }
    } else if (data.type === 'share_waypoint') {
      if (data.waypoint && data.waypoint.id) {
        const exists = state.waypoints.some(w => w.id === data.waypoint.id);
        if (!exists) {
          state.waypoints.push(data.waypoint);
          saveWaypointsToStorage();
          if (state.waypointsVisible !== false) {
            renderWaypointMarker(data.waypoint);
          }
          if (typeof updateWaypointToggleButtonUI === 'function') updateWaypointToggleButtonUI();
          showToast(`📍 Nouveau repère partagé : ${data.waypoint.name}`, 'info');
        }
      }
    } else if (data.type === 'delete_waypoint') {
      if (data.waypointId) {
        state.waypoints = state.waypoints.filter(w => w.id !== data.waypointId);
        if (state.waypointLayers.has(data.waypointId)) {
          try { state.map.removeLayer(state.waypointLayers.get(data.waypointId)); } catch(e) {}
          state.waypointLayers.delete(data.waypointId);
        }
        saveWaypointsToStorage();
        if (typeof updateWaypointToggleButtonUI === 'function') updateWaypointToggleButtonUI();
      }
    } else if (data.type === 'sync_tracks') {
      // Réception des traces GPX de la rando envoyées par Jean-Luc ou un participant
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        clearTrackSyncRetries();
        pendingTrackRequestFromInvite = null;
        const isDifferent = data.forceSync === true ||
          state.tracks.length !== data.tracks.length ||
          state.tracks.some((t, i) => {
            const nt = data.tracks[i];
            if (!nt || t.id !== nt.id) return true;
            if ((t.name || '') !== (nt.name || '')) return true;
            const tPts = Array.isArray(t.points) ? t.points.length : 0;
            const ntPts = Array.isArray(nt.points) ? nt.points.length : 0;
            if (tPts !== ntPts) return true;
            if (Math.round(t.eleGain || 0) !== Math.round(nt.eleGain || 0)) return true;
            if (Math.round(t.minEle || 0) !== Math.round(nt.minEle || 0)) return true;
            if (Math.round(t.maxEle || 0) !== Math.round(nt.maxEle || 0)) return true;
            if (((t.color && t.color.hex) || '') !== ((nt.color && nt.color.hex) || '')) return true;
            if (tPts > 0 && (typeof t.points[0].distanceFromStart !== 'number' || isNaN(t.points[0].distanceFromStart))) return true;
            return false;
          });

        if (state.tracks.length === 0 || isDifferent) {
          // Nettoyer anciennes traces sur la carte
          state.tracks.forEach(t => {
            const l = state.trackLayers.get(t.id);
            if (l) state.map.removeLayer(l);
          });
          state.tracks = [];
          state.trackLayers.clear();

          // Charger et afficher les traces reçues
          data.tracks.forEach((track, idx) => {
            if (!track.color || !track.color.hex) {
              track.color = TRACK_COLORS[idx % TRACK_COLORS.length];
            }
            track.visible = true;
            normalizeTrackMetrics(track);
            state.tracks.push(track);
            renderTrackOnMap(track);
          });

          if (typeof renderAllWaypoints === 'function') {
            try { renderAllWaypoints(); } catch (e) {}
          }
          if (typeof updateAllTrackOffsets === 'function') {
            try { updateAllTrackOffsets(); } catch (e) {}
          }

          renderQuickTracksBar();
          fitAllTracks();
          saveHikeSessionToStorage();
          updateProfileUI();

          const tracksModal = document.getElementById('tracks-modal');
          if (tracksModal && !tracksModal.classList.contains('hidden')) {
            renderTracksModalContent();
          }
          const eleDrawer = document.getElementById('elevation-drawer');
          if (eleDrawer && !eleDrawer.classList.contains('hidden') && elevationProfileState.trackId) {
            const updatedTrack = state.tracks.find(t => t.id === elevationProfileState.trackId);
            if (updatedTrack && Array.isArray(updatedTrack.points) && updatedTrack.points.length > 0) {
              elevationProfileState.allPoints = updatedTrack.points;
              renderElevationChart();
            } else {
              closeElevationDrawer();
            }
          }

          showToast(`🗺️ Randonnée synchronisée (${state.tracks.length} trace(s) reçue(s)) !`, 'success');
        }
      }
    } else if (data.type === 'reset_session' || data.type === 'clear_tracks') {
      // 1. Effacer les traces GPX
      state.tracks.forEach(t => {
        const l = state.trackLayers.get(t.id);
        if (l) state.map.removeLayer(l);
      });
      state.tracks = [];
      state.trackLayers.clear();
      state.myUser.assignedTrackId = 'auto';
      if (typeof renderAllWaypoints === 'function') {
        try { renderAllWaypoints(); } catch (e) {}
      }

      // 2. Effacer les autres participants (sauf Moi)
      state.otherUsers.forEach((u, id) => {
        if (typeof markUserDismissed === 'function') markUserDismissed(id);
        removeUserMarker(id);
      });
      state.otherUsers.clear();

      // 3. Purger les stockages locaux
      localStorage.removeItem('rando_saved_session');
      localStorage.removeItem('rando_saved_other_users');

      // 4. Mettre à jour l'affichage
      renderQuickTracksBar();
      renderUsersList();
      updateProfileUI();
      showToast('Randonnée réinitialisée par l\'organisateur.', 'info');
    } else if (data.type === 'kick_all') {
      if (data.from !== state.myUser.id) {
        state.otherUsers.forEach((u, id) => {
          if (typeof markUserDismissed === 'function') markUserDismissed(id);
          removeUserMarker(id);
        });
        state.otherUsers.clear();
        localStorage.removeItem('rando_saved_other_users');
        renderUsersList();
        showToast('Salon des marcheurs purgé.', 'info');
      }
    } else if (data.type === 'kick_user') {
      if (data.targetUserId === state.myUser.id) {
        showToast('⚠️ Vous avez été retiré de la session par l\'organisateur.', 'warning');
        try { stopGpsWatch(); } catch(e) {}
        try { if (typeof stopGpsWorkerHeartbeat === 'function') stopGpsWorkerHeartbeat(); } catch(e) {}
      } else {
        if (typeof markUserDismissed === 'function') markUserDismissed(data.targetUserId);
        if (state.otherUsers.has(data.targetUserId)) {
          state.otherUsers.delete(data.targetUserId);
          removeUserMarker(data.targetUserId);
          saveOtherUsersToStorage();
          renderUsersList();
        }
      }
    } else if (data.type === 'user_left') {
      const leftId = data.from || (data.user && data.user.id) || data.senderId;
      if (leftId && leftId !== state.myUser.id) {
        const u = state.otherUsers.get(leftId);
        const name = (u && u.name) ? u.name : (data.user && data.user.name ? data.user.name : 'Un marcheur');
        removeUserMarker(leftId);
        state.otherUsers.delete(leftId);
        saveOtherUsersToStorage();
        renderUsersList();
        refreshActiveUserPopups();
        showToast(`👋 ${name} a quitté la randonnée.`, 'info');
      }
    } else if (data.type === 'broadcast_announcement') {
      const msgKey = `${data.senderId || data.author || 'anon'}_${data.timestamp || 0}_${(data.text || '').substring(0, 30)}`;
      if (isAnnouncementAlreadySeen(msgKey)) return;
      markAnnouncementSeen(msgKey);

      handleReceivedAnnouncement(data);
    } else if (data.type === 'user_left') {
      state.otherUsers.delete(data.userId);
      removeUserMarker(data.userId);
      saveOtherUsersToStorage();
      renderUsersList();
    }
  } catch (err) {
    console.warn('[HandleIncomingMessage] Erreur isolée:', err);
  }
}

function isAnnouncementAlreadySeen(msgKey) {
  try {
    const seen = JSON.parse(sessionStorage.getItem('rando_seen_announcements') || '[]');
    return seen.includes(msgKey);
  } catch (e) {
    return false;
  }
}

function markAnnouncementSeen(msgKey) {
  try {
    let seen = JSON.parse(sessionStorage.getItem('rando_seen_announcements') || '[]');
    if (!seen.includes(msgKey)) {
      seen.push(msgKey);
      if (seen.length > 50) seen = seen.slice(-50);
      sessionStorage.setItem('rando_seen_announcements', JSON.stringify(seen));
    }
  } catch (e) {}
}

// ============================================================================
// DIFFUSION DE MESSAGES EN DIRECT POUR TOUT LE GROUPE (TOUS LES MARCHEURS)
// ============================================================================
function extractAnnouncementCoordsFromText(text) {
  if (!text) return null;
  const match = text.match(/📍 GPS:\s*([\d.]+)[°\s]*([NS]),\s*([\d.]+)[°\s]*([EO])/i);
  if (!match) return null;
  const lat = parseFloat(match[1]) * (match[2].toUpperCase() === 'S' ? -1 : 1);
  const lon = parseFloat(match[3]) * (match[4].toUpperCase() === 'O' || match[4].toUpperCase() === 'W' ? -1 : 1);
  if (isNaN(lat) || isNaN(lon)) return null;
  return { lat, lon };
}

function updateAnnouncementModalGpsHeader() {
  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const ddEl = document.getElementById('ann-gps-dd');
  const dmsEl = document.getElementById('ann-gps-dms');
  const utmEl = document.getElementById('ann-gps-utm');
  const altEl = document.getElementById('ann-gps-alt');

  if (!ddEl) return;
  if (hasGps) {
    const lat = state.myUser.lat;
    const lon = state.myUser.lon;
    const ele = state.myUser.ele;
    ddEl.textContent = formatDD(lat, lon);
    if (dmsEl) dmsEl.textContent = formatDMS(lat, lon);
    if (utmEl) utmEl.textContent = formatUTM(lat, lon);
    if (altEl) altEl.textContent = (ele !== undefined && ele !== null && !isNaN(ele)) ? `Alt: ${Math.round(ele)} m` : '';
  } else {
    ddEl.textContent = '📡 Acquisition du signal GPS...';
    if (dmsEl) dmsEl.textContent = '--';
    if (utmEl) utmEl.textContent = '--';
    if (altEl) altEl.textContent = '';
  }
}

function getMyGpsString() {
  if (state.myUser.lat === null || state.myUser.lat === undefined || isNaN(state.myUser.lat) ||
      state.myUser.lon === null || state.myUser.lon === undefined || isNaN(state.myUser.lon)) {
    return '';
  }
  const lat = state.myUser.lat;
  const lon = state.myUser.lon;
  const ddStr = formatDD(lat, lon);
  const dmsStr = formatDMS(lat, lon);
  const utmStr = formatUTM(lat, lon);
  const altStr = (state.myUser.ele !== undefined && state.myUser.ele !== null && !isNaN(state.myUser.ele)) ? ` (Alt: ${Math.round(state.myUser.ele)}m)` : '';
  return `📍 GPS: ${ddStr} | DMS: ${dmsStr} | UTM: ${utmStr}${altStr} - `;
}

function insertGpsInCustomAnnouncement() {
  updateAnnouncementModalGpsHeader();
  const customInput = document.getElementById('announcement-custom-input');
  if (customInput) {
    const gpsStr = getMyGpsString();
    if (!gpsStr) {
      showToast('📡 Acquisition du signal GPS en cours...', 'info');
      return;
    }
    const currentVal = customInput.value;
    if (currentVal.startsWith('📍 GPS:')) {
      const parts = currentVal.split(' - ');
      if (parts.length > 1) {
        customInput.value = gpsStr + parts.slice(1).join(' - ');
      } else {
        customInput.value = gpsStr;
      }
    } else {
      customInput.value = gpsStr + currentVal;
    }
    customInput.focus();
    customInput.setSelectionRange(customInput.value.length, customInput.value.length);
  }
}

function openAnnouncementModal() {
  updateAnnouncementModalGpsHeader();
  const modal = document.getElementById('announcement-modal');
  const customInput = document.getElementById('announcement-custom-input');
  if (customInput) {
    // Préremplissage automatique uniquement si les coordonnées GPS réelles sont disponibles
    const gpsStr = getMyGpsString();
    customInput.value = gpsStr || '';
    setTimeout(() => {
      customInput.focus();
      customInput.setSelectionRange(customInput.value.length, customInput.value.length);
    }, 50);
  }
  if (modal) {
    modal.classList.remove('hidden');
    pushModalState('announcement-modal');
  }
}

function closeAnnouncementModal() {
  const modal = document.getElementById('announcement-modal');
  if (modal) modal.classList.add('hidden');
}

function sendAnnouncement(text) {
  let msgText = (text || '').trim();
  if (!msgText) {
    showToast('Veuillez saisir un message à diffuser.', 'error');
    return;
  }

  const hasRealGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                     state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const lat = hasRealGps ? state.myUser.lat : null;
  const lon = hasRealGps ? state.myUser.lon : null;
  const ele = hasRealGps ? state.myUser.ele : null;

  // Enrichir systématiquement avec la position GPS exacte (DD, DMS et UTM) UNIQUEMENT si le GPS réel est acquis
  if (hasRealGps && !msgText.includes('📍 GPS:')) {
    const ddStr = formatDD(lat, lon);
    const dmsStr = formatDMS(lat, lon);
    const utmStr = formatUTM(lat, lon);
    const altStr = (ele !== undefined && ele !== null && !isNaN(ele)) ? ` (Alt: ${Math.round(ele)}m)` : '';
    msgText = `${msgText}\n📍 GPS: ${ddStr} | DMS: ${dmsStr} | UTM: ${utmStr}${altStr}`;
  }

  const payload = {
    type: 'broadcast_announcement',
    author: state.myUser.name || 'Marcheur',
    role: state.myUser.role || 'Randonneur',
    icon: state.myUser.icon || '🥾',
    color: state.myUser.color || '#059669',
    text: msgText,
    lat: lat,
    lon: lon,
    ele: ele,
    timestamp: Date.now()
  };

  if (lat !== null && lon !== null) {
    state.lastAnnouncementCoords = { lat, lon, author: payload.author };
  } else {
    state.lastAnnouncementCoords = null;
  }

  const isConnected = mqttClient && mqttClient.connected;
  publishMessage(payload);
  closeAnnouncementModal();

  if (isConnected) {
    showToast(`📢 Message diffusé au groupe !`, 'success');
  } else {
    showToast(`📡 Message mis en file d'attente (envoi dès reconnexion)...`, 'info');
  }

  // Enregistrer également dans l'historique local du salon
  addAnnouncementToHistory({
    id: 'ann_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    author: state.myUser.name || 'Moi',
    role: state.myUser.role || 'Randonneur',
    icon: state.myUser.icon || '🥾',
    color: state.myUser.color || '#059669',
    text: msgText,
    timestamp: Date.now(),
    lat: lat,
    lon: lon,
    ele: ele,
    isMe: true
  });

  // Afficher également le bandeau sur son propre écran
  displayAnnouncementBanner(payload.author, payload.icon, payload.role, payload.text, payload.timestamp, payload.lat, payload.lon, payload.ele);
}

function sendCustomAnnouncement() {
  const input = document.getElementById('announcement-custom-input');
  if (input) {
    sendAnnouncement(input.value);
  }
}

function displayAnnouncementBanner(author, icon, role, text, timestamp, lat = null, lon = null, ele = null) {
  const banner = document.getElementById('active-announcement-banner');
  const senderTime = document.getElementById('announcement-sender-time');
  const bannerCoords = document.getElementById('announcement-banner-coords');
  const bannerText = document.getElementById('announcement-banner-text');

  if (banner && senderTime && bannerText) {
    const timeStr = new Date(timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const authorStr = icon ? `${icon} ${author}` : author;
    const roleStr = role ? ` (${role})` : '';
    senderTime.textContent = `📢 ${authorStr}${roleStr} • ${timeStr}`;

    let bLat = (typeof lat === 'number' && !isNaN(lat)) ? lat : null;
    let bLon = (typeof lon === 'number' && !isNaN(lon)) ? lon : null;
    if ((bLat === null || bLon === null) && text) {
      const extracted = extractAnnouncementCoordsFromText(text);
      if (extracted) {
        bLat = extracted.lat;
        bLon = extracted.lon;
      }
    }
    if (bannerCoords) {
      if (bLat !== null && bLon !== null) {
        const altStr = (typeof ele === 'number' && !isNaN(ele)) ? ` • Alt ${Math.round(ele)}m` : '';
        bannerCoords.textContent = `${formatDD(bLat, bLon)} • ${formatDMS(bLat, bLon)} • UTM ${formatUTM(bLat, bLon)}${altStr}`;
        bannerCoords.classList.remove('hidden');
      } else {
        bannerCoords.classList.add('hidden');
      }
    }

    bannerText.textContent = text;
    banner.classList.remove('hidden');
  }
}

function closeAnnouncementBanner() {
  const banner = document.getElementById('active-announcement-banner');
  if (banner) banner.classList.add('hidden');
  try {
    if (navigator.clearAppBadge) {
      navigator.clearAppBadge().catch(() => {});
    }
  } catch (e) {}
}

function handleReceivedAnnouncement(data) {
  if (!data || !data.text) return;

  // Déclencher le carillon sonore harmonieux et la vibration haptique
  playAnnouncementAlert();

  const author = data.author || 'Marcheur';
  const icon = data.icon || '🥾';
  const role = data.role || 'Randonneur';
  const text = data.text;
  const timeStr = new Date(data.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // 1. Détection / Extraction des coordonnées GPS
  let annLat = (data.lat !== undefined && data.lat !== null) ? Number(data.lat) : null;
  let annLon = (data.lon !== undefined && data.lon !== null) ? Number(data.lon) : null;
  if ((annLat === null || isNaN(annLat)) && data.text) {
    const extracted = extractAnnouncementCoordsFromText(data.text);
    if (extracted) {
      annLat = extracted.lat;
      annLon = extracted.lon;
    }
  }

  const hasAnnGps = annLat !== null && !isNaN(annLat) && annLon !== null && !isNaN(annLon);
  const locateBtn = document.getElementById('rx-announcement-locate-btn');
  if (hasAnnGps) {
    state.lastAnnouncementCoords = { lat: annLat, lon: annLon, author };
    if (locateBtn) locateBtn.classList.remove('hidden');
  } else {
    state.lastAnnouncementCoords = null;
    if (locateBtn) locateBtn.classList.add('hidden');
  }

  // 2. Sauvegarde persistante pour réouverture immédiate en cas de clic sur notification
  try {
    localStorage.setItem('rando_last_announcement', JSON.stringify({
      ...data,
      author,
      icon,
      role,
      text,
      lat: annLat,
      lon: annLon,
      ele: data.ele,
      timestamp: data.timestamp || Date.now()
    }));
  } catch (e) {}

  // 3. Notification système Android & Montres connectées (Garmin / Suunto) avec transmission des données complètes
  sendGpsNotification(`📢 Message de ${author} (${role})`, text, {
    ...data,
    author,
    icon,
    role,
    text,
    lat: annLat,
    lon: annLon,
    ele: data.ele,
    timestamp: data.timestamp || Date.now()
  });

  // Enregistrer également l'annonce reçue dans l'historique du salon
  addAnnouncementToHistory({
    id: 'ann_' + (data.timestamp || Date.now()) + '_' + Math.random().toString(36).substr(2, 4),
    author: author,
    role: role,
    icon: icon,
    color: data.color || '#059669',
    text: text,
    timestamp: data.timestamp || Date.now(),
    lat: annLat,
    lon: annLon,
    ele: data.ele,
    isMe: false
  });

  // 4. Afficher la popup modale de réception avec Header GPS (DD, DMS, UTM)
  const rxModal = document.getElementById('received-announcement-modal');
  const rxSender = document.getElementById('rx-announcement-sender');
  const rxTime = document.getElementById('rx-announcement-time');
  const rxText = document.getElementById('rx-announcement-text');
  const rxBubble = document.getElementById('rx-announcement-icon-bubble');
  const rxGpsHeader = document.getElementById('rx-announcement-gps-header');
  const rxGpsAlt = document.getElementById('rx-ann-gps-alt');
  const rxGpsDd = document.getElementById('rx-ann-gps-dd');
  const rxGpsDms = document.getElementById('rx-ann-gps-dms');
  const rxGpsUtm = document.getElementById('rx-ann-gps-utm');

  if (rxSender) rxSender.textContent = `Message de ${author} (${role})`;
  if (rxTime) rxTime.textContent = `Reçu à ${timeStr}`;
  if (rxText) rxText.textContent = text;
  if (rxBubble) {
    rxBubble.innerHTML = formatAvatarHtml(icon);
    if (data.color) rxBubble.style.borderColor = data.color;
  }
  if (rxGpsHeader) {
    if (hasAnnGps) {
      if (rxGpsDd) rxGpsDd.textContent = formatDD(annLat, annLon);
      if (rxGpsDms) rxGpsDms.textContent = formatDMS(annLat, annLon);
      if (rxGpsUtm) rxGpsUtm.textContent = formatUTM(annLat, annLon);
      if (rxGpsAlt) rxGpsAlt.textContent = (data.ele !== undefined && data.ele !== null && !isNaN(data.ele)) ? `Alt: ${Math.round(data.ele)} m` : '';
      rxGpsHeader.classList.remove('hidden');
    } else {
      rxGpsHeader.classList.add('hidden');
    }
  }

  if (rxModal) rxModal.classList.remove('hidden');

  // 5. Afficher le bandeau persistant en haut de la carte
  displayAnnouncementBanner(author, icon, role, text, data.timestamp, annLat, annLon, data.ele);
}

function closeReceivedAnnouncementModal() {
  const rxModal = document.getElementById('received-announcement-modal');
  if (rxModal) rxModal.classList.add('hidden');
}

function locateAnnouncementSender() {
  let targetLat = null;
  let targetLon = null;
  let targetAuthor = 'le marcheur';

  if (state.lastAnnouncementCoords &&
      typeof state.lastAnnouncementCoords.lat === 'number' && !isNaN(state.lastAnnouncementCoords.lat) &&
      typeof state.lastAnnouncementCoords.lon === 'number' && !isNaN(state.lastAnnouncementCoords.lon)) {
    targetLat = state.lastAnnouncementCoords.lat;
    targetLon = state.lastAnnouncementCoords.lon;
    targetAuthor = state.lastAnnouncementCoords.author || 'le marcheur';
  } else if (state.lastAnnouncementCoords && state.lastAnnouncementCoords.author) {
    // Si l'annonce n'avait pas encore le GPS au moment de l'envoi, chercher sa position live reçue depuis
    const authorName = (state.lastAnnouncementCoords.author || '').trim().toLowerCase();
    const user = Array.from(state.otherUsers.values()).find(u => (u.name || '').trim().toLowerCase() === authorName);
    if (user && typeof user.lat === 'number' && !isNaN(user.lat) && typeof user.lon === 'number' && !isNaN(user.lon)) {
      targetLat = user.lat;
      targetLon = user.lon;
      targetAuthor = user.name;
    }
  }

  if (targetLat !== null && targetLon !== null && state.map) {
    state.map.setView([targetLat, targetLon], 16, { animate: true });
    closeReceivedAnnouncementModal();
    showToast(`📍 Carte centrée sur ${targetAuthor}`, 'info');
  } else {
    showToast('Position GPS non disponible pour ce marcheur pour l\'instant', 'warning');
  }
}

// ============================================================================
// GESTION & HISTORIQUE DES MESSAGES ET ALERTES DU GROUPE (FIL DE DISCUSSION)
// ============================================================================
function loadAnnouncementHistoryFromStorage() {
  try {
    const key = `rando_announcements_${state.roomCode || 'RANDO-2026'}`;
    const raw = localStorage.getItem(key);
    state.announcementHistory = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(state.announcementHistory)) state.announcementHistory = [];
  } catch (e) {
    state.announcementHistory = [];
  }
}

function saveAnnouncementHistoryToStorage() {
  try {
    const key = `rando_announcements_${state.roomCode || 'RANDO-2026'}`;
    localStorage.setItem(key, JSON.stringify(state.announcementHistory || []));
  } catch (e) {}
}

function addAnnouncementToHistory(ann) {
  if (!ann || !ann.text) return;
  if (!state.announcementHistory) state.announcementHistory = [];
  const exists = state.announcementHistory.some(a => 
    a.author === ann.author && 
    a.text === ann.text && 
    Math.abs((a.timestamp || 0) - (ann.timestamp || 0)) < 4000
  );
  if (exists) return;

  state.announcementHistory.unshift(ann);
  if (state.announcementHistory.length > 50) {
    state.announcementHistory = state.announcementHistory.slice(0, 50);
  }
  saveAnnouncementHistoryToStorage();
  renderAnnouncementHistory();
}

function clearAnnouncementHistory() {
  state.announcementHistory = [];
  saveAnnouncementHistoryToStorage();
  renderAnnouncementHistory();
  showToast('Historique des messages effacé.', 'info');
}

function centerOnCoords(lat, lon) {
  if (state.map && typeof lat === 'number' && typeof lon === 'number') {
    state.map.setView([lat, lon], 16, { animate: true });
    showToast('📍 Carte centrée', 'info');
  }
}

function renderAnnouncementHistory() {
  const container = document.getElementById('group-messages-container');
  const countBadge = document.getElementById('announcements-count-badge');
  if (!container) return;

  const list = state.announcementHistory || [];
  if (countBadge) {
    countBadge.textContent = `${list.length} message${list.length > 1 ? 's' : ''}`;
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div class="text-center py-5 px-3 bg-slate-900/60 rounded-2xl border border-slate-800/80">
        <div class="text-2xl mb-1.5 opacity-60">💬</div>
        <p class="text-xs text-slate-400 font-bold">Aucun message échangé pour le moment</p>
        <p class="text-[11px] text-slate-500 mt-1">Utilisez le bouton "Message à tout le groupe" ci-dessus pour diffuser une consigne ou annoncer votre arrivée.</p>
      </div>
    `;
    return;
  }

  let html = '';
  list.forEach((msg) => {
    const timeStr = new Date(msg.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isMe = !!msg.isMe;
    const authorName = msg.author || 'Marcheur';
    const authorRole = msg.role ? ` (${msg.role})` : '';
    const avatarHtml = formatAvatarHtml(msg.icon || '🥾');
    const borderColor = msg.color || '#059669';
    const hasGps = (typeof msg.lat === 'number' && !isNaN(msg.lat) && typeof msg.lon === 'number' && !isNaN(msg.lon));

    html += `
      <div class="p-3.5 rounded-2xl ${isMe ? 'bg-amber-500/10 border-2 border-amber-500/30' : 'bg-slate-850 border border-slate-750'} flex flex-col gap-2 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 shadow overflow-hidden" style="background-color: ${borderColor};">
              ${avatarHtml}
            </div>
            <div class="min-w-0 truncate">
              <span class="text-xs font-black ${isMe ? 'text-amber-300' : 'text-white'} truncate">
                ${escapeHtml(authorName)}${escapeHtml(authorRole)} ${isMe ? '<span class="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold ml-1">Moi</span>' : ''}
              </span>
            </div>
          </div>
          <span class="text-[11px] font-mono font-bold text-slate-400 shrink-0">${timeStr}</span>
        </div>
        <div class="text-xs sm:text-sm font-semibold text-slate-200 whitespace-pre-line pl-10">
          ${escapeHtml(msg.text)}
        </div>
        ${hasGps ? `
          <div class="pl-10 flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800">
            <span class="text-[10px] font-mono text-emerald-400 truncate">
              📍 ${formatDD(msg.lat, msg.lon)}${msg.ele ? ` • Alt ${Math.round(msg.ele)}m` : ''}
            </span>
            <button type="button" onclick="centerOnCoords(${msg.lat}, ${msg.lon}); closeAllDrawers();" class="text-[10px] text-blue-400 hover:text-blue-300 font-bold flex items-center gap-1 bg-blue-950/60 hover:bg-blue-900/60 px-2 py-0.5 rounded border border-blue-500/30 transition shrink-0 cursor-pointer">
              <i data-lucide="crosshair" class="w-3 h-3"></i>
              <span>Voir</span>
            </button>
          </div>
        ` : ''}
      </div>
    `;
  });

  container.innerHTML = html;
  if (window.lucide) window.lucide.createIcons();
}

function playAnnouncementAlert() {
  // 1. Vibreur mobile puissant
  if (navigator.vibrate) {
    try {
      navigator.vibrate([250, 100, 250, 100, 350]);
    } catch (e) {}
  }

  // 2. Synthétiseur sonore Web Audio API - Carillon Outdoor 4 tons harmoniques
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      // 4 Tons mélodieux distinctifs et audibles en extérieur (Do-Mi-Sol-Do aigu)
      const freqs = [523.25, 659.25, 783.99, 1046.50];
      freqs.forEach((freq, idx) => {
        const t = now + (idx * 0.08);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.45, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
    }
  } catch (e) {
    console.warn('[Audio] Alerte son annonce:', e);
  }
}

// ============================================================================
// GESTION DES SECOURS & APPELS D'URGENCE (15 SAMU / 112 POMPIERS / COORDONNÉES GPS)
// ============================================================================
function formatDD(lat, lon) {
  if (typeof lat !== 'number' || isNaN(lat) || typeof lon !== 'number' || isNaN(lon)) return '--';
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'O';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lon).toFixed(5)}° ${lonDir}`;
}

function toDMS(val, isLat) {
  if (typeof val !== 'number' || isNaN(val)) return '--';
  const absVal = Math.abs(val);
  let deg = Math.floor(absVal);
  const minFloat = (absVal - deg) * 60;
  let min = Math.floor(minFloat);
  let sec = Math.round((minFloat - min) * 60);
  if (sec >= 60) {
    sec = 0;
    min += 1;
  }
  if (min >= 60) {
    min = 0;
    deg += 1;
  }
  const dir = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'O');
  return `${deg}° ${min.toString().padStart(2, '0')}' ${sec.toString().padStart(2, '0')}" ${dir}`;
}

function formatDMS(lat, lon) {
  if (typeof lat !== 'number' || isNaN(lat) || typeof lon !== 'number' || isNaN(lon)) return '--';
  return `${toDMS(lat, true)}, ${toDMS(lon, false)}`;
}

function latLonToUTM(lat, lon) {
  if (typeof lat !== 'number' || isNaN(lat) || typeof lon !== 'number' || isNaN(lon)) return null;
  if (lat < -80 || lat > 84) {
    return {
      zone: null,
      band: lat >= 0 ? 'Z' : 'A',
      easting: 0,
      northing: 0,
      outOfRange: true,
      formatted: 'Hors grille UTM (Zone polaire)'
    };
  }

  const a = 6378137.0;
  const f = 1.0 / 298.257223563;
  const e2 = f * (2.0 - f);
  const ep2 = e2 / (1.0 - e2);
  const k0 = 0.9996;

  const lonTemp = (lon + 180.0) - Math.floor((lon + 180.0) / 360.0) * 360.0 - 180.0;
  const latRad = lat * Math.PI / 180.0;
  const lonRad = lonTemp * Math.PI / 180.0;

  let zone = Math.floor((lonTemp + 180.0) / 6.0) + 1;
  if (zone > 60) zone = 60;
  if (zone < 1) zone = 1;

  // Exceptions Norvège et Svalbard
  if (lat >= 56.0 && lat < 64.0 && lonTemp >= 3.0 && lonTemp < 12.0) {
    zone = 32;
  }
  if (lat >= 72.0 && lat < 84.0) {
    if (lonTemp >= 0.0 && lonTemp < 9.0) zone = 31;
    else if (lonTemp >= 9.0 && lonTemp < 21.0) zone = 33;
    else if (lonTemp >= 21.0 && lonTemp < 33.0) zone = 35;
    else if (lonTemp >= 33.0 && lonTemp < 42.0) zone = 37;
  }

  const lonOrigin = (zone - 1) * 6.0 - 180.0 + 3.0;
  const lonOriginRad = lonOrigin * Math.PI / 180.0;

  const bands = 'CDEFGHJKLMNPQRSTUVWX';
  const bandIdx = lat >= 72.0 ? 19 : Math.max(0, Math.min(19, Math.floor((lat + 80.0) / 8.0)));
  const band = bands[bandIdx];

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = a / Math.sqrt(1.0 - e2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = ep2 * cosLat * cosLat;
  const A = cosLat * (lonRad - lonOriginRad);

  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const M = a * (
    (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0) * latRad
    - (3.0 * e2 / 8.0 + 3.0 * e4 / 32.0 + 45.0 * e6 / 1024.0) * Math.sin(2.0 * latRad)
    + (15.0 * e4 / 256.0 + 45.0 * e6 / 1024.0) * Math.sin(4.0 * latRad)
    - (35.0 * e6 / 3072.0) * Math.sin(6.0 * latRad)
  );

  const A2 = A * A;
  const A3 = A2 * A;
  const A4 = A3 * A;
  const A5 = A4 * A;
  const A6 = A5 * A;

  const easting = Math.round(k0 * N * (
    A
    + (1.0 - T + C) * A3 / 6.0
    + (5.0 - 18.0 * T + T * T + 72.0 * C - 58.0 * ep2) * A5 / 120.0
  ) + 500000.0);

  let northingVal = k0 * (
    M + N * tanLat * (
      A2 / 2.0
      + (5.0 - T + 9.0 * C + 4.0 * C * C) * A4 / 24.0
      + (61.0 - 58.0 * T + T * T + 600.0 * C - 330.0 * ep2) * A6 / 720.0
    )
  );
  if (lat < 0) northingVal += 10000000.0;
  const northing = Math.round(northingVal);

  const eStr = easting.toString().padStart(6, '0');
  const nStr = northing.toString().padStart(7, '0');

  return {
    zone,
    band,
    easting,
    northing,
    outOfRange: false,
    formatted: `${zone}${band} E ${eStr} N ${nStr}`
  };
}

function formatUTM(lat, lon) {
  const res = latLonToUTM(lat, lon);
  return res ? res.formatted : '--';
}

// ============================================================================
// RÉSOLUTION GÉOGRAPHIQUE COMMUNE / VILLE (BAN DATA GOUV, API GOUV & PHOTON)
// ============================================================================
const cityResolutionCache = new Map();

async function fetchCityName(lat, lon) {
  if (lat === null || lat === undefined || isNaN(lat) ||
      lon === null || lon === undefined || isNaN(lon)) {
    return '';
  }

  const latNum = Number(lat);
  const lonNum = Number(lon);
  const cacheKey = `${latNum.toFixed(3)},${lonNum.toFixed(3)}`;
  const cached = cityResolutionCache.get(cacheKey);
  if (cached && cached !== 'France' && cached !== 'Espagne' && cached !== 'Suisse' && cached !== 'Royaume-Uni' && cached !== 'Zone internationale') {
    return cached;
  }

  const isFrance = (detectCountry(latNum, lonNum) === 'FR');

  // 1. Priorité France : Base Adresse Nationale (BAN / data.gouv.fr)
  // Endpoint officiel le plus stable et rapide en France, avec support CORS natif et code postal/département
  if (isFrance) {
    try {
      const banController = new AbortController();
      const banTimeout = setTimeout(() => banController.abort(), 3500);
      const res = await fetch(`https://api-adresse.data.gouv.fr/reverse/?lat=${latNum}&lon=${lonNum}`, {
        signal: banController.signal
      });
      clearTimeout(banTimeout);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.features) && data.features.length > 0) {
          const props = data.features[0].properties || {};
          const city = props.city || props.name || '';
          const dept = props.citycode ? props.citycode.slice(0, 2) : (props.postcode ? props.postcode.slice(0, 2) : '');
          if (city && city.toLowerCase() !== 'france') {
            const cityName = dept ? `${city} (${dept})` : city;
            cityResolutionCache.set(cacheKey, cityName);
            return cityName;
          }
        }
      }
    } catch (e) {
      // Poursuivre vers API Découpage Administratif
    }

    try {
      const gouvController = new AbortController();
      const gouvTimeout = setTimeout(() => gouvController.abort(), 3500);
      const res = await fetch(`https://geo.api.gouv.fr/communes?lat=${latNum}&lon=${lonNum}&fields=nom,codeDepartement`, {
        signal: gouvController.signal
      });
      clearTimeout(gouvTimeout);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0].nom) {
          const dept = data[0].codeDepartement ? ` (${data[0].codeDepartement})` : '';
          const cityName = `${data[0].nom}${dept}`;
          cityResolutionCache.set(cacheKey, cityName);
          return cityName;
        }
      }
    } catch (e) {
      // Poursuivre vers Photon
    }
  }

  // 2. Recherche mondiale : Photon Komoot (OpenStreetMap mondial, sentiers, parcs, communes)
  try {
    const pController = new AbortController();
    const pTimeout = setTimeout(() => pController.abort(), 3500);
    const pRes = await fetch(`https://photon.komoot.io/reverse?lat=${latNum}&lon=${lonNum}`, {
      signal: pController.signal
    });
    clearTimeout(pTimeout);
    if (pRes.ok) {
      const pData = await pRes.json();
      if (pData && pData.features && pData.features.length > 0) {
        const props = pData.features[0].properties || {};
        const place = props.city || props.town || props.village || props.municipality || props.locality || props.name || '';
        const country = props.country || '';
        const isFr = (country.toLowerCase() === 'france' || (props.countrycode && props.countrycode.toUpperCase() === 'FR'));
        if (place && place.toLowerCase() !== 'france') {
          let fullPlace = place;
          if (isFr) {
            const dept = props.postcode ? ` (${props.postcode.slice(0, 2)})` : '';
            fullPlace = `${place}${dept}`;
          } else if (country) {
            fullPlace = `${place} (${country})`;
          }
          cityResolutionCache.set(cacheKey, fullPlace);
          return fullPlace;
        }
      }
    }
  } catch (e) {
    // Poursuivre vers fallback Nominatim
  }

  // 3. Fallback Nominatim OSM
  try {
    const nomController = new AbortController();
    const nomTimeout = setTimeout(() => nomController.abort(), 3500);
    const nRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latNum}&lon=${lonNum}&zoom=14&addressdetails=1`, {
      headers: { 'Accept-Language': 'fr' },
      signal: nomController.signal
    });
    clearTimeout(nomTimeout);
    if (nRes.ok) {
      const nData = await nRes.json();
      if (nData && nData.address) {
        const addr = nData.address;
        const place = addr.village || addr.town || addr.city || addr.municipality || addr.hamlet || addr.suburb || '';
        const country = addr.country || '';
        const isFr = (country.toLowerCase() === 'france');
        if (place && place.toLowerCase() !== 'france') {
          let fullPlace = place;
          if (isFr) {
            const dept = addr.postcode ? ` (${addr.postcode.slice(0, 2)})` : '';
            fullPlace = `${place}${dept}`;
          } else if (country) {
            fullPlace = `${place} (${country})`;
          }
          cityResolutionCache.set(cacheKey, fullPlace);
          return fullPlace;
        }
      }
    }
  } catch (e) {
    // Échec réseau temporaire
  }

  // Ne JAMAIS retourner "France" comme nom de ville !
  return '';
}
window.fetchCityName = fetchCityName;

function updateEmergencyModalGpsData() {
  const modal = document.getElementById('emergency-modal');
  if (!modal) return;

  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const lat = hasGps ? state.myUser.lat : null;
  const lon = hasGps ? state.myUser.lon : null;
  const ele = hasGps ? state.myUser.ele : 0;
  const acc = hasGps ? (state.myUser.accuracy || 10) : null;
  const autoCountry = hasGps ? detectCountry(lat, lon) : 'FR';
  const country = state.selectedEmergencyCountry || autoCountry;

  // 0. Commune / Ville actuelle
  const cityEl = document.getElementById('emergency-gps-city');
  const dictateCity = document.getElementById('dictate-city');
  if (hasGps) {
    if (state.lastResolvedCity === 'France' || state.lastResolvedCity === 'Espagne' || state.lastResolvedCity === 'Suisse' || state.lastResolvedCity === 'Royaume-Uni' || state.lastResolvedCity === 'Zone internationale') {
      state.lastResolvedCity = null;
    }
    if (state.lastResolvedCity) {
      if (cityEl) cityEl.textContent = state.lastResolvedCity;
      if (dictateCity) dictateCity.textContent = state.lastResolvedCity;
    } else {
      if (cityEl) cityEl.textContent = 'Recherche de la commune...';
      if (dictateCity) dictateCity.textContent = 'position';
    }
    fetchCityName(lat, lon).then(city => {
      if (city) {
        state.lastResolvedCity = city;
        if (cityEl) cityEl.textContent = city;
        if (dictateCity) dictateCity.textContent = city;
      }
    });
  } else {
    if (cityEl) cityEl.textContent = 'En attente du GPS...';
    if (dictateCity) dictateCity.textContent = 'position';
  }

  // 1. Affichage Degrés Décimaux (DD)
  const ddStr = hasGps ? formatDD(lat, lon) : 'Recherche du signal GPS...';
  const decimalEl = document.getElementById('emergency-gps-decimal');
  if (decimalEl) {
    decimalEl.textContent = hasGps ? ddStr : '📡 Recherche du signal GPS...';
  }

  // 2. Affichage Degrés Minutes Secondes (DMS)
  const dmsStr = hasGps ? formatDMS(lat, lon) : 'Patientez pour le verrouillage satellite';
  const dmsEl = document.getElementById('emergency-gps-dms');
  if (dmsEl) {
    dmsEl.textContent = dmsStr;
  }

  // 3. Affichage Coordonnées UTM (WGS84)
  const utmStr = hasGps ? formatUTM(lat, lon) : 'Patientez pour le verrouillage satellite';
  const utmEl = document.getElementById('emergency-gps-utm');
  if (utmEl) {
    utmEl.textContent = utmStr;
  }

  // 4. Métadonnées (Altitude, Précision)
  const metaEl = document.getElementById('emergency-gps-meta');
  if (metaEl) {
    if (hasGps) {
      const altStr = (ele !== null && !isNaN(ele)) ? `Alt : ${Math.round(ele)} m • ` : '';
      metaEl.textContent = `${altStr}Précision : ±${Math.round(acc || 10)} m`;
    } else {
      metaEl.textContent = `Veuillez vous placer à ciel ouvert`;
    }
  }

  // 5. Guide de dictée vocale (DD, DMS, UTM, Alt)
  const dictateCoords = document.getElementById('dictate-coords');
  const dictateDms = document.getElementById('dictate-dms');
  const dictateUtm = document.getElementById('dictate-utm');
  const dictateAlt = document.getElementById('dictate-alt');
  if (dictateCoords) dictateCoords.textContent = ddStr;
  if (dictateDms) dictateDms.textContent = hasGps ? dmsStr : '--';
  if (dictateUtm) dictateUtm.textContent = hasGps ? utmStr : '--';
  if (dictateAlt) dictateAlt.textContent = hasGps ? `${Math.round(ele)} m` : '-- m';

  // 5. Tag Pays
  const countryTag = document.getElementById('emergency-country-tag');
  if (countryTag) {
    if (country === 'FR') {
      countryTag.textContent = '🇫🇷 France';
      countryTag.className = 'text-[9px] font-black px-2 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    } else if (country === 'UK') {
      countryTag.textContent = '🇬🇧 Royaume-Uni (UK)';
      countryTag.className = 'text-[9px] font-black px-2 py-0.2 rounded-full bg-red-500/20 text-red-300 border border-red-500/40';
    } else if (country === 'CH') {
      countryTag.textContent = '🇨🇭 Suisse';
      countryTag.className = 'text-[9px] font-black px-2 py-0.2 rounded-full bg-red-500/20 text-red-300 border border-red-500/40';
    } else if (country === 'ES') {
      countryTag.textContent = '🇪🇸 Espagne';
      countryTag.className = 'text-[9px] font-black px-2 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40';
    } else {
      countryTag.textContent = '🇪🇺 Europe / Inter';
      countryTag.className = 'text-[9px] font-black px-2 py-0.2 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40';
    }
  }

  // 6. Rendu des boutons d'action 1-Clic
  renderEmergencyActionsPad();

  // 7. État du bouton Alerte Groupe
  const groupSosBtn = document.getElementById('emergency-modal-group-sos-btn');
  const groupSosText = document.getElementById('emergency-modal-group-sos-text');
  if (groupSosBtn && groupSosText) {
    if (state.myUser.isSos) {
      groupSosBtn.className = 'w-full py-3 px-3 rounded-xl bg-red-600 text-white font-black text-xs flex items-center justify-center gap-2 animate-pulse shadow-xl transition active:scale-95';
      groupSosText.textContent = '⚠️ ALERTE SOS GROUPE ACTIVE (CLIQUEZ POUR ARRÊTER)';
    } else {
      groupSosBtn.className = 'w-full py-3 px-3 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-300 border-2 border-red-500/50 font-black text-xs flex items-center justify-center gap-2 transition active:scale-95 shadow-md';
      groupSosText.textContent = '🚨 Activer l\'alerte SOS sur les téléphones du groupe';
    }
  }

  lucide.createIcons();
}

function selectEmergencyCountry(countryCode) {
  state.selectedEmergencyCountry = countryCode;
  updateEmergencyModalGpsData();
}

function switchEmergencyTab(tab) {
  const quickBtn = document.getElementById('tab-btn-quick-sos');
  const dialerBtn = document.getElementById('tab-btn-dialer');
  const quickContent = document.getElementById('tab-content-quick-sos');
  const dialerContent = document.getElementById('tab-content-dialer');

  if (tab === 'quick') {
    if (quickBtn) {
      quickBtn.className = 'py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition border-2 border-red-500 bg-red-600/30 text-white shadow-md';
    }
    if (dialerBtn) {
      dialerBtn.className = 'py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition border-2 border-slate-700 bg-slate-800 text-slate-300 hover:text-white';
    }
    if (quickContent) quickContent.classList.remove('hidden');
    if (dialerContent) dialerContent.classList.add('hidden');
  } else {
    if (dialerBtn) {
      dialerBtn.className = 'py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition border-2 border-blue-500 bg-blue-600/30 text-white shadow-md';
    }
    if (quickBtn) {
      quickBtn.className = 'py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition border-2 border-slate-700 bg-slate-800 text-slate-300 hover:text-white';
    }
    if (dialerContent) dialerContent.classList.remove('hidden');
    if (quickContent) quickContent.classList.add('hidden');
  }
}

function dialerAppend(ch) {
  const input = document.getElementById('dialer-input');
  if (input) {
    input.value = (input.value + ch).trim();
  }
}

function dialerBackspace() {
  const input = document.getElementById('dialer-input');
  if (input && input.value.length > 0) {
    input.value = input.value.slice(0, -1);
  }
}

function dialerClear() {
  const input = document.getElementById('dialer-input');
  if (input) input.value = '';
}

function dialerSetNumber(num) {
  const input = document.getElementById('dialer-input');
  if (input) input.value = num;
}

function dialerCall() {
  const input = document.getElementById('dialer-input');
  const num = input ? input.value.trim() : '';
  if (!num) {
    showToast('Veuillez composer un numéro à appeler', 'warning');
    return;
  }
  makeEmergencyCall(num);
}

function dialerSms() {
  const input = document.getElementById('dialer-input');
  const num = input ? input.value.trim() : '';
  sendEmergencySms(num);
}

function renderEmergencyActionsPad() {
  const numList = document.getElementById('emergency-numbers-list');
  if (!numList) return;

  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const autoCountry = hasGps ? detectCountry(state.myUser.lat, state.myUser.lon) : 'FR';
  const country = state.selectedEmergencyCountry || autoCountry;

  // Mise à jour visuelle des onglets pays
  document.querySelectorAll('.emergency-country-tab-btn').forEach(btn => {
    const isThis = btn.getAttribute('data-country') === country;
    if (isThis) {
      btn.className = 'emergency-country-tab-btn px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-black text-xs border border-emerald-400 flex items-center gap-1 shrink-0 transition active:scale-95 shadow-md';
    } else {
      btn.className = 'emergency-country-tab-btn px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs border border-slate-700 flex items-center gap-1 shrink-0 transition active:scale-95 hover:bg-slate-750';
    }
  });

  if (country === 'UK') {
    numList.innerHTML = `
      <!-- 1. 🔴 BOUTON 999 MOUNTAIN RESCUE & POLICE (Royaume-Uni 🇬🇧) -->
      <button type="button" onclick="makeEmergencyCall('999')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">999</span>
        <div class="emergency-flag-container" title="United Kingdom">
          <span class="text-2xl">🇬🇧</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>🚨 999 Mountain Rescue</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">Police, Mountain Rescue, Ambulance, Coastguard</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 2. 🔴 BOUTON 112 EUROPE & UK -->
      <button type="button" onclick="makeEmergencyCall('112')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">112</span>
        <div class="emergency-flag-container" title="UK & Europe">
          <span class="text-2xl">🇬🇧</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 112 UK & Europe Emergency</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">Standard mobile emergency service UK</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 3. 🟣 BOUTON SMS 999 D'URGENCE AVEC GPS -->
      <button type="button" onclick="sendEmergencySms('999')" class="emergency-big-btn bg-gradient-to-r from-indigo-600 via-purple-600 to-purple-700 hover:from-indigo-500 text-white border-purple-400/40">
        <span class="emergency-btn-badge">999</span>
        <div class="emergency-flag-container" title="UK emergencySMS">
          <span class="text-2xl">🇬🇧</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>💬 SMS 999 d'Urgence UK</span>
            <span class="text-xs bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-300/50 font-mono">avec GPS</span>
          </div>
          <div class="emergency-btn-sub text-purple-100 opacity-90 truncate">emergencySMS UK : texte de détresse avec coordonnées GPS</div>
        </div>
        <i data-lucide="message-square" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 4. 🟢 BOUTON 111 NHS MEDICAL NON-VITAL -->
      <button type="button" onclick="makeEmergencyCall('111')" class="emergency-big-btn bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 text-white border-emerald-400/40">
        <span class="emergency-btn-badge">111</span>
        <div class="emergency-flag-container" title="NHS UK">
          <span class="text-2xl">🩺</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 111 NHS Medical Advice</span>
          </div>
          <div class="emergency-btn-sub text-emerald-100 opacity-90 truncate">Urgences médicales non vitales / Conseils de santé</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>
    `;
  } else if (country === 'CH') {
    numList.innerHTML = `
      <!-- 1. 🔴 BOUTON 1414 REGA SECOURS AERIEN & MONTAGNE (Suisse 🇨🇭) -->
      <button type="button" onclick="makeEmergencyCall('1414')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">1414</span>
        <div class="emergency-flag-container" title="Rega Suisse">
          <span class="text-2xl">🇨🇭</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>🚁 1414 REGA Secours Montagne</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">Garde aérienne suisse / Sauvetage hélicoptère alpin</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 2. 🟢 BOUTON 144 URGENCES MEDICALES SUISSE -->
      <button type="button" onclick="makeEmergencyCall('144')" class="emergency-big-btn bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 text-white border-emerald-400/40">
        <span class="emergency-btn-badge">144</span>
        <div class="emergency-flag-container" title="Suisse Ambulance">
          <span class="text-2xl">🇨🇭</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 144 Urgences Médicales</span>
          </div>
          <div class="emergency-btn-sub text-emerald-100 opacity-90 truncate">Ambulances et détresse vitale Suisse</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 3. 🔴 BOUTON 112 POLICE & GENERAL -->
      <button type="button" onclick="makeEmergencyCall('112')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">112</span>
        <div class="emergency-flag-container" title="Suisse">
          <span class="text-2xl">🇨🇭</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 112 Urgences Générales</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">Centrale d'alarme et police Suisse</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 4. 🟣 BOUTON SMS URGENCE AVEC GPS -->
      <button type="button" onclick="sendEmergencySms('')" class="emergency-big-btn bg-gradient-to-r from-indigo-600 via-purple-600 to-purple-700 hover:from-indigo-500 text-white border-purple-400/40">
        <span class="emergency-btn-badge">SMS</span>
        <div class="emergency-flag-container" title="Suisse">
          <span class="text-2xl">🇨🇭</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>💬 SMS d'Urgence Suisse</span>
            <span class="text-xs bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-300/50 font-mono">avec GPS</span>
          </div>
          <div class="emergency-btn-sub text-purple-100 opacity-90 truncate">Message d'alerte avec coordonnées GPS précises</div>
        </div>
        <i data-lucide="message-square" class="w-7 h-7 text-white shrink-0"></i>
      </button>
    `;
  } else if (country === 'ES') {
    numList.innerHTML = `
      <!-- 1. 🔴 BOUTON 112 EMERGENCIAS (Europe 🇪🇺 & España 🇪🇸) -->
      <button type="button" onclick="makeEmergencyCall('112')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">112</span>
        <div class="emergency-flag-container" title="España">
          <span class="text-2xl">🇪🇸</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 112 Emergencias España</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">Bomberos, Guardia Civil, Rescate GREIM</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 2. 🛡️ BOUTON 062 GUARDIA CIVIL / GREIM RESCATE -->
      <button type="button" onclick="makeEmergencyCall('062')" class="emergency-big-btn bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 hover:from-emerald-600 text-white border-emerald-400/40">
        <span class="emergency-btn-badge">062</span>
        <div class="emergency-flag-container" title="Guardia Civil GREIM">
          <span class="text-2xl">🇪🇸</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>🛡️ 062 Guardia Civil GREIM</span>
          </div>
          <div class="emergency-btn-sub text-emerald-100 opacity-90 truncate">Secours en montagne direct / Rescate en montaña</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 3. 🟢 BOUTON 061 URGENCIAS SANITARIAS -->
      <button type="button" onclick="makeEmergencyCall('061')" class="emergency-big-btn bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 text-white border-emerald-400/40">
        <span class="emergency-btn-badge">061</span>
        <div class="emergency-flag-container" title="España">
          <span class="text-2xl">🇪🇸</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 061 Urgencias Sanitarias</span>
          </div>
          <div class="emergency-btn-sub text-emerald-100 opacity-90 truncate">Ambulancia y atención médica urgente</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 4. 🟣 BOUTON 112 SMS CON GPS -->
      <button type="button" onclick="sendEmergencySms('112')" class="emergency-big-btn bg-gradient-to-r from-indigo-600 via-purple-600 to-purple-700 hover:from-indigo-500 text-white border-purple-400/40">
        <span class="emergency-btn-badge">SMS</span>
        <div class="emergency-flag-container" title="España">
          <span class="text-2xl">🇪🇸</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>💬 SMS de Emergencia</span>
            <span class="text-xs bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-300/50 font-mono">con GPS</span>
          </div>
          <div class="emergency-btn-sub text-purple-100 opacity-90 truncate">Mensaje de auxilio con coordenadas GPS</div>
        </div>
        <i data-lucide="message-square" class="w-7 h-7 text-white shrink-0"></i>
      </button>
    `;
  } else if (country === 'FR') {
    numList.innerHTML = `
      <!-- 1. 🟢 BOUTON 15 SAMU (France 🇫🇷) -->
      <button type="button" onclick="makeEmergencyCall('15')" class="emergency-big-btn bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400/40">
        <span class="emergency-btn-badge">15</span>
        <div class="emergency-flag-container" title="France">
          <span class="text-2xl">🇫🇷</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 SAMU</span>
            <span class="emergency-btn-sub opacity-80 font-normal">Urgences Médicales</span>
          </div>
          <div class="emergency-btn-sub text-emerald-100 opacity-90 truncate">Malaise, traumatisme, détresse vitale</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 2. 🔴 BOUTON 112 POMPIERS & SECOURS MONTAGNE (Europe 🇪🇺 & France) -->
      <button type="button" onclick="makeEmergencyCall('112')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">112</span>
        <div class="emergency-flag-container" title="France & Europe">
          <span class="text-2xl">🇫🇷</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 Secours & Pompiers</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">PGHM / CRS Montagne, Pompiers, Gendarmerie</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 3. 🟣 BOUTON 114 SMS D'URGENCE (France 🇫🇷) -->
      <button type="button" onclick="sendEmergencySms('114')" class="emergency-big-btn bg-gradient-to-r from-indigo-600 via-purple-600 to-purple-700 hover:from-indigo-500 hover:to-purple-500 text-white border-purple-400/40">
        <span class="emergency-btn-badge">114</span>
        <div class="emergency-flag-container" title="France (Relais SMS National)">
          <span class="text-2xl">🇫🇷</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>💬 SMS d'Urgence National</span>
            <span class="text-xs bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-300/50 font-mono">avec GPS</span>
          </div>
          <div class="emergency-btn-sub text-purple-100 opacity-90 truncate">Zone blanche voix / Sourd / Muet / Blessé silencieux</div>
        </div>
        <i data-lucide="message-square" class="w-7 h-7 text-white shrink-0"></i>
      </button>
    `;
  } else {
    numList.innerHTML = `
      <!-- 1. 🔴 BOUTON 112 INTERNATIONAL -->
      <button type="button" onclick="makeEmergencyCall('112')" class="emergency-big-btn bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 text-white border-red-400/40">
        <span class="emergency-btn-badge">112</span>
        <div class="emergency-flag-container" title="Europe & International">
          <span class="text-2xl">🇪🇺</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>📞 112 International Emergency</span>
          </div>
          <div class="emergency-btn-sub text-red-100 opacity-90 truncate">European & International Rescue Number</div>
        </div>
        <i data-lucide="phone-forwarded" class="w-7 h-7 text-white shrink-0"></i>
      </button>

      <!-- 2. 🟣 BOUTON SMS EMERGENCY WITH GPS -->
      <button type="button" onclick="sendEmergencySms('')" class="emergency-big-btn bg-gradient-to-r from-indigo-600 via-purple-600 to-purple-700 hover:from-indigo-500 text-white border-purple-400/40">
        <span class="emergency-btn-badge">SMS</span>
        <div class="emergency-flag-container" title="International">
          <span class="text-2xl">🌐</span>
        </div>
        <div class="text-left flex-1 min-w-0">
          <div class="emergency-btn-title flex items-center gap-2">
            <span>💬 Emergency SMS</span>
            <span class="text-xs bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-300/50 font-mono">with GPS</span>
          </div>
          <div class="emergency-btn-sub text-purple-100 opacity-90 truncate">Send emergency SMS with full GPS coordinates</div>
        </div>
        <i data-lucide="message-square" class="w-7 h-7 text-white shrink-0"></i>
      </button>
    `;
  }

  lucide.createIcons();
}

function initiateEmergencyCall(number, serviceName, description) {
  makeEmergencyCall(number, serviceName);
}

function makeEmergencyCall(number, serviceName) {
  copyEmergencyGpsCoords();
  sendGpsNotification();
  showToast(`📞 Appel vers le ${number} en cours... Vos coordonnées GPS sont copiées !`, 'success');

  // Déclencher l'appel téléphonique nativement
  setTimeout(() => {
    window.location.href = `tel:${number.replace(/\s+/g, '')}`;
  }, 100);
}

function sendEmergencySms(number) {
  copyEmergencyGpsCoords();
  sendGpsNotification();

  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const lat = hasGps ? state.myUser.lat : null;
  const lon = hasGps ? state.myUser.lon : null;
  const ele = hasGps ? state.myUser.ele : 0;
  const acc = hasGps ? (state.myUser.accuracy || 10) : null;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const myName = state.myUser.name || 'Randonneur';

  let posInfo = "Position : Signal GPS en cours d'acquisition";
  if (hasGps) {
    const ddStr = formatDD(lat, lon);
    const dmsStr = formatDMS(lat, lon);
    const utmStr = formatUTM(lat, lon);
    if (state.lastResolvedCity === 'France' || state.lastResolvedCity === 'Espagne' || state.lastResolvedCity === 'Suisse' || state.lastResolvedCity === 'Royaume-Uni' || state.lastResolvedCity === 'Zone internationale') state.lastResolvedCity = null;
    const cityStr = state.lastResolvedCity ? `Commune / Ville : ${state.lastResolvedCity}\n` : '';
    posInfo = `${cityStr}Position : ${ddStr}\nFormat DMS : ${dmsStr}\nFormat UTM : ${utmStr}\nAlt : ${Math.round(ele)}m (±${Math.round(acc || 10)}m)`;
  }

  const smsText = `🚨 URGENCE RANDOTRACKER (${myName})\n${posInfo}\nHeure : ${time}`;
  
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const separator = isIOS ? '&' : '?';
  const targetNum = number ? number.replace(/\s+/g, '') : '';
  const smsUrl = targetNum ? `sms:${targetNum}${separator}body=${encodeURIComponent(smsText)}` : `sms:${separator}body=${encodeURIComponent(smsText)}`;

  showToast(`💬 SMS d'urgence prérempli avec vos coordonnées GPS !`, 'info');

  setTimeout(() => {
    window.location.href = smsUrl;
  }, 100);
}

function sendGpsNotification(customTitle, customBody, extraData) {
  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  const lat = hasGps ? state.myUser.lat : null;
  const lon = hasGps ? state.myUser.lon : null;
  const ele = hasGps ? state.myUser.ele : 0;

  let defaultTitle = `🚨 GPS Secours : En attente de signal...`;
  let defaultBody = `Acquisition satellite en cours (Ciel ouvert conseillé)`;
  if (hasGps) {
    defaultTitle = `🚨 GPS Secours : ${formatDD(lat, lon)}`;
    defaultBody = `Alt : ${Math.round(ele)}m • ${formatDMS(lat, lon)} • UTM ${formatUTM(lat, lon)} (Copié au presse-papier)`;
  }

  const title = customTitle || defaultTitle;
  const body = customBody || defaultBody;
  const tag = customTitle ? `rando-msg-${Date.now()}` : 'rando-emergency-gps';
  const iconUrl = new URL('icon-192.png', window.location.href).href;

  const dataPayload = extraData || {
    type: customTitle ? 'announcement' : 'emergency',
    title: title,
    body: body,
    text: body,
    author: customTitle || 'Annonce RandoTracker',
    timestamp: Date.now()
  };

  // Sauvegarder la dernière notification pour ouverture automatique
  try {
    localStorage.setItem('rando_last_announcement', JSON.stringify(dataPayload));
    if (navigator.setAppBadge) {
      navigator.setAppBadge(1).catch(() => {});
    }
  } catch(e) {}

  // 1. Déclenchement via le pont natif Android (pour affichage instantané dans Android et réveil des montres Bluetooth)
  if (window.AndroidBridge && typeof window.AndroidBridge.showMessageNotification === 'function') {
    try {
      window.AndroidBridge.showMessageNotification(
        title, 
        body, 
        dataPayload.type || 'announcement', 
        dataPayload.author || (customTitle || 'RandoTracker')
      );
    } catch (errBridge) {
      console.warn('[NativeBridge Notification Error]', errBridge);
    }
  }

  // 2. Déclenchement Web Notification standard (pour le mode PWA navigateur Chrome)
  const notifOptions = {
    body: body,
    icon: iconUrl,
    badge: iconUrl,
    tag: tag,
    data: dataPayload,
    renotify: true,
    silent: false,
    requireInteraction: true,
    vibrate: [300, 150, 300, 150, 300]
  };

  try {
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        let shown = false;
        if (navigator.serviceWorker) {
          navigator.serviceWorker.getRegistration().then(reg => {
            if (reg && reg.showNotification) {
              reg.showNotification(title, notifOptions);
              shown = true;
            }
          }).catch(() => {});
        }
        if (!shown && navigator.serviceWorker && navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready.then(reg => {
            if (reg && reg.showNotification) {
              reg.showNotification(title, notifOptions);
              shown = true;
            }
          }).catch(() => {});
        }
        if (!shown) {
          try {
            new Notification(title, notifOptions);
          } catch (e) {}
        }
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(perm => {
          if (perm === 'granted') {
            sendGpsNotification(customTitle, customBody, extraData);
          }
        });
      }
    }
  } catch (e) {
    console.warn('[Notification Système / Montre]', e);
  }
}

async function testWatchNotification() {
  // 1. Toujours jouer l'alerte sonore et la vibration haptique en premier
  playAnnouncementAlert();

  // 2. Si nous sommes dans l'application native Android, déclencher directement la notification système native
  if (window.AndroidBridge && typeof window.AndroidBridge.showMessageNotification === 'function') {
    sendGpsNotification('📢 Test RandoTracker', 'Vibration et notification reçues avec succès sur votre montre et téléphone !', {
      type: 'announcement',
      author: 'Test RandoTracker'
    });
    showToast('🔔 Notification envoyée au téléphone et à la montre !', 'success');
    return;
  }

  if (!('Notification' in window)) {
    showToast('⚠️ Notifications système non supportées sur ce navigateur.', 'warning');
    return;
  }

  try {
    let perm = Notification.permission;
    if (perm === 'default') {
      showToast('🔔 Demande d\'autorisation des notifications...', 'info');
      perm = await Notification.requestPermission();
    }

    if (perm === 'granted') {
      sendGpsNotification('📢 Test RandoTracker', 'Vibration et notification reçues avec succès sur votre montre et téléphone !');
      showToast('🔔 Notification envoyée au téléphone et à la montre !', 'success');
    } else if (perm === 'denied') {
      showToast('⚠️ Notifications bloquées dans le navigateur.', 'error');
      alert('Les notifications sont bloquées pour ce site.\n\nDans Chrome, appuyez sur l\'icône des paramètres à gauche de l\'adresse web (ou dans Paramètres Android > Applications > Chrome > Notifications) et activez « Autoriser les notifications ».');
    } else {
      showToast('❌ Permission de notification non accordée.', 'error');
    }
  } catch (e) {
    console.error('[Test Notif]', e);
    showToast('❌ Erreur lors du test de notification', 'error');
  }
}

function notifyEmergencyCallTriggered(serviceName, number) {
  const banner = document.getElementById('emergency-call-in-progress');
  const serviceEl = document.getElementById('emergency-call-service-name');
  if (banner && serviceEl) {
    serviceEl.textContent = serviceName || `Numéro ${number}`;
    banner.classList.remove('hidden');
  }
  showToast(`📞 Action d'urgence déclenchée ! Les coordonnées restent affichées en haut.`, 'info');
}

function dismissEmergencyCallBanner() {
  const banner = document.getElementById('emergency-call-in-progress');
  if (banner) banner.classList.add('hidden');
}

function toggleEmergencyModal() {
  const modal = document.getElementById('emergency-modal');
  if (!modal) return;
  if (!modal.classList.contains('hidden')) {
    closeEmergencyModal();
  } else {
    openEmergencyModal();
  }
}

function openEmergencyModal() {
  closeAllDrawers();
  updateEmergencyModalGpsData();
  const modal = document.getElementById('emergency-modal');
  if (modal) {
    modal.classList.remove('hidden');
    pushModalState('emergency-modal');
  }

  // Copie automatique préventive et envoi de notification au lancement
  copyEmergencyGpsCoords();
  sendGpsNotification();

  // Forcer une acquisition GPS haute précision fraîche
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.myUser.lat = pos.coords.latitude;
        state.myUser.lon = pos.coords.longitude;
        if (pos.coords.altitude !== null && !isNaN(pos.coords.altitude)) state.myUser.ele = Math.round(pos.coords.altitude);
        state.myUser.accuracy = pos.coords.accuracy || 10;
        updateEmergencyModalGpsData();
      },
      (err) => { console.warn('[Emergency GPS]', err); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  }
}

function closeEmergencyModal() {
  const modal = document.getElementById('emergency-modal');
  if (modal) modal.classList.add('hidden');
  if (state.map) {
    setTimeout(() => state.map.invalidateSize(), 100);
  }
}

function copyToClipboard(text, successToast, promptTitle, onCopied) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      if (successToast) showToast(successToast, 'success');
      if (typeof onCopied === 'function') onCopied();
    }).catch(() => {
      prompt(promptTitle || 'Copiez le texte :', text);
    });
  } else {
    prompt(promptTitle || 'Copiez le texte :', text);
  }
}

function copyEmergencyGpsCoords() {
  const hasGps = state.myUser.lat !== null && state.myUser.lat !== undefined && !isNaN(state.myUser.lat) &&
                 state.myUser.lon !== null && state.myUser.lon !== undefined && !isNaN(state.myUser.lon);
  if (!hasGps) {
    showToast("Position GPS en attente de premier signal...", "info");
    return;
  }
  const lat = state.myUser.lat;
  const lon = state.myUser.lon;
  const ele = state.myUser.ele || 0;
  const acc = state.myUser.accuracy || 10;
  const time = new Date().toLocaleTimeString();
  if (state.lastResolvedCity === 'France' || state.lastResolvedCity === 'Espagne' || state.lastResolvedCity === 'Suisse' || state.lastResolvedCity === 'Royaume-Uni' || state.lastResolvedCity === 'Zone internationale') state.lastResolvedCity = null;
  const cityLine = state.lastResolvedCity ? `Commune / Ville : ${state.lastResolvedCity}\n` : '';

  const textToCopy = `🚨 URGENCE RANDOTRACKER\n${cityLine}Coordonnées GPS (DD) : ${formatDD(lat, lon)}\nFormat DMS : ${formatDMS(lat, lon)}\nFormat UTM : ${formatUTM(lat, lon)}\nAltitude : ${Math.round(ele)} m (Précision : ±${Math.round(acc)} m)\nRelevé à : ${time}`;

  copyToClipboard(textToCopy, '📋 Coordonnées GPS & UTM copiées dans le presse-papier !', 'Copiez vos coordonnées GPS :', () => {
    const copyTextEl = document.getElementById('copy-emergency-gps-text');
    if (copyTextEl) {
      copyTextEl.textContent = '✅ Coordonnées copiées !';
      setTimeout(() => { copyTextEl.textContent = 'Copier GPS'; }, 3000);
    }
  });
}

function toggleGroupSosAlert() {
  state.myUser.isSos = !state.myUser.isSos;
  
  const sosBtn = document.getElementById('sos-toggle-btn');
  const sosText = document.getElementById('sos-btn-text');

  if (state.myUser.isSos) {
    if (sosBtn) {
      sosBtn.classList.remove('bg-red-600/20', 'text-red-400');
      sosBtn.classList.add('bg-red-600', 'text-white', 'animate-pulse');
    }
    if (sosText) sosText.textContent = '⚠️ ALERTE SOS ACTIVE (ANNULER)';
    showToast('🚨 ALERTE SOS DIFFUSÉE AU GROUPE !', 'error');
  } else {
    if (sosBtn) {
      sosBtn.classList.add('bg-red-600/20', 'text-red-400');
      sosBtn.classList.remove('bg-red-600', 'text-white', 'animate-pulse');
    }
    if (sosText) sosText.textContent = '🚨 SIGNALER UN PROBLÈME / SOS';
    showToast('Alerte SOS désactivée', 'info');
  }

  updateEmergencyModalGpsData();
  syncNativeAndroidSession();
  broadcastMyPosition(true);
}

// Heartbeat périodique avec cadence adaptative pour garantir la présence
let heartbeatInterval = null;
function startHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  if (window.IS_NATIVE_ANDROID_APP) return;

  heartbeatInterval = setInterval(() => {
    if (mqttClient && mqttClient.connected) {
      broadcastMyPosition(false);
    }
  }, 7000);
}

// Gestion du Wake Lock (Évite que l'écran s'éteigne pendant la marche active)
async function requestScreenWakeLock() {
  return requestWakeLock();
}

function resyncRealtimeOnResume() {
  try { syncNativeRecordedPoints(); } catch (e) {}

  // Toujours réarmer ou rafraîchir le GPS au retour au premier plan (indépendamment de l'état MQTT)
  if (!gpsUserStoppedManually && typeof navigator !== 'undefined' && navigator.geolocation) {
    const gpsStale = !state.lastGpsTimestamp || (Date.now() - state.lastGpsTimestamp > 15000);
    if (state.gpsWatchId === null || !state.isTrackingGps || gpsStale) {
      startGpsWatch(true);
    } else {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.myUser.lat = pos.coords.latitude;
          state.myUser.lon = pos.coords.longitude;
          if (typeof pos.coords.altitude === 'number' && !isNaN(pos.coords.altitude)) {
            state.myUser.ele = Math.round(pos.coords.altitude);
          }
          state.myUser.accuracy = pos.coords.accuracy || state.myUser.accuracy || 10;
          state.lastGpsPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          state.lastGpsTimestamp = Date.now();
          if (state.recording && state.recording.isActive && !state.recording.isPaused && shouldAllowWebFallbackPoint()) {
            addPointToRecordedTrack(pos.coords.latitude, pos.coords.longitude, state.myUser.ele, state.lastGpsTimestamp, pos.coords.accuracy, 'web', { fromBrowserGps: true });
          }
          broadcastMyPosition(true);
        },
        () => {},
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    }
  }

  if (!mqttClient || !mqttClient.connected) {
    initMqttSync();
    return;
  }
  broadcastMyPosition(true);
  publishMessage({
    type: 'request_presence',
    from: state.myUser.id
  });
  if (state.tracks.length === 0) {
    requestTracksFromRoom({ silent: true });
    scheduleTrackSyncRetries(false);
  }
}

// 1. Réveil automatique lors du déverrouillage de l'écran ou retour sur l'onglet
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    console.log('[App] Réveil de l\'écran / Retour application');
    updateBatteryTelemetry();
    resyncRealtimeOnResume();

    if (state.isTrackingGps && !state.isInPocketMode) {
      requestScreenWakeLock();
    }
    const largeOverlay = document.getElementById('large-compass-overlay');
    if (largeOverlay && !largeOverlay.classList.contains('hidden')) {
      initCompassListener();
    }
  } else {
    // Écran éteint ou application en arrière-plan : couper immédiatement les capteurs boussole
    stopCompassListener();
  }
});

// 2. Reconnexion automatique instantanée lors du retour de la 4G/5G/Wi-Fi
window.addEventListener('online', () => {
  console.log('[Réseau] Rétablissement de la connexion mobile 4G/5G');
  showToast('📶 Réseau 4G rétabli - Synchronisation...', 'success');
  resyncRealtimeOnResume();
});

// 3. Notification discrète en cas de passage en zone blanche
window.addEventListener('offline', () => {
  console.log('[Réseau] Passage en zone blanche (Hors-ligne)');
  updateConnectionStatus(false);
  showToast('🌲 Zone blanche (Hors-réseau) - GPS actif', 'info');
});

// ============================================================================
// ÉCOUTEURS D'ÉVÉNEMENTS & INTERACTIONS
// ============================================================================
function setupEventListeners() {
  // Navigation inférieure (4 touches géantes outdoor - Assignation directe sans doublon)
  const navSos = document.getElementById('nav-btn-sos');
  if (navSos) {
    navSos.onclick = (e) => {
      if (e) e.preventDefault();
      toggleEmergencyModal();
    };
  }

  const navGps = document.getElementById('nav-btn-gps');
  if (navGps) {
    navGps.onclick = (e) => {
      if (e) e.preventDefault();
      onNavGpsClick();
    };
  }

  const navTraces = document.getElementById('nav-btn-traces');
  if (navTraces) {
    navTraces.onclick = (e) => {
      if (e) e.preventDefault();
      onNavTracesClick();
    };
  }

  const navUsers = document.getElementById('nav-btn-users');
  if (navUsers) {
    navUsers.onclick = (e) => {
      if (e) e.preventDefault();
      toggleUsersDrawer();
    };
  }

  // Boutons flottants sur la carte
  const centerBtn = document.getElementById('center-my-gps-btn');
  if (centerBtn) {
    centerBtn.addEventListener('click', () => {
      if (state.isTrackingGps) {
        state.map.setView([state.myUser.lat, state.myUser.lon], 16, { animate: true });
      } else {
        startGpsWatch(true);
      }
    });
  }

  const fitBtn = document.getElementById('fit-all-btn');
  if (fitBtn) fitBtn.addEventListener('click', fitAllTracks);

  // Invitations
  const headerInvite = document.getElementById('header-invite-btn');
  if (headerInvite) headerInvite.addEventListener('click', openInviteModal);

  const drawerInvite = document.getElementById('drawer-invite-btn');
  if (drawerInvite) drawerInvite.addEventListener('click', openInviteModal);

  const closeInvite = document.getElementById('close-invite-modal-btn');
  if (closeInvite) closeInvite.addEventListener('click', () => document.getElementById('invite-modal').classList.add('hidden'));

  const shareBtn = document.getElementById('share-native-btn');
  if (shareBtn) shareBtn.addEventListener('click', shareInviteLink);

  const copyBtn = document.getElementById('copy-link-btn');
  if (copyBtn) copyBtn.addEventListener('click', copyInviteLink);

  // Fermetures tiroirs
  const closeUsers = document.getElementById('close-users-panel-btn');
  if (closeUsers) closeUsers.addEventListener('click', closeAllDrawers);

  // Import GPX Multifichiers (1 à 5 fichiers sélectionnés d'un coup)
  const gpxInput = document.getElementById('gpx-file-input');
  if (gpxInput) {
    gpxInput.addEventListener('change', () => handleGpxFileInput(gpxInput));
  }

  // Fermer profil altimétrique
  const closeEle = document.getElementById('close-ele-drawer-btn');
  if (closeEle) {
    closeEle.addEventListener('click', () => {
      closeElevationDrawer();
    });
  }

  // Modal Fonds de Carte (IGN / Topo / Satellite / OSM)
  const layerModal = document.getElementById('layer-modal');
  const openLayerBtn = document.getElementById('open-layer-modal-btn');
  const closeLayerBtn = document.getElementById('close-layer-modal-btn');

  if (openLayerBtn) openLayerBtn.addEventListener('click', openLayerModal);
  if (closeLayerBtn) closeLayerBtn.addEventListener('click', closeLayerModal);

  document.querySelectorAll('.layer-opt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setBaseLayer(btn.getAttribute('data-layer'));
      layerModal.classList.add('hidden');
    });
  });

  // Modal Code de Salon de Randonnée
  const roomModal = document.getElementById('room-modal');
  const inputRoom = document.getElementById('input-room-code');
  const openRoomBtn = document.getElementById('open-room-btn');
  const closeRoomBtn = document.getElementById('close-room-modal-btn');
  const cancelRoomBtn = document.getElementById('cancel-room-btn');
  const saveRoomBtn = document.getElementById('save-room-btn');

  if (openRoomBtn) {
    openRoomBtn.addEventListener('click', () => {
      if (inputRoom) inputRoom.value = state.roomCode;
      if (roomModal) {
        roomModal.classList.remove('hidden');
        pushModalState('room-modal');
      }
    });
  }
  if (closeRoomBtn) closeRoomBtn.addEventListener('click', () => roomModal.classList.add('hidden'));
  if (cancelRoomBtn) cancelRoomBtn.addEventListener('click', () => roomModal.classList.add('hidden'));
  if (saveRoomBtn) {
    saveRoomBtn.addEventListener('click', () => {
      const rawVal = inputRoom ? inputRoom.value : '';
      const sanitized = sanitizeRoomCode(rawVal);
      if (!sanitized) return;
      if (inputRoom) inputRoom.value = sanitized;
      if (sanitizeRoomCode(state.roomCode) !== sanitized) {
        joinRoomDirectly(sanitized, { preserveTracks: true, forceReconnect: true });
      } else {
        if (roomModal) roomModal.classList.add('hidden');
        if (!mqttClient || !mqttClient.connected || mqttConnectedRoom !== sanitized) {
          initMqttSync();
        }
        showToast(`Salon connecté : ${state.roomCode}`, 'success');
      }
    });
  }

  // Scanner QR Code Camera & Boutons Déclencheurs
  const scanRoomBtn = document.getElementById('btn-scan-qr-room');
  if (scanRoomBtn) scanRoomBtn.addEventListener('click', openQrScanner);

  const scanDrawerBtn = document.getElementById('drawer-scan-btn');
  if (scanDrawerBtn) scanDrawerBtn.addEventListener('click', openQrScanner);

  const scanInviteBtn = document.getElementById('btn-scan-qr-from-invite');
  if (scanInviteBtn) scanInviteBtn.addEventListener('click', openQrScanner);

  const closeQrScanBtn = document.getElementById('close-qr-scan-btn');
  if (closeQrScanBtn) closeQrScanBtn.addEventListener('click', closeQrScanner);

  const cancelQrScanBtn = document.getElementById('cancel-qr-scan-btn');
  if (cancelQrScanBtn) cancelQrScanBtn.addEventListener('click', closeQrScanner);

  // Modale Accueil Nouveau Marcheur / Saisie Prénom
  const savePromptUserBtn = document.getElementById('save-prompt-user-btn');
  if (savePromptUserBtn) savePromptUserBtn.addEventListener('click', savePromptUserName);

  const inputPromptName = document.getElementById('input-prompt-user-name');
  if (inputPromptName) {
    inputPromptName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        savePromptUserName();
      }
    });
  }

  document.querySelectorAll('.prompt-avatar-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.prompt-avatar-btn').forEach(b => {
        b.classList.remove('border-emerald-400', 'scale-110', 'bg-emerald-600/30', 'border-purple-500', 'bg-purple-600/30', 'ring-2', 'ring-emerald-400');
        b.classList.add('border-transparent');
        if (!b.classList.contains('overflow-hidden')) {
          b.classList.add('bg-slate-800');
        }
      });
      btn.classList.remove('border-transparent', 'bg-slate-800');
      btn.classList.add('border-emerald-400', 'scale-110', 'ring-2', 'ring-emerald-400');
      if (!btn.classList.contains('overflow-hidden')) {
        btn.classList.add('bg-emerald-600/30');
      }
      selectedPromptIcon = btn.getAttribute('data-icon') || '🐺';
      selectedPromptColor = btn.getAttribute('data-color') || '#9333ea';
    });
  });

  // Modal À Propos : Jean-Luc DAUSSY 2026
  const aboutModal = document.getElementById('about-modal');
  const brandHeaderBtn = document.getElementById('brand-header-btn');
  const closeAboutBtn = document.getElementById('close-about-modal-btn');
  const okAboutBtn = document.getElementById('ok-about-modal-btn');

  if (brandHeaderBtn && aboutModal) {
    brandHeaderBtn.addEventListener('click', () => {
      aboutModal.classList.remove('hidden');
      pushModalState('about-modal');
    });
  }
  if (closeAboutBtn && aboutModal) {
    closeAboutBtn.addEventListener('click', () => {
      aboutModal.classList.add('hidden');
    });
  }
  if (okAboutBtn && aboutModal) {
    okAboutBtn.addEventListener('click', () => {
      aboutModal.classList.add('hidden');
    });
  }

  // Secours & Urgence (15 SAMU / 112 Pompiers / Coordonnées GPS)
  const sosBtn = document.getElementById('sos-toggle-btn');
  if (sosBtn) {
    sosBtn.addEventListener('click', openEmergencyModal);
  }

  // Modal Profil Utilisateur (Nom, Rôle, 12 Avatars, Trace GPX Suivie, Durée limite)
  const openProfileBtn = document.getElementById('open-profile-btn');
  const editProfileBtn = document.getElementById('edit-profile-btn');
  const closeProfileBtn = document.getElementById('close-profile-modal-btn');
  const cancelProfileBtn = document.getElementById('cancel-profile-btn');
  const saveProfileBtn = document.getElementById('save-profile-btn');

  if (openProfileBtn) openProfileBtn.addEventListener('click', openProfileModal);
  if (editProfileBtn) editProfileBtn.addEventListener('click', openProfileModal);
  if (closeProfileBtn) closeProfileBtn.addEventListener('click', closeProfileModal);
  if (cancelProfileBtn) cancelProfileBtn.addEventListener('click', closeProfileModal);

  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.avatar-opt').forEach(b => {
        b.classList.remove('border-white', 'scale-110');
        b.classList.add('border-transparent');
      });
      btn.classList.add('border-white', 'scale-110');
      btn.classList.remove('border-transparent');
      state.myUser.color = btn.getAttribute('data-color');
      state.myUser.icon = btn.getAttribute('data-icon');
    });
  });

  if (saveProfileBtn) saveProfileBtn.addEventListener('click', saveUserProfile);

  const inputRoleSelect = document.getElementById('input-user-role');
  if (inputRoleSelect) {
    inputRoleSelect.addEventListener('change', () => {
      if (inputRoleSelect.value === 'QG') {
        state.myUser.icon = '🏛️';
        state.myUser.color = '#b91c1c';
        document.querySelectorAll('.avatar-opt').forEach(b => {
          if (b.getAttribute('data-icon') === '🏛️') {
            b.classList.add('border-white', 'scale-110');
            b.classList.remove('border-transparent');
          } else {
            b.classList.remove('border-white', 'scale-110');
            b.classList.add('border-transparent');
          }
        });
        const headerBadge = document.getElementById('header-avatar-badge');
        if (headerBadge) {
          headerBadge.innerHTML = formatAvatarHtml(state.myUser.icon);
          headerBadge.style.backgroundColor = state.myUser.color;
        }
        const myAvatar = document.getElementById('my-avatar-display');
        if (myAvatar) {
          myAvatar.innerHTML = formatAvatarHtml(state.myUser.icon);
          myAvatar.style.backgroundColor = state.myUser.color;
        }
      }
    });
  }

  // Boutons de messages rapides prédéfinis pour l'organisateur
  document.querySelectorAll('.preset-msg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const text = btn.getAttribute('data-preset');
      if (text) sendAnnouncement(text);
    });
  });

  // Boutons de réglage de l'échelle d'affichage & lisibilité outdoor
  document.querySelectorAll('.ui-scale-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const scale = btn.getAttribute('data-scale');
      if (scale) applyUiScale(scale);
    });
  });
}

// Watchdog de nettoyage automatique des participants inactifs (> 5 heures de silence)
function cleanStaleUsers() {
  const now = Date.now();
  const maxAgeMs = 5 * 3600 * 1000; // 5 heures pour préserver les positions en zone blanche
  let changed = false;

  deduplicateUsersByName();

  state.otherUsers.forEach((user, id) => {
    const ageMs = now - (user.lastSeen || 0);
    if (ageMs > maxAgeMs) {
      console.log(`[Watchdog] Nettoyage participant expiré (> 5h) : ${user.name} (${id})`);
      removeUserMarker(id);
      state.otherUsers.delete(id);
      changed = true;
    } else if (ageMs > 2 * 60 * 1000 && (!user._lastStaleBadgeRender || now - user._lastStaleBadgeRender >= 60000)) {
      user._lastStaleBadgeRender = now;
      createOrUpdateUserMarker(user);
      changed = true;
    }
  });

  if (changed) {
    saveOtherUsersToStorage();
    renderUsersList();
  }
}

// ============================================================================
// GESTION DU ZOOM DYNAMIQUE DES POPUPS ET FENÊTRES
// ============================================================================
function applySavedPopupZoom(popupEl) {
  if (!popupEl) return;
  const currentZoom = parseFloat(localStorage.getItem('rando_popup_zoom') || '1.0');
  const wrapper = popupEl.querySelector('.leaflet-popup-content-wrapper') || popupEl;
  const content = popupEl.querySelector('.leaflet-popup-content') || wrapper;
  
  wrapper.dataset.zoomLevel = currentZoom.toString();
  content.style.fontSize = `${15 * currentZoom}px`;
  content.style.minWidth = `${Math.round(280 * currentZoom)}px`;
  content.style.maxWidth = `${Math.round(360 * currentZoom)}px`;

  const badges = popupEl.querySelectorAll('.popup-zoom-level-badge');
  badges.forEach(b => b.textContent = `${Math.round(currentZoom * 100)}%`);
}

function adjustPopupZoom(btn, delta) {
  const popupEl = btn.closest('.leaflet-popup') || btn.closest('.leaflet-popup-content-wrapper');
  if (!popupEl) return;
  const wrapper = popupEl.querySelector('.leaflet-popup-content-wrapper') || popupEl;

  let currentZoom = parseFloat(wrapper.dataset.pinchScale || wrapper.dataset.zoomLevel || localStorage.getItem('rando_popup_zoom') || '1.0');
  currentZoom = Math.max(0.70, Math.min(2.80, Math.round((currentZoom + delta) * 10) / 10));
  
  wrapper.dataset.pinchScale = currentZoom.toString();
  wrapper.dataset.zoomLevel = currentZoom.toString();
  localStorage.setItem('rando_popup_zoom', currentZoom.toString());

  const curX = parseFloat(wrapper.dataset.dragX || '0');
  const curY = parseFloat(wrapper.dataset.dragY || '0');
  wrapper.style.transformOrigin = 'center top';
  wrapper.style.transform = `translate3d(${curX}px, ${curY}px, 0px) scale(${currentZoom})`;

  const badges = popupEl.querySelectorAll('.popup-zoom-level-badge, .pinch-zoom-feedback-badge');
  badges.forEach(b => {
    b.textContent = `${Math.round(currentZoom * 100)}%`;
  });
}

function adjustElevationDrawerZoom(delta) {
  const drawer = document.getElementById('elevation-drawer');
  if (!drawer) return;
  let currentZoom = parseFloat(drawer.dataset.pinchScale || drawer.dataset.uiZoom || localStorage.getItem('rando_ele_ui_zoom') || '1.0');
  currentZoom = Math.max(0.70, Math.min(2.80, Math.round((currentZoom + delta) * 10) / 10));
  drawer.dataset.pinchScale = currentZoom.toString();
  drawer.dataset.uiZoom = currentZoom.toString();
  localStorage.setItem('rando_ele_ui_zoom', currentZoom.toString());

  const badge = document.getElementById('ele-ui-zoom-badge');
  if (badge) badge.textContent = `${Math.round(currentZoom * 100)}%`;

  const curX = parseFloat(drawer.dataset.dragX || '0');
  const curY = parseFloat(drawer.dataset.dragY || '0');
  drawer.style.transformOrigin = 'center top';
  drawer.style.transform = `translate3d(${curX}px, ${curY}px, 0px) scale(${currentZoom})`;

  if (state.chartInstance) {
    state.chartInstance.resize();
  }
}

/// ============================================================================
// GUIDE DE DÉMARRAGE RAPIDE / ONBOARDING (GPS ET BATTERIE SANS RESTRICTION)
// ============================================================================
function checkOnboardingStatus() {
  // Mode non-bloquant : Ne jamais ouvrir de modale bloquante au démarrage
}

function openOnboardingModal() {
  const modal = document.getElementById('onboarding-modal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    pushModalState('onboarding-modal');
    if (window.lucide && lucide.createIcons) {
      lucide.createIcons();
    }
  }
}

function closeOnboardingModal() {
  const modal = document.getElementById('onboarding-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

function acceptOnboarding() {
  localStorage.setItem('rando_onboarding_accepted', 'true');
  closeOnboardingModal();
  showToast('✅ Réglages validés ! Démarrage du suivi GPS...', 'success');

  // Demande des permissions système
  if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
    Notification.requestPermission().catch(() => {});
  }

  // Activer le maintien d'écran et le GPS
  requestWakeLock();
  startGpsWatch(true);
}

// ============================================================================
// GARDIEN SANCTUAIRE ANTI-DISPARITION DES BOUTONS (PIXEL & SMARTPHONES ANDROID)
// ============================================================================
function ensureBarsVisible() {
  // A. Mise à jour de la variable CSS dynamique de hauteur pour Pixel / Android
  const currentHeight = window.innerHeight || document.documentElement.clientHeight;
  document.documentElement.style.setProperty('--app-height', `${currentHeight}px`);

  // B. Rétablir immédiatement l'en-tête supérieur si altéré (Z-Index 2000)
  const header = document.querySelector('.app-header');
  if (header) {
    header.classList.remove('hidden', 'drawer-closed');
    header.style.visibility = 'visible';
    header.style.opacity = '1';
    header.style.display = 'flex';
    header.style.top = '0px';
    header.style.left = '0px';
    header.style.width = '100vw';
    header.style.zIndex = '2000';
    header.style.transform = 'translate3d(0, 0, 0)';
  }

  // C. Rétablir immédiatement la barre de navigation inférieure si altérée (Z-Index 2000)
  const bottomNav = document.querySelector('.app-bottom-nav');
  if (bottomNav) {
    bottomNav.classList.remove('hidden', 'drawer-closed');
    bottomNav.style.visibility = 'visible';
    bottomNav.style.opacity = '1';
    bottomNav.style.display = 'grid';
    bottomNav.style.bottom = '0px';
    bottomNav.style.left = '0px';
    bottomNav.style.width = '100vw';
    bottomNav.style.zIndex = '2000';
    bottomNav.style.transform = 'translate3d(0, 0, 0)';
  }
}

// Installation des écouteurs de sécurité Pixel / Android
function initPixelSanctuaryGuardians() {
  // A. Écouteurs de redimensionnement et orientation
  window.addEventListener('resize', () => {
    ensureBarsVisible();
    if (state.map) setTimeout(() => state.map.invalidateSize(), 80);
  });
  window.addEventListener('orientationchange', () => {
    ensureBarsVisible();
    if (state.map) setTimeout(() => state.map.invalidateSize(), 120);
  });

  // B. Visual Viewport API (Prévient les décalages de barre d'adresse et gestes plein écran Pixel)
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      ensureBarsVisible();
      if (state.map) setTimeout(() => state.map.invalidateSize(), 80);
    });
    window.visualViewport.addEventListener('scroll', () => {
      ensureBarsVisible();
    });
  }

  // C. Fermeture de clavier virtuel (Inputs et Textareas)
  document.addEventListener('focusout', (e) => {
    if (e.target.matches('input, textarea, select')) {
      setTimeout(() => {
        ensureBarsVisible();
        if (state.map) state.map.invalidateSize();
      }, 100);
    }
  });

  // D. Reconnexion WakeLock si retour au premier plan
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      ensureBarsVisible();
      if (state.map) setTimeout(() => state.map.invalidateSize(), 100);
      if (state.isTrackingGps) {
        requestWakeLock();
      }
    }
  });

  // E. Gardien actif anti-disparition Pixel
  setInterval(() => {
    ensureBarsVisible();
  }, 2000);
}

// ============================================================================
// CONTRÔLEUR UNIFIÉ DE DÉPLACEMENT & ZOOM TACTILE À 2 DOIGTS (100% ISOLÉ & FLUIDE)
// ============================================================================
function makeElementInteractive(containerEl, customCardSelector, customHandleSelector) {
  if (!containerEl) return;
  // Les fenêtres maîtresses sont calées en haut et doivent rester strictement fixes (déplacement interdit)
  const cid = containerEl.id || '';
  if (cid === 'tracks-modal' || cid === 'profile-modal' || cid === 'user-detail-modal' || cid === 'users-panel' || cid === 'emergency-modal') {
    return;
  }
  if (containerEl.dataset.interactiveActive) return;
  containerEl.dataset.interactiveActive = 'true';

  const card = (customCardSelector ? containerEl.querySelector(customCardSelector) : null) ||
               containerEl.querySelector('.bg-slate-900, .custom-modal-card, .leaflet-popup-content-wrapper, .emergency-modal-inner') ||
               containerEl;

  // Par défaut, TOUTE LA FENÊTRE (card) est déplaçable au clic ou au touch n'importe où sur sa surface
  const handle = (customHandleSelector ? containerEl.querySelector(customHandleSelector) : null) || card;

  card.classList.add('draggable-header-handle');
  card.style.cursor = 'grab';

  let isDragging = false;
  let isPinching = false;
  let dragStartX = 0, dragStartY = 0;
  let curX = parseFloat(card.dataset.dragX || '0');
  let curY = parseFloat(card.dataset.dragY || '0');
  let curScale = parseFloat(card.dataset.pinchScale || card.dataset.zoomLevel || card.dataset.uiZoom || '1.0');
  let pinchStartDist = 0;
  let pinchStartScale = 1.0;
  let lastTapTime = 0;

  // Détection des contrôles interactifs qui ne doivent pas initier de déplacement (boutons, inputs, liens)
  const isInteractiveControl = (el) => {
    return el && el.closest('button, a, input, select, textarea, label, .modal-close-btn, .popup-zoom-btn, [onclick]');
  };

  // Création dynamique de la bulle de feedback visuel de zoom
  let zoomBadge = card.querySelector('.pinch-zoom-feedback-badge');
  if (!zoomBadge) {
    zoomBadge = document.createElement('div');
    zoomBadge.className = 'pinch-zoom-feedback-badge';
    card.style.position = 'relative';
    card.appendChild(zoomBadge);
  }

  const showZoomBadge = (scale) => {
    const pct = Math.round(scale * 100);
    zoomBadge.textContent = `🔍 ${pct}%`;
    zoomBadge.classList.add('is-visible');

    const headerBadges = card.querySelectorAll('.popup-zoom-level-badge, #ele-ui-zoom-badge');
    headerBadges.forEach(b => b.textContent = `${pct}%`);

    clearTimeout(zoomBadge._hideTimer);
    zoomBadge._hideTimer = setTimeout(() => {
      zoomBadge.classList.remove('is-visible');
    }, 1100);
  };

  const applyTransform = (smooth = false) => {
    if (smooth) {
      card.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
      setTimeout(() => { card.style.transition = ''; }, 240);
    }
    card.style.transformOrigin = 'center top';
    card.style.transform = `translate3d(${curX}px, ${curY}px, 0px) scale(${curScale})`;
    card.dataset.dragX = curX.toString();
    card.dataset.dragY = curY.toString();
    card.dataset.pinchScale = curScale.toString();
    card.dataset.zoomLevel = curScale.toString();
    card.dataset.uiZoom = curScale.toString();
  };

  const getDistance = (t1, t2) => {
    const dx = t2.clientX - t1.clientX;
    const dy = t2.clientY - t1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  // --- SOURIS (DESKTOP) ---
  const onMouseDown = (e) => {
    if (isInteractiveControl(e.target)) {
      return;
    }
    isDragging = true;
    card.style.cursor = 'grabbing';
    dragStartX = e.clientX - curX;
    dragStartY = e.clientY - curY;

    if (state.map && state.map.dragging) state.map.dragging.disable();

    const onMouseMove = (ev) => {
      if (!isDragging) return;
      if (ev.cancelable) ev.preventDefault();
      curX = ev.clientX - dragStartX;
      curY = ev.clientY - dragStartY;
      applyTransform(false);
    };

    const onMouseUp = () => {
      isDragging = false;
      card.style.cursor = 'grab';
      if (state.map && state.map.dragging) state.map.dragging.enable();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: false });
    window.addEventListener('mouseup', onMouseUp);
  };

  card.addEventListener('mousedown', onMouseDown);

  // --- TOUCH TACTILE (SMARTPHONE / TABLETTE) ---
  const onTouchStart = (e) => {
    // Si l'élément est masqué, ignorer totalement
    if (containerEl.classList.contains('hidden') || containerEl.style.display === 'none') {
      return;
    }

    // Ne jamais bloquer les clics sur les boutons / liens / champs
    if (isInteractiveControl(e.target)) {
      return;
    }

    // 1 doigt : Vérifier Double-Tap ou Début de Déplacement (Drag)
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTime < 300) {
        // Double-tap : Réinitialisation instantanée à 100%
        curScale = 1.0;
        applyTransform(true);
        showZoomBadge(1.0);
        lastTapTime = 0;
        e.stopPropagation();
        return;
      }
      lastTapTime = now;

      // Déplacement activé n'importe où sur la fenêtre
      isDragging = true;
      card.style.cursor = 'grabbing';
      dragStartX = e.touches[0].clientX - curX;
      dragStartY = e.touches[0].clientY - curY;
      if (state.map && state.map.dragging) state.map.dragging.disable();
      e.stopPropagation();
    }

    // 2 doigts : Démarrer le Pinch-to-Zoom
    if (e.touches.length === 2 && card.contains(e.target)) {
      isDragging = false;
      isPinching = true;
      if (e.cancelable) e.preventDefault();
      pinchStartDist = getDistance(e.touches[0], e.touches[1]);
      pinchStartScale = curScale;
      if (state.map) {
        if (state.map.touchZoom) state.map.touchZoom.disable();
        if (state.map.dragging) state.map.dragging.disable();
      }
      e.stopPropagation();
    }
  };

  const onTouchMove = (e) => {
    // Gestion Zoom 2 doigts
    if (isPinching && e.touches.length === 2) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const dist = getDistance(e.touches[0], e.touches[1]);
      if (pinchStartDist > 0) {
        const factor = dist / pinchStartDist;
        curScale = Math.max(0.70, Math.min(2.80, Math.round(pinchStartScale * factor * 100) / 100));
        applyTransform(false);
        showZoomBadge(curScale);
      }
      return;
    }

    // Gestion Déplacement 1 doigt sur n'importe quel point de la fenêtre
    if (isDragging && e.touches.length === 1) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      curX = e.touches[0].clientX - dragStartX;
      curY = e.touches[0].clientY - dragStartY;
      applyTransform(false);
    }
  };

  const onTouchEnd = (e) => {
    if (isPinching) {
      e.stopPropagation();
      if (e.touches.length < 2) {
        isPinching = false;
        pinchStartDist = 0;
        if (state.map && state.map.touchZoom) state.map.touchZoom.enable();
      }
    }

    if (isDragging) {
      e.stopPropagation();
      if (e.touches.length === 0) {
        isDragging = false;
        card.style.cursor = 'grab';
        if (state.map && state.map.dragging) state.map.dragging.enable();
      }
    }
  };

  card.addEventListener('touchstart', onTouchStart, { passive: false });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: false });
  window.addEventListener('touchcancel', onTouchEnd, { passive: false });
}

function makePopupDraggable(popupEl) {
  makeElementInteractive(popupEl, '.leaflet-popup-content-wrapper');
}

function makeModalDraggable(modalId) {
  const id = typeof modalId === 'string' ? modalId : (modalId?.id || '');
  if (id === 'tracks-modal' || id === 'profile-modal' || id === 'user-detail-modal' || id === 'users-panel' || id === 'emergency-modal') {
    return;
  }
  const modal = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
  if (!modal) return;
  const handleSelector = modal.querySelector('.modal-drag-header') ? '.modal-drag-header' : null;
  makeElementInteractive(modal, null, handleSelector);
}

function makeElementPinchZoomable(containerEl) {
  makeElementInteractive(containerEl);
}

function initAllDraggableModals() {
  const modalIds = [
    'layer-modal', 'room-modal',
    'invite-modal', 'announcement-modal', 'received-announcement-modal',
    'about-modal', 'onboarding-modal', 'elevation-drawer',
    'waypoint-modal'
  ];
  modalIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      const handleSelector = el.querySelector('.modal-drag-header') ? '.modal-drag-header' : null;
      makeElementInteractive(el, null, handleSelector);
    }
  });
}

// ============================================================================
// SUIVI AUTOMATIQUE & RECENTRAGE SUR LA POSITION DU MARCHEUR (OPTION 1)
// ============================================================================
function updateRecenterButtonUi() {
  const btn = document.getElementById('btn-recenter-map');
  if (btn) {
    if (state.isMapFollowingUser) {
      btn.classList.add('is-following');
      btn.setAttribute('title', 'Suivi automatique actif (Carte centrée sur vous)');
    } else {
      btn.classList.remove('is-following');
      btn.setAttribute('title', 'Recentrer la carte sur ma position GPS (Activer le suivi)');
    }
  }

  const navLabel = document.getElementById('nav-gps-label');
  if (navLabel && state.isTrackingGps) {
    const acc = state.myUser.accuracy ? `±${Math.round(state.myUser.accuracy)}m` : '±10m';
    const pauseTag = state.myUser.isAutoPaused ? ' ⏸️' : '';
    const followTag = state.isMapFollowingUser ? ' • Suivi' : ' • Libre';
    navLabel.textContent = `GPS (${acc})${followTag}${pauseTag}`;
  }
}
window.updateRecenterButtonUi = updateRecenterButtonUi;

function recenterMapOnUser() {
  if (!state.map) return;
  state.activeFocusedTrackId = null;
  state.isMapFollowingUser = true;
  updateRecenterButtonUi();
  renderMultiTracksBar();
  if (typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat)) {
    state.map.setView([state.myUser.lat, state.myUser.lon], Math.max(state.map.getZoom(), 16), {
      animate: true
    });
    showToast('🎯 Suivi automatique continu activé', 'info');
  } else {
    if (!state.isTrackingGps) {
      startGpsWatch();
      showToast('📡 Recherche de votre signal GPS...', 'info');
    } else {
      showToast('📍 En attente du signal GPS...', 'info');
    }
  }
}
window.recenterMapOnUser = recenterMapOnUser;

// ============================================================================
// BOUSSOLE & ORIENTATION SUR CARTE (STYLE GOOGLE MAPS)
// ============================================================================
let compassListenerActive = false;
let compassLastUpdateTime = 0;
let compassLastHeading = null;
let compassAbsoluteReceived = false;
let compassFallbackTimer = null;
let compassNoSensorTimer = null;
let compassPermissionGranted = false;
let compassFabDisplayAngle = null;
let largeCompassDisplayAngle = null;

/** Normalise un angle en degrés dans l'intervalle [0, 360). */
function normalizeAngle360(deg) {
  if (typeof deg !== 'number' || isNaN(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/** Arrondit un cap en degrés entiers strictement dans [0, 359] (jamais 360). */
function normalizeRoundedHeading(deg) {
  if (typeof deg !== 'number' || isNaN(deg)) return 0;
  return ((Math.round(deg) % 360) + 360) % 360;
}

/** Plus court écart angulaire circulaire entre deux caps dans [0, 180]. */
function angularDiffDeg(a, b) {
  const d = Math.abs(normalizeAngle360(a) - normalizeAngle360(b));
  return d > 180 ? 360 - d : d;
}

/** Calcule l'angle cumulé par plus court chemin pour éviter le tour complet 359° <-> 0°. */
function computeShortestCumulativeAngle(currentAngle, targetAngleDeg) {
  const targetMod = normalizeAngle360(targetAngleDeg);
  if (typeof currentAngle !== 'number' || isNaN(currentAngle)) {
    return targetMod > 180 ? targetMod - 360 : targetMod;
  }
  const currentMod = normalizeAngle360(currentAngle);
  let delta = targetMod - currentMod;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return currentAngle + delta;
}

/** Retourne l'angle de rotation actuel de l'écran en degrés [0, 360). */
function getScreenOrientationAngle() {
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
    return normalizeAngle360(window.screen.orientation.angle);
  }
  if (typeof window.orientation === 'number') {
    return normalizeAngle360(window.orientation);
  }
  return 0;
}

/**
 * Calcule le cap magnétique (0..360, sens horaire depuis le Nord) à partir
 * des angles d'Euler W3C DeviceOrientation avec compensation d'inclinaison 3D et paysage.
 */
function computeCompassHeadingFromOrientation(alpha, beta, gamma, screenAngle = getScreenOrientationAngle()) {
  if (typeof alpha !== 'number' || isNaN(alpha)) return null;
  const saDeg = typeof screenAngle === 'number' && !isNaN(screenAngle) ? screenAngle : 0;
  const bDeg = typeof beta === 'number' && !isNaN(beta) ? beta : 0;
  const gDeg = typeof gamma === 'number' && !isNaN(gamma) ? gamma : 0;

  const rad = Math.PI / 180;
  const a = alpha * rad;
  const b = bDeg * rad;
  const g = gDeg * rad;
  const s = saDeg * rad;

  const ca = Math.cos(a), sa = Math.sin(a);
  const cb = Math.cos(b), sb = Math.sin(b);
  const cg = Math.cos(g), sg = Math.sin(g);

  // Matrice de rotation W3C Z-X'-Y'' : R = Rz(alpha) * Rx(beta) * Ry(gamma)
  const r00 = ca * cg - sa * sb * sg;
  const r10 = sa * cg + ca * sb * sg;
  const r01 = -sa * cb;
  const r11 = ca * cb;
  const r02 = ca * sg + sa * sb * cg;
  const r12 = sa * sg - ca * sb * cg;

  const ux = Math.sin(s);
  const uy = Math.cos(s);
  const topE = r00 * ux + r01 * uy;
  const topN = r10 * ux + r11 * uy;
  const topHoriz = Math.hypot(topE, topN);

  const camE = -r02;
  const camN = -r12;
  const camHoriz = Math.hypot(camE, camN);

  let east, north;
  if (topHoriz >= 0.35) {
    east = topE;
    north = topN;
  } else if (camHoriz >= 0.1) {
    // Téléphone tenu quasi vertical : la visée avant est l'axe caméra (-Z appareil)
    east = camE;
    north = camN;
  } else {
    return normalizeAngle360(360 - alpha + saDeg);
  }

  return normalizeAngle360(Math.atan2(east, north) * (180 / Math.PI));
}

function applyCompassTransform(el, targetAngleDeg, isLarge) {
  if (!el) return;
  const prev = isLarge ? largeCompassDisplayAngle : compassFabDisplayAngle;
  const nextAngle = computeShortestCumulativeAngle(prev, targetAngleDeg);
  if (isLarge) {
    largeCompassDisplayAngle = nextAngle;
    el.style.transformOrigin = '62px 62px';
  } else {
    compassFabDisplayAngle = nextAngle;
    el.style.transformOrigin = '19px 19px';
  }
  const cleanAngle = Math.round(nextAngle * 100) / 100;
  el.style.transform = `rotate(${cleanAngle}deg)`;
}

function clearCompassTimers() {
  if (compassFallbackTimer) {
    clearTimeout(compassFallbackTimer);
    compassFallbackTimer = null;
  }
  if (compassNoSensorTimer) {
    clearTimeout(compassNoSensorTimer);
    compassNoSensorTimer = null;
  }
}

function orientationHandler(e) {
  // 1. Couper le traitement si l'écran est en veille/arrière-plan ou en mode poche
  if (document.visibilityState === 'hidden' || state.isInPocketMode) return;

  const overlay = document.getElementById('large-compass-overlay');
  const isLargeOpen = !!(overlay && !overlay.classList.contains('hidden'));

  // 2. Si la grande boussole est fermée ou si la carte est tournée manuellement :
  // couper le capteur matériel pour préserver la batterie
  if (!isLargeOpen || isMapRotated()) {
    stopCompassListener();
    return;
  }

  if (e.type === 'deviceorientationabsolute' && e.alpha !== null && e.alpha !== undefined) {
    compassAbsoluteReceived = true;
    if (compassFallbackTimer) {
      clearTimeout(compassFallbackTimer);
      compassFallbackTimer = null;
    }
  }
  if (compassAbsoluteReceived && e.type === 'deviceorientation') {
    return;
  }

  // 3. Throttling à 10 Hz max (100ms) lorsque la grande boussole est affichée
  const now = Date.now();
  if (now - compassLastUpdateTime < 100) return;

  let rawHeading = null;
  let isAbsolute = false;
  if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
    rawHeading = normalizeAngle360(e.webkitCompassHeading + getScreenOrientationAngle());
    isAbsolute = true;
  } else if (e.alpha !== null && e.alpha !== undefined && !isNaN(e.alpha)) {
    rawHeading = computeCompassHeadingFromOrientation(e.alpha, e.beta, e.gamma, getScreenOrientationAngle());
    isAbsolute = (e.type === 'deviceorientationabsolute' || e.absolute === true);
  }
  if (rawHeading === null || isNaN(rawHeading)) return;

  const heading = normalizeRoundedHeading(rawHeading);

  // 4. Seuil anti-gigue circulaire (bloque aussi 0° et 1° lors du passage 359° <-> 0°)
  if (compassLastHeading !== null && angularDiffDeg(heading, compassLastHeading) < 1.5) return;

  if (compassNoSensorTimer) {
    clearTimeout(compassNoSensorTimer);
    compassNoSensorTimer = null;
  }
  compassLastUpdateTime = now;
  compassLastHeading = heading;
  updateCompassDisplay(heading, isAbsolute ? 'magnetometer' : 'relative');
}

function getCardinalDirection(heading) {
  if (typeof heading !== 'number' || isNaN(heading)) return '';
  const normalized = normalizeAngle360(heading);
  if (normalized >= 337.5 || normalized < 22.5) return 'N (Nord)';
  if (normalized >= 22.5 && normalized < 67.5) return 'NE (Nord-Est)';
  if (normalized >= 67.5 && normalized < 112.5) return 'E (Est)';
  if (normalized >= 112.5 && normalized < 157.5) return 'SE (Sud-Est)';
  if (normalized >= 157.5 && normalized < 202.5) return 'S (Sud)';
  if (normalized >= 202.5 && normalized < 247.5) return 'SO (Sud-Ouest)';
  if (normalized >= 247.5 && normalized < 292.5) return 'O (Ouest)';
  if (normalized >= 292.5 && normalized < 337.5) return 'NO (Nord-Ouest)';
  return 'N (Nord)';
}
window.getCardinalDirection = getCardinalDirection;

function initCompassListener() {
  const overlay = document.getElementById('large-compass-overlay');
  const isLargeOpen = !!(overlay && !overlay.classList.contains('hidden'));
  if (!isLargeOpen || isMapRotated()) return;
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function' && !compassPermissionGranted) {
    return;
  }
  if (compassListenerActive) return;

  clearCompassTimers();
  compassLastHeading = null;
  compassAbsoluteReceived = false;

  const hasAbs = ('ondeviceorientationabsolute' in window);
  const hasRel = ('ondeviceorientation' in window);
  if (!hasAbs && !hasRel) {
    const subText = document.getElementById('large-compass-sub-text');
    if (subText) subText.textContent = 'Nord carte • Capteur indisponible';
    return;
  }

  if (hasAbs) {
    window.addEventListener('deviceorientationabsolute', orientationHandler, true);
    if (hasRel) {
      // Secours si le navigateur expose ondeviceorientationabsolute sans émettre d'événement valide
      compassFallbackTimer = setTimeout(() => {
        compassFallbackTimer = null;
        if (compassListenerActive && !compassAbsoluteReceived) {
          window.addEventListener('deviceorientation', orientationHandler, true);
        }
      }, 700);
    }
  } else {
    window.addEventListener('deviceorientation', orientationHandler, true);
  }

  compassNoSensorTimer = setTimeout(() => {
    compassNoSensorTimer = null;
    const ov = document.getElementById('large-compass-overlay');
    const stillOpen = !!(ov && !ov.classList.contains('hidden'));
    if (stillOpen && !isMapRotated() && compassLastHeading === null && (!state.compassSource || state.compassSource === 'map')) {
      const subText = document.getElementById('large-compass-sub-text');
      if (subText) subText.textContent = 'Nord carte • Capteur indisponible';
    }
  }, 1500);

  compassListenerActive = true;
  state.compassActive = true;
}
window.initCompassListener = initCompassListener;

function stopCompassListener() {
  clearCompassTimers();
  if (!compassListenerActive) return;

  window.removeEventListener('deviceorientationabsolute', orientationHandler, true);
  window.removeEventListener('deviceorientation', orientationHandler, true);
  compassListenerActive = false;
  compassLastHeading = null;
  compassAbsoluteReceived = false;
  state.compassActive = false;
}
window.stopCompassListener = stopCompassListener;

let lastMapNorthResetTime = 0;
let northZoomReenableTimer = null;
let isResettingMapNorth = false;

function getNorthAngleDelta(bearing) {
  let b = bearing;
  if (typeof b !== 'number' || isNaN(b)) {
    b = (state.map && typeof state.map.getBearing === 'function')
      ? state.map.getBearing()
      : (state.mapBearing || 0);
  }
  const norm = normalizeAngle360(b);
  return Math.min(norm, 360 - norm);
}

function isMapRotated(bearing) {
  return getNorthAngleDelta(bearing) > 1;
}
window.getNorthAngleDelta = getNorthAngleDelta;
window.isMapRotated = isMapRotated;

function updateCompassRotation(bearing) {
  state.mapBearing = (typeof bearing === 'number' && !isNaN(bearing)) ? bearing : 0;
  const normBearing = normalizeAngle360(state.mapBearing);
  const rotated = isMapRotated(state.mapBearing);

  const compassFab = document.getElementById('btn-map-compass');
  if (compassFab) {
    compassFab.classList.toggle('is-rotated', rotated);
  }
  const resetBtn = document.getElementById('btn-reset-map-north');
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', !rotated);
  }

  const icon = document.getElementById('compass-fab-icon');
  const largeNeedle = document.getElementById('large-compass-needle');
  const capVal = document.getElementById('large-compass-cap-val');
  const subText = document.getElementById('large-compass-sub-text');
  const overlay = document.getElementById('large-compass-overlay');
  const isLargeOpen = !!(overlay && !overlay.classList.contains('hidden'));

  if (rotated) {
    stopCompassListener();
    // Rotation horaire positive : identique à leaflet-rotate.js (Nord carte pointe vers bearing)
    applyCompassTransform(icon, normBearing, false);
    applyCompassTransform(largeNeedle, normBearing, true);

    const mapTopHeading = normalizeRoundedHeading(360 - normBearing);
    if (capVal) {
      const card = getCardinalDirection(mapTopHeading);
      capVal.textContent = `CAP CARTE • ${mapTopHeading}° ${card}`;
    }
    if (subText) {
      subText.textContent = 'Carte tournée • Pointe rouge = Nord';
    }
  } else {
    const hasSensorApi = ('ondeviceorientationabsolute' in window) || ('ondeviceorientation' in window);
    if (isLargeOpen && state.compassHeading !== null && state.compassSource && state.compassSource !== 'map') {
      updateCompassDisplay(state.compassHeading, state.compassSource);
    } else if (!isLargeOpen && state.compassSource === 'gps' && state.compassHeading !== null) {
      updateCompassDisplay(state.compassHeading, 'gps');
    } else {
      applyCompassTransform(icon, 0, false);
      applyCompassTransform(largeNeedle, 0, true);
      if (capVal) {
        capVal.textContent = `NORD CARTE • 0° ${getCardinalDirection(0)}`;
      }
      if (subText) {
        subText.textContent = hasSensorApi ? 'Pointe rouge = Nord ↑' : 'Nord carte • Capteur indisponible';
      }
    }

    if (isLargeOpen && !compassListenerActive) {
      initCompassListener();
    }
  }

  // Suspendre le doubleClickZoom tant que la carte est tournée (réservé au retour Nord par double-tap)
  if (state.map && state.map.doubleClickZoom) {
    if (rotated) {
      if (!isResettingMapNorth && northZoomReenableTimer) {
        clearTimeout(northZoomReenableTimer);
        northZoomReenableTimer = null;
      }
      if (typeof state.map.doubleClickZoom.disable === 'function') {
        state.map.doubleClickZoom.disable();
      }
    } else if (Date.now() - lastMapNorthResetTime >= 450) {
      if (typeof state.map.doubleClickZoom.enable === 'function') {
        state.map.doubleClickZoom.enable();
      }
    }
  }
}
window.updateCompassRotation = updateCompassRotation;

function resetMapNorth(options = {}) {
  const shouldAnimate = options.animate !== false;
  lastMapNorthResetTime = Date.now();

  if (northZoomReenableTimer) {
    clearTimeout(northZoomReenableTimer);
    northZoomReenableTimer = null;
  }
  if (state.map && state.map.doubleClickZoom && typeof state.map.doubleClickZoom.disable === 'function') {
    state.map.doubleClickZoom.disable();
  }

  isResettingMapNorth = shouldAnimate;

  if (state.map && typeof state.map.setBearing === 'function') {
    if (shouldAnimate) {
      state.map.setBearing(0, { animate: true, duration: 0.35 });
    } else {
      state.map.setBearing(0);
    }
  }

  if (!shouldAnimate) {
    state.mapBearing = 0;
    updateCompassRotation(0);
  }

  showToast('🧭 Carte réalignée au Nord (0°)', 'info');

  northZoomReenableTimer = setTimeout(() => {
    northZoomReenableTimer = null;
    isResettingMapNorth = false;
    if (state.map && !isMapRotated()) {
      state.mapBearing = 0;
      updateCompassRotation(0);
      if (state.map.doubleClickZoom && typeof state.map.doubleClickZoom.enable === 'function') {
        state.map.doubleClickZoom.enable();
      }
    }
  }, shouldAnimate ? 550 : 450);
}
window.resetMapNorth = resetMapNorth;

function initMapDoubleTapNorthReset() {
  const container = (state.map && typeof state.map.getContainer === 'function')
    ? state.map.getContainer()
    : null;
  if (!container || container.dataset.doubleTapNorthInit) return;
  container.dataset.doubleTapNorthInit = 'true';

  const isInteractiveMapUiTarget = (el) => {
    if (!el || typeof el.closest !== 'function') return false;
    return !!el.closest('.leaflet-control, .leaflet-popup, .leaflet-marker-icon, .map-fab-container, button, a, input, select, textarea');
  };

  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  let touchStartTime = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchMoved = false;
  let hadMultiTouch = false;
  let lastMultiTouchEndTime = 0;
  let ignoreGesture = false;

  container.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length > 1) {
      hadMultiTouch = true;
      isResettingMapNorth = false;
      lastTapTime = 0;
      return;
    }
    if (isInteractiveMapUiTarget(e.target)) {
      ignoreGesture = true;
      lastTapTime = 0;
      return;
    }
    const t = e.touches && e.touches[0];
    if (!t) return;
    ignoreGesture = false;
    touchMoved = false;
    touchStartTime = Date.now();
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 1) {
      hadMultiTouch = true;
      isResettingMapNorth = false;
      lastTapTime = 0;
      return;
    }
    if (touchMoved || ignoreGesture) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 20) {
      touchMoved = true;
    }
  }, { passive: true });

  container.addEventListener('touchcancel', () => {
    hadMultiTouch = false;
    touchMoved = true;
    ignoreGesture = false;
    lastTapTime = 0;
  }, { passive: true });

  container.addEventListener('touchend', (e) => {
    if (e.touches && e.touches.length > 0) {
      return;
    }
    if (hadMultiTouch) {
      hadMultiTouch = false;
      lastMultiTouchEndTime = Date.now();
      lastTapTime = 0;
      return;
    }
    if (ignoreGesture || touchMoved || isInteractiveMapUiTarget(e.target)) {
      ignoreGesture = false;
      lastTapTime = 0;
      return;
    }
    const now = Date.now();
    if (now - lastMultiTouchEndTime < 250 || now - touchStartTime > 300) {
      lastTapTime = 0;
      return;
    }
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const endX = t.clientX;
    const endY = t.clientY;

    // Si la carte est déjà orientée au Nord, préserver le double-tap zoom standard
    if (!isMapRotated()) {
      lastTapTime = 0;
      return;
    }

    if (lastTapTime > 0 && (now - lastTapTime) <= 350 && Math.hypot(endX - lastTapX, endY - lastTapY) <= 45) {
      lastTapTime = 0;
      if (e.cancelable) e.preventDefault();
      resetMapNorth();
    } else {
      lastTapTime = now;
      lastTapX = endX;
      lastTapY = endY;
    }
  }, { passive: false });
}
window.initMapDoubleTapNorthReset = initMapDoubleTapNorthReset;

// ============================================================================
// GESTION DE LA BOUSSOLE TRANSLUCIDE, DÉPLAÇABLE AVEC ZOOM CARTE ACTIF
// ============================================================================
let compassDragState = {
  currentX: 0,
  currentY: 0,
  pinchHandledTime: 0
};

function clampCompassDragPosition(rawX = compassDragState.currentX, rawY = compassDragState.currentY) {
  const card = document.getElementById('large-compass-card');
  const maxBoundX = Math.max(0, (window.innerWidth / 2) - 30);
  const maxBoundY = Math.max(0, (window.innerHeight / 2) - 40);
  const x = (typeof rawX === 'number' && !isNaN(rawX)) ? rawX : 0;
  const y = (typeof rawY === 'number' && !isNaN(rawY)) ? rawY : 0;
  compassDragState.currentX = Math.max(-maxBoundX, Math.min(maxBoundX, x));
  compassDragState.currentY = Math.max(-maxBoundY, Math.min(maxBoundY, y));
  if (card) {
    card.style.transform = `translate3d(${compassDragState.currentX}px, ${compassDragState.currentY}px, 0)`;
  }
}

function initLargeCompassInteractions() {
  const card = document.getElementById('large-compass-card');
  if (!card || card.dataset.interactionsInitialized) return;
  card.dataset.interactionsInitialized = 'true';

  window.addEventListener('resize', function() {
    const overlay = document.getElementById('large-compass-overlay');
    if (overlay && !overlay.classList.contains('hidden')) {
      clampCompassDragPosition();
    }
  });

  // --- 1. ZOOM CARTE VIA LA MOLETTE DE SOURIS SUR LA BOUSSOLE ---
  card.addEventListener('wheel', function(e) {
    e.preventDefault();
    e.stopPropagation();
    if (state.map) {
      if (e.deltaY < 0) {
        state.map.zoomIn();
      } else if (e.deltaY > 0) {
        state.map.zoomOut();
      }
    }
  }, { passive: false });

  // --- 2. DÉPLACEMENT & CLIC SOURIS (DESKTOP) ---
  let isMouseDragging = false;
  let mouseStartX = 0, mouseStartY = 0;
  let mouseStartTime = 0;
  let hasMouseMoved = false;

  card.addEventListener('mousedown', function(e) {
    if (e.target.closest('#close-large-compass-btn') || e.target.closest('#btn-reset-map-north')) {
      return;
    }
    isMouseDragging = true;
    hasMouseMoved = false;
    mouseStartTime = Date.now();
    mouseStartX = e.clientX - compassDragState.currentX;
    mouseStartY = e.clientY - compassDragState.currentY;
    card.classList.add('is-dragging');
    e.preventDefault();
  });

  window.addEventListener('mousemove', function(e) {
    if (!isMouseDragging) return;
    const rawX = e.clientX - mouseStartX;
    const rawY = e.clientY - mouseStartY;
    if (Math.hypot(rawX - compassDragState.currentX, rawY - compassDragState.currentY) > 5) {
      hasMouseMoved = true;
    }
    clampCompassDragPosition(rawX, rawY);
  });

  window.addEventListener('mouseup', function(e) {
    if (!isMouseDragging) return;
    isMouseDragging = false;
    card.classList.remove('is-dragging');
    // Si clic simple sans déplacement (< 5px et < 350ms), fermer la boussole
    if (!hasMouseMoved && (Date.now() - mouseStartTime < 350)) {
      if (!e.target.closest('#btn-reset-map-north')) {
        toggleLargeCompass(false);
      }
    }
  });

  // --- 3. DÉPLACEMENT (1 DOIGT), PINCH-TO-ZOOM CARTE (2 DOIGTS) ET FERMETURE AU TAP TACTILE ---
  let touchStartX = 0, touchStartY = 0;
  let isTouchDragging = false;
  let hasTouchMoved = false;
  let touchStartTime = 0;
  let initialPinchDistance = null;

  card.addEventListener('touchstart', function(e) {
    if (e.target.closest('#close-large-compass-btn') || e.target.closest('#btn-reset-map-north')) {
      return;
    }
    if (e.touches.length === 1) {
      isTouchDragging = true;
      hasTouchMoved = false;
      touchStartTime = Date.now();
      initialPinchDistance = null;
      touchStartX = e.touches[0].clientX - compassDragState.currentX;
      touchStartY = e.touches[0].clientY - compassDragState.currentY;
      card.classList.add('is-dragging');
    } else if (e.touches.length === 2) {
      // Deux doigts : geste de zoom / dézoom de la carte sous la boussole
      isTouchDragging = false;
      hasTouchMoved = true;
      card.classList.remove('is-dragging');
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      initialPinchDistance = Math.hypot(dx, dy);
    }
  }, { passive: false });

  card.addEventListener('touchmove', function(e) {
    if (e.touches.length === 1 && isTouchDragging) {
      e.preventDefault();
      const rawX = e.touches[0].clientX - touchStartX;
      const rawY = e.touches[0].clientY - touchStartY;
      if (Math.hypot(rawX - compassDragState.currentX, rawY - compassDragState.currentY) > 5) {
        hasTouchMoved = true;
      }
      clampCompassDragPosition(rawX, rawY);
    } else if (e.touches.length === 2 && initialPinchDistance) {
      // Zoom / Dézoom Leaflet dynamique
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDistance = Math.hypot(dx, dy);
      const delta = currentDistance - initialPinchDistance;

      const now = Date.now();
      if (now - (compassDragState.pinchHandledTime || 0) > 150) {
        if (delta > 22 && state.map) {
          state.map.zoomIn();
          initialPinchDistance = currentDistance;
          compassDragState.pinchHandledTime = now;
        } else if (delta < -22 && state.map) {
          state.map.zoomOut();
          initialPinchDistance = currentDistance;
          compassDragState.pinchHandledTime = now;
        }
      }
    }
  }, { passive: false });

  card.addEventListener('touchend', function(e) {
    if (e.touches.length === 0) {
      const wasDragging = isTouchDragging;
      isTouchDragging = false;
      initialPinchDistance = null;
      card.classList.remove('is-dragging');
      // Si tap simple sans déplacement (< 5px et < 350ms), fermer la boussole sans propager un clic fantôme sur la carte
      if (wasDragging && !hasTouchMoved && (Date.now() - touchStartTime < 350)) {
        if (!e.target.closest('#btn-reset-map-north')) {
          if (e.cancelable) e.preventDefault();
          toggleLargeCompass(false);
        }
      }
    } else if (e.touches.length === 1) {
      isTouchDragging = true;
      hasTouchMoved = true;
      initialPinchDistance = null;
      touchStartX = e.touches[0].clientX - compassDragState.currentX;
      touchStartY = e.touches[0].clientY - compassDragState.currentY;
    }
  });
}
window.initLargeCompassInteractions = initLargeCompassInteractions;

function toggleLargeCompass(forceShow) {
  const overlay = document.getElementById('large-compass-overlay');
  if (!overlay) return;
  const isCurrentlyHidden = overlay.classList.contains('hidden');
  const show = (forceShow !== undefined) ? forceShow : isCurrentlyHidden;

  if (show) {
    overlay.classList.remove('hidden');
    initLargeCompassInteractions();
    clampCompassDragPosition();
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function' && !compassPermissionGranted) {
      DeviceOrientationEvent.requestPermission().then(response => {
        if (response === 'granted') {
          compassPermissionGranted = true;
          initCompassListener();
        }
      }).catch(() => {});
    } else {
      initCompassListener();
    }
    const currentBearing = (state.map && typeof state.map.getBearing === 'function') ? state.map.getBearing() : (state.mapBearing || 0);
    updateCompassRotation(currentBearing);
  } else {
    overlay.classList.add('hidden');
    stopCompassListener();
    if (state.compassSource === 'magnetometer' || state.compassSource === 'relative') {
      state.compassHeading = null;
      state.compassSource = null;
    }
    const currentBearing = (state.map && typeof state.map.getBearing === 'function') ? state.map.getBearing() : (state.mapBearing || 0);
    updateCompassRotation(currentBearing);
  }
}
window.toggleLargeCompass = toggleLargeCompass;

function updateCompassDisplay(heading, source = 'magnetometer') {
  if (typeof heading !== 'number' || isNaN(heading)) return;
  const normHeading = normalizeRoundedHeading(heading);
  state.compassHeading = normHeading;
  state.compassSource = source || 'magnetometer';

  if (compassNoSensorTimer && state.compassSource !== 'map') {
    clearTimeout(compassNoSensorTimer);
    compassNoSensorTimer = null;
  }

  // Si la carte n'est pas tournée par deux doigts, la petite et la grande boussole suivent le cap du téléphone
  if (!isMapRotated()) {
    const icon = document.getElementById('compass-fab-icon');
    const largeNeedle = document.getElementById('large-compass-needle');
    applyCompassTransform(icon, -normHeading, false);
    applyCompassTransform(largeNeedle, -normHeading, true);

    const capVal = document.getElementById('large-compass-cap-val');
    if (capVal) {
      const card = getCardinalDirection(normHeading);
      const prefix = state.compassSource === 'relative' ? 'CAP REL.' : 'CAP';
      capVal.textContent = `${prefix} ${normHeading}° • ${card}`;
    }
    const subText = document.getElementById('large-compass-sub-text');
    if (subText) {
      if (state.compassSource === 'magnetometer') {
        subText.textContent = 'Magnétomètre • Pointe rouge = Nord';
      } else if (state.compassSource === 'relative') {
        subText.textContent = 'Capteur relatif (non calibré Nord)';
      } else if (state.compassSource === 'gps') {
        subText.textContent = 'Cap GPS (marche) • Pointe rouge = Nord';
      } else {
        subText.textContent = 'Pointe rouge = Nord ↑';
      }
    }
  }
}
window.updateCompassDisplay = updateCompassDisplay;

function toggleMapCompass() {
  // Clic sur la petite boussole : afficher / masquer la grande boussole transparente détaillée
  toggleLargeCompass();
}
window.toggleMapCompass = toggleMapCompass;
window.toggleLargeCompass = toggleLargeCompass;
window.resetMapNorth = resetMapNorth;
window.updateCompassRotation = updateCompassRotation;
window.normalizeAngle360 = normalizeAngle360;
window.normalizeRoundedHeading = normalizeRoundedHeading;
window.angularDiffDeg = angularDiffDeg;
window.computeShortestCumulativeAngle = computeShortestCumulativeAngle;
window.computeCompassHeadingFromOrientation = computeCompassHeadingFromOrientation;
window.getScreenOrientationAngle = getScreenOrientationAngle;
window.clampCompassDragPosition = clampCompassDragPosition;

// ============================================================================
// GESTIONNAIRE DES REPÈRES & WAYPOINTS SUR LA CARTE (PARKING, SOURCE, DANGER...)
// ============================================================================
let pendingWaypointCoords = null;
let selectedWptIcon = '🅿️';
let selectedWptName = 'Parking';

function getAllWaypoints() {
  const userWpts = Array.isArray(state.waypoints)
    ? state.waypoints.map(w => ({ ...w, source: w.source || 'user' }))
    : [];
  const gpxWpts = [];
  if (Array.isArray(state.tracks)) {
    state.tracks.forEach(t => {
      if (t && t.visible !== false && Array.isArray(t.waypoints)) {
        t.waypoints.forEach(w => {
          gpxWpts.push({
            ...w,
            source: 'gpx',
            trackId: w.trackId || t.id,
            trackName: w.trackName || t.name
          });
        });
      }
    });
  }
  return [...userWpts, ...gpxWpts];
}
window.getAllWaypoints = getAllWaypoints;

function updateWaypointToggleButtonUI() {
  const btn = document.getElementById('btn-poi-wp');
  const badge = document.getElementById('badge-poi-wp');
  const count = getAllWaypoints().length;
  const isActive = (state.waypointsVisible !== false) && count > 0;

  if (btn) {
    btn.classList.toggle('poi-quick-btn-active-wp', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
  if (badge) {
    if (count > 0) {
      badge.classList.remove('hidden');
      badge.textContent = String(count);
    } else {
      badge.classList.add('hidden');
      badge.textContent = '';
    }
  }
}
window.updateWaypointToggleButtonUI = updateWaypointToggleButtonUI;

function toggleWaypointsVisibility() {
  const allWpts = getAllWaypoints();
  if (allWpts.length === 0) {
    state.waypointsVisible = true;
    updateWaypointToggleButtonUI();
    showToast('📍 Aucun waypoint disponible (importez un GPX avec waypoints ou créez un repère 📍)', 'info');
    return;
  }

  state.waypointsVisible = (state.waypointsVisible === false);
  renderAllWaypoints();

  if (state.waypointsVisible) {
    showToast(`📍 ${allWpts.length} waypoint(s) affiché(s)`, 'success');
  } else {
    showToast(`📍 Waypoints masqués (${allWpts.length})`, 'info');
  }
}
window.toggleWaypointsVisibility = toggleWaypointsVisibility;

function loadWaypointsFromStorage() {
  try {
    const raw = localStorage.getItem(`rando_waypoints_${state.roomCode}`);
    if (raw) {
      state.waypoints = JSON.parse(raw) || [];
    }
  } catch (e) {
    console.warn('[Waypoints] Erreur chargement:', e);
  }
  renderAllWaypoints();
}
window.loadWaypointsFromStorage = loadWaypointsFromStorage;

function saveWaypointsToStorage() {
  try {
    localStorage.setItem(`rando_waypoints_${state.roomCode}`, JSON.stringify(state.waypoints));
  } catch (e) {}
}
window.saveWaypointsToStorage = saveWaypointsToStorage;

function resolvePendingWaypointPosition() {
  if (pendingWaypointCoords && typeof pendingWaypointCoords.lat === 'number' && !isNaN(pendingWaypointCoords.lat) &&
      typeof pendingWaypointCoords.lon === 'number' && !isNaN(pendingWaypointCoords.lon)) {
    return {
      lat: pendingWaypointCoords.lat,
      lon: pendingWaypointCoords.lon,
      ele: pendingWaypointCoords.ele || 0,
      sourceLabel: '📍 Point sélectionné sur la carte'
    };
  }
  if (typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon)) {
    return {
      lat: state.myUser.lat,
      lon: state.myUser.lon,
      ele: state.myUser.ele || 0,
      sourceLabel: '📍 Ma position GPS actuelle'
    };
  }
  if (state.map) {
    const center = state.map.getCenter();
    return {
      lat: center.lat,
      lon: center.lng,
      ele: 0,
      sourceLabel: '📍 Centre actuel de la carte'
    };
  }
  return null;
}

function updateWaypointModalCoords() {
  const pos = resolvePendingWaypointPosition();
  const srcEl = document.getElementById('wpt-coords-source');
  const altEl = document.getElementById('wpt-coords-alt');
  const cityEl = document.getElementById('wpt-coords-city');
  const ddEl = document.getElementById('wpt-coords-dd');
  const dmsEl = document.getElementById('wpt-coords-dms');
  const utmEl = document.getElementById('wpt-coords-utm');

  if (!ddEl) return;
  if (pos) {
    if (srcEl) srcEl.textContent = pos.sourceLabel;
    if (altEl) altEl.textContent = pos.ele ? `Alt: ${Math.round(pos.ele)} m` : '';
    ddEl.textContent = formatDD(pos.lat, pos.lon);
    if (dmsEl) dmsEl.textContent = formatDMS(pos.lat, pos.lon);
    if (utmEl) utmEl.textContent = formatUTM(pos.lat, pos.lon);
    if (cityEl) {
      cityEl.textContent = 'Recherche...';
      fetchCityName(pos.lat, pos.lon).then(city => {
        if (cityEl) cityEl.textContent = city || 'Inconnue';
      });
    }
  } else {
    if (srcEl) srcEl.textContent = '📍 Coordonnées du repère';
    if (altEl) altEl.textContent = '';
    if (cityEl) cityEl.textContent = '--';
    ddEl.textContent = 'Position non disponible';
    if (dmsEl) dmsEl.textContent = '--';
    if (utmEl) utmEl.textContent = '--';
  }
}
window.updateWaypointModalCoords = updateWaypointModalCoords;

function openWaypointModal(customCoords) {
  pendingWaypointCoords = customCoords || null;
  const modal = document.getElementById('waypoint-modal');
  if (!modal) return;

  const nameInput = document.getElementById('wpt-name-input');
  if (nameInput) {
    nameInput.value = selectedWptName || 'Parking';
  }

  setupWptIconButtons();
  updateWaypointModalCoords();

  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  pushModalState('waypoint-modal');
  if (nameInput) setTimeout(() => nameInput.focus(), 150);
}
window.openWaypointModal = openWaypointModal;

function closeWaypointModal() {
  const modal = document.getElementById('waypoint-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  pendingWaypointCoords = null;
}
window.closeWaypointModal = closeWaypointModal;

function setupWptIconButtons() {
  document.querySelectorAll('.wpt-icon-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.wpt-icon-btn').forEach(b => {
        b.classList.remove('border-amber-500', 'bg-slate-750');
        b.classList.add('border-slate-700');
      });
      btn.classList.add('border-amber-500', 'bg-slate-750');
      btn.classList.remove('border-slate-700');
      selectedWptIcon = btn.getAttribute('data-icon') || '📍';
      selectedWptName = btn.getAttribute('data-name') || 'Repère';
      const nameInput = document.getElementById('wpt-name-input');
      if (nameInput && (!nameInput.value || ['Parking', 'Source', 'Pique-nique', 'Pause', 'Danger', 'Bivouac', 'Sommet', 'Forêt', 'Repère'].includes(nameInput.value))) {
        nameInput.value = selectedWptName;
      }
    };
  });
}
window.setupWptIconButtons = setupWptIconButtons;

function saveWaypointFromModal() {
  const nameInput = document.getElementById('wpt-name-input');
  const name = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : (selectedWptName || 'Repère');
  const share = document.getElementById('wpt-share-checkbox')?.checked ?? true;

  const pos = resolvePendingWaypointPosition();
  if (!pos) {
    alert('Impossible de déterminer la position du repère. Touchez la carte ou activez le GPS.');
    return;
  }

  const cityEl = document.getElementById('wpt-coords-city');
  let city = (cityEl && cityEl.textContent && !cityEl.textContent.includes('...')) ? cityEl.textContent.trim() : '';
  if (city === 'France' || city === 'Espagne' || city === 'Suisse' || city === 'Royaume-Uni' || city === 'Zone internationale' || city === '--' || city === 'Inconnue') {
    city = '';
  }

  const wpt = {
    id: 'wpt_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    name: name,
    icon: selectedWptIcon || '📍',
    lat: Number(pos.lat.toFixed(6)),
    lon: Number(pos.lon.toFixed(6)),
    ele: Math.round(pos.ele || 0),
    cityName: city,
    author: state.myUser.name || 'Randonneur',
    authorId: state.myUser.id,
    time: Date.now()
  };

  state.waypoints.push(wpt);
  saveWaypointsToStorage();
  state.waypointsVisible = true;
  renderAllWaypoints();
  closeWaypointModal();

  if (share) {
    publishMessage({
      type: 'share_waypoint',
      waypoint: wpt
    });
  }

  showToast(`📍 Repère "${wpt.name}" enregistré !`, 'success');
}
window.saveWaypointFromModal = saveWaypointFromModal;

function copyWaypointCoords(wptId) {
  const wpt = getAllWaypoints().find(w => w.id === wptId);
  if (!wpt) return;
  const cityLine = wpt.cityName ? `\nCommune : ${wpt.cityName}` : '';
  const altLine = (typeof wpt.ele === 'number' && wpt.ele > 0) ? `\nAltitude : ${Math.round(wpt.ele)} m` : '';
  const textToCopy = `${wpt.icon || '📍'} ${wpt.name}${cityLine}\nGPS (DD) : ${formatDD(wpt.lat, wpt.lon)}\nGPS (DMS) : ${formatDMS(wpt.lat, wpt.lon)}\nUTM : ${formatUTM(wpt.lat, wpt.lon)}${altLine}`;
  copyToClipboard(textToCopy, '📋 Coordonnées GPS & UTM du repère copiées !', 'Coordonnées du repère :');
}
window.copyWaypointCoords = copyWaypointCoords;

function renderWaypointMarker(wpt) {
  if (!state.map || state.waypointsVisible === false || !wpt || typeof wpt.lat !== 'number' || typeof wpt.lon !== 'number') return;

  if (state.waypointLayers.has(wpt.id)) {
    try { state.map.removeLayer(state.waypointLayers.get(wpt.id)); } catch (e) {}
  }

  const isGpxWpt = (wpt.source === 'gpx');

  const iconHtml = `
    <div class="waypoint-map-marker">
      <div style="font-size: 26px; line-height: 1; filter: drop-shadow(0 4px 6px rgba(0,0,0,0.6));">${wpt.icon || '📍'}</div>
      <div class="waypoint-badge${isGpxWpt ? ' waypoint-badge-gpx' : ''}">${escapeHtml(wpt.name)}</div>
    </div>
  `;

  const customIcon = L.divIcon({
    html: iconHtml,
    className: 'custom-wpt-marker',
    iconSize: [80, 50],
    iconAnchor: [40, 25]
  });

  const marker = L.marker([wpt.lat, wpt.lon], { icon: customIcon, zIndexOffset: 500 });

  marker.on('click', () => {
    if (wpt.cityName === 'France' || wpt.cityName === 'Espagne' || wpt.cityName === 'Suisse' || wpt.cityName === 'Royaume-Uni' || wpt.cityName === 'Zone internationale') {
      wpt.cityName = null;
    }
    let distStr = '';
    if (typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat)) {
      const d = calculateDistance(state.myUser.lat, state.myUser.lon, wpt.lat, wpt.lon);
      distStr = `<span class="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/40 text-[11px]">📏 ${d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(2) + ' km'}</span>`;
    }
    const altBadge = (typeof wpt.ele === 'number' && wpt.ele > 0)
      ? `<span class="px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 font-bold border border-slate-700 text-[11px]">⛰️ ${Math.round(wpt.ele)} m</span>`
      : '';
    const ddStr = formatDD(wpt.lat, wpt.lon);
    const dmsStr = formatDMS(wpt.lat, wpt.lon);
    const utmStr = formatUTM(wpt.lat, wpt.lon);
    const subtitle = isGpxWpt
      ? `Waypoint GPX • ${escapeHtml(wpt.trackName || 'Parcours')}`
      : `Créé par ${escapeHtml(wpt.author || 'Randonneur')}`;
    const descBlock = wpt.desc
      ? `<div class="rounded-xl bg-slate-900/90 border border-slate-700/80 px-2.5 py-2 text-[11px] text-slate-200 leading-snug break-words">${escapeHtml(wpt.desc)}</div>`
      : '';
    const actionsBlock = isGpxWpt
      ? `<div class="pt-0.5">
           <button type="button" onclick="copyWaypointCoords('${wpt.id}')" class="w-full py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-emerald-300 border border-emerald-500/40 font-black text-xs cursor-pointer active:scale-95 transition">
             📋 Copier GPS
           </button>
         </div>`
      : `<div class="grid grid-cols-2 gap-1.5 pt-0.5">
           <button type="button" onclick="copyWaypointCoords('${wpt.id}')" class="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-emerald-300 border border-emerald-500/40 font-black text-xs cursor-pointer active:scale-95 transition">
             📋 Copier GPS
           </button>
           <button type="button" onclick="deleteWaypoint('${wpt.id}')" class="py-2 px-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs cursor-pointer active:scale-95 transition">
             🗑️ Supprimer
           </button>
         </div>`;

    const popupContent = `
      <div class="space-y-2.5 text-slate-100 select-text" style="min-width: 240px;">
        <div class="flex items-center gap-2 pb-2 border-b border-slate-700/80 pr-7">
          <span class="text-2xl leading-none shrink-0">${wpt.icon || '📍'}</span>
          <div class="min-w-0 flex-1">
            <div class="font-black text-base text-white leading-tight break-words">${escapeHtml(wpt.name)}</div>
            <div class="text-[11px] text-slate-400 font-semibold mt-0.5">${subtitle}</div>
          </div>
        </div>
        ${(distStr || altBadge) ? `<div class="flex flex-wrap items-center gap-1.5">${distStr}${altBadge}</div>` : ''}
        ${descBlock}
        <div class="rounded-2xl bg-slate-950/90 border border-emerald-500/40 p-2.5 space-y-1 text-xs font-mono">
          <div class="flex items-baseline justify-between gap-2 text-sky-300 font-sans">
            <span class="text-[10px] font-black uppercase text-slate-400 shrink-0">Ville :</span>
            <span class="font-bold text-right select-all" id="wpt-popup-city-${wpt.id}">${wpt.cityName || 'Chargement...'}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DD) :</span>
            <span class="font-bold text-white text-right select-all">${ddStr}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DMS) :</span>
            <span class="font-bold text-emerald-300 text-right select-all">${dmsStr}</span>
          </div>
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">UTM :</span>
            <span class="font-bold text-amber-300 text-right select-all">${utmStr}</span>
          </div>
        </div>
        ${actionsBlock}
      </div>
    `;
    marker.bindPopup(popupContent).openPopup();

    if (!wpt.cityName || wpt.cityName === 'France' || wpt.cityName === 'Espagne' || wpt.cityName === 'Suisse' || wpt.cityName === 'Royaume-Uni' || wpt.cityName === 'Zone internationale') {
      wpt.cityName = null;
      fetchCityName(wpt.lat, wpt.lon).then(city => {
        if (city) {
          wpt.cityName = city;
          const el = document.getElementById('wpt-popup-city-' + wpt.id);
          if (el) el.textContent = city;
        }
      });
    }
  });

  marker.addTo(state.map);
  state.waypointLayers.set(wpt.id, marker);
}
window.renderWaypointMarker = renderWaypointMarker;

function renderAllWaypoints() {
  if (!state.map) {
    updateWaypointToggleButtonUI();
    return;
  }
  state.waypointLayers.forEach(l => {
    try { state.map.removeLayer(l); } catch(e) {}
  });
  state.waypointLayers.clear();

  if (state.waypointsVisible !== false) {
    getAllWaypoints().forEach(wpt => renderWaypointMarker(wpt));
  }
  updateWaypointToggleButtonUI();
}
window.renderAllWaypoints = renderAllWaypoints;

function deleteWaypoint(wptId) {
  if (!confirm('Voulez-vous supprimer ce repère ?')) return;

  state.waypoints = state.waypoints.filter(w => w.id !== wptId);
  if (state.waypointLayers.has(wptId)) {
    try { state.map.removeLayer(state.waypointLayers.get(wptId)); } catch(e) {}
    state.waypointLayers.delete(wptId);
  }
  saveWaypointsToStorage();
  updateWaypointToggleButtonUI();

  publishMessage({
    type: 'delete_waypoint',
    waypointId: wptId
  });

  showToast('🗑️ Repère supprimé', 'info');
}
window.deleteWaypoint = deleteWaypoint;

// ============================================================================
// ACTUALISATION MANUELLE DE LA LISTE DES PARTICIPANTS
// ============================================================================
function refreshParticipantsList() {
  const now = Date.now();
  let purged = 0;
  state.otherUsers.forEach((u, id) => {
    if (now - (u.lastSeen || 0) > 10 * 60 * 1000) {
      removeUserMarker(id);
      state.otherUsers.delete(id);
      purged++;
    }
  });

  publishMessage({
    type: 'request_presence',
    from: state.myUser.id,
    user: state.myUser
  });

  renderUsersList();
  showToast(purged > 0 ? `🔄 Liste actualisée (${purged} inactif(s) retiré(s))` : '🔄 Liste actualisée, signal envoyé', 'info');
}
window.refreshParticipantsList = refreshParticipantsList;

// ============================================================================
// DÉMARRAGE DE L'APPLICATION (BOOTSTRAP DEFENSIVE & ROBUSTE)
// ============================================================================
function bootApp() {
  console.log('[RandoTracker] Démarrage du système...');
  try { initPWA(); } catch(e) { console.error('[Init PWA]', e); }
  try { initMap(); } catch(e) { console.error('[Init Map]', e); }
  try { initUserRole(); } catch(e) { console.error('[Init UserRole]', e); }
  try { loadUserProfile(); } catch(e) { console.error('[Init UserProfile]', e); }
  try { setupEventListeners(); } catch(e) { console.error('[Init EventListeners]', e); }
  try { initRealtimeSync(); } catch(e) { console.error('[Init RealtimeSync]', e); }
  try { syncNativeAndroidSession(); } catch(e) { console.error('[Init AndroidBridge]', e); }
  try { initPixelSanctuaryGuardians(); } catch(e) { console.error('[Init PixelGuardians]', e); }
  try { initAllDraggableModals(); } catch(e) { console.error('[Init DraggableModals]', e); }
  try {
    const vEl = document.getElementById('header-app-version');
    if (vEl) {
      if (window.AndroidBridge && typeof window.AndroidBridge.getVersionName === 'function') {
        vEl.textContent = 'v' + window.AndroidBridge.getVersionName().split(' ')[0];
      } else {
        vEl.textContent = 'v1.4.28';
      }
    }
  } catch(e) {}

  // Ancrage initial robuste dans l'historique pour empêcher tout swipe-back destructif
  try {
    history.replaceState({ randoMain: true }, '', window.location.href);
    history.pushState({ randoMain: true }, '', window.location.href);
  } catch (e) {}

  try { createOrUpdateUserMarker(state.myUser); } catch(e) { console.error('[Init UserMarker]', e); }
  try { loadSavedOtherUsersFromStorage(); } catch(e) { console.error('[Init SavedUsers]', e); }
  try { loadWaypointsFromStorage(); } catch(e) { console.error('[Init Waypoints]', e); }
  try { loadRecordedTrackFromStorage(); } catch(e) { console.error('[Init RecordedTrack]', e); }
  try { syncNativeRecordedPoints(); } catch(e) { console.error('[Init NativeRecordedPoints]', e); }
  try { loadBatteryHistoryFromStorage(); } catch(e) { console.error('[Init BatteryHistory]', e); }
  const largeCompassInitEl = document.getElementById('large-compass-overlay');
  if (largeCompassInitEl && !largeCompassInitEl.classList.contains('hidden')) {
    try { initCompassListener(); } catch(e) { console.error('[Init Compass]', e); }
  }
  try { deduplicateUsersByName(); } catch(e) { console.error('[Init Deduplicate]', e); }
  try { loadAnnouncementHistoryFromStorage(); } catch(e) { console.error('[Init Announcements]', e); }
  try { renderUsersList(); } catch(e) { console.error('[Init UsersList]', e); }

  // CHARGEMENT DE LA SESSION PERSISTANTE (SI RANDONNÉE EN COURS < 8H/24H)
  try {
    const hasRestored = loadHikeSessionFromStorage();
    if (!hasRestored) {
      renderQuickTracksBar();
    }
  } catch(e) { console.error('[Init HikeSession]', e); }

  try {
    startHeartbeat();
    setInterval(cleanStaleUsers, 10000); // Surveillance toutes les 10s
  } catch(e) { console.error('[Init Heartbeat]', e); }

  try {
    if (window.lucide && lucide.createIcons) {
      lucide.createIcons();
    }
  } catch(e) { console.error('[Init Lucide]', e); }

  try { ensureBarsVisible(); } catch(e) { console.error('[Init EnsureBars]', e); }
  try { updatePocketModeButtonVisibility(); } catch(e) { console.error('[Init PocketButton]', e); }

  // Retries garantis pour le rendu des icônes Lucide et le recalcul géométrique de Leaflet
  setTimeout(() => {
    try {
      if (window.lucide && lucide.createIcons) lucide.createIcons();
      if (state.map) state.map.invalidateSize();
    } catch(e) {}
  }, 150);

  setTimeout(() => {
    try {
      if (window.lucide && lucide.createIcons) lucide.createIcons();
      if (state.map) state.map.invalidateSize();
    } catch(e) {}
  }, 600);

  // Initialisation Service Worker et Notifications
  try {
    initServiceWorkerNotificationListener();
    checkPendingNotification();
  } catch(e) { console.error('[Init SW/Notif]', e); }

  // DÉMARRAGE DIRECT GPS SANS MODALE BLOQUANTE
  try {
    if (navigator.geolocation) {
      console.log('[GPS] Démarrage automatique de la géolocalisation...');
      startGpsWatch(true);
    }
    checkAndDisplayAppOpenAd();
  } catch(e) { console.error('[Init GPS]', e); }

  // Invite automatique douce pour la batterie non restreinte sur Android si nécessaire
  setTimeout(() => {
    try { autoPromptBatteryOptimizationIfNeeded(); } catch (e) {}
  }, 1600);

  // Vérification douce d'une nouvelle version publiée sur Google Play (Android natif uniquement)
  setTimeout(() => {
    try { checkPlayStoreUpdateAvailable(); } catch (e) {}
  }, 3200);
}

function checkPendingNotification() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('open_announcement') || urlParams.has('notif')) {
      const lastAnn = localStorage.getItem('rando_last_announcement');
      if (lastAnn) {
        const parsed = JSON.parse(lastAnn);
        const notifKey = 'notif_opened_' + (parsed.timestamp || 0);
        if (!sessionStorage.getItem(notifKey)) {
          sessionStorage.setItem(notifKey, '1');
          if (Date.now() - (parsed.timestamp || 0) < 30 * 60 * 1000) { // < 30 min
            setTimeout(() => {
              handleReceivedAnnouncement(parsed);
            }, 350);
          }
        }
      }
      // Nettoyer l'URL proprement sans recharger
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    }
  } catch (e) {
    console.warn('[Check Pending Notif]', e);
  }
}

function initServiceWorkerNotificationListener() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'NOTIFICATION_CLICKED') {
        const d = event.data.data;
        if (d && (d.text || d.body)) {
          handleReceivedAnnouncement({
            author: d.author || event.data.title || 'Message du Groupe',
            role: d.role || 'Randonneur',
            icon: d.icon || '📢',
            color: d.color || '#059669',
            text: d.text || d.body,
            lat: d.lat,
            lon: d.lon,
            ele: d.ele,
            timestamp: d.timestamp || Date.now()
          });
        } else if (event.data.body) {
          handleReceivedAnnouncement({
            author: event.data.title || 'Message du Groupe',
            role: 'Randonneur',
            icon: '📢',
            color: '#059669',
            text: event.data.body,
            timestamp: Date.now()
          });
        }
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}

// ============================================================================
// GESTION DE L'HISTORIQUE & PROTECTION ANTI-DISPARITION / SWIPE-BACK (ANDROID / PIXEL)
// ============================================================================
function pushModalState(modalId) {
  try {
    history.pushState({ modal: modalId, randoTracker: true }, '');
  } catch (e) {}
  const el = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
  if (el) {
    bringWindowToFront(el);
  }
}

function isAnyModalOrDrawerOpen() {
  const modals = [
    'invite-modal', 'announcement-modal', 'received-announcement-modal',
    'tracks-modal', 'layer-modal', 'room-modal', 'profile-modal', 'about-modal',
    'emergency-modal', 'onboarding-modal', 'app-open-ad-modal', 'user-detail-modal',
    'qr-scan-modal', 'name-prompt-modal', 'logs-modal', 'confirm-modal', 'pocket-mode-overlay'
  ];
  for (const id of modals) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return true;
  }
  const usersPanel = document.getElementById('users-panel');
  if (usersPanel && !usersPanel.classList.contains('drawer-closed') && usersPanel.classList.contains('drawer-open')) return true;
  const eleDrawer = document.getElementById('elevation-drawer');
  if (eleDrawer && !eleDrawer.classList.contains('hidden')) return true;
  return false;
}

function closeAllModalsAndDrawers() {
  closeAllDrawers();
  closeEmergencyModal();
  closeAppOpenAd();
  closeQrScanner();
  closeNamePromptModal();
  closeUserDetailModal();
  if (typeof closeConfirmModal === 'function') closeConfirmModal(false);
  if (typeof closeLogsModal === 'function') closeLogsModal();
  exitPocketMode();
  const modals = [
    'invite-modal', 'announcement-modal', 'received-announcement-modal',
    'tracks-modal', 'layer-modal', 'room-modal', 'profile-modal', 'about-modal',
    'elevation-drawer', 'onboarding-modal', 'app-open-ad-modal', 'user-detail-modal',
    'qr-scan-modal', 'name-prompt-modal', 'logs-modal', 'confirm-modal', 'pocket-mode-overlay'
  ];
  modals.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('hidden');
      el.style.display = 'none';
    }
  });
  if (state.map) {
    setTimeout(() => state.map.invalidateSize(), 120);
  }
  ensureBarsVisible();
}

let lastBackPressTime = 0;

function handleNativeBackPress() {
  if (isAnyModalOrDrawerOpen()) {
    closeAllModalsAndDrawers();
    ensureBarsVisible();
    return true;
  }

  const now = Date.now();
  if (now - lastBackPressTime < 2500) {
    // Deuxième appui consécutif sur Retour -> Demande de fermeture réelle
    stopTrackingAndExitApp();
    return true;
  }

  lastBackPressTime = now;
  showToast("Appuyez à nouveau sur Retour pour quitter", "info");
  ensureBarsVisible();
  return false;
}

// Interception des gestes retour (swipe gauche-droite sur Pixel/Samsung ou bouton retour système)
window.addEventListener('popstate', (e) => {
  if (isAnyModalOrDrawerOpen()) {
    closeAllModalsAndDrawers();
  }
  try {
    history.pushState({ randoMain: true }, '', window.location.href);
  } catch (err) {}
  ensureBarsVisible();
});

window.handleNativeBackPress = handleNativeBackPress;

// EXPORTS GLOBAUX WINDOW (Sécurité d'appel pour tous les boutons HTML inline)
window.toggleEmergencyModal = toggleEmergencyModal;
window.openEmergencyModal = openEmergencyModal;
window.closeEmergencyModal = closeEmergencyModal;
window.renderEmergencyActionsPad = renderEmergencyActionsPad;
window.initiateEmergencyCall = initiateEmergencyCall;
window.notifyEmergencyCallTriggered = notifyEmergencyCallTriggered;
window.dismissEmergencyCallBanner = dismissEmergencyCallBanner;
window.closeProfileModal = closeProfileModal;
window.onNavGpsClick = onNavGpsClick;
window.onNavTracesClick = onNavTracesClick;
window.toggleUsersDrawer = toggleUsersDrawer;
window.closeAllDrawers = closeAllDrawers;
window.openTracksModal = openTracksModal;
window.closeTracksModal = closeTracksModal;
window.openLayerModal = openLayerModal;
window.closeLayerModal = closeLayerModal;
window.openInviteModal = openInviteModal;
window.closeInviteModal = () => { const m = document.getElementById('invite-modal'); if (m) m.classList.add('hidden'); };
window.openAnnouncementModal = openAnnouncementModal;
window.closeAnnouncementModal = closeAnnouncementModal;
window.openElevationDrawer = openElevationDrawer;
window.closeElevationDrawer = closeElevationDrawer;
window.toggleElevationFullscreen = toggleElevationFullscreen;
window.zoomInElevation = zoomInElevation;
window.zoomOutElevation = zoomOutElevation;
window.resetElevationZoom = resetElevationZoom;
window.panElevation = panElevation;
window.fitMapToZoomedSection = fitMapToZoomedSection;
window.handleElevationMinimapClick = handleElevationMinimapClick;
window.renderElevationChart = renderElevationChart;
window.getUserProgressOnTrack = getUserProgressOnTrack;
window.setTrackColor = setTrackColor;
window.cycleTrackColor = cycleTrackColor;
window.ensureBarsVisible = ensureBarsVisible;
window.bringWindowToFront = bringWindowToFront;
window.showConfirmDialog = showConfirmDialog;
window.closeConfirmModal = closeConfirmModal;
window.deleteParticipant = deleteParticipant;
window.clearOnlyParticipants = clearOnlyParticipants;
window.clearHikeSession = clearHikeSession;
window.fitAllTracks = fitAllTracks;
window.copyEmergencyGpsCoords = copyEmergencyGpsCoords;
window.toggleGroupSosAlert = toggleGroupSosAlert;
window.setBaseLayer = setBaseLayer;
window.centerOnUser = centerOnUser;
window.applyUiScale = applyUiScale;
window.loadSavedUiScale = loadSavedUiScale;
window.getMyGpsString = getMyGpsString;
window.insertGpsInCustomAnnouncement = insertGpsInCustomAnnouncement;
window.clearAnnouncementHistory = clearAnnouncementHistory;
window.centerOnCoords = centerOnCoords;
window.renderAnnouncementHistory = renderAnnouncementHistory;
window.loadAnnouncementHistoryFromStorage = loadAnnouncementHistoryFromStorage;
window.saveAnnouncementHistoryToStorage = saveAnnouncementHistoryToStorage;
window.pushModalState = pushModalState;
window.makeEmergencyCall = makeEmergencyCall;
window.sendEmergencySms = sendEmergencySms;
window.sendGpsNotification = sendGpsNotification;
window.switchEmergencyTab = switchEmergencyTab;
window.dialerAppend = dialerAppend;
window.dialerBackspace = dialerBackspace;
window.dialerClear = dialerClear;
window.dialerSetNumber = dialerSetNumber;
window.dialerCall = dialerCall;
window.dialerSms = dialerSms;
window.isAnyModalOrDrawerOpen = isAnyModalOrDrawerOpen;
window.closeAllModalsAndDrawers = closeAllModalsAndDrawers;
window.makePopupDraggable = makePopupDraggable;
window.makeModalDraggable = makeModalDraggable;
window.makeElementPinchZoomable = makeElementPinchZoomable;
window.initAllDraggableModals = initAllDraggableModals;
window.playOffTrackAlertSound = playOffTrackAlertSound;
window.playAnnouncementAlert = playAnnouncementAlert;
window.adjustPopupZoom = adjustPopupZoom;
window.adjustElevationDrawerZoom = adjustElevationDrawerZoom;
window.isOffTrackSoundEnabled = isOffTrackSoundEnabled;
window.setOffTrackSoundEnabled = setOffTrackSoundEnabled;
window.checkOnboardingStatus = checkOnboardingStatus;
window.openOnboardingModal = openOnboardingModal;
window.closeOnboardingModal = closeOnboardingModal;
window.acceptOnboarding = acceptOnboarding;
window.requestWakeLock = requestWakeLock;
window.releaseWakeLock = releaseWakeLock;
window.testWatchNotification = testWatchNotification;
window.locateAnnouncementSender = locateAnnouncementSender;
window.closeReceivedAnnouncementModal = closeReceivedAnnouncementModal;
window.openProfileModal = openProfileModal;
window.openUserDetailModal = openUserDetailModal;
window.closeUserDetailModal = closeUserDetailModal;
window.centerOnUserFromDetailModal = centerOnUserFromDetailModal;
window.checkAndDisplayAppOpenAd = checkAndDisplayAppOpenAd;
window.closeAppOpenAd = closeAppOpenAd;
window.renderTrackAdBanner = renderTrackAdBanner;
window.renderProfileAdBanner = renderProfileAdBanner;
window.MONETIZATION_CONFIG = MONETIZATION_CONFIG;
window.startBackgroundKeepAlive = startBackgroundKeepAlive;
window.stopBackgroundKeepAlive = stopBackgroundKeepAlive;
window.startGpsWorkerHeartbeat = startGpsWorkerHeartbeat;
window.stopGpsWorkerHeartbeat = stopGpsWorkerHeartbeat;
window.enterPocketMode = enterPocketMode;
window.exitPocketMode = exitPocketMode;
window.startPocketHoldUnlock = startPocketHoldUnlock;
window.cancelPocketHoldUnlock = cancelPocketHoldUnlock;
window.updatePocketModeTelemetry = updatePocketModeTelemetry;

// ============================================================================
// RECHERCHE DE VILLE / COMMUNE SUR LA CARTE & CADRAGE IMMÉDIAT
// ============================================================================
let citySearchDebounceTimer = null;

/**
 * Géolocalisation directe et centrage sur la position actuelle (procédure conforme à RandoFinder)
 */
async function geolocateCurrentLocation() {
  if (!navigator.geolocation) {
    showToast("La géolocalisation n'est pas supportée par votre navigateur", 'error');
    return;
  }

  showToast("Recherche de votre position GPS...", 'info');

  const navBubble = document.getElementById('nav-gps-bubble');
  const navIcon = document.getElementById('nav-gps-icon');
  const navLabel = document.getElementById('nav-gps-label');
  if (navLabel) navLabel.textContent = 'Recherche...';
  if (navBubble) navBubble.className = 'rounded-full bg-amber-500/30 border-3 sm:border-4 border-amber-400 flex items-center justify-center shadow-2xl transition animate-pulse';
  if (navIcon) navIcon.className = 'text-amber-300 stroke-[2.8] animate-spin';

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const accuracy = pos.coords.accuracy || 10;

      state.isTrackingGps = true;
      state.isMapFollowingUser = true;
      state.myUser.lat = lat;
      state.myUser.lon = lon;
      if (typeof pos.coords.altitude === 'number' && !isNaN(pos.coords.altitude)) {
        state.myUser.ele = Math.round(pos.coords.altitude);
      }
      state.myUser.accuracy = accuracy;
      state.lastGpsPos = { lat, lon };
      state.lastGpsTimestamp = Date.now();
      updateRecenterButtonUi();

      // Cadrer immédiatement la carte sur la position
      if (state.map) {
        state.map.setView([lat, lon], 16, { animate: true });
      }

      // Résoudre le nom de la commune / ville (BAN / geo / OSM)
      const city = await fetchCityName(lat, lon);
      if (city) {
        state.myUser.cityName = city;
        state.lastResolvedCity = city;
        const input = document.getElementById('city-search-input');
        if (input) input.value = city;
        const clearBtn = document.getElementById('city-search-clear-btn');
        if (clearBtn) clearBtn.classList.remove('hidden');
        const cityEl = document.getElementById(`user-popup-city-${state.myUser.id}`);
        if (cityEl) cityEl.textContent = city;
        const emCityEl = document.getElementById('emergency-gps-city');
        if (emCityEl) emCityEl.textContent = city;
        const dictCity = document.getElementById('dictate-city');
        if (dictCity) dictCity.textContent = city;
      }

      // Mettre à jour le cercle de précision
      if (state.map) {
        if (state.accuracyCircle) {
          state.accuracyCircle.setLatLng([lat, lon]);
          state.accuracyCircle.setRadius(accuracy);
        } else {
          state.accuracyCircle = L.circle([lat, lon], {
            radius: accuracy,
            color: '#10b981',
            fillColor: '#10b981',
            fillOpacity: 0.16,
            weight: 2
          }).addTo(state.map);
        }
      }

      if (navLabel) navLabel.textContent = `GPS (±${Math.round(accuracy)}m)`;
      if (navBubble) navBubble.className = 'rounded-full bg-emerald-600 border-3 sm:border-4 border-white flex items-center justify-center shadow-2xl transition animate-pulse';
      if (navIcon) navIcon.className = 'text-white stroke-[2.8]';

      // Actualiser POI de proximité et diffusion groupe
      if (state.nearbyPoi && (state.nearbyPoi.waterActive || state.nearbyPoi.toiletsActive || state.nearbyPoi.daeActive)) {
        updateNearbyPoiDistances();
      }
      broadcastMyPosition(false);

      showToast(`Position trouvée : ${city || 'Ma position'} (±${Math.round(accuracy)}m)`, 'success');

      // Assurer le suivi continu
      if (state.gpsWatchId === null) {
        startGpsWatch(true);
      }
    },
    (err) => {
      console.warn('Erreur géolocalisation GPS :', err);
      let msg = "Impossible d'accéder à votre position GPS.";
      if (err.code === 1) msg = "Autorisation GPS refusée. Veuillez autoriser l'accès dans les réglages.";
      else if (err.code === 2) msg = "Signal GPS indisponible. Activez la localisation de votre appareil.";
      else if (err.code === 3) msg = "Délai de réponse GPS dépassé. Veuillez réessayer.";
      showToast(msg, 'warning');
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 60000 // Retour immédiat du cache réseau/cellulaire comme dans RandoFinder
    }
  );
}

function handleCitySearchInput(event) {
  const input = document.getElementById('city-search-input');
  const clearBtn = document.getElementById('city-search-clear-btn');
  const resultsDropdown = document.getElementById('city-search-results');
  if (!input) return;

  const query = input.value.trim();
  if (clearBtn) {
    if (query.length > 0) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }

  if (citySearchDebounceTimer) {
    clearTimeout(citySearchDebounceTimer);
  }

  if (query.length < 2) {
    if (resultsDropdown) {
      resultsDropdown.classList.add('hidden');
      resultsDropdown.innerHTML = '';
    }
    return;
  }

  citySearchDebounceTimer = setTimeout(() => {
    fetchCitySuggestions(query);
  }, 250);
}

function clearCitySearch() {
  const input = document.getElementById('city-search-input');
  const clearBtn = document.getElementById('city-search-clear-btn');
  const resultsDropdown = document.getElementById('city-search-results');
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
  if (resultsDropdown) {
    resultsDropdown.classList.add('hidden');
    resultsDropdown.innerHTML = '';
  }
  if (state.citySearchMarker && state.map) {
    try { state.map.removeLayer(state.citySearchMarker); } catch (e) {}
    state.citySearchMarker = null;
  }
  if (state.citySearchMarkerTimeout) {
    clearTimeout(state.citySearchMarkerTimeout);
    state.citySearchMarkerTimeout = null;
  }
}

async function triggerCitySearch() {
  const input = document.getElementById('city-search-input');
  if (!input) return;
  const query = input.value.trim();
  if (!query) return;

  await fetchCitySuggestions(query, true);
}

function getCountryFlag(countryCode, countryName) {
  const c = ((countryCode || '') + ' ' + (countryName || '')).toLowerCase();
  if (c.includes('fr') || c.includes('france')) return '🇫🇷';
  if (c.includes('es') || c.includes('españa') || c.includes('spain') || c.includes('espagne')) return '🇪🇸';
  if (c.includes('ch') || c.includes('suisse') || c.includes('schweiz') || c.includes('switzerland')) return '🇨🇭';
  if (c.includes('gb') || c.includes('uk') || c.includes('united kingdom') || c.includes('royaume-uni')) return '🇬🇧';
  if (c.includes('it') || c.includes('italy') || c.includes('italie') || c.includes('italia')) return '🇮🇹';
  if (c.includes('de') || c.includes('germany') || c.includes('deutschland') || c.includes('allemagne')) return '🇩🇪';
  if (c.includes('ad') || c.includes('andorra') || c.includes('andorre')) return '🇦🇩';
  if (c.includes('be') || c.includes('belgique') || c.includes('belgium')) return '🇧🇪';
  if (c.includes('pt') || c.includes('portugal')) return '🇵🇹';
  if (c.includes('at') || c.includes('österreich') || c.includes('autriche') || c.includes('austria')) return '🇦🇹';
  return '🌍';
}

async function fetchCitySuggestions(query, autoSelectFirst = false) {
  const resultsDropdown = document.getElementById('city-search-results');
  if (!resultsDropdown) return;

  const queryClean = (query || '').trim().toLowerCase();
  if (!queryClean) return;

  try {
    const rawResults = [];

    // 1. Appel simultané API Adresse officielle (France) + Photon Komoot (Mondial OSM)
    const [govRes, photonRes] = await Promise.allSettled([
      fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&type=municipality&limit=5`, {
        headers: { 'Accept': 'application/json' }
      }).then(r => r.ok ? r.json() : null),
      fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=8`, {
        headers: { 'Accept': 'application/json' }
      }).then(r => r.ok ? r.json() : null)
    ]);

    // Traitement API Adresse France
    if (govRes.status === 'fulfilled' && govRes.value && govRes.value.features) {
      for (const f of govRes.value.features) {
        const props = f.properties || {};
        const coords = (f.geometry && f.geometry.coordinates) || [];
        if (coords.length >= 2) {
          const name = props.name || props.city || '';
          let score = parseFloat(props.score || 0.5);
          if (name.toLowerCase() === queryClean) score += 1.2;
          else if (name.toLowerCase().startsWith(queryClean)) score += 0.4;

          rawResults.push({
            name: name,
            context: props.context || `${props.postcode || ''} ${props.city || ''}`.trim() || 'France',
            lat: coords[1],
            lon: coords[0],
            country: 'France',
            flag: '🇫🇷',
            score: score,
            source: 'gov'
          });
        }
      }
    }

    // Traitement Photon Komoot (Mondial : Espagne, Suisse, UK, Italie, France...)
    if (photonRes.status === 'fulfilled' && photonRes.value && photonRes.value.features) {
      for (const f of photonRes.value.features) {
        const p = f.properties || {};
        const coords = (f.geometry && f.geometry.coordinates) || [];
        if (!p.name || coords.length < 2) continue;

        const name = p.name;
        const stateName = p.state || '';
        const country = p.country || '';
        const countryCode = p.countrycode || '';
        const osmValue = p.osm_value || '';
        const osmKey = p.osm_key || '';

        const ctxParts = [stateName, country].filter(Boolean);
        const context = ctxParts.join(', ');

        let score = 0.6;
        if (['city', 'town', 'municipality', 'village'].includes(osmValue)) {
          score = 0.85;
        } else if (['hamlet', 'suburb'].includes(osmValue)) {
          score = 0.5;
        } else if (osmKey === 'highway') {
          score = 0.3;
        }

        const nameLower = name.toLowerCase();
        if (nameLower === queryClean) {
          score += 1.3;
        } else if (nameLower.startsWith(queryClean)) {
          score += 0.5;
        } else if (nameLower.includes(queryClean)) {
          score += 0.2;
        }

        const flag = getCountryFlag(countryCode, country);
        // Bonus pour destinations européennes majeures de randonnée
        if (['🇫🇷', '🇪🇸', '🇨🇭', '🇬🇧', '🇮🇹', '🇦🇩', '🇩🇪', '🇦🇹'].includes(flag)) {
          score += 0.3;
        }

        rawResults.push({
          name: name,
          context: context || country || 'Monde',
          lat: coords[1],
          lon: coords[0],
          country: country,
          flag: flag,
          score: score,
          source: 'photon'
        });
      }
    }

    // Tri par pertinence décroissante
    rawResults.sort((a, b) => b.score - a.score);

    // Déduplication intelligente (proximité géographique ou même nom & drapeau)
    const suggestions = [];
    for (const r of rawResults) {
      const isDup = suggestions.some(u => {
        const dLat = Math.abs(r.lat - u.lat);
        const dLon = Math.abs(r.lon - u.lon);
        if (dLat < 0.08 && dLon < 0.08) return true;
        if (r.name.toLowerCase() === u.name.toLowerCase() && r.flag === u.flag) return true;
        return false;
      });
      if (!isDup) {
        suggestions.push(r);
      }
      if (suggestions.length >= 6) break;
    }

    if (suggestions.length === 0) {
      resultsDropdown.innerHTML = `
        <div class="p-4 text-sm text-amber-300 font-black text-center">
          ⚠️ Aucune localité trouvée pour "${escapeHtml(query)}"
        </div>
      `;
      resultsDropdown.classList.remove('hidden');
      return;
    }

    if (autoSelectFirst && suggestions.length > 0) {
      const top = suggestions[0];
      selectSearchedCity(top.lat, top.lon, top.name, top.context);
      return;
    }

    // Rendu de la liste déroulante avec drapeaux et contraste élevé
    resultsDropdown.innerHTML = suggestions.map((s) => `
      <div class="city-search-item flex items-center justify-between text-left cursor-pointer p-3.5 sm:p-4 hover:bg-slate-800 active:bg-emerald-950/90 transition border-b border-slate-700/80 last:border-0" onclick="selectSearchedCity(${s.lat}, ${s.lon}, '${s.name.replace(/'/g, "\\'")}', '${(s.context || '').replace(/'/g, "\\'")}')">
        <div class="min-w-0 flex-1 pr-2.5">
          <div class="text-sm sm:text-base font-black text-amber-300 truncate flex items-center gap-1.5">
            <span class="shrink-0 text-base">${s.flag}</span>
            <span class="truncate">${escapeHtml(s.name)}</span>
          </div>
          <div class="text-xs sm:text-sm text-slate-200 font-bold truncate mt-0.5">
            ${escapeHtml(s.context)}
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-lg bg-emerald-600/30 text-emerald-300 border border-emerald-500/50 text-xs font-black shrink-0">
          Zoomer ➔
        </span>
      </div>
    `).join('');

    resultsDropdown.classList.remove('hidden');
  } catch (e) {
    console.error('[CitySearch] Erreur recherche géographique:', e);
  }
}

function selectSearchedCity(lat, lon, name, context) {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return;

  const resultsDropdown = document.getElementById('city-search-results');
  const input = document.getElementById('city-search-input');
  const clearBtn = document.getElementById('city-search-clear-btn');

  if (input) input.value = name;
  if (clearBtn) clearBtn.classList.remove('hidden');
  if (resultsDropdown) {
    resultsDropdown.classList.add('hidden');
    resultsDropdown.innerHTML = '';
  }

  if (!state.map) return;

  // Débrayer le suivi pour observer la localité recherchée
  state.isMapFollowingUser = false;
  updateRecenterButtonUi();

  // Cadrage fluide vers la localité trouvée (zoom 13 adapté randonnée & topographie)
  state.map.flyTo([lat, lon], 13, {
    animate: true,
    duration: 1.5
  });

  // Commutation automatique du fond cartographique selon le pays trouvé (IGN España, Swisstopo, UK Topo, IGN France...)
  try {
    autoSelectMapLayerForCoords(lat, lon, 'gps');
  } catch (e) {
    console.warn('[CitySearch] autoSelectMapLayerForCoords error:', e);
  }

  // Nettoyage de tout ancien marqueur de recherche
  if (state.citySearchMarker) {
    try { state.map.removeLayer(state.citySearchMarker); } catch (e) {}
    state.citySearchMarker = null;
  }
  if (state.citySearchMarkerTimeout) {
    clearTimeout(state.citySearchMarkerTimeout);
    state.citySearchMarkerTimeout = null;
  }

  const cityIcon = L.divIcon({
    className: 'city-search-pin',
    html: `
      <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 border-2 border-white text-white flex items-center justify-center text-xl shadow-2xl animate-bounce">
        📍
      </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40]
  });

  state.citySearchMarker = L.marker([lat, lon], { icon: cityIcon }).addTo(state.map);
  state.citySearchMarker.bindPopup(`
    <div class="p-2 text-center">
      <div class="font-black text-sm text-slate-900">📍 ${escapeHtml(name)}</div>
      ${context ? `<div class="text-[11px] text-slate-600 font-bold mt-0.5">${escapeHtml(context)}</div>` : ''}
    </div>
  `).openPopup();

  showToast(`📍 Carte centrée sur : ${name}`, 'success');

  // Retrait automatique de l'épingle après le cadrage de la localité (pour ne pas polluer la carte)
  state.citySearchMarkerTimeout = setTimeout(() => {
    if (state.citySearchMarker && state.map) {
      try {
        state.map.removeLayer(state.citySearchMarker);
      } catch (e) {}
      state.citySearchMarker = null;
    }
    state.citySearchMarkerTimeout = null;
  }, 4000);
}

// ============================================================================
// POINTS D'INTÉRÊT RAPIDES : EAU POTABLE & TOILETTES (OVERPASS OSM)
// ============================================================================
function formatPoiDistance(dKm) {
  if (dKm === null || dKm === undefined || isNaN(dKm)) return '--';
  if (dKm < 1) {
    return `${Math.round(dKm * 1000)} m`;
  }
  return `${dKm.toFixed(2)} km`;
}
window.formatPoiDistance = formatPoiDistance;

async function fetchOsmPoi(query) {
  const servers = [
    'https://overpass.openstreetmap.fr/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter'
  ];

  for (const server of servers) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
        },
        body: 'data=' + encodeURIComponent(query),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.elements)) {
          return data.elements;
        }
      }
    } catch (e) {
      console.warn(`[POI OSM] Échec sur ${server}, tentative serveur suivant...`, e);
    }
  }
  return [];
}
window.fetchOsmPoi = fetchOsmPoi;

async function fetchGeoDaePoi(s, w, n, e) {
  // Service WFS officiel Géo'DAE (Ministère de la Santé / Région Sud - Data.gouv.fr)
  const url = `https://www.datasud.fr/geoserver/region-sud/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=region-sud:geodae-region-sud&srsName=EPSG:4326&bbox=${w},${s},${e},${n},EPSG:4326&maxFeatures=80&outputFormat=application/json`;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data || !Array.isArray(data.features)) return [];

    return data.features.map(f => {
      const p = f.properties || {};
      const geom = f.geometry || {};
      const coords = Array.isArray(geom.coordinates) ? geom.coordinates : [0, 0];
      const lon = parseFloat(coords[0]) || parseFloat(p.c_long_coor1) || 0;
      const lat = parseFloat(coords[1]) || parseFloat(p.c_lat_coor1) || 0;
      if (!lat || !lon) return null;

      const num = p.c_adr_num ? `${p.c_adr_num} ` : '';
      const voie = p.c_adr_voie || '';
      const ville = p.c_com_nom || '';
      const fullAddress = `${num}${voie}${ville ? ` (${ville})` : ''}`.trim();

      const dispJ = (p.c_disp_j || '').replace(/[{"}]/g, '').trim();
      const dispH = (p.c_disp_h || '').replace(/[{"}]/g, '').trim();
      let openingHours = '';
      if (dispH.includes('24h/24') || (dispJ.includes('tous les jours') && dispH.includes('24'))) {
        openingHours = '24/7';
      } else if (dispH || dispJ) {
        openingHours = [dispJ, dispH].filter(Boolean).join(' - ');
      }

      const isIndoor = p.c_acc === 'Intérieur' ? 'yes' : (p.c_acc === 'Extérieur' ? 'no' : undefined);

      return {
        id: `geodae_${p.c_gid || p.gid || Math.round(lat * 100000)}`,
        lat,
        lon,
        tags: {
          name: p.c_nom || 'Défibrillateur Géo\'DAE',
          address: fullAddress,
          'defibrillator:location': p.c_acc_complt || p.c_loc_prec || '',
          operator: p.c_expt_rais || '',
          opening_hours: openingHours,
          indoor: isIndoor,
          access_free: p.c_acc_lib === 't',
          status: p.c_etat_fonct || 'En service',
          source: "Géo'DAE (Ministère de la Santé)"
        }
      };
    }).filter(Boolean);
  } catch (e) {
    console.warn("[Géo'DAE] Échec de récupération :", e);
    return [];
  }
}
window.fetchGeoDaePoi = fetchGeoDaePoi;

async function fetchNearbyPoi(type) {
  if (!state.map) return [];
  const hasMePos = typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
  const centerLat = hasMePos ? state.myUser.lat : state.map.getCenter().lat;
  const centerLon = hasMePos ? state.myUser.lon : state.map.getCenter().lng;

  // Périmètre de recherche ~4.5 km autour de la position
  const delta = 0.04;
  const s = (centerLat - delta).toFixed(4);
  const w = (centerLon - delta * 1.2).toFixed(4);
  const n = (centerLat + delta).toFixed(4);
  const e = (centerLon + delta * 1.2).toFixed(4);

  if (type === 'water') {
    const query = `[out:json][timeout:10];(node["amenity"="drinking_water"](${s},${w},${n},${e});node["drinking_water"="yes"](${s},${w},${n},${e}););out body 40;`;
    return await fetchOsmPoi(query);
  } else if (type === 'toilets') {
    const query = `[out:json][timeout:10];(node["amenity"="toilets"](${s},${w},${n},${e}););out body 40;`;
    return await fetchOsmPoi(query);
  } else if (type === 'dae') {
    // Requête combinée : Base officielle française Géo'DAE + OpenStreetMap
    const osmQuery = `[out:json][timeout:10];(nwr["emergency"="defibrillator"](${s},${w},${n},${e}););out center 40;`;
    const [geoDaeRes, osmRes] = await Promise.allSettled([
      fetchGeoDaePoi(s, w, n, e),
      fetchOsmPoi(osmQuery)
    ]);

    const geoItems = (geoDaeRes.status === 'fulfilled' && Array.isArray(geoDaeRes.value)) ? geoDaeRes.value : [];
    const osmRaw = (osmRes.status === 'fulfilled' && Array.isArray(osmRes.value)) ? osmRes.value : [];
    const osmItems = osmRaw.map(el => {
      const lat = el.lat || (el.center && el.center.lat);
      const lon = el.lon || (el.center && el.center.lon);
      return {
        ...el,
        lat,
        lon,
        tags: {
          ...(el.tags || {}),
          source: (el.tags && el.tags.source) ? el.tags.source : 'OpenStreetMap'
        }
      };
    }).filter(el => el.lat && el.lon);

    // Déduplication géographique : priorité aux données officielles Géo'DAE (seuil 35m)
    const merged = [...geoItems];
    for (const osm of osmItems) {
      const isDuplicate = geoItems.some(g => calculateDistance(osm.lat, osm.lon, g.lat, g.lon) < 0.035);
      if (!isDuplicate) {
        merged.push(osm);
      }
    }
    return merged;
  }
  return [];
}
window.fetchNearbyPoi = fetchNearbyPoi;

function createPoiMarker(item, type, hasMePos, isClosest = false) {
  const isWater = (type === 'water');
  const isToilets = (type === 'toilets');
  const isDae = (type === 'dae');

  let iconEmoji = '📍';
  let bgGradient = 'from-emerald-500 to-teal-700';
  let borderColor = 'border-emerald-400/80 text-emerald-200';
  if (isWater) {
    iconEmoji = '🚰';
    bgGradient = 'from-sky-400 to-blue-600';
    borderColor = 'border-sky-400/80 text-sky-200';
  } else if (isToilets) {
    iconEmoji = '🚻';
    bgGradient = 'from-amber-400 to-amber-600';
    borderColor = 'border-amber-400/80 text-amber-200';
  } else if (isDae) {
    iconEmoji = '⚡';
    bgGradient = 'from-rose-500 via-red-600 to-rose-700';
    borderColor = 'border-rose-400/80 text-rose-200';
  }
  const distStr = formatPoiDistance(item.distKm);

  const tags = item.tags || {};
  let defaultTitle = isWater ? "Point d'eau potable" : (isToilets ? "Toilettes" : "Défibrillateur (DAE)");

  const closestPinClass = isClosest ? 'poi-closest-blinking' : '';
  const closestBadgeClass = isClosest ? 'poi-closest-badge ring-1 ring-white/90 text-white' : '';
  const closestStar = isClosest ? '⭐ ' : '';
  const closestIndicator = isClosest ? `
    <span class="absolute -top-1.5 -right-1.5 flex h-4 w-4 z-20 pointer-events-none">
      <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90"></span>
      <span class="relative inline-flex rounded-full h-4 w-4 bg-amber-400 border border-white items-center justify-center text-[8px] font-black text-slate-950 shadow">★</span>
    </span>
  ` : '';

  const iconHtml = `
    <div class="poi-marker-pin ${closestPinClass}" id="poi-pin-${item.id}" title="${escapeHtml(tags.name || defaultTitle)}">
      <div class="relative w-9 h-9 rounded-2xl bg-gradient-to-br ${bgGradient} border-2 border-white shadow-2xl flex items-center justify-center text-lg text-white transition-transform hover:scale-110 active:scale-95">
        ${closestIndicator}
        ${iconEmoji}
      </div>
      <div class="poi-dist-badge px-1.5 py-0.2 rounded-md bg-slate-950/95 border ${borderColor} text-[9.5px] font-mono font-black shadow-md mt-0.5 whitespace-nowrap ${closestBadgeClass}" id="poi-badge-${item.id}">
        ${closestStar}${distStr}
      </div>
    </div>
  `;

  const customIcon = L.divIcon({
    html: iconHtml,
    className: 'custom-poi-marker',
    iconSize: [60, 48],
    iconAnchor: [30, 24],
    popupAnchor: [0, -20]
  });

  const marker = L.marker([item.lat, item.lon], { icon: customIcon });

  let mainTitle = '';
  let subTitle = '';
  if (isWater) {
    mainTitle = tags.name ? escapeHtml(tags.name) : "Point d'Eau Potable";
    subTitle = tags.fountain ? 'Fontaine publique' : (tags.man_made === 'water_tap' ? "Robinet d'eau" : "Source / Point d'eau");
  } else if (isToilets) {
    mainTitle = tags.name ? escapeHtml(tags.name) : "Toilettes Publiques";
    subTitle = tags.toilets ? 'Sanitaires / WC' : 'Toilettes';
  } else if (isDae) {
    mainTitle = tags.name ? escapeHtml(tags.name) : "Défibrillateur Automatisé (DAE)";
    subTitle = tags['defibrillator:location'] ? escapeHtml(tags['defibrillator:location']) : (tags.address ? escapeHtml(tags.address) : (tags.operator ? 'Opérateur : ' + escapeHtml(tags.operator) : 'Dispositif d\'urgence cardiaque'));
  }

  const feeTag = (tags.fee === 'no') ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40 text-[10px]">Gratuit</span>' : ((tags.fee && tags.fee !== 'no') ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40 text-[10px]">Payant (${escapeHtml(tags.fee)})</span>` : '');
  const pmrTag = (tags.wheelchair === 'yes') ? '<span class="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/40 text-[10px]">♿ Accès PMR</span>' : '';
  const distDesc = hasMePos ? "à vol d'oiseau de votre position" : "du centre de recherche";

  // Badges spéciaux DAE (Géo'DAE Officiel & OpenStreetMap)
  let daeExtras = '';
  if (isDae) {
    const isGeoDae = Boolean(tags.source && tags.source.includes("Géo'DAE"));
    const sourceBadge = isGeoDae
      ? `<span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-bold border border-rose-500/40 text-[10px]">🏛️ Géo'DAE Officiel</span>`
      : `<span class="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700 text-[10px]">🌐 OpenStreetMap</span>`;
    const is24_7 = (tags.opening_hours === '24/7');
    const openTag = is24_7
      ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-black border border-emerald-500/40 text-[10px]">🟢 Accès 24h/24 7j/7</span>'
      : (tags.opening_hours ? `<span class="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700 text-[10px]">🕒 ${escapeHtml(tags.opening_hours)}</span>` : '');
    const indoorTag = (tags.indoor === 'no')
      ? '<span class="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/40 text-[10px]">Extérieur</span>'
      : ((tags.indoor === 'yes') ? '<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40 text-[10px]">Intérieur</span>' : '');
    const accessTag = (tags.access_free === true)
      ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40 text-[10px]">Accès Libre</span>'
      : '';
    const addressLine = tags.address
      ? `<div class="text-[11px] text-slate-200 font-medium flex items-center gap-1.5"><span class="text-rose-400">📍</span><span>${escapeHtml(tags.address)}</span></div>`
      : '';
    const locNote = tags['defibrillator:location']
      ? `<div class="text-[11px] font-bold text-rose-200 bg-rose-950/70 p-2 rounded-xl border border-rose-500/40 leading-snug">📌 Emplacement : ${escapeHtml(tags['defibrillator:location'])}</div>`
      : '';
    const operatorTag = tags.operator
      ? `<div class="text-[10px] text-slate-400 font-semibold">🏢 Géré par : ${escapeHtml(tags.operator)}</div>`
      : '';
    daeExtras = `
      <div class="flex flex-wrap items-center gap-1.5">${sourceBadge}${openTag}${indoorTag}${accessTag}</div>
      ${addressLine}
      ${locNote}
      ${operatorTag}
    `;
  }

  const ddStr = formatDD(item.lat, item.lon);
  const dmsStr = formatDMS(item.lat, item.lon);
  const utmStr = formatUTM(item.lat, item.lon);

  const cardBgBorder = isWater ? 'bg-sky-950/60 border-sky-500/40' : (isToilets ? 'bg-amber-950/60 border-amber-500/40' : 'bg-rose-950/60 border-rose-500/40');
  const cardText = isWater ? 'text-sky-300' : (isToilets ? 'text-amber-300' : 'text-rose-300');

  const popupHtml = `
    <div class="space-y-2.5 text-slate-100 select-text" style="min-width: 250px;">
      <div class="flex items-center gap-2 pb-2 border-b border-slate-700/80 pr-7">
        <span class="text-2xl leading-none shrink-0">${iconEmoji}</span>
        <div class="min-w-0 flex-1">
          <div class="font-black text-base text-white leading-tight break-words">${mainTitle}</div>
          <div class="text-[11px] text-slate-400 font-semibold mt-0.5">${subTitle}</div>
        </div>
      </div>

      <!-- Distance en évidence demandée par l'utilisateur -->
      <div class="p-2.5 rounded-2xl ${cardBgBorder} border flex items-center justify-between shadow-inner">
        <div>
          <div class="text-[10px] font-black uppercase text-slate-400 tracking-wider">Distance actuelle</div>
          <div class="text-[9.5px] text-slate-400 italic">${distDesc}</div>
        </div>
        <div class="font-mono font-black text-base ${cardText}" id="poi-popup-dist-${item.id}">
          📏 ${distStr}
        </div>
      </div>

      ${(feeTag || pmrTag) ? `<div class="flex flex-wrap items-center gap-1.5">${feeTag}${pmrTag}</div>` : ''}
      ${daeExtras}

      <!-- Coordonnées GPS précises -->
      <div class="rounded-2xl bg-slate-950/90 border border-slate-700/70 p-2.5 space-y-1 text-xs font-mono">
        <div class="flex items-baseline justify-between gap-2 text-white">
          <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DD) :</span>
          <span class="font-bold text-right select-all">${ddStr}</span>
        </div>
        <div class="flex items-baseline justify-between gap-2 text-emerald-300">
          <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">GPS (DMS) :</span>
          <span class="font-bold text-right select-all">${dmsStr}</span>
        </div>
        <div class="flex items-baseline justify-between gap-2 text-amber-300">
          <span class="text-[10px] font-sans font-black uppercase text-slate-400 shrink-0">UTM :</span>
          <span class="font-bold text-right select-all">${utmStr}</span>
        </div>
      </div>

      <!-- Actions : Copier et Enregistrer comme Repère partagé -->
      <div class="grid grid-cols-2 gap-1.5 pt-0.5">
        <button type="button" onclick="copyCoordinatesGeneric('${item.lat}', '${item.lon}', '${escapeHtml(mainTitle)}')" class="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-emerald-300 border border-emerald-500/40 font-black text-xs cursor-pointer active:scale-95 transition">
          📋 Copier GPS
        </button>
        <button type="button" onclick="savePoiAsWaypoint('${item.id}', '${type}')" class="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-sky-300 border border-sky-500/40 font-black text-xs cursor-pointer active:scale-95 transition">
          📍 Mémoriser
        </button>
      </div>
    </div>
  `;

  marker.bindPopup(popupHtml);
  return marker;
}
window.createPoiMarker = createPoiMarker;

async function toggleNearbyPoi(type) {
  if (!state.map) return;
  const isWater = (type === 'water');
  const isToilets = (type === 'toilets');
  const isDae = (type === 'dae');
  const activeKey = isWater ? 'waterActive' : (isToilets ? 'toiletsActive' : 'daeActive');
  const layerKey = isWater ? 'waterLayer' : (isToilets ? 'toiletsLayer' : 'daeLayer');
  const dataKey = isWater ? 'waterData' : (isToilets ? 'toiletsData' : 'daeData');
  const btn = document.getElementById(isWater ? 'btn-poi-water' : (isToilets ? 'btn-poi-toilets' : 'btn-poi-dae'));
  const badge = document.getElementById(isWater ? 'badge-poi-water' : (isToilets ? 'badge-poi-toilets' : 'badge-poi-dae'));
  const activeClass = isWater ? 'poi-quick-btn-active-water' : (isToilets ? 'poi-quick-btn-active-toilets' : 'poi-quick-btn-active-dae');
  const label = isWater ? "point d'eau potable" : (isToilets ? "toilette publique" : "défibrillateur (DAE)");

  // Si déjà actif, désactiver et retirer les marqueurs
  if (state.nearbyPoi[activeKey]) {
    state.nearbyPoi[activeKey] = false;
    if (state.nearbyPoi[layerKey]) {
      state.map.removeLayer(state.nearbyPoi[layerKey]);
      state.nearbyPoi[layerKey] = null;
    }
    state.nearbyPoi[dataKey] = [];
    if (btn) {
      btn.classList.remove(activeClass);
    }
    if (badge) {
      badge.classList.add('hidden');
      badge.textContent = '';
    }
    updatePoiClearButtonVisibility();
    showToast(isWater ? "Points d'eau potable masqués" : (isToilets ? "Toilettes masquées" : "Défibrillateurs (DAE) masqués"), "info");
    return;
  }

  // Activer et charger
  state.nearbyPoi[activeKey] = true;
  if (btn) {
    btn.classList.add(activeClass);
  }
  if (badge) {
    badge.classList.remove('hidden');
    badge.textContent = '...';
  }
  showToast(isWater ? "Recherche de l'eau potable à proximité..." : (isToilets ? "Recherche des toilettes à proximité..." : "Recherche des défibrillateurs (DAE) à proximité..."), "info");

  try {
    const elements = await fetchNearbyPoi(type);
    if (!state.nearbyPoi[activeKey]) return; // Annulé en cours de chargement

    const hasMePos = typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
    const refLat = hasMePos ? state.myUser.lat : state.map.getCenter().lat;
    const refLon = hasMePos ? state.myUser.lon : state.map.getCenter().lng;

    const processed = elements.map(el => {
      const d = calculateDistance(refLat, refLon, el.lat, el.lon);
      return { ...el, distKm: d };
    }).sort((a, b) => a.distKm - b.distKm);

    state.nearbyPoi[dataKey] = processed;

    if (badge) {
      badge.textContent = processed.length;
    }

    if (processed.length === 0) {
      showToast(isWater ? "Aucun point d'eau répertorié à proximité (< 4 km)" : (isToilets ? "Aucune toilette répertoriée à proximité (< 4 km)" : "Aucun défibrillateur (DAE) répertorié à proximité (< 4 km)"), "info");
      updatePoiClearButtonVisibility();
      return;
    }

    const layer = L.layerGroup();
    processed.forEach((item, index) => {
      const isClosest = (index === 0);
      const marker = createPoiMarker(item, type, hasMePos, isClosest);
      marker.addTo(layer);
    });

    layer.addTo(state.map);
    state.nearbyPoi[layerKey] = layer;

    const closest = processed[0];
    const closestDistStr = formatPoiDistance(closest.distKm);
    showToast(`${processed.length} ${label}${processed.length > 1 ? 's' : ''} trouvé${processed.length > 1 ? 's' : ''}. Plus proche : ${closestDistStr}`, "success");

    updatePoiClearButtonVisibility();
  } catch (err) {
    console.error(`[POI] Erreur chargement ${type}:`, err);
    state.nearbyPoi[activeKey] = false;
    if (btn) btn.classList.remove(activeClass);
    if (badge) badge.classList.add('hidden');
    updatePoiClearButtonVisibility();
    showToast("Erreur de connexion cartographique (vérifiez votre réseau)", "warning");
  }
}
window.toggleNearbyPoi = toggleNearbyPoi;

function clearAllNearbyPoi() {
  if (!state.map) return;
  if (state.nearbyPoi.waterLayer) {
    state.map.removeLayer(state.nearbyPoi.waterLayer);
    state.nearbyPoi.waterLayer = null;
  }
  if (state.nearbyPoi.toiletsLayer) {
    state.map.removeLayer(state.nearbyPoi.toiletsLayer);
    state.nearbyPoi.toiletsLayer = null;
  }
  if (state.nearbyPoi.daeLayer) {
    state.map.removeLayer(state.nearbyPoi.daeLayer);
    state.nearbyPoi.daeLayer = null;
  }
  state.nearbyPoi.waterActive = false;
  state.nearbyPoi.toiletsActive = false;
  state.nearbyPoi.daeActive = false;
  state.nearbyPoi.waterData = [];
  state.nearbyPoi.toiletsData = [];
  state.nearbyPoi.daeData = [];

  const types = [
    { key: 'water', btn: 'btn-poi-water', badge: 'badge-poi-water', cls: 'poi-quick-btn-active-water' },
    { key: 'toilets', btn: 'btn-poi-toilets', badge: 'badge-poi-toilets', cls: 'poi-quick-btn-active-toilets' },
    { key: 'dae', btn: 'btn-poi-dae', badge: 'badge-poi-dae', cls: 'poi-quick-btn-active-dae' }
  ];

  types.forEach(t => {
    const btn = document.getElementById(t.btn);
    if (btn) btn.classList.remove(t.cls);
    const badge = document.getElementById(t.badge);
    if (badge) { badge.classList.add('hidden'); badge.textContent = ''; }
  });

  updatePoiClearButtonVisibility();
  showToast("Points d'eau, toilettes et DAE masqués", "info");
}
window.clearAllNearbyPoi = clearAllNearbyPoi;

function updatePoiClearButtonVisibility() {
  const clearBtn = document.getElementById('btn-poi-clear-all');
  if (!clearBtn) return;
  if (state.nearbyPoi.waterActive || state.nearbyPoi.toiletsActive || state.nearbyPoi.daeActive) {
    clearBtn.classList.remove('hidden');
    clearBtn.classList.add('flex');
  } else {
    clearBtn.classList.add('hidden');
    clearBtn.classList.remove('flex');
  }
}
window.updatePoiClearButtonVisibility = updatePoiClearButtonVisibility;

function updateNearbyPoiDistances() {
  if (!state.nearbyPoi) return;
  const hasMePos = typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
  if (!hasMePos) return;

  const userLat = state.myUser.lat;
  const userLon = state.myUser.lon;

  const updatePoiGroup = (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    list.forEach(poi => {
      poi.distKm = calculateDistance(userLat, userLon, poi.lat, poi.lon);
      const popupDist = document.getElementById(`poi-popup-dist-${poi.id}`);
      if (popupDist) popupDist.textContent = `📏 ${formatPoiDistance(poi.distKm)}`;
    });

    list.sort((a, b) => a.distKm - b.distKm);
    const closestId = list[0].id;

    list.forEach(poi => {
      const isClosest = (poi.id === closestId);
      const badge = document.getElementById(`poi-badge-${poi.id}`);
      if (badge) {
        badge.textContent = `${isClosest ? '⭐ ' : ''}${formatPoiDistance(poi.distKm)}`;
        if (isClosest) {
          badge.classList.add('poi-closest-badge', 'ring-1', 'ring-white/90', 'text-white');
        } else {
          badge.classList.remove('poi-closest-badge', 'ring-1', 'ring-white/90', 'text-white');
        }
      }
      const pin = document.getElementById(`poi-pin-${poi.id}`);
      if (pin) {
        if (isClosest) {
          pin.classList.add('poi-closest-blinking');
        } else {
          pin.classList.remove('poi-closest-blinking');
        }
      }
    });
  };

  if (state.nearbyPoi.waterActive && Array.isArray(state.nearbyPoi.waterData)) {
    updatePoiGroup(state.nearbyPoi.waterData);
  }

  if (state.nearbyPoi.toiletsActive && Array.isArray(state.nearbyPoi.toiletsData)) {
    updatePoiGroup(state.nearbyPoi.toiletsData);
  }

  if (state.nearbyPoi.daeActive && Array.isArray(state.nearbyPoi.daeData)) {
    updatePoiGroup(state.nearbyPoi.daeData);
  }
}
window.updateNearbyPoiDistances = updateNearbyPoiDistances;

function copyCoordinatesGeneric(lat, lon, label) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  const dd = formatDD(latNum, lonNum);
  const dms = formatDMS(latNum, lonNum);
  const utm = formatUTM(latNum, lonNum);
  const text = `📍 ${label || 'Point'}\nGPS (DD) : ${dd}\nGPS (DMS) : ${dms}\nUTM (WGS84) : ${utm}`;
  copyToClipboard(text, `📋 Coordonnées de « ${label} » copiées !`, 'Coordonnées :');
}
window.copyCoordinatesGeneric = copyCoordinatesGeneric;

function savePoiAsWaypoint(poiId, type) {
  const isWater = (type === 'water');
  const isToilets = (type === 'toilets');
  const isDae = (type === 'dae');
  const list = isWater ? state.nearbyPoi.waterData : (isToilets ? state.nearbyPoi.toiletsData : state.nearbyPoi.daeData);
  const poi = (list || []).find(p => String(p.id) === String(poiId));
  if (!poi) return;

  const defaultName = isWater ? "Point d'eau potable" : (isToilets ? "Toilettes publiques" : "Défibrillateur (DAE)");
  const name = (poi.tags && poi.tags.name) ? poi.tags.name : defaultName;
  const icon = isWater ? '🚰' : (isToilets ? '🚻' : '⚡');

  const wpt = {
    id: 'wpt_poi_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    name: name,
    icon: icon,
    lat: Number(poi.lat.toFixed(6)),
    lon: Number(poi.lon.toFixed(6)),
    ele: 0,
    cityName: '',
    author: state.myUser.name || 'Randonneur',
    authorId: state.myUser.id,
    time: Date.now()
  };

  state.waypoints.push(wpt);
  saveWaypointsToStorage();
  state.waypointsVisible = true;
  renderAllWaypoints();
  showToast(`📍 Repère « ${name} » enregistré et partagé !`, 'success');

  publishMessage({
    type: 'share_waypoint',
    waypoint: wpt
  });
}
window.savePoiAsWaypoint = savePoiAsWaypoint;

// ============================================================================
// ÉCRAN D'EXTINCTION & ARRÊT COMPLET DE L'APPLICATION
// ============================================================================
function showAppExitScreen() {
  closeAllModalsAndDrawers();
  let exitEl = document.getElementById('app-exit-screen');
  if (!exitEl) {
    exitEl = document.createElement('div');
    exitEl.id = 'app-exit-screen';
    exitEl.className = 'fixed inset-0 z-[99999] bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-white select-none';
    exitEl.innerHTML = `
      <div class="w-20 h-20 rounded-3xl bg-red-600/20 border-2 border-red-500/40 flex items-center justify-center text-4xl shadow-2xl mb-5">
        🛑
      </div>
      <h1 class="text-2xl font-black text-white mb-2">Application fermée</h1>
      <p class="text-sm text-slate-300 font-medium max-w-sm mb-4 leading-relaxed">
        Le suivi GPS est arrêté, le service d'arrière-plan est coupé et la session est fermée.
      </p>
      <div class="text-xs text-slate-400 font-semibold mb-8">
        L'écran de l'application est désactivé. Vous pouvez verrouiller votre téléphone ou fermer cet onglet.
      </div>
      <button type="button" onclick="window.location.reload()" class="py-3 px-6 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 font-black text-xs cursor-pointer active:scale-95 transition">
        🔄 Relancer RandoTracker
      </button>
    `;
    document.body.appendChild(exitEl);
  } else {
    exitEl.classList.remove('hidden');
    exitEl.style.display = 'flex';
  }
}
window.showAppExitScreen = showAppExitScreen;

// ============================================================================
// ARRÊT PROPRE DU SUIVI GPS & DÉCONNEXION COMPLÈTE DE L'APPLICATION
// ============================================================================
async function stopTrackingAndExitApp() {
  let ok = false;
  const isTracking = Boolean(state.isTrackingGps);
  const title = isTracking ? '🛑 Arrêter le suivi & Quitter' : '🚪 Quitter RandoTracker';
  const msg = isTracking
    ? 'Voulez-vous arrêter le suivi GPS et quitter la session ?\n\nVotre position ne sera plus transmise au groupe et le service d\'arrière-plan sera immédiatement coupé.'
    : 'Voulez-vous fermer RandoTracker et revenir à l\'écran d\'accueil ?';
  const confirmBtn = isTracking ? 'Arrêter et Quitter' : 'Quitter';

  if (typeof showConfirmModal === 'function') {
    ok = await showConfirmModal(title, msg, confirmBtn, 'Annuler');
  } else {
    ok = confirm(msg);
  }
  if (!ok) return;

  try {
    // 1. Couper les moteurs de maintien d'arrière-plan
    stopGpsWorkerHeartbeat();
    stopBackgroundKeepAlive();
    releaseWakeLock();

    // 2. Stopper la géolocalisation matérielle
    stopGpsWatch();

    // 3. Informer le service natif Android d'arrêter le Foreground Service
    if (window.AndroidBridge && typeof window.AndroidBridge.stopTrackingService === 'function') {
      try {
        window.AndroidBridge.stopTrackingService();
        console.log('[StopTracking] Service natif Android stoppé avec succès.');
      } catch (e) {
        console.warn('[StopTracking] Erreur stop native bridge:', e);
      }
    }

    // 4. Envoyer un message de déconnexion et couper MQTT
    if (mqttClient) {
      try {
        publishMessage({
          type: 'user_left',
          from: state.myUser.id,
          user: state.myUser
        });
        setTimeout(() => {
          try { if (mqttClient) mqttClient.end(true); } catch (e) {}
          mqttClient = null;
          mqttConnectedRoom = null;
        }, 150);
      } catch (e) {
        mqttClient = null;
        mqttConnectedRoom = null;
      }
    }

    // 5. Mettre à jour l'état et purger les participants du salon local
    state.isTrackingGps = false;
    state.gpsStartTime = null;
    state.otherUsers.forEach((u, id) => removeUserMarker(id));
    state.otherUsers.clear();
    localStorage.removeItem('rando_saved_other_users');
    renderUsersList();

    closeProfileModal();
    updateConnectionStatus(false);
    showToast('🛑 Suivi GPS arrêté. Session fermée.', 'info');

    // 6. Extinction immédiate de l'écran applicatif et fermeture réelle
    try { window.close(); } catch (e) {}
    showAppExitScreen();

    // 7. Si nous sommes sur l'application native Android, basculer sur l'écran d'accueil et fermer la tâche
    if (window.AndroidBridge && typeof window.AndroidBridge.closeApp === 'function') {
      setTimeout(() => {
        try {
          window.AndroidBridge.closeApp();
        } catch (e) {
          console.warn('[StopTracking] Erreur fermeture app native Android:', e);
        }
      }, 150);
    }
  } catch (e) {
    console.error('[StopTracking] Erreur lors de l\'arrêt du suivi:', e);
  }
}

// ============================================================================
// GESTIONNAIRE D'AFFICHAGE DU JOURNAL DES LOGS & DIAGNOSTIC
// ============================================================================
function openLogsModal() {
  const modal = document.getElementById('logs-modal');
  if (!modal) return;
  RandoLogger.setModalOpen(true);
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  pushModalState('logs-modal');

  updateLogsTelemetryUI();
  renderLogsList();
}

function closeLogsModal() {
  const modal = document.getElementById('logs-modal');
  if (!modal) return;
  RandoLogger.setModalOpen(false);
  modal.classList.add('hidden');
  modal.style.display = 'none';
}

function updateLogsTelemetryUI() {
  const gpsElem = document.getElementById('diag-gps-status');
  const mqttElem = document.getElementById('diag-mqtt-status');
  const bgElem = document.getElementById('diag-bg-status');

  if (gpsElem) {
    if (state.lastGpsPos) {
      const acc = state.lastGpsAccuracy ? Math.round(state.lastGpsAccuracy) : 5;
      gpsElem.textContent = `Fixé (±${acc}m)`;
      gpsElem.className = 'text-emerald-400 text-xs font-mono mt-0.5';
    } else {
      gpsElem.textContent = state.isTrackingGps ? 'Recherche...' : 'Inactif';
      gpsElem.className = 'text-amber-400 text-xs font-mono mt-0.5';
    }
  }

  if (mqttElem) {
    const isConn = mqttClient && mqttClient.connected;
    mqttElem.textContent = isConn ? `OK (${state.roomCode})` : 'Déconnecté';
    mqttElem.className = isConn ? 'text-blue-400 text-xs font-mono mt-0.5' : 'text-red-400 text-xs font-mono mt-0.5';
  }

  if (bgElem) {
    bgElem.textContent = window.IS_NATIVE_ANDROID_APP ? 'Android Natif' : (screenWakeLock ? 'WakeLock Web' : 'Standard Web');
  }
}

function setLogsFilter(filter) {
  RandoLogger.setFilter(filter);
  const btns = document.querySelectorAll('.logs-filter-btn');
  btns.forEach(b => {
    if (b.getAttribute('data-filter') === filter) {
      b.className = 'logs-filter-btn px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-black text-xs';
    } else {
      b.className = 'logs-filter-btn px-2.5 py-1 rounded-lg text-slate-400 hover:text-white font-bold text-xs';
    }
  });
  renderLogsList();
}

function renderLogsList() {
  const container = document.getElementById('logs-container');
  const summary = document.getElementById('logs-status-summary');
  const searchInput = document.getElementById('logs-search-input');
  if (!container) return;

  const logs = RandoLogger.getLogs();
  const filter = RandoLogger.getFilter();
  const search = searchInput ? searchInput.value.trim().toLowerCase() : '';

  let filtered = logs.filter(l => {
    if (filter === 'ERROR' && l.level !== 'ERROR' && l.level !== 'WARN') return false;
    if (filter === 'GPS' && l.level !== 'GPS' && !l.tag.includes('GPS') && !l.tag.includes('POS')) return false;
    if (filter === 'MQTT' && l.level !== 'MQTT' && !l.tag.includes('MQTT') && !l.tag.includes('ROOM') && !l.tag.includes('BROADCAST')) return false;
    if (search) {
      const matchMsg = (l.message || '').toLowerCase().includes(search);
      const matchTag = (l.tag || '').toLowerCase().includes(search);
      const matchData = (l.data || '').toLowerCase().includes(search);
      if (!matchMsg && !matchTag && !matchData) return false;
    }
    return true;
  });

  if (summary) {
    summary.textContent = `${logs.length} événement(s) (${filtered.length} affiché(s))`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="text-center py-6 text-slate-500 font-bold text-xs">
        Aucun log correspondant au filtre sélectionné
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(l => {
    let entryClass = 'log-entry-info';
    let badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    if (l.level === 'ERROR') {
      entryClass = 'log-entry-error';
      badgeBg = 'bg-red-500/20 text-red-300 border-red-500/40';
    } else if (l.level === 'WARN') {
      entryClass = 'log-entry-warn';
      badgeBg = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    } else if (l.level === 'GPS') {
      entryClass = 'log-entry-gps';
      badgeBg = 'bg-blue-500/20 text-blue-300 border-blue-500/40';
    } else if (l.level === 'MQTT') {
      entryClass = 'log-entry-info';
      badgeBg = 'bg-purple-500/20 text-purple-300 border-purple-500/40';
    }

    return `
      <div class="log-entry ${entryClass}">
        <div class="flex items-center gap-1.5 text-[10px] text-slate-400">
          <span class="font-mono text-slate-300">${l.time}</span>
          <span class="log-badge border ${badgeBg}">${l.level}</span>
          <span class="font-black text-slate-200">[${l.tag}]</span>
        </div>
        <div class="text-white text-xs mt-0.5 select-text font-mono">${escapeHtml(l.message)}</div>
        ${l.data ? `<div class="text-[10px] text-slate-400 font-mono select-text bg-slate-900/90 p-1.5 rounded-lg mt-1 border border-slate-800 break-all">${escapeHtml(l.data)}</div>` : ''}
      </div>
    `;
  }).join('');
}

function copyLogsToClipboard() {
  const text = RandoLogger.exportAsText();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('📋 Logs copiés dans le presse-papiers !', 'success');
    }).catch(() => {
      fallbackCopy(text);
    });
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  showToast('📋 Logs copiés dans le presse-papiers !', 'success');
}

function downloadLogsFile() {
  const text = RandoLogger.exportAsText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const nowStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  a.href = url;
  a.download = `randotracker_diagnostic_logs_${nowStr}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('📥 Fichier de logs téléchargé !', 'success');
}

function clearAllLogs() {
  if (!confirm('Voulez-vous effacer tout l\'historique des logs enregistrés ?')) return;
  RandoLogger.clear();
  showToast('🗑️ Journal des logs effacé.', 'info');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// QR Scanner & Saisie Prénom Marcheur
window.openQrScanner = openQrScanner;
window.closeQrScanner = closeQrScanner;
window.onQrCodeScanned = onQrCodeScanned;
window.joinRoomDirectly = joinRoomDirectly;
window.checkAndPromptUserName = checkAndPromptUserName;
window.openNamePromptModal = openNamePromptModal;
window.closeNamePromptModal = closeNamePromptModal;
window.savePromptUserName = savePromptUserName;
window.generateUserPopupHtml = generateUserPopupHtml;
window.refreshActiveUserPopups = refreshActiveUserPopups;
window.initOrdnanceSurveyLayer = initOrdnanceSurveyLayer;
window.saveOrdnanceSurveyApiKey = saveOrdnanceSurveyApiKey;
window.updateOsApiKeyUI = updateOsApiKeyUI;
window.selectEmergencyCountry = selectEmergencyCountry;
window.handleCitySearchInput = handleCitySearchInput;
window.clearCitySearch = clearCitySearch;
window.triggerCitySearch = triggerCitySearch;
window.geolocateCurrentLocation = geolocateCurrentLocation;
window.fetchCitySuggestions = fetchCitySuggestions;
window.selectSearchedCity = selectSearchedCity;
window.stopTrackingAndExitApp = stopTrackingAndExitApp;
window.RandoLogger = RandoLogger;
window.openLogsModal = openLogsModal;
window.closeLogsModal = closeLogsModal;
window.setLogsFilter = setLogsFilter;
window.renderLogsList = renderLogsList;
window.copyLogsToClipboard = copyLogsToClipboard;
window.downloadLogsFile = downloadLogsFile;
window.clearAllLogs = clearAllLogs;
window.updateAllTrackOffsets = updateAllTrackOffsets;
window.updatePocketModeButtonVisibility = updatePocketModeButtonVisibility;
window.recenterMapOnUser = recenterMapOnUser;
window.toggleMapCompass = toggleMapCompass;
window.initCompassListener = initCompassListener;
window.stopCompassListener = stopCompassListener;
window.updateCompassDisplay = updateCompassDisplay;
window.openWaypointModal = openWaypointModal;
window.closeWaypointModal = closeWaypointModal;
window.saveWaypointFromModal = saveWaypointFromModal;
window.renderWaypointMarker = renderWaypointMarker;
window.renderAllWaypoints = renderAllWaypoints;
window.deleteWaypoint = deleteWaypoint;
window.loadWaypointsFromStorage = loadWaypointsFromStorage;
window.saveWaypointsToStorage = saveWaypointsToStorage;
window.broadcastTracksToRoom = broadcastTracksToRoom;
window.requestTracksFromRoom = requestTracksFromRoom;
window.prepareTracksForMqtt = prepareTracksForMqtt;
window.refreshParticipantsList = refreshParticipantsList;

// ============================================================================
// MODES D'EMPLOI MULTI-LANGUES & TÉLÉCHARGEMENT OFFICIEL (FR / EN / ES)
// ============================================================================
function openUserManual(lang, format = 'pdf') {
  const pdfMap = {
    'fr': 'RandoTracker_Mode_d_emploi_FR.pdf',
    'en': 'RandoTracker_User_Manual_EN.pdf',
    'es': 'RandoTracker_Manual_de_Uso_ES.pdf'
  };
  const htmlMap = {
    'fr': 'mode_d_emploi_fr.html',
    'en': 'mode_d_emploi_en.html',
    'es': 'mode_d_emploi_es.html'
  };

  const targetFile = (format === 'html')
    ? (htmlMap[lang] || htmlMap['fr'])
    : (pdfMap[lang] || pdfMap['fr']);

  const fullUrl = new URL(targetFile, window.location.href).href;

  if (typeof showToast === 'function') {
    showToast('📄 Ouverture du mode d\'emploi...', 'info');
  }

  // 1. Android Bridge natif v1.4.16+ (si exécuté dans l\'App Android APK récente)
  if (window.AndroidBridge) {
    try {
      if (typeof window.AndroidBridge.openManual === 'function') {
        window.AndroidBridge.openManual(lang);
        return;
      } else if (typeof window.AndroidBridge.openPdf === 'function') {
        window.AndroidBridge.openPdf(fullUrl);
        return;
      } else if (typeof window.AndroidBridge.openExternalUrl === 'function') {
        window.AndroidBridge.openExternalUrl(fullUrl);
        return;
      }
    } catch (bridgeErr) {
      console.warn('[AndroidBridge] Erreur ouverture PDF via bridge:', bridgeErr);
    }

    // 1b. RÉTRO-COMPATIBILITÉ AVEC L\'ANCIENNE VERSION APK 1.4.15 :
    // Dans le conteneur APK 1.4.15, la WebView interne ne dispose pas d\'un lecteur PDF
    // et intercepte les liens internes jldaussy.github.io.
    // En revanche, 1.4.15 redirige TOUS les liens externes HTTP vers l\'Intent système externe !
    // En ciblant l\'URL externe raw.githubusercontent.com, l\'APK 1.4.15 ouvre immédiatement le PDF dans le lecteur système / navigateur.
    if (format === 'pdf') {
      const rawExternalPdf = `https://raw.githubusercontent.com/JLDAUSSY/randotracker/main/${targetFile}`;
      window.location.href = rawExternalPdf;
      return;
    } else {
      // Lecture HTML en ligne : s\'affiche directement dans la WebView
      window.location.href = fullUrl;
      return;
    }
  }

  // 2. Sur navigateur Web mobile / PWA / Bureau
  try {
    const opened = window.open(fullUrl, '_blank');
    if (!opened || opened.closed || typeof opened.closed === 'undefined') {
      window.location.assign(fullUrl);
    }
  } catch (e) {
    window.location.href = fullUrl;
  }
}

function downloadAndroidApk() {
  const fullUrl = new URL('RandoTracker.apk', window.location.href).href;
  if (typeof showToast === 'function') {
    showToast('🤖 Téléchargement de l\'APK Android...', 'info');
  }
  if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
    window.AndroidBridge.openExternalUrl(fullUrl);
    return;
  }
  // Rétro-compatibilité APK 1.4.15
  if (window.AndroidBridge) {
    window.location.href = 'https://raw.githubusercontent.com/JLDAUSSY/randotracker/main/RandoTracker.apk';
    return;
  }
  try {
    const w = window.open(fullUrl, '_blank');
    if (!w || w.closed) {
      window.location.assign(fullUrl);
    }
  } catch(e) {
    window.location.href = fullUrl;
  }
}

// ============================================================================
// MISE À JOUR DOUCE VIA GOOGLE PLAY & SIGNALEMENT SURICATE SUR POSITION ACTUELLE
// ============================================================================
const SURICATE_REPORT_URL = 'https://sentinelles.sportsdenature.fr/';

function getNativeAppVersionCode() {
  if (!window.AndroidBridge) return null;
  try {
    if (typeof window.AndroidBridge.getVersionCode === 'function') {
      const code = Number(window.AndroidBridge.getVersionCode());
      if (!isNaN(code) && code > 0) return code;
    }
    if (typeof window.AndroidBridge.getVersionName === 'function') {
      const match = String(window.AndroidBridge.getVersionName()).match(/\((\d+)\)/);
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
    }
  } catch (e) {}
  return null;
}

async function checkPlayStoreUpdateAvailable(options = {}) {
  const forceTest = Boolean(options && options.forceTest);
  const isNative = Boolean(window.IS_NATIVE_ANDROID_APP || typeof window.AndroidBridge !== 'undefined');
  if (!isNative && !forceTest) return { updated: false, reason: 'web' };

  const currentCode = getNativeAppVersionCode();
  if (!currentCode) return { updated: false, reason: 'no_version_code' };

  try {
    let data = (options && options.mockManifest) ? options.mockManifest : null;
    if (!data) {
      const res = await fetch(`./playstore_version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return { updated: false, reason: 'fetch_error' };
      data = await res.json();
    }

    const latestCode = Number(data && data.latestVersionCode);
    const playUrl = String((data && data.playStoreUrl) || '').trim();
    if (!latestCode || isNaN(latestCode) || latestCode <= currentCode) {
      return { updated: false, reason: 'up_to_date', currentCode, latestCode };
    }
    if (!playUrl.startsWith('https://play.google.com/')) {
      return { updated: false, reason: 'invalid_play_url' };
    }

    const promptedKey = 'rando_update_prompted_code';
    if (!forceTest && sessionStorage.getItem(promptedKey) === String(latestCode)) {
      return { updated: false, reason: 'already_prompted' };
    }
    try { sessionStorage.setItem(promptedKey, String(latestCode)); } catch (e) {}

    const latestName = data.latestVersionName || `v${latestCode}`;
    const notesText = data.releaseNotes ? `\n\nNouveautés : ${data.releaseNotes}` : '';
    const promptPromise = showConfirmDialog({
      title: `✨ Mise à jour disponible (${latestName})`,
      message: `Une version plus récente de RandoTracker est disponible sur Google Play.${notesText}`,
      confirmText: '📲 Mettre à jour sur Google Play',
      cancelText: 'Plus tard',
      isDanger: false
    });

    if (options && options.skipConfirmWait) {
      return { updated: true, latestCode, playStoreUrl: playUrl, promptPending: true };
    }

    const confirmed = await promptPromise;
    if (confirmed) {
      if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
        window.AndroidBridge.openExternalUrl(playUrl);
      } else {
        window.open(playUrl, '_blank', 'noopener,noreferrer');
      }
    }
    return { updated: true, latestCode, confirmed, playStoreUrl: playUrl };
  } catch (e) {
    console.warn('[PlayStoreUpdate] Verification impossible:', e);
    return { updated: false, reason: 'exception' };
  }
}

function buildSuricateClipboardText(pos) {
  if (!pos || typeof pos.lat !== 'number' || typeof pos.lon !== 'number' || isNaN(pos.lat) || isNaN(pos.lon)) {
    return '';
  }
  const lines = ['🛡️ Signalement Suricate (RandoTracker)'];
  if (pos.cityName) lines.push(`Commune : ${pos.cityName}`);
  lines.push(`GPS (DD) : ${formatDD(pos.lat, pos.lon)}`);
  lines.push(`GPS (DMS) : ${formatDMS(pos.lat, pos.lon)}`);
  lines.push(`UTM : ${formatUTM(pos.lat, pos.lon)}`);
  if (typeof pos.ele === 'number' && !isNaN(pos.ele) && pos.ele !== 0) {
    lines.push(`Altitude : ${Math.round(pos.ele)} m`);
  }
  return lines.join('\n');
}

function openExternalUrlSafe(url) {
  if (!url) return;
  if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
    window.AndroidBridge.openExternalUrl(url);
    return;
  }
  try {
    const w = window.open(url, '_blank', 'noopener,noreferrer');
    if (!w || w.closed) {
      window.location.assign(url);
    }
  } catch (e) {
    window.location.href = url;
  }
}

function reportSuricateAtPosition(customCoords = null, options = {}) {
  const hasCustom = customCoords && typeof customCoords.lat === 'number' && typeof customCoords.lon === 'number' && !isNaN(customCoords.lat) && !isNaN(customCoords.lon);
  const hasMe = state.myUser && typeof state.myUser.lat === 'number' && typeof state.myUser.lon === 'number' && !isNaN(state.myUser.lat) && !isNaN(state.myUser.lon);
  const pos = hasCustom
    ? {
        lat: customCoords.lat,
        lon: customCoords.lon,
        ele: customCoords.ele || 0,
        cityName: customCoords.cityName || ''
      }
    : (hasMe
      ? {
          lat: state.myUser.lat,
          lon: state.myUser.lon,
          ele: state.myUser.ele || 0,
          cityName: state.myUser.cityName || ''
        }
      : null);

  if (!pos) {
    showToast('📡 Position GPS non disponible pour Suricate', 'warn');
    return false;
  }

  const clipText = buildSuricateClipboardText(pos);
  copyToClipboard(
    clipText,
    '🛡️ Coordonnées copiées ! Ouverture de Suricate...',
    'Coordonnées pour signalement Suricate :'
  );

  if (options && options.createGroupWaypoint) {
    const wpt = {
      id: 'wpt_suricate_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: 'Alerte Suricate',
      icon: '⚠️',
      lat: Number(pos.lat.toFixed(6)),
      lon: Number(pos.lon.toFixed(6)),
      ele: Math.round(pos.ele || 0),
      cityName: pos.cityName || '',
      desc: 'Incident signalé sur Suricate',
      author: state.myUser.name || 'Randonneur',
      authorId: state.myUser.id,
      time: Date.now()
    };
    state.waypoints.push(wpt);
    saveWaypointsToStorage();
    state.waypointsVisible = true;
    renderAllWaypoints();
    publishMessage({
      type: 'share_waypoint',
      waypoint: wpt
    });
  }

  openExternalUrlSafe(SURICATE_REPORT_URL);
  return true;
}

function reportSuricateAtMyPosition() {
  if (state.map) {
    try { state.map.closePopup(); } catch (e) {}
  }
  return reportSuricateAtPosition(null, { createGroupWaypoint: false });
}

function reportSuricateFromWaypointModal(shareWithGroup = false) {
  const pos = resolvePendingWaypointPosition();
  if (!pos) {
    showToast('📡 Position indisponible pour Suricate', 'warn');
    return false;
  }
  const cityEl = document.getElementById('wpt-coords-city');
  let city = (cityEl && cityEl.textContent && !cityEl.textContent.includes('...') && !cityEl.textContent.includes('--'))
    ? cityEl.textContent.trim()
    : (state.myUser && state.myUser.cityName ? state.myUser.cityName : '');
  if (['France', 'Espagne', 'Suisse', 'Royaume-Uni', 'Zone internationale', 'Inconnue'].includes(city)) {
    city = '';
  }
  const coords = {
    lat: pos.lat,
    lon: pos.lon,
    ele: pos.ele || 0,
    cityName: city
  };
  closeWaypointModal();
  return reportSuricateAtPosition(coords, { createGroupWaypoint: Boolean(shareWithGroup) });
}

window.openUserManual = openUserManual;
window.downloadAndroidApk = downloadAndroidApk;
window.formatDD = formatDD;
window.toDMS = toDMS;
window.formatDMS = formatDMS;
window.latLonToUTM = latLonToUTM;
window.formatUTM = formatUTM;
window.updateAnnouncementModalGpsHeader = updateAnnouncementModalGpsHeader;
window.updateWaypointModalCoords = updateWaypointModalCoords;
window.copyWaypointCoords = copyWaypointCoords;
window.copyUserCoords = copyUserCoords;
window.fetchCityName = fetchCityName;
window.resolvePendingWaypointPosition = resolvePendingWaypointPosition;
window.formatPoiDistance = formatPoiDistance;
window.fetchNearbyPoi = fetchNearbyPoi;
window.createPoiMarker = createPoiMarker;
window.toggleNearbyPoi = toggleNearbyPoi;
window.clearAllNearbyPoi = clearAllNearbyPoi;
window.updatePoiClearButtonVisibility = updatePoiClearButtonVisibility;
window.updateNearbyPoiDistances = updateNearbyPoiDistances;
window.copyCoordinatesGeneric = copyCoordinatesGeneric;
window.savePoiAsWaypoint = savePoiAsWaypoint;
window.updateRecenterButtonUi = updateRecenterButtonUi;
window.startTrackRecording = startTrackRecording;
window.startOrResumeTrackRecording = startOrResumeTrackRecording;
window.pauseTrackRecording = pauseTrackRecording;
window.resumeTrackRecording = resumeTrackRecording;
window.toggleTrackRecording = toggleTrackRecording;
window.exportRecordedGpx = exportRecordedGpx;
window.confirmResetRecordedTrack = confirmResetRecordedTrack;
window.resetTrackRecording = resetTrackRecording;
window.updateRecorderUI = updateRecorderUI;
window.addPointToRecordedTrack = addPointToRecordedTrack;
window.saveRecordedTrackToStorage = saveRecordedTrackToStorage;
window.loadRecordedTrackFromStorage = loadRecordedTrackFromStorage;
window.stopTrackRecording = stopTrackRecording;
window.exportBatteryChartPng = exportBatteryChartPng;
window.exportBatteryCsv = exportBatteryCsv;
window.confirmResetBatteryHistory = confirmResetBatteryHistory;
window.renderBatteryChart = renderBatteryChart;
window.recordBatteryHistorySample = recordBatteryHistorySample;
window.loadBatteryHistoryFromStorage = loadBatteryHistoryFromStorage;
window.computeBatteryScreenBreakdown = computeBatteryScreenBreakdown;
window.getScreenState = getScreenState;
window.getDeviceModelName = getDeviceModelName;
window.buildBatteryExportCanvas = buildBatteryExportCanvas;
window.syncNativeRecordedPoints = syncNativeRecordedPoints;
window.recomputeRecordedTrackMetrics = recomputeRecordedTrackMetrics;
window.estimateGeoidUndulationMeters = estimateGeoidUndulationMeters;
window.recalibrateRecordedTrackWithIgnMnt = recalibrateRecordedTrackWithIgnMnt;
window.buildRecordedTrackSegments = buildRecordedTrackSegments;
window.setRecordingMode = setRecordingMode;
window.addPointToGroupRecordedTrack = addPointToGroupRecordedTrack;
window.getRecordedGroupTrackList = getRecordedGroupTrackList;
window.buildSingleGpx11Xml = buildSingleGpx11Xml;
window.syncNativeRecordingState = syncNativeRecordingState;
window.hasNativeTrackRecorder = hasNativeTrackRecorder;
window.MAX_RECORDING_SPEED_KMH = MAX_RECORDING_SPEED_KMH;
window.getNativeAppVersionCode = getNativeAppVersionCode;
window.checkPlayStoreUpdateAvailable = checkPlayStoreUpdateAvailable;
window.buildSuricateClipboardText = buildSuricateClipboardText;
window.reportSuricateAtPosition = reportSuricateAtPosition;
window.reportSuricateAtMyPosition = reportSuricateAtMyPosition;
window.reportSuricateFromWaypointModal = reportSuricateFromWaypointModal;
window.resyncRealtimeOnResume = resyncRealtimeOnResume;
window.broadcastMyPosition = broadcastMyPosition;
window.startGpsWatch = startGpsWatch;
window.stopGpsWatch = stopGpsWatch;
window.updateQrGuestPocketBanner = updateQrGuestPocketBanner;
window.dismissQrPocketBanner = dismissQrPocketBanner;
window.activatePocketFromBanner = activatePocketFromBanner;
window.openExternalUrlSafe = openExternalUrlSafe;

window.state = state;


