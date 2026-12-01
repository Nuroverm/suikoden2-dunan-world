(function () {
  'use strict';

  const ADAPTER = window.__THEATER_ADAPTER__ || {};
  const STORAGE_KEY = ADAPTER.storageKey || 'st_theater_gal_config_v1';
  const GLOBAL_VAR_KEY = ADAPTER.globalVarKey || 'st_theater_media_config_v1';
  const SYNC_EVENT = ADAPTER.syncEvent || 'st:theater-media-updated';
  const AVATAR_COLORS = ADAPTER.avatarColors || {};
  const CIRCLE_TAGS = ADAPTER.circleTags || {};
  const DEMO_L2D_URL = 'https://cdn.jsdelivr.net/gh/guansss/pixi-live2d-display/test/assets/haru/haru_greeter_t03.model3.json';
  const IS_IOS_WEBKIT = (function () {
    try {
      const ua = navigator.userAgent || '';
      const plat = navigator.platform || '';
      return /iP(ad|hone|od)/i.test(ua) || (plat === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch (_) {
      return false;
    }
  })();

  function getEmbeddedAvatar(name, emotion, outfitKey) {
    const map = window.__WS_EMBEDDED_AVATARS__;
    if (!map || !name) return '';
    const emoInfo = (typeof EMO_CONFIG !== 'undefined' && EMO_CONFIG && (EMO_CONFIG[emotion] || EMO_CONFIG['默认'])) || null;
    const vKey = (emoInfo && emoInfo.videoKey) || 'breath';
    const rawOutfit = outfitKey ? String(outfitKey).trim() : '';
    const normOutfit = (!rawOutfit || /^(默认|默认服装|原装|default|reset)$/i.test(rawOutfit)) ? '默认服装' : rawOutfit;
    if (map[name + '|' + normOutfit + '|' + vKey]) return map[name + '|' + normOutfit + '|' + vKey];
    if (map[name + '|' + normOutfit + '|breath']) return map[name + '|' + normOutfit + '|breath'];
    if (map[name + '|默认服装|' + vKey]) return map[name + '|默认服装|' + vKey];
    if (map[name + '|默认服装|breath']) return map[name + '|默认服装|breath'];
    return map[name] || '';
  }
  function getEmbeddedSprite(spriteUrl, name) {
    const map = window.__WS_EMBEDDED_SPRITES__;
    if (!map) return '';
    if (spriteUrl) {
      const clean = String(spriteUrl).split('?')[0].replace(/\\/g, '/');
      if (map[clean]) return map[clean];
      for (const [rel, uri] of Object.entries(map)) {
        if (clean.endsWith('/' + rel) || clean.endsWith(rel)) return uri;
      }
    }
    const preset = ADAPTER.presetCharacters && ADAPTER.presetCharacters[name];
    if (preset && preset.sprite && map[preset.sprite]) return map[preset.sprite];
    return '';
  }
  function getEmbeddedBg(bgId) {
    return (window.__WS_EMBEDDED_BGS__ && window.__WS_EMBEDDED_BGS__[bgId]) || '';
  }

  // ==================== 2016 剧场 Web Audio 合成音效与环境白噪音 ====================
  const WsTheaterAudio = (function () {
    const SOUND_KEY = 'ws_theater_sound_muted_v1';
    let ctx = null;
    let muted = false;
    let ambientStop = null;
    let currentAmbientKey = '';
    let lastTickAt = 0;

    try {
      muted = localStorage.getItem(SOUND_KEY) === '1';
    } catch (_) {}

    function ensureCtx() {
      if (muted) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function hashPitch(name) {
      const s = String(name || '旁白');
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 97;
      return 340 + (h % 140);
    }

    function playTypeTick(speaker) {
      if (muted) return;
      const nowMs = Date.now();
      if (nowMs - lastTickAt < 65) return;
      lastTickAt = nowMs;
      const c = ensureCtx();
      if (!c) return;
      try {
        const t = c.currentTime;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(speaker ? hashPitch(speaker) : 300, t);
        gain.gain.setValueAtTime(0.016, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.036);
      } catch (_) {}
    }

    function playCameraSfx(kind) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const t = c.currentTime;
        const osc = c.createOscillator();
        const gain = c.createGain();
        if (kind === 'shake') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(115, t);
          osc.frequency.exponentialRampToValueAtTime(42, t + 0.22);
          gain.gain.setValueAtTime(0.08, t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(t);
          osc.stop(t + 0.25);
        } else if (kind === 'flash') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(760, t);
          osc.frequency.exponentialRampToValueAtTime(1120, t + 0.14);
          gain.gain.setValueAtTime(0.035, t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(t);
          osc.stop(t + 0.18);
        }
      } catch (_) {}
    }

    function stopAmbient() {
      currentAmbientKey = '';
      if (typeof ambientStop === 'function') {
        try { ambientStop(); } catch (_) {}
        ambientStop = null;
      }
    }

    function startAmbient(bgId, isRain) {
      const key = String(bgId || '') + '|' + (isRain ? 'rain' : 'dry');
      if (muted) {
        stopAmbient();
        return;
      }
      if (currentAmbientKey === key && ambientStop) return;
      stopAmbient();
      const c = ensureCtx();
      if (!c) return;
      currentAmbientKey = key;
      try {
        const bufferSize = c.sampleRate * 2;
        const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.035 * white) / 1.035;
          data[i] = lastOut * 2.2;
        }
        const src = c.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        const filter = c.createBiquadFilter();
        filter.type = isRain ? 'bandpass' : 'lowpass';
        filter.frequency.value = isRain ? 1350 : (bgId === 'seaside' ? 420 : (bgId === 'bedroom_home' ? 240 : 320));
        if (isRain) filter.Q.value = 0.7;

        const master = c.createGain();
        const targetGain = isRain ? 0.026 : (bgId === 'seaside' ? 0.024 : 0.015);
        master.gain.setValueAtTime(0.0001, c.currentTime);
        master.gain.linearRampToValueAtTime(targetGain, c.currentTime + 0.8);

        src.connect(filter);
        filter.connect(master);
        master.connect(c.destination);
        src.start();

        ambientStop = function () {
          try {
            const t = c.currentTime;
            master.gain.cancelScheduledValues(t);
            master.gain.setValueAtTime(master.gain.value, t);
            master.gain.linearRampToValueAtTime(0.0001, t + 0.25);
            setTimeout(() => { try { src.stop(); src.disconnect(); } catch (_) {} }, 280);
          } catch (_) {}
        };
      } catch (_) {}
    }

    function toggleMute(bgId, isRain) {
      muted = !muted;
      try { localStorage.setItem(SOUND_KEY, muted ? '1' : '0'); } catch (_) {}
      if (muted) stopAmbient();
      else if (bgId) startAmbient(bgId, isRain);
      return muted;
    }

    return {
      isMuted: () => muted,
      toggleMute,
      playTypeTick,
      playCameraSfx,
      startAmbient,
      stopAmbient,
      wake: ensureCtx
    };
  })();

  if (ADAPTER.themeTokens && typeof ADAPTER.themeTokens === 'object') {
    const rootStyle = document.documentElement.style;
    for (const [k, v] of Object.entries(ADAPTER.themeTokens)) {
      rootStyle.setProperty(k, String(v));
    }
  }

  // 全量可控表情参数基线（切换表情时彻底归零复位，杜绝上一表情残留）
  const NEUTRAL_PARAMS = Object.freeze({
    EyeLOpen: 1,
    EyeROpen: 1,
    EyeLSmile: 0,
    EyeRSmile: 0,
    BrowLY: 0,
    BrowRY: 0,
    BrowLAngle: 0,
    BrowRAngle: 0,
    MouthForm: 0,
    BaseMouthOpen: 0,
    Cheek: 0,
    AngleX: 0,
    AngleY: 0,
    AngleZ: 0,
    BodyAngleX: 0
  });

  const EMO_CONFIG = {
    '默认': {
      bg: '#eaf3fd', fg: '#1e60a8', border: '#c5daf2',
      stSprite: 'neutral', videoKey: 'breath', l2dNames: [],
      params: { ...NEUTRAL_PARAMS }
    },
    '说话': {
      bg: '#eaf3fd', fg: '#1e60a8', border: '#c5daf2',
      stSprite: 'neutral', videoKey: 'breath', l2dNames: [],
      params: { ...NEUTRAL_PARAMS }
    },
    '微笑': {
      bg: '#e3f7ee', fg: '#1f7a53', border: '#b5e6cf',
      stSprite: 'joy', videoKey: 'happy', l2dNames: ['smile', 'happy', 'joy', '微笑', '开心'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.90, EyeROpen: 0.90, EyeLSmile: 0.75, EyeRSmile: 0.75, BrowLY: 0.25, BrowRY: 0.25, BrowLAngle: 0.14, BrowRAngle: 0.14, MouthForm: 0.80, BaseMouthOpen: 0.16, Cheek: 0.35, AngleZ: 3, AngleY: 2 }
    },
    '开心': {
      bg: '#e3f7ee', fg: '#1f7a53', border: '#b5e6cf',
      stSprite: 'joy', videoKey: 'happy', l2dNames: ['smile', 'happy', 'joy', '微笑', '开心'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.90, EyeROpen: 0.90, EyeLSmile: 0.75, EyeRSmile: 0.75, BrowLY: 0.25, BrowRY: 0.25, BrowLAngle: 0.14, BrowRAngle: 0.14, MouthForm: 0.80, BaseMouthOpen: 0.16, Cheek: 0.35, AngleZ: 3, AngleY: 2 }
    },
    '大笑': {
      bg: '#fff3e0', fg: '#c76a15', border: '#f5cfa0',
      stSprite: 'amusement', videoKey: 'happy', l2dNames: ['laugh', 'haha', '大笑'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.20, EyeROpen: 0.20, EyeLSmile: 1.0, EyeRSmile: 1.0, BrowLY: 0.42, BrowRY: 0.42, BrowLAngle: 0.18, BrowRAngle: 0.18, MouthForm: 1.0, BaseMouthOpen: 0.68, Cheek: 0.55, AngleZ: 5, AngleY: 4 }
    },
    '害羞': {
      bg: '#fdebf1', fg: '#be3460', border: '#f7c6d8',
      stSprite: 'embarrassment', videoKey: 'shy', l2dNames: ['shy', 'blush', 'embarrassed', '害羞', '脸红'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.74, EyeROpen: 0.74, EyeLSmile: 0.45, EyeRSmile: 0.45, BrowLY: 0.18, BrowRY: 0.18, BrowLAngle: 0.35, BrowRAngle: 0.35, MouthForm: 0.30, BaseMouthOpen: 0.08, Cheek: 1.0, AngleZ: -7, AngleY: -5 }
    },
    '惊讶': {
      bg: '#f0edff', fg: '#5b4ad1', border: '#d3caff',
      stSprite: 'surprise', videoKey: 'surprised', l2dNames: ['surprise', 'surprised', 'shock', '惊讶', '吃惊'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 1.0, EyeROpen: 1.0, BrowLY: 0.85, BrowRY: 0.85, BrowLAngle: 0.25, BrowRAngle: 0.25, MouthForm: 0.0, BaseMouthOpen: 0.78, AngleY: 5 }
    },
    '思考': {
      bg: '#eaf1f8', fg: '#4e647a', border: '#d2dfec',
      stSprite: 'curiosity', videoKey: 'serious', l2dNames: ['think', 'thinking', 'ponder', '思考'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.86, EyeROpen: 0.86, BrowLY: 0.34, BrowRY: -0.18, BrowLAngle: 0.15, BrowRAngle: -0.18, MouthForm: -0.15, AngleZ: -6, AngleY: -4 }
    },
    '认真': {
      bg: '#e6f0fb', fg: '#1d4ed8', border: '#bfd7f6',
      stSprite: 'approval', videoKey: 'serious', l2dNames: ['serious', '认真'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.96, EyeROpen: 0.96, BrowLY: -0.22, BrowRY: -0.22, BrowLAngle: -0.45, BrowRAngle: -0.45, MouthForm: -0.20, BaseMouthOpen: 0.04, AngleY: -2 }
    },
    '得意': {
      bg: '#fef3c7', fg: '#b45309', border: '#fde68a',
      stSprite: 'pride', videoKey: 'happy', l2dNames: ['smirk', 'proud', 'smug', 'playful', '得意'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.88, EyeROpen: 0.72, EyeLSmile: 0.48, EyeRSmile: 0.20, BrowLY: 0.30, BrowRY: 0.04, BrowLAngle: 0.14, BrowRAngle: -0.20, MouthForm: 0.68, BaseMouthOpen: 0.14, Cheek: 0.25, AngleZ: 7, AngleY: 3 }
    },
    '生气': {
      bg: '#fee2e2', fg: '#b91c1c', border: '#fecaca',
      stSprite: 'anger', videoKey: 'serious', l2dNames: ['angry', 'anger', 'mad', '生气', '愤怒'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.92, EyeROpen: 0.92, BrowLY: -0.55, BrowRY: -0.55, BrowLAngle: -0.95, BrowRAngle: -0.95, MouthForm: -0.90, BaseMouthOpen: 0.28, AngleZ: 4, AngleY: -3 }
    },
    '愤怒': {
      bg: '#fee2e2', fg: '#b91c1c', border: '#fecaca',
      stSprite: 'anger', videoKey: 'serious', l2dNames: ['angry', 'anger', 'mad', '生气', '愤怒'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.96, EyeROpen: 0.96, BrowLY: -0.65, BrowRY: -0.65, BrowLAngle: -1.0, BrowRAngle: -1.0, MouthForm: -1.0, BaseMouthOpen: 0.38, AngleZ: 5, AngleY: -3 }
    },
    '悲伤': {
      bg: '#e0f2fe', fg: '#0369a1', border: '#bae6fd',
      stSprite: 'sadness', videoKey: 'sweat', l2dNames: ['sad', 'sadness', 'cry', '悲伤', '难过'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.68, EyeROpen: 0.68, BrowLY: -0.22, BrowRY: -0.22, BrowLAngle: 0.65, BrowRAngle: 0.65, MouthForm: -0.62, BaseMouthOpen: 0.06, AngleZ: -5, AngleY: -7 }
    },
    '郁闷': {
      bg: '#ede9fe', fg: '#5b21b6', border: '#ddd6fe',
      stSprite: 'annoyance', videoKey: 'sweat', l2dNames: ['gloomy', 'annoyed', '郁闷'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.74, EyeROpen: 0.74, BrowLY: -0.18, BrowRY: -0.18, BrowLAngle: 0.42, BrowRAngle: 0.42, MouthForm: -0.45, BaseMouthOpen: 0.04, AngleZ: -3, AngleY: -5 }
    },
    '汗颜': {
      bg: '#ede9fe', fg: '#5b21b6', border: '#ddd6fe',
      stSprite: 'annoyance', videoKey: 'sweat', l2dNames: ['sweat', 'awkward', '汗颜', '尴尬'],
      params: { ...NEUTRAL_PARAMS, EyeLOpen: 0.78, EyeROpen: 0.78, BrowLY: -0.12, BrowRY: -0.12, BrowLAngle: 0.35, BrowRAngle: 0.35, MouthForm: -0.30, BaseMouthOpen: 0.04, AngleZ: -3, AngleY: -3 }
    }
  };

  const disposers = [];

  function hostWindow() {
    try {
      if (window.parent && window.parent !== window && window.parent.document) return window.parent;
    } catch (_) {}
    return window;
  }

  function hostDocument() {
    try {
      const hw = hostWindow();
      if (hw && hw.document) return hw.document;
    } catch (_) {}
    return document;
  }

  function getCharPreset(name) {
    return (userCfg && userCfg.characters && userCfg.characters[name]) ||
           (ADAPTER.presetCharacters && ADAPTER.presetCharacters[name]) ||
           null;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hashColor(name) {
    if (AVATAR_COLORS[name]) return AVATAR_COLORS[name];
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return 'hsl(' + (h % 360) + ', 55%, 45%)';
  }

  function resolveMacros(text) {
    let out = String(text == null ? '' : text);
    try {
      if (typeof substitudeMacros === 'function') {
        out = substitudeMacros(out);
      } else {
        const ctx = window.SillyTavern?.getContext?.() || hostWindow().SillyTavern?.getContext?.();
        if (ctx && typeof ctx.substituteParams === 'function') {
          out = ctx.substituteParams(out);
        } else if (ctx && ctx.name1) {
          out = out.replace(/\{\{user\}\}/gi, ctx.name1);
        }
      }
    } catch (_) {}
    return out;
  }

  // ==================== 判断运行模式：宿主大屏 Portal 模式 vs 楼层卡片模式 ====================
  const portalBootEl = document.getElementById('wsPortalBootJson');
  const isPortalMode = Boolean(portalBootEl);
  let portalBootData = null;
  if (isPortalMode) {
    try { portalBootData = JSON.parse(portalBootEl.textContent || '{}'); } catch (_) { portalBootData = {}; }
    document.body.classList.add('is-portal-mode');
  }

  // ==================== 纯前端角色资源配置持久化 ====================
  function loadSharedConfig() {
    // Versioned, packaged media bindings must not regress to old faces from saved settings.
    // Keep user sizing, positioning, colors and asset host; refresh only managed media fields.
    const normalizeManagedMedia = (cfg) => {
      cfg.characters = cfg.characters || {};
      for (const [name, preset] of Object.entries(ADAPTER.presetCharacters || {})) {
        if (!preset || !preset.mediaBindingVersion) continue;
        const character = cfg.characters[name] || {};
        for (const field of ['avatar', 'sprite', 'dynamicVideo', 'emotionAvatars', 'emotionSprites', 'emotionVideos', 'outfits', 'defaultOutfitOnly', 'mediaBindingVersion']) {
          if (Object.prototype.hasOwnProperty.call(preset, field)) {
            character[field] = JSON.parse(JSON.stringify(preset[field]));
          } else {
            delete character[field];
          }
        }
        cfg.characters[name] = character;
      }
      return cfg;
    };
    if (isPortalMode && portalBootData && portalBootData.userCfg) {
      return normalizeManagedMedia(JSON.parse(JSON.stringify(portalBootData.userCfg)));
    }
    const defaultBase = typeof ADAPTER.defaultAssetBaseUrl === 'string' ? ADAPTER.defaultAssetBaseUrl.trim() : '';
    const merged = {
      assetBaseUrl: defaultBase,
      characters: {}
    };
    if (ADAPTER.presetCharacters && typeof ADAPTER.presetCharacters === 'object') {
      for (const [k, v] of Object.entries(ADAPTER.presetCharacters)) {
        merged.characters[k] = {
          ...(v || {}),
          emotionAvatars: { ...((v && v.emotionAvatars) || {}) },
          emotionSprites: { ...((v && v.emotionSprites) || {}) },
          emotionVideos: { ...((v && v.emotionVideos) || {}) },
          outfits: { ...((v && v.outfits) || {}) }
        };
      }
    }
    const applyPatch = (p) => {
      if (!p || typeof p !== 'object') return;
      if (typeof p.assetBaseUrl === 'string' && p.assetBaseUrl.trim()) {
        const savedBase = p.assetBaseUrl.trim();
        if (!(/^https?:\/\//i.test(defaultBase) && savedBase === '/assets/wushu-boy')) {
          merged.assetBaseUrl = savedBase;
        }
      }
      for (const [k, v] of Object.entries(p.characters || {})) {
        const base = merged.characters[k] || {};
        const mergedOutfits = { ...(base.outfits || {}) };
        if (v && v.outfits && typeof v.outfits === 'object') {
          for (const [ok, ov] of Object.entries(v.outfits)) {
            const baseO = mergedOutfits[ok];
            if (baseO && typeof baseO === 'object' && ov && typeof ov === 'object') {
              mergedOutfits[ok] = {
                ...baseO,
                ...ov,
                emotionAvatars: { ...(baseO.emotionAvatars || {}), ...(ov.emotionAvatars || {}) },
                emotionVideos: { ...(baseO.emotionVideos || {}), ...(ov.emotionVideos || {}) }
              };
            } else {
              mergedOutfits[ok] = ov;
            }
          }
        }
        const patchedAvatar = (v && typeof v.avatar === 'string' && /^portraits_shiba\//.test(v.avatar) && base.avatar)
          ? base.avatar
          : ((v && v.avatar) || base.avatar || '');
        merged.characters[k] = {
          ...base,
          ...(v || {}),
          avatar: patchedAvatar,
          emotionAvatars: { ...(base.emotionAvatars || {}), ...((v && v.emotionAvatars) || {}) },
          emotionSprites: { ...(base.emotionSprites || {}), ...((v && v.emotionSprites) || {}) },
          emotionVideos: { ...(base.emotionVideos || {}), ...((v && v.emotionVideos) || {}) },
          outfits: mergedOutfits
        };
      }
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) applyPatch(JSON.parse(raw));
    } catch (_) {}
    try {
      const getVarsFn = typeof getVariables === 'function' ? getVariables : hostWindow().getVariables;
      if (typeof getVarsFn === 'function') {
        const gVars = getVarsFn({ type: 'global' });
        applyPatch(gVars && gVars[GLOBAL_VAR_KEY]);
      }
    } catch (_) {}
    return normalizeManagedMedia(merged);
  }

  function saveSharedConfig(cfg) {
    const cleanCfg = {
      assetBaseUrl: typeof cfg.assetBaseUrl === 'string' ? cfg.assetBaseUrl.trim() : '',
      characters: cfg.characters || {}
    };
    if (isPortalMode) {
      try {
        window.parent.postMessage({ type: 'st-gal-portal-save-cfg', portalId: portalBootData.portalId, cfg: cleanCfg }, '*');
      } catch (_) {}
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanCfg)); } catch (_) {}
      return;
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanCfg)); } catch (_) {}
    try {
      const assignFn = typeof insertOrAssignVariables === 'function'
        ? insertOrAssignVariables
        : hostWindow().insertOrAssignVariables;
      if (typeof assignFn === 'function') {
        assignFn({ [GLOBAL_VAR_KEY]: cleanCfg }, { type: 'global' });
      }
    } catch (_) {}
    try {
      const emitFn = typeof eventEmit === 'function' ? eventEmit : hostWindow().eventEmit;
      if (typeof emitFn === 'function') emitFn(SYNC_EVENT, cleanCfg);
    } catch (_) {}
    try {
      hostWindow().dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: cleanCfg }));
    } catch (_) {}
  }

  let userCfg = loadSharedConfig();

  // ==================== 纯正则剧本 + L2D 变换指令解析 ====================
  const SLOT_RATIOS = Object.freeze({
    farleft: 0.14,
    left: 0.22,
    center: 0.50,
    right: 0.78,
    farright: 0.86
  });

  const SLOT_LABELS = Object.freeze({
    farleft: '最左',
    left: '左移',
    center: '居中',
    right: '右移',
    farright: '最右'
  });

  const ANIM_LABELS = Object.freeze({
    jump: '跳一下',
    shake: '颤抖',
    nod: '点头',
    shakehead: '摇头',
    lean: '前倾',
    recoil: '后仰',
    sway: '轻晃',
    flash: '闪烁',
    enter: '进场',
    exit: '退场'
  });

  function clampNum(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function isCameraTarget(name) {
    return /^(镜头|舞台|画面|camera|stage|cam)$/i.test(String(name || '').trim());
  }

  function isAllTarget(name) {
    return /^(全员|所有人|全部|全体|all|\*)$/i.test(String(name || '').trim());
  }

  function parseTransformTokens(tokens) {
    const persist = {};
    const oneshot = {};
    const labels = [];
    let matched = false;

    for (const rawTok of tokens) {
      const tok = String(rawTok || '').trim();
      if (!tok) continue;
      const lower = tok.toLowerCase();

      // key=value / key:value 形式
      const kv = tok.match(/^([a-zA-Z\u4e00-\u9fa5_]+)\s*[:=：]\s*(.+)$/);
      if (kv) {
        const k = kv[1].trim().toLowerCase();
        const vRaw = kv[2].trim();
        const vLow = vRaw.toLowerCase();

        if (/^(站位|位置|槽位|移位|pos|position|slot)$/.test(k)) {
          const map = {
            '最左': 'farleft', farleft: 'farleft', '左': 'left', '左侧': 'left', '左边': 'left', left: 'left',
            '中': 'center', '中间': 'center', '居中': 'center', '正中': 'center', center: 'center', mid: 'center',
            '右': 'right', '右侧': 'right', '右边': 'right', right: 'right', '最右': 'farright', farright: 'farright'
          };
          if (map[vLow] || map[vRaw]) {
            persist.slot = map[vLow] || map[vRaw];
            labels.push(SLOT_LABELS[persist.slot]);
            matched = true;
            continue;
          }
        }
        if (/^(缩放|倍数|大小|远近|scale|zoom|size)$/.test(k)) {
          if (/^(in|near|closer|靠近|拉近|放大)$/.test(vLow)) {
            persist.scaleMul = 1.07; labels.push('靠近'); matched = true; continue;
          }
          if (/^(closeup|特写|大特写)$/.test(vLow)) {
            persist.scaleMul = 1.15; labels.push('特写'); matched = true; continue;
          }
          if (/^(out|far|拉远|缩小|退后)$/.test(vLow)) {
            persist.scaleMul = 0.90; labels.push('拉远'); matched = true; continue;
          }
          const num = parseFloat(vRaw);
          if (Number.isFinite(num)) {
            persist.scaleMul = clampNum(num, 0.5, 1.35);
            labels.push('缩放' + persist.scaleMul.toFixed(2) + 'x');
            matched = true;
            continue;
          }
        }
        if (/^(x|dx|横移|偏移x)$/.test(k)) {
          const num = parseFloat(vRaw);
          if (Number.isFinite(num)) {
            persist.dx = clampNum(num, -480, 480);
            labels.push('X' + (persist.dx >= 0 ? '+' : '') + Math.round(persist.dx));
            matched = true;
            continue;
          }
        }
        if (/^(y|dy|纵移|偏移y)$/.test(k)) {
          const num = parseFloat(vRaw);
          if (Number.isFinite(num)) {
            persist.dy = clampNum(num, -480, 480);
            labels.push('Y' + (persist.dy >= 0 ? '+' : '') + Math.round(persist.dy));
            matched = true;
            continue;
          }
        }
        if (/^(旋转|角度|倾斜|rot|rotate|rotation|angle)$/.test(k)) {
          const num = parseFloat(vRaw);
          if (Number.isFinite(num)) {
            persist.rotDeg = clampNum(num, -45, 45);
            labels.push('旋转' + Math.round(persist.rotDeg) + '°');
            matched = true;
            continue;
          }
        }
        if (/^(翻转|镜像|转身|flip|mirror)$/.test(k)) {
          const isTrue = /^(1|true|yes|on|是|开|翻转|镜像)$/.test(vLow);
          persist.flipX = isTrue;
          labels.push(isTrue ? '翻转' : '取消翻转');
          matched = true;
          continue;
        }
        if (/^(透明度|透明|alpha|opacity)$/.test(k)) {
          const num = parseFloat(vRaw);
          if (Number.isFinite(num)) {
            persist.alpha = clampNum(num > 1 ? num / 100 : num, 0, 1);
            labels.push('透明' + Math.round(persist.alpha * 100) + '%');
            matched = true;
            continue;
          }
        }
        if (/^(动画|特效|演出|anim|effect|fx)$/.test(k)) {
          const sub = parseTransformTokens([vRaw]);
          if (sub.matched) {
            Object.assign(persist, sub.persist);
            Object.assign(oneshot, sub.oneshot);
            labels.push(...sub.labels);
            matched = true;
            continue;
          }
        }
        if (/^(动作|motion)$/.test(k)) {
          oneshot.motion = vRaw;
          labels.push('动作:' + vRaw);
          matched = true;
          continue;
        }
        if (/^(表情|exp|expression)$/.test(k)) {
          persist.customExp = vRaw;
          labels.push('表情:' + vRaw);
          matched = true;
          continue;
        }
        if (/^(换装|服装|衣服|outfit|costume)$/.test(k)) {
          persist.outfit = vRaw;
          labels.push('换装:' + vRaw);
          matched = true;
          continue;
        }
        if (/^(模型|立绘|model|l2d|url)$/.test(k)) {
          persist.modelUrl = vRaw;
          labels.push('切换模型');
          matched = true;
          continue;
        }
        if (/^(退场|离场|exit|leave|hide)$/.test(k)) {
          if (/^(1|true|yes|是)$/.test(vLow)) {
            persist.hidden = true;
            oneshot.anim = 'exit';
            labels.push('退场');
            matched = true;
            continue;
          }
        }
        if (/^(进场|登场|enter|show)$/.test(k)) {
          if (/^(1|true|yes|是)$/.test(vLow)) {
            persist.hidden = false;
            oneshot.anim = 'enter';
            labels.push('进场');
            matched = true;
            continue;
          }
        }
        if (/^(复位|还原|reset)$/.test(k)) {
          if (/^(1|true|yes|是)$/.test(vLow)) {
            persist.reset = true;
            labels.push('复位');
            matched = true;
            continue;
          }
        }
      }

      // 关键词速写形式
      if (/^(复位|还原|重置|归位|reset)$/.test(lower)) {
        persist.reset = true; labels.push('复位'); matched = true;
      } else if (/^(最左|farleft)$/.test(lower)) {
        persist.slot = 'farleft'; labels.push('最左'); matched = true;
      } else if (/^(左|左侧|左边|移左|left)$/.test(lower)) {
        persist.slot = 'left'; labels.push('左'); matched = true;
      } else if (/^(中|中间|居中|正中|移中|center|mid)$/.test(lower)) {
        persist.slot = 'center'; labels.push('中'); matched = true;
      } else if (/^(右|右侧|右边|移右|right)$/.test(lower)) {
        persist.slot = 'right'; labels.push('右'); matched = true;
      } else if (/^(最右|farright)$/.test(lower)) {
        persist.slot = 'farright'; labels.push('最右'); matched = true;
      } else if (/^(特写|大特写|closeup)$/.test(lower)) {
        persist.scaleMul = 1.15; labels.push('特写'); matched = true;
      } else if (/^(靠近|拉近|放大|近景|zoomin|near|closer)$/.test(lower)) {
        persist.scaleMul = 1.07; labels.push('靠近'); matched = true;
      } else if (/^(拉远|退后|缩小|远景|zoomout|far)$/.test(lower)) {
        persist.scaleMul = 0.90; labels.push('拉远'); matched = true;
      } else if (/^(正常大小|原大小|normal)$/.test(lower)) {
        persist.scaleMul = 1.0; labels.push('原尺寸'); matched = true;
      } else if (/^(左移)$/.test(lower)) {
        persist.dx = -90; labels.push('左移'); matched = true;
      } else if (/^(右移)$/.test(lower)) {
        persist.dx = 90; labels.push('右移'); matched = true;
      } else if (/^(上移)$/.test(lower)) {
        persist.dy = -65; labels.push('上移'); matched = true;
      } else if (/^(下移)$/.test(lower)) {
        persist.dy = 65; labels.push('下移'); matched = true;
      } else if (/^(翻转|镜像|转身|背身|flip|mirror)$/.test(lower)) {
        persist.flipX = true; labels.push('翻转'); matched = true;
      } else if (/^(取消翻转|正面|正面向|转回|unflip)$/.test(lower)) {
        persist.flipX = false; labels.push('取消翻转'); matched = true;
      } else if (/^(歪头|右倾|倾斜|tilt|tiltright)$/.test(lower)) {
        persist.rotDeg = 7; labels.push('歪头'); matched = true;
      } else if (/^(左倾|tiltleft)$/.test(lower)) {
        persist.rotDeg = -7; labels.push('左倾'); matched = true;
      } else if (/^(摆正|正身|straight)$/.test(lower)) {
        persist.rotDeg = 0; labels.push('摆正'); matched = true;
      } else if (/^(半透明|虚化|隐约|ghost)$/.test(lower)) {
        persist.alpha = 0.48; labels.push('半透明'); matched = true;
      } else if (/^(显形|不透明|实体|opaque)$/.test(lower)) {
        persist.alpha = 1.0; labels.push('显形'); matched = true;
      } else if (/^(进场|登场|滑入|出现|enter|slidein|show)$/.test(lower)) {
        persist.hidden = false; oneshot.anim = 'enter'; labels.push('进场'); matched = true;
      } else if (/^(退场|离场|离开|消失|隐藏|exit|leave|hide)$/.test(lower)) {
        persist.hidden = true; oneshot.anim = 'exit'; labels.push('退场'); matched = true;
      } else if (/^(跳一下|跳跃|开心跳|弹跳|jump|bounce)$/.test(lower)) {
        oneshot.anim = 'jump'; labels.push('跳一下'); matched = true;
      } else if (/^(颤抖|发抖|抖动|摇晃|shake|tremble)$/.test(lower)) {
        oneshot.anim = 'shake'; labels.push('颤抖'); matched = true;
      } else if (/^(震动)$/.test(lower)) {
        oneshot.anim = 'shake'; labels.push('震动'); matched = true;
      } else if (/^(点头|肯定|nod)$/.test(lower)) {
        oneshot.anim = 'nod'; labels.push('点头'); matched = true;
      } else if (/^(摇头|摆头|否认|shakehead)$/.test(lower)) {
        oneshot.anim = 'shakehead'; labels.push('摇头'); matched = true;
      } else if (/^(前倾|凑近|压近|lean)$/.test(lower)) {
        oneshot.anim = 'lean'; labels.push('前倾'); matched = true;
      } else if (/^(后仰|吓一跳|退一步|一惊|recoil|startle)$/.test(lower)) {
        oneshot.anim = 'recoil'; labels.push('后仰'); matched = true;
      } else if (/^(轻晃|摇摆|晃动|sway)$/.test(lower)) {
        oneshot.anim = 'sway'; labels.push('轻晃'); matched = true;
      } else if (/^(闪白|闪烁|高光|flash)$/.test(lower)) {
        oneshot.anim = 'flash'; labels.push('闪烁'); matched = true;
      }
    }

    return { persist, oneshot, labels, matched };
  }

  function parseStandaloneCueLine(line) {
    // 形式一：[L2D: 角色A | 靠近 | 翻转] / 【L2D：全员 | 复位】 / {L2D: 角色B | 退场}
    const bracketMatch = line.match(/^[\[【\{]\s*L2D\s*[:：|｜\s]\s*([\s\S]+?)\s*[\]】\}]$/i);
    if (bracketMatch) {
      const parts = bracketMatch[1].split(/[|｜,，;；]+/).map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const target = parts[0];
        const parsed = parseTransformTokens(parts.slice(1));
        if (parsed.matched) {
          return { target, ...parsed };
        }
      }
    }

    // 形式二：<L2D 角色="角色A" 站位="中" 缩放="1.3" 动画="跳一下" />
    const tagMatch = line.match(/^<L2D\b([\s\S]*?)\/?\s*>$/i);
    if (tagMatch) {
      const attrBody = tagMatch[1] || '';
      const tokens = [];
      let target = '';
      const attrRe = /([a-zA-Z\u4e00-\u9fa5_]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;
      let am;
      while ((am = attrRe.exec(attrBody)) !== null) {
        const k = am[1];
        const v = am[2] ?? am[3] ?? am[4];
        if (/^(角色|人物|对象|目标|char|character|target|name)$/i.test(k) && v) {
          target = v.trim();
        } else if (v != null) {
          tokens.push(k + '=' + v.trim());
        } else {
          tokens.push(k);
        }
      }
      if (target && tokens.length > 0) {
        const parsed = parseTransformTokens(tokens);
        if (parsed.matched) {
          return { target, ...parsed };
        }
      }
    }
    // 形式三：纯舞台切换短标 {角色(默认|换装:蓝白校服)} 或 [角色|换装=日常常服]（无对白正文）
    const shortCueMatch = line.match(/^(?:\{([^}()（）]+?)[（(]([^)）]+)[)）]\}|\[([^\]|]+?)\|([^\]]+)\])$/);
    if (shortCueMatch) {
      const target = (shortCueMatch[1] || shortCueMatch[3] || '').trim();
      const metaRaw = (shortCueMatch[2] || shortCueMatch[4] || '').trim();
      if (target && metaRaw) {
        const parts = metaRaw.split(/[|｜,，;；]+/).map(s => s.trim()).filter(Boolean);
        const startIdx = (parts.length > 1 && Object.prototype.hasOwnProperty.call(EMO_CONFIG, parts[0]) && !parseTransformTokens([parts[0]]).matched) ? 1 : 0;
        const parsed = parseTransformTokens(parts.slice(startIdx));
        if (parsed.matched) {
          return { target, ...parsed };
        }
      }
    }
    return null;
  }

  function formatCueSummary(cues) {
    return (cues || [])
      .map(c => c.target + '：' + (c.labels && c.labels.length ? c.labels.join(' · ') : '变换'))
      .join(' / ');
  }

  function parseTheaterData(rawText) {
    const cleaned = resolveMacros(String(rawText || ''))
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<\/?p[^>]*>/gi, '')
      .replace(/\r\n/g, '\n');

    const lines = cleaned.split('\n').map(s => s.trim()).filter(Boolean);
    const displayItems = [];
    const playItems = [];
    const castSet = new Set();
    let pendingCues = [];

    const tagRe = /^(?:\{([^}()（）]+?)(?:[（(]([^)）]+)[)）])?\}|\[([^\]|]+?)(?:\|([^\]]+))?\])\s*([\s\S]*)$/;

    for (const line of lines) {
      const cue = parseStandaloneCueLine(line);
      if (cue) {
        if (!isCameraTarget(cue.target) && !isAllTarget(cue.target)) {
          castSet.add(cue.target);
        }
        pendingCues.push(cue);
        displayItems.push({ type: 'cue', cue });
        continue;
      }

      const m = line.match(tagRe);
      if (m) {
        const speaker = (m[1] || m[3] || '').trim();
        const metaRaw = (m[2] || m[4] || '').trim();
        const text = (m[5] || '').trim();
        if (speaker && text) {
          let emotion = '默认';
          const lineCues = pendingCues.slice();
          pendingCues = [];
          let inlineLabels = [];

          if (metaRaw) {
            const parts = metaRaw.split(/[|｜,，;；]+/).map(s => s.trim()).filter(Boolean);
            if (parts.length > 0) {
              const firstIsEmo = Object.prototype.hasOwnProperty.call(EMO_CONFIG, parts[0]);
              const firstTest = parseTransformTokens([parts[0]]);
              let transformParts;
              if (firstIsEmo || (!firstTest.matched && !/[=:：]/.test(parts[0]))) {
                emotion = parts[0];
                transformParts = parts.slice(1);
              } else {
                transformParts = parts;
              }
              if (transformParts.length > 0) {
                const parsed = parseTransformTokens(transformParts);
                if (parsed.matched) {
                  lineCues.push({ target: speaker, ...parsed });
                  inlineLabels = parsed.labels;
                }
              }
            }
          }

          castSet.add(speaker);
          const item = {
            type: 'dialogue',
            speaker,
            emotion,
            text,
            cues: lineCues,
            inlineLabels
          };
          displayItems.push(item);
          playItems.push(item);
          continue;
        }
      }

      const narrItem = {
        type: 'narration',
        speaker: '',
        emotion: '',
        text: line,
        cues: pendingCues.slice(),
        inlineLabels: []
      };
      pendingCues = [];
      displayItems.push(narrItem);
      playItems.push(narrItem);
    }

    if (pendingCues.length > 0) {
      playItems.push({
        type: 'stage',
        speaker: '',
        emotion: '',
        text: '【舞台演出】' + formatCueSummary(pendingCues),
        cues: pendingCues.slice(),
        inlineLabels: []
      });
    }

    // 兜底自动换装预加载：若模型未在开场为某位出场角色显式写 [L2D: 角色 | 换装=...]，
    // 根据场景关键词自动推断默认服装并注入开场 cues，确保 preloader 能提前加载对应服装立绘
    if (playItems.length > 0 && castSet.size > 0) {
      const firstExplicitOutfit = new Set();
      for (let i = 0; i < playItems.length; i++) {
        const it = playItems[i];
        if (it && Array.isArray(it.cues)) {
          for (let j = 0; j < it.cues.length; j++) {
            const c = it.cues[j];
            if (c && c.outfit && c.target) firstExplicitOutfit.add(c.target);
          }
        }
        if (it && it.speaker) break; // 只检查开场第一句对白之前是否已声明
      }
      const dojoSet = new Set(['主角', '周跃', '林序', '谭景深', '吴一恒', '蔡正扬']);
      const sceneSample = cleaned.slice(0, 600);
      const isSchool = /(荔湾中学|教室|校服|走廊|操场|游泳馆|同桌|升旗)/.test(sceneSample);
      const isDojo = /(振南武馆|武馆|练功厅|木人桩|早功|早训|晨练|市体校|交流赛|对练|切磋|套路)/.test(sceneSample);
      const isSport = /(篮球场|打篮球|老榕树|跑步|五公里|夜跑)/.test(sceneSample);
      const autoCues = [];
      castSet.forEach((name) => {
        if (firstExplicitOutfit.has(name)) return;
        const preset = getCharPreset(name);
        const outfits = (preset && preset.outfits) || {};
        let targetOutfit = '';
        if (isSchool && outfits['蓝白校服']) targetOutfit = '蓝白校服';
        else if (isDojo && dojoSet.has(name) && outfits['练功服']) targetOutfit = '练功服';
        else if (isSport && name === '主角' && outfits['无袖球衣']) targetOutfit = '无袖球衣';
        else if (outfits['日常常服']) targetOutfit = '日常常服';
        if (targetOutfit) {
          autoCues.push({ target: name, outfit: targetOutfit, persist: { outfit: targetOutfit }, labels: ['换装:' + targetOutfit] });
        }
      });
      if (autoCues.length > 0) {
        if (!Array.isArray(playItems[0].cues)) playItems[0].cues = [];
        playItems[0].cues = autoCues.concat(playItems[0].cues);
      }
    }

    return {
      displayItems,
      scriptLines: playItems,
      castNames: Array.from(castSet)
    };
  }

  let rawTheaterInput = '';
  let displayLines = [];
  let scriptLines = [];
  let castNames = [];

  if (isPortalMode) {
    scriptLines = Array.isArray(portalBootData?.scriptLines) ? portalBootData.scriptLines : [];
    castNames = Array.isArray(portalBootData?.castNames) ? portalBootData.castNames : [];
  } else {
    rawTheaterInput = document.getElementById('wsTheaterRaw')?.value || '';
    // 兼容可选原始消息无损读取
    try {
      const getMsgsFn = typeof getChatMessages === 'function' ? getChatMessages : hostWindow().getChatMessages;
      if (typeof getMsgsFn === 'function' && typeof getCurrentMessageId === 'function') {
        const msgs = getMsgsFn(getCurrentMessageId());
        const rawMsg = Array.isArray(msgs) && msgs[0] && typeof msgs[0].message === 'string' ? msgs[0].message : '';
        if (rawMsg) {
          const re = /<Theater[^>]*>([\s\S]*?)<\/Theater>/gi;
          const matches = [];
          let m;
          while ((m = re.exec(rawMsg)) !== null) {
            matches.push(m[1] || '');
          }
          if (matches.length === 1 && matches[0]) {
            rawTheaterInput = matches[0];
          } else if (matches.length > 1) {
            const sample = rawTheaterInput.replace(/\s+/g, '').slice(0, 18);
            const hit = matches.find(x => x.replace(/\s+/g, '').includes(sample)) || matches[0];
            if (hit) rawTheaterInput = hit;
          }
        }
      }
    } catch (_) {}

    const parsedData = parseTheaterData(rawTheaterInput);
    displayLines = parsedData.displayItems;
    scriptLines = parsedData.scriptLines;
    castNames = parsedData.castNames;
  }

  function createDefaultActorTransform() {
    return {
      slot: null,
      slotOrder: 0,
      scaleMul: 1.0,
      dx: 0,
      dy: 0,
      rotDeg: 0,
      flipX: false,
      alpha: 1.0,
      hidden: false,
      modelUrl: '',
      customExp: '',
      outfit: ''
    };
  }

  function applyPersistToActor(st, persist, orderTick) {
    if (!persist) return;
    if (persist.reset) {
      Object.assign(st, createDefaultActorTransform());
    }
    if (persist.slot !== undefined) {
      st.slot = persist.slot;
      st.slotOrder = orderTick || 0;
    }
    if (persist.scaleMul !== undefined) st.scaleMul = persist.scaleMul;
    if (persist.dx !== undefined) st.dx = persist.dx;
    if (persist.dy !== undefined) st.dy = persist.dy;
    if (persist.rotDeg !== undefined) st.rotDeg = persist.rotDeg;
    if (persist.flipX !== undefined) st.flipX = persist.flipX;
    if (persist.outfit !== undefined) st.outfit = persist.outfit;
    if (persist.alpha !== undefined) st.alpha = persist.alpha;
    if (persist.hidden !== undefined) st.hidden = persist.hidden;
    if (persist.modelUrl !== undefined) st.modelUrl = persist.modelUrl;
    if (persist.customExp !== undefined) st.customExp = persist.customExp;
  }

  function computeStageStateAt(lineIdx) {
    const actors = {};
    castNames.forEach(n => { actors[n] = createDefaultActorTransform(); });
    const camera = { zoom: 1.0 };
    const stepAnims = {};
    const stepMotions = {};
    const cameraAnims = [];
    let orderTick = 1;

    const maxI = Math.min(Math.max(0, lineIdx), scriptLines.length - 1);
    for (let i = 0; i <= maxI; i++) {
      const cues = scriptLines[i]?.cues || [];
      for (const cue of cues) {
        orderTick++;
        if (isCameraTarget(cue.target)) {
          if (cue.persist?.reset) camera.zoom = 1.0;
          if (cue.persist?.scaleMul !== undefined) camera.zoom = clampNum(cue.persist.scaleMul, 0.88, 1.24);
          if (i === maxI && cue.oneshot?.anim) cameraAnims.push(cue.oneshot.anim);
          continue;
        }
        const targets = isAllTarget(cue.target) ? castNames : [cue.target];
        for (const name of targets) {
          if (!actors[name]) actors[name] = createDefaultActorTransform();
          applyPersistToActor(actors[name], cue.persist, orderTick);
          if (i === maxI) {
            if (cue.oneshot?.anim) stepAnims[name] = cue.oneshot.anim;
            if (cue.oneshot?.motion) stepMotions[name] = cue.oneshot.motion;
          }
        }
      }
    }

    // 智能防重叠让位：当两位可见角色落到同一槽位时，后指定的角色优先占槽，前者自动滑向空闲槽位
    const stageCast = castNames.slice(0, 3);
    const curLine = scriptLines[maxI];
    const curSpeaker = curLine && curLine.type === 'dialogue' ? curLine.speaker : '';
    const visibleNames = stageCast.filter(n => actors[n] && !actors[n].hidden);
    const slotOf = (name) => {
      const st = actors[name];
      if (st.slot) return st.slot;
      const idx = stageCast.indexOf(name);
      if (stageCast.length <= 1) return 'center';
      if (stageCast.length === 2) return idx === 0 ? 'left' : 'right';
      return idx === 0 ? 'left' : (idx === 1 ? 'center' : 'right');
    };
    const priorityOrder = visibleNames.slice().sort((a, b) => {
      const oa = (actors[a].slotOrder || 0) + (a === curSpeaker ? 0.5 : 0);
      const ob = (actors[b].slotOrder || 0) + (b === curSpeaker ? 0.5 : 0);
      return ob - oa;
    });
    const usedSlots = new Set();
    const fallbackPool = ['left', 'right', 'center', 'farleft', 'farright'];
    for (const name of priorityOrder) {
      const desired = slotOf(name);
      if (!usedSlots.has(desired)) {
        usedSlots.add(desired);
      } else {
        const free = fallbackPool.find(s => !usedSlots.has(s));
        if (free) {
          actors[name].slot = free;
          usedSlots.add(free);
        }
      }
    }

    return { actors, camera, stepAnims, stepMotions, cameraAnims };
  }

  function isVideoUrl(url) {
    return /\.(webm|mp4|mov|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function getActiveAssetBase() {
    const raw = (userCfg && typeof userCfg.assetBaseUrl === 'string' && userCfg.assetBaseUrl.trim())
      ? userCfg.assetBaseUrl.trim()
      : (typeof ADAPTER.defaultAssetBaseUrl === 'string' ? ADAPTER.defaultAssetBaseUrl.trim() : '');
    return raw.replace(/\/+$/, '');
  }

  function resolveAssetUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    if (/^(data:|blob:)/i.test(u)) return u;
    // 精确匹配随卡片内嵌的已确认新版；不依赖尚未更新的远端镜像。
    const relativeKey = u.replace(/^\.\//, '');
    const embeddedVideo = (window.__WS_EMBEDDED_VIDEOS__ || {})[relativeKey];
    if (embeddedVideo) return embeddedVideo;
    const embeddedSprite = (window.__WS_EMBEDDED_SPRITES__ || {})[relativeKey];
    if (embeddedSprite) return embeddedSprite;
    if (/^(https?:|\/)/i.test(u)) return encodeURI(u);
    const base = getActiveAssetBase();
    const joined = base ? (base + '/' + u.replace(/^\/+/, '')) : u;
    return encodeURI(joined);
  }

  // ==================== 小剧场偏好设置 & 美术资源本地持久缓存（Cache Storage） ====================
  const THEATER_PREF_KEY = 'ws_theater_prefs_v1';
  const WS_CACHE_NAME = 'ws-theater-assets-v1';
  const localAssetMap = new Map(); // 原始 URL -> 本地缓存 blob URL

  function loadTheaterPrefs() {
    const prefs = { autoClose: true, localCache: true };
    try {
      const raw = localStorage.getItem(THEATER_PREF_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.autoClose === 'boolean') prefs.autoClose = p.autoClose;
        if (typeof p.localCache === 'boolean') prefs.localCache = p.localCache;
      }
    } catch (_) {}
    return prefs;
  }
  let theaterPrefs = loadTheaterPrefs();
  function saveTheaterPrefs() {
    try { localStorage.setItem(THEATER_PREF_KEY, JSON.stringify(theaterPrefs)); } catch (_) {}
  }

  async function ensureLocalAsset(url) {
    if (!theaterPrefs.localCache || typeof caches === 'undefined' || !/^https?:/i.test(String(url || ''))) return '';
    if (localAssetMap.has(url)) return localAssetMap.get(url);
    try {
      const work = (async () => {
        const cache = await caches.open(WS_CACHE_NAME);
        let resp = await cache.match(url);
        if (!resp) {
          const net = await fetch(url, { mode: 'cors', credentials: 'omit' });
          if (!net || !net.ok) return '';
          try { await cache.put(url, net.clone()); } catch (_) {}
          resp = net;
        }
        const blob = await resp.blob();
        const bu = URL.createObjectURL(blob);
        localAssetMap.set(url, bu);
        return bu;
      })();
      return await Promise.race([work, new Promise((r) => setTimeout(() => r(''), 15000))]);
    } catch (_) {
      return '';
    }
  }

  function clearLocalAssetCache() {
    try { if (typeof caches !== 'undefined') caches.delete(WS_CACHE_NAME); } catch (_) {}
    localAssetMap.forEach((bu) => { try { URL.revokeObjectURL(bu); } catch (_) {} });
    localAssetMap.clear();
    preloadedUrls.clear();
  }

  // 统一把已缓存资源的 src 改写为本地 blob URL（覆盖所有 <img>/<video> 赋值点）
  (function installLocalSrcRewrite() {
    try {
      [[window.HTMLImageElement, 'src'], [window.HTMLMediaElement, 'src']].forEach(([Ctor, prop]) => {
        if (!Ctor) return;
        const desc = Object.getOwnPropertyDescriptor(Ctor.prototype, prop);
        if (!desc || !desc.set || desc.set.__wsLocalPatched) return;
        const newSet = function (v) {
          const key = typeof v === 'string' ? v : '';
          desc.set.call(this, (key && localAssetMap.get(key)) || v);
        };
        newSet.__wsLocalPatched = true;
        Object.defineProperty(Ctor.prototype, prop, { configurable: true, enumerable: desc.enumerable, get: desc.get, set: newSet });
      });
    } catch (_) {}
  })();

  // ==================== 服装与动态立绘分层预加载引擎 ====================
  const preloadedUrls = new Set();
  const queuedPreloadUrls = new Set();
  const preloadedImgCache = new Map();
  const preloadedVideoPool = new Map();
  const preloadQueue = [];
  let preloadActiveCount = 0;
  const MAX_PRELOAD_CONCURRENCY = 3;
  const MAX_PRELOAD_VIDEO_POOL = 20;

  function enqueueMediaPreload(url, kind, highPriority) {
    const clean = String(url || '').trim();
    if (!clean || /^(data:|blob:)/i.test(clean)) return;
    if (preloadedUrls.has(clean) || queuedPreloadUrls.has(clean)) return;
    if (kind === 'video' && (IS_IOS_WEBKIT || !isVideoUrl(clean))) return;
    queuedPreloadUrls.add(clean);
    const task = { url: clean, kind: kind || (isVideoUrl(clean) ? 'video' : 'img') };
    if (highPriority) preloadQueue.unshift(task);
    else preloadQueue.push(task);
    pumpPreloadQueue();
  }

  function runSinglePreload(task) {
    return ensureLocalAsset(task.url).then(() => runSinglePreloadRaw(task));
  }

  function runSinglePreloadRaw(task) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        queuedPreloadUrls.delete(task.url);
        if (ok) preloadedUrls.add(task.url);
        resolve(Boolean(ok));
      };
      const timer = setTimeout(() => done(false), task.kind === 'video' ? 10000 : 8000);

      if (task.kind === 'video') {
        try {
          const vid = document.createElement('video');
          vid.preload = 'auto';
          vid.muted = true;
          vid.playsInline = true;
          vid.setAttribute('muted', '');
          vid.setAttribute('playsinline', '');
          const finishOk = () => { clearTimeout(timer); done(true); };
          const finishErr = () => { clearTimeout(timer); done(false); };
          vid.addEventListener('loadeddata', finishOk, { once: true });
          vid.addEventListener('canplaythrough', finishOk, { once: true });
          vid.addEventListener('error', finishErr, { once: true });
          vid.src = task.url;
          vid.load();
          if (preloadedVideoPool.size >= MAX_PRELOAD_VIDEO_POOL) {
            const oldestKey = preloadedVideoPool.keys().next().value;
            const oldestVid = preloadedVideoPool.get(oldestKey);
            preloadedVideoPool.delete(oldestKey);
            try { oldestVid.removeAttribute('src'); oldestVid.load(); } catch (_) {}
          }
          preloadedVideoPool.set(task.url, vid);
        } catch (_) {
          clearTimeout(timer);
          done(false);
        }
        return;
      }

      try {
        const img = new Image();
        img.decoding = 'async';
        const finishOk = () => {
          clearTimeout(timer);
          if (typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(() => done(true));
          } else {
            done(true);
          }
        };
        const finishErr = () => { clearTimeout(timer); done(false); };
        img.addEventListener('load', finishOk, { once: true });
        img.addEventListener('error', finishErr, { once: true });
        img.src = task.url;
        if (preloadedImgCache.size >= 96) {
          const oldestImgKey = preloadedImgCache.keys().next().value;
          preloadedImgCache.delete(oldestImgKey);
        }
        preloadedImgCache.set(task.url, img);
      } catch (_) {
        clearTimeout(timer);
        done(false);
      }
    });
  }

  function pumpPreloadQueue() {
    while (preloadActiveCount < MAX_PRELOAD_CONCURRENCY && preloadQueue.length > 0) {
      const next = preloadQueue.shift();
      preloadActiveCount++;
      runSinglePreload(next).finally(() => {
        preloadActiveCount = Math.max(0, preloadActiveCount - 1);
        pumpPreloadQueue();
      });
    }
  }

  function clearPreloadPool() {
    preloadQueue.length = 0;
    queuedPreloadUrls.clear();
    preloadedVideoPool.forEach((v) => {
      try { v.removeAttribute('src'); v.load(); } catch (_) {}
    });
    preloadedVideoPool.clear();
    preloadedImgCache.clear();
  }

  function collectOutfitAssetsForBeat(lineIdx, options) {
    const opts = options || {};
    const staticOnly = Boolean(opts.staticOnly);
    const highPriority = Boolean(opts.highPriority);
    const outfitsOnly = Boolean(opts.outfitsOnly);
    if (!Array.isArray(scriptLines) || scriptLines.length === 0) return;
    const idx = Math.max(0, Math.min(scriptLines.length - 1, lineIdx));
    const st = computeStageStateAt(idx);
    const line = scriptLines[idx] || {};
    const speaker = line.type === 'dialogue' ? line.speaker : '';
    const emo = line.type === 'dialogue' ? (line.emotion || '默认') : '默认';
    const actors = new Set(castNames.slice(0, ALWAYS_ACTOR ? 4 : 3));
    if (ALWAYS_ACTOR) actors.add(ALWAYS_ACTOR);
    if (speaker) actors.add(speaker);

    actors.forEach((name) => {
      const effOutfit = resolveEffectiveOutfit(name, st);
      if (outfitsOnly && !effOutfit) return;
      const isSpk = speaker === name;
      // 同时覆盖待机呼吸、表情静态帧、说话口型与对应服装静态立绘
      const idleAsset = getCharAsset(name, '默认', { isTalking: false, outfit: effOutfit });
      if (idleAsset.sprite) enqueueMediaPreload(idleAsset.sprite, 'img', highPriority);
      if (!outfitsOnly && idleAsset.avatar) enqueueMediaPreload(idleAsset.avatar, 'img', highPriority);
      if (!staticOnly && idleAsset.dynamicVideo) {
        enqueueMediaPreload(idleAsset.dynamicVideo, 'video', highPriority);
      }
      if (isSpk) {
        const spkIdle = getCharAsset(name, emo, { isTalking: false, outfit: effOutfit });
        const spkTalk = getCharAsset(name, emo, { isTalking: true, outfit: effOutfit });
        if (spkIdle.sprite) enqueueMediaPreload(spkIdle.sprite, 'img', highPriority);
        if (!staticOnly) {
          if (spkTalk.dynamicVideo) enqueueMediaPreload(spkTalk.dynamicVideo, 'video', highPriority);
          if (spkIdle.dynamicVideo) enqueueMediaPreload(spkIdle.dynamicVideo, 'video', highPriority);
        }
      }
    });
  }

  function preloadSceneOutfits(startIdx, options) {
    const opts = options || {};
    const staticOnly = Boolean(opts.staticOnly);
    const bgMeta = resolveStageBackdropMeta();
    if (bgMeta && bgMeta.url) enqueueMediaPreload(bgMeta.url, 'img', true);
    if (!Array.isArray(scriptLines) || scriptLines.length === 0) return;

    const from = Math.max(0, Math.min(scriptLines.length - 1, Number(startIdx) || 0));
    // 第一梯队：整场中所有明确出现过“换装/服装”的对应立绘与动态（最优先预加载，避免换装黑帧或卡顿）
    for (let i = scriptLines.length - 1; i >= 0; i--) {
      collectOutfitAssetsForBeat(i, { staticOnly, outfitsOnly: true, highPriority: true });
    }
    // 第二梯队：起手句及未来 2 句的站场角色差分与头像
    for (let i = Math.min(scriptLines.length - 1, from + 2); i >= from; i--) {
      collectOutfitAssetsForBeat(i, { staticOnly, highPriority: true });
    }
    // 第三梯队：本场其余句段按顺序预加载
    for (let i = 0; i < scriptLines.length; i++) {
      if (i >= from && i <= from + 2) continue;
      collectOutfitAssetsForBeat(i, { staticOnly, highPriority: false });
    }
  }

  function collectSceneAssetTasks(startIdx, options) {
    const opts = options || {};
    const staticOnly = Boolean(opts.staticOnly);
    const tasks = [];
    const seen = new Set();
    const pushTask = (url, kind) => {
      const clean = String(url || '').trim();
      if (!clean || /^(data:|blob:)/i.test(clean)) return;
      if (preloadedUrls.has(clean) || seen.has(clean)) return;
      if (kind === 'video' && (IS_IOS_WEBKIT || !isVideoUrl(clean))) return;
      seen.add(clean);
      tasks.push({ url: clean, kind: kind || (isVideoUrl(clean) ? 'video' : 'img') });
    };

    const bgMeta = resolveStageBackdropMeta();
    if (bgMeta && bgMeta.url) pushTask(bgMeta.url, 'img');
    if (!Array.isArray(scriptLines) || scriptLines.length === 0) return tasks;

    const from = Math.max(0, Math.min(scriptLines.length - 1, Number(startIdx) || 0));
    const order = [];
    for (let i = from; i <= Math.min(scriptLines.length - 1, from + 2); i++) order.push(i);
    for (let i = 0; i < scriptLines.length; i++) {
      if (i < from || i > from + 2) order.push(i);
    }

    order.forEach((idx) => {
      const st = computeStageStateAt(idx);
      const line = scriptLines[idx] || {};
      const speaker = line.type === 'dialogue' ? line.speaker : '';
      const emo = line.type === 'dialogue' ? (line.emotion || '默认') : '默认';
      const actors = new Set(castNames.slice(0, ALWAYS_ACTOR ? 4 : 3));
      if (ALWAYS_ACTOR) actors.add(ALWAYS_ACTOR);
      if (speaker) actors.add(speaker);
      actors.forEach((name) => {
        const effOutfit = resolveEffectiveOutfit(name, st);
        const idleAsset = getCharAsset(name, '默认', { isTalking: false, outfit: effOutfit });
        if (idleAsset.sprite) pushTask(idleAsset.sprite, 'img');
        if (idleAsset.avatar) pushTask(idleAsset.avatar, 'img');
        if (!staticOnly && idleAsset.dynamicVideo) pushTask(idleAsset.dynamicVideo, 'video');
        if (speaker === name) {
          const spkIdle = getCharAsset(name, emo, { isTalking: false, outfit: effOutfit });
          const spkTalk = getCharAsset(name, emo, { isTalking: true, outfit: effOutfit });
          if (spkIdle.sprite) pushTask(spkIdle.sprite, 'img');
          if (!staticOnly) {
            if (spkTalk.dynamicVideo) pushTask(spkTalk.dynamicVideo, 'video');
            if (spkIdle.dynamicVideo) pushTask(spkIdle.dynamicVideo, 'video');
          }
        }
      });
    });

    // 额外预载本场出场角色的所有已配置服装静态立绘，确保换装瞬切无闪烁
    const stageCast = new Set(castNames.slice(0, 6));
    if (ALWAYS_ACTOR) stageCast.add(ALWAYS_ACTOR);
    stageCast.forEach((name) => {
      const c = userCfg.characters && userCfg.characters[name];
      if (!c || !c.outfits || typeof c.outfits !== 'object') return;
      Object.keys(c.outfits).forEach((oKey) => {
        const oa = getCharAsset(name, '默认', { isTalking: false, outfit: oKey });
        if (oa.sprite) pushTask(oa.sprite, 'img');
      });
    });
    return tasks;
  }

  function startStageWithPreload(startIdx, onReady) {
    const idx = Number(startIdx) || 0;
    const tasks = collectSceneAssetTasks(idx, { staticOnly: false });
    const overlay = document.getElementById('galPreloadOverlay');
    const fill = document.getElementById('galPreloadFill');
    const meta = document.getElementById('galPreloadMeta');
    const skipBtn = document.getElementById('galPreloadSkipBtn');

    const finishPlay = () => {
      if (overlay) overlay.classList.remove('open');
      showLine(idx);
      if (typeof onReady === 'function') onReady();
    };

    if (!tasks.length || !overlay) {
      finishPlay();
      return;
    }

    let settled = false;
    let doneCount = 0;
    const total = tasks.length;
    const updateUi = () => {
      const pct = Math.min(100, Math.round((doneCount / total) * 100));
      if (fill) fill.style.width = pct + '%';
      if (meta) meta.textContent = '已加载 ' + doneCount + ' / ' + total + ' 项美术资产（' + pct + '%）';
    };

    const complete = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (skipBtn) skipBtn.onclick = null;
      finishPlay();
    };

    overlay.classList.add('open');
    updateUi();
    if (skipBtn) {
      skipBtn.onclick = (e) => {
        e.stopPropagation();
        complete();
      };
    }

    const hardTimer = setTimeout(complete, 15000);
    let cursor = 0;
    const concurrency = Math.min(4, total);
    const worker = () => {
      if (settled || cursor >= total) return;
      const task = tasks[cursor++];
      runSinglePreload(task).finally(() => {
        doneCount++;
        updateUi();
        if (doneCount >= total) {
          complete();
        } else {
          worker();
        }
      });
    };
    for (let i = 0; i < concurrency; i++) worker();
  }

  function shouldEagerPreloadTheater() {
    try {
      const frame = window.frameElement;
      const mes = frame && frame.closest ? frame.closest('.mes') : null;
      const chat = mes && mes.parentElement ? mes.parentElement : null;
      if (!mes || !chat) return true;
      const allMes = Array.from(chat.querySelectorAll('.mes'));
      const pos = allMes.indexOf(mes);
      return pos < 0 || pos >= Math.max(0, allMes.length - 2);
    } catch (_) {
      return true;
    }
  }

  function pickDynamicVideo(c, emotion) {
    const emoInfo = EMO_CONFIG[emotion] || EMO_CONFIG['默认'];
    const emoVideos = c.emotionVideos || {};
    const vKey = emoInfo.videoKey || 'breath';
    return emoVideos[emotion] || emoVideos[vKey] || emoVideos[emoInfo.stSprite] || emoVideos.breath || c.dynamicVideo || '';
  }

  function pickOutfitAsset(c, outfitName) {
    if ((c && c.defaultOutfitOnly) || !outfitName || /^(默认|默认服装|原装|default|reset)$/i.test(outfitName)) return null;
    const map = (c && c.outfits && typeof c.outfits === 'object') ? c.outfits : {};
    if (map[outfitName]) return map[outfitName];
    const keys = Object.keys(map);
    const fuzzy = keys.find(k => k.includes(outfitName) || outfitName.includes(k));
    return fuzzy ? map[fuzzy] : null;
  }

  function getCharAsset(name, emotion, opts) {
    const c = userCfg.characters[name] || {};
    const emoInfo = EMO_CONFIG[emotion] || EMO_CONFIG['默认'];
    const emoAvatars = c.emotionAvatars || {};
    const emoSprites = c.emotionSprites || {};
    const isTalking = Boolean(opts && opts.isTalking);
    const outfitKey = opts && opts.outfit ? String(opts.outfit).trim() : '';
    const presetConfig = (ADAPTER.presetCharacters || {})[name] || {};
    const outfitEntry = presetConfig.defaultOutfitOnly ? null : pickOutfitAsset(c, outfitKey);
    const vKey = emoInfo.videoKey || 'breath';
    const outfitAvatars = outfitEntry && typeof outfitEntry === 'object' ? (outfitEntry.emotionAvatars || {}) : {};
    const avatarRaw = outfitAvatars[emotion] || outfitAvatars[vKey] ||
      (outfitEntry && outfitEntry.avatar) || emoAvatars[emotion] || emoAvatars[vKey] || c.avatar || '';
    const preset = (ADAPTER.presetCharacters || {})[name] || {};
    const matchedOutfit = Object.keys(c.outfits || {}).find(k => c.outfits[k] === outfitEntry);
    const embeddedOutfit = (c.defaultOutfitOnly || preset.defaultOutfitOnly) ? '' : (matchedOutfit || outfitKey);
    const embeddedAvatar = getEmbeddedAvatar(name, emotion, embeddedOutfit);
    let outfitSpriteRaw = '';
    let outfitDynamicRaw = '';
    if (outfitEntry) {
      if (typeof outfitEntry === 'string') {
        outfitSpriteRaw = outfitEntry;
        outfitDynamicRaw = isVideoUrl(outfitEntry) ? outfitEntry : '';
      } else if (typeof outfitEntry === 'object') {
        const outfitSprites = outfitEntry.emotionSprites || {};
        outfitSpriteRaw = outfitSprites[emotion] || outfitSprites[vKey] || outfitEntry.sprite || '';
        outfitDynamicRaw = pickDynamicVideo(outfitEntry, emotion, isTalking) || (isVideoUrl(outfitSpriteRaw) ? outfitSpriteRaw : '');
      }
    }
    const spriteRaw = outfitSpriteRaw || emoSprites[emotion] || emoSprites[emoInfo.stSprite] || c.sprite || avatarRaw || '';
    const dynamicRaw = outfitEntry
      ? outfitDynamicRaw
      : (pickDynamicVideo(c, emotion, isTalking) || (isVideoUrl(spriteRaw) ? spriteRaw : ''));
    const staticSpriteRaw = isVideoUrl(spriteRaw) ? (c.staticSprite || avatarRaw || '') : spriteRaw;
    return {
      color: c.color || hashColor(name),
      avatar: embeddedAvatar || resolveAssetUrl(avatarRaw),
      avatarOutfit: embeddedOutfit,
      sprite: resolveAssetUrl(staticSpriteRaw),
      dynamicVideo: resolveAssetUrl(dynamicRaw),
      live2dUrl: resolveAssetUrl((c.live2dUrl || '').trim()),
      scale: Number(c.scale) > 0 ? Number(c.scale) : 1.0,
      offsetX: Number.isFinite(Number(c.offsetX)) ? Number(c.offsetX) : 0,
      offsetY: Number.isFinite(Number(c.offsetY)) ? Number(c.offsetY) : 0
    };
  }

  // ==================== 角色与 L2D 配置面板（零场景冗余） ====================
  function mountConfigPanel(containerEl, onLiveTune) {
    const tpl = document.getElementById('wsCfgContentTpl');
    containerEl.innerHTML = '';
    containerEl.appendChild(tpl.content.cloneNode(true));

    const baseInput = containerEl.querySelector('[data-role="assetBaseUrl"]');
    if (baseInput) {
      baseInput.value = getActiveAssetBase();
    }

    const allChars = Array.from(new Set([...castNames, ...Object.keys(AVATAR_COLORS), ...Object.keys(userCfg.characters)]));
    const charsGrid = containerEl.querySelector('[data-role="charsGrid"]');

    allChars.forEach(name => {
      const c = userCfg.characters[name] || {};
      const color = c.color || hashColor(name);
      const scaleVal = Number(c.scale) > 0 ? Number(c.scale) : 1.0;
      const offsetXVal = Number.isFinite(Number(c.offsetX)) ? Number(c.offsetX) : 0;
      const offsetYVal = Number.isFinite(Number(c.offsetY)) ? Number(c.offsetY) : 0;
      const dynCount = c.emotionVideos ? Object.keys(c.emotionVideos).length : 0;

      const card = document.createElement('div');
      card.className = 'card';
      card.dataset.charName = name;
      card.innerHTML =
        '<div class="card-title"><span style="color:' + esc(color) + '">● ' + esc(name) +
          (CIRCLE_TAGS[name] ? ' <small style="font-weight:400;color:#607285;">' + esc(CIRCLE_TAGS[name]) + '</small>' : '') +
        '</span>' +
        (dynCount > 0 ? '<span class="badge">' + dynCount + '动态</span>' : '') +
        (castNames.includes(name) ? '<span class="badge">本场登场</span>' : '') +
        '</div>' +
        '<div class="cfg-field"><label>头像 URL</label><input type="text" data-k="avatar" value="' + esc(c.avatar || '') + '" placeholder="portraits_shiba/...png 或 https://..." /></div>' +
        '<div class="cfg-field"><label>静态立绘 URL</label><input type="text" data-k="sprite" value="' + esc(c.sprite || '') + '" placeholder="fullbody_v3/...png 或 https://..." /></div>' +
        '<div class="cfg-field"><label>动态立绘 URL（透明 .webm / .mp4）</label><input type="text" data-k="dynamicVideo" value="' + esc(c.dynamicVideo || (c.emotionVideos && c.emotionVideos.breath) || '') + '" placeholder="dynamic_idle/..._breath_alpha.webm" /></div>' +
        '<div class="cfg-field"><label>Live2D 模型 URL（.model3.json / .model.json）</label><input type="text" data-k="live2dUrl" value="' + esc(c.live2dUrl || '') + '" placeholder="https://.../model3.json" /></div>' +
        '<div class="cfg-row-3">' +
          '<div class="cfg-field"><label>缩放 <span data-v="scale">' + scaleVal.toFixed(2) + '</span></label><input type="range" min="0.4" max="2.0" step="0.05" data-k="scale" value="' + esc(scaleVal) + '" /></div>' +
          '<div class="cfg-field"><label>X偏移 <span data-v="offsetX">' + offsetXVal + '</span></label><input type="range" min="-240" max="240" step="10" data-k="offsetX" value="' + esc(offsetXVal) + '" /></div>' +
          '<div class="cfg-field"><label>Y偏移 <span data-v="offsetY">' + offsetYVal + '</span></label><input type="range" min="-240" max="240" step="10" data-k="offsetY" value="' + esc(offsetYVal) + '" /></div>' +
        '</div>';

      card.querySelectorAll('input[type="range"]').forEach(rng => {
        rng.addEventListener('input', function () {
          const k = rng.dataset.k;
          const labelSpan = card.querySelector('[data-v="' + k + '"]');
          if (labelSpan) labelSpan.textContent = k === 'scale' ? Number(rng.value).toFixed(2) : rng.value;
          const prev = userCfg.characters[name] || {};
          userCfg.characters[name] = { ...prev, [k]: Number(rng.value) };
          if (typeof onLiveTune === 'function') onLiveTune();
        });
      });

      charsGrid.appendChild(card);
    });

    containerEl.querySelectorAll('.app-tab').forEach(tab => {
      tab.addEventListener('click', function () {
        containerEl.querySelectorAll('.app-tab').forEach(x => x.classList.remove('active'));
        containerEl.querySelectorAll('.cfg-pane').forEach(x => x.classList.remove('active'));
        tab.classList.add('active');
        const pane = containerEl.querySelector('[data-cpane="' + tab.dataset.ctab + '"]');
        if (pane) pane.classList.add('active');
      });
    });

    containerEl.querySelector('[data-action="saveChars"]').addEventListener('click', function () {
      if (baseInput) {
        userCfg.assetBaseUrl = baseInput.value.trim();
      }
      charsGrid.querySelectorAll('.card').forEach(card => {
        const name = card.dataset.charName;
        const prev = userCfg.characters[name] || {};
        userCfg.characters[name] = {
          ...prev,
          avatar: card.querySelector('[data-k="avatar"]').value.trim(),
          sprite: card.querySelector('[data-k="sprite"]').value.trim(),
          dynamicVideo: card.querySelector('[data-k="dynamicVideo"]').value.trim(),
          live2dUrl: card.querySelector('[data-k="live2dUrl"]').value.trim(),
          scale: Number(card.querySelector('[data-k="scale"]').value) || 1.0,
          offsetX: Number(card.querySelector('[data-k="offsetX"]').value) || 0,
          offsetY: Number(card.querySelector('[data-k="offsetY"]').value) || 0
        };
      });
      saveSharedConfig(userCfg);
      if (typeof onLiveTune === 'function') onLiveTune(true);
      containerEl.querySelector('[data-role="charsToast"]').textContent = '已保存并同步至所有楼层';
    });

    containerEl.querySelector('[data-action="fillDemoL2d"]').addEventListener('click', function () {
      const first = castNames[0] || Object.keys(AVATAR_COLORS)[0] || '角色A';
      const card = charsGrid.querySelector('.card[data-char-name="' + first.replace(/"/g, '\\"') + '"]');
      if (card) {
        card.querySelector('[data-k="live2dUrl"]').value = DEMO_L2D_URL;
        containerEl.querySelector('[data-role="charsToast"]').textContent = '已填入 ' + first + ' 的示例 Live2D 模型，请点击保存';
      }
    });

    containerEl.querySelector('[data-action="probeNativeSprites"]').addEventListener('click', async function () {
      const toast = containerEl.querySelector('[data-role="charsToast"]');
      toast.textContent = '正在探测酒馆 /api/sprites/get …';
      let foundCount = 0;
      const targets = castNames.length ? castNames : Object.keys(AVATAR_COLORS);
      for (const name of targets) {
        try {
          const res = await fetch('/api/sprites/get?name=' + encodeURIComponent(name));
          if (!res.ok) continue;
          const list = await res.json();
          if (Array.isArray(list) && list.length > 0) {
            const prev = userCfg.characters[name] || {};
            const emoSprites = { ...(prev.emotionSprites || {}) };
            list.forEach(item => { if (item && item.label && item.path) emoSprites[item.label] = item.path; });
            const defPath = emoSprites.neutral || emoSprites.joy || list[0].path || '';
            if (defPath) {
              userCfg.characters[name] = { ...prev, sprite: prev.sprite || defPath, avatar: prev.avatar || defPath, emotionSprites: emoSprites };
              foundCount++;
            }
          }
        } catch (_) {}
      }
      if (foundCount > 0) {
        saveSharedConfig(userCfg);
        mountConfigPanel(containerEl, onLiveTune);
        if (typeof onLiveTune === 'function') onLiveTune(true);
        containerEl.querySelector('[data-role="charsToast"]').textContent = '已接入 ' + foundCount + ' 位角色的酒馆本地立绘';
      } else {
        toast.textContent = '未检测到酒馆本地立绘目录';
      }
    });

    containerEl.querySelector('[data-action="exportJson"]').addEventListener('click', function () {
      containerEl.querySelector('[data-role="jsonBox"]').value = JSON.stringify({
        assetBaseUrl: userCfg.assetBaseUrl || '',
        characters: userCfg.characters
      }, null, 2);
      containerEl.querySelector('[data-role="ioToast"]').textContent = '已生成配置 JSON';
    });

    containerEl.querySelector('[data-action="importJson"]').addEventListener('click', function () {
      try {
        const data = JSON.parse(containerEl.querySelector('[data-role="jsonBox"]').value.trim());
        if (data && typeof data.assetBaseUrl === 'string') {
          userCfg.assetBaseUrl = data.assetBaseUrl.trim();
        }
        if (data && data.app === 'emotion-avatar' && data.characters && typeof data.characters === 'object') {
          for (const [name, emoMap] of Object.entries(data.characters)) {
            if (emoMap && typeof emoMap === 'object') {
              const prev = userCfg.characters[name] || {};
              userCfg.characters[name] = {
                ...prev,
                avatar: emoMap['默认'] || Object.values(emoMap)[0] || prev.avatar || '',
                emotionAvatars: { ...(prev.emotionAvatars || {}), ...emoMap }
              };
            }
          }
        } else if (data && data.characters && typeof data.characters === 'object') {
          userCfg.characters = { ...userCfg.characters, ...data.characters };
        }
        saveSharedConfig(userCfg);
        mountConfigPanel(containerEl, onLiveTune);
        if (typeof onLiveTune === 'function') onLiveTune(true);
        containerEl.querySelector('[data-role="ioToast"]').textContent = '导入成功并同步';
      } catch (_) {
        containerEl.querySelector('[data-role="ioToast"]').textContent = 'JSON 格式无效';
      }
    });
  }

  // ==================== Live2D 状态机（并发锁 + 代次作废 + 切换表情彻底复位 + beforeModelUpdate） ====================
  const L2D_CDN = {
    pixi: [
      'https://cdn.jsdelivr.net/npm/pixi.js@6.5.10/dist/browser/pixi.min.js',
      'https://gcore.jsdelivr.net/npm/pixi.js@6.5.10/dist/browser/pixi.min.js'
    ],
    cubism2: [
      'https://cdn.jsdelivr.net/gh/dylanNew/live2d/webgl/Live2D/lib/live2d.min.js',
      'https://gcore.jsdelivr.net/gh/dylanNew/live2d/webgl/Live2D/lib/live2d.min.js'
    ],
    cubism4: [
      'https://cdn.jsdelivr.net/npm/live2dcubismcore@1.0.2/live2dcubismcore.min.js',
      'https://gcore.jsdelivr.net/npm/live2dcubismcore@1.0.2/live2dcubismcore.min.js',
      'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js'
    ],
    display: [
      'https://cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/index.min.js',
      'https://gcore.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/index.min.js'
    ]
  };

  function loadScriptWithFallback(urls) {
    return new Promise((resolve, reject) => {
      let i = 0;
      function next() {
        if (i >= urls.length) return reject(new Error('CDN 加载失败'));
        const s = document.createElement('script');
        s.src = urls[i++];
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => { s.remove(); next(); };
        document.head.appendChild(s);
      }
      next();
    });
  }

  let l2dSdkPromise = null;
  function ensureLive2DSdk() {
    if (window.PIXI && window.PIXI.live2d && window.PIXI.live2d.Live2DModel) return Promise.resolve();
    if (!l2dSdkPromise) {
      l2dSdkPromise = (async () => {
        if (!window.PIXI) await loadScriptWithFallback(L2D_CDN.pixi);
        await Promise.allSettled([
          window.Live2D ? Promise.resolve() : loadScriptWithFallback(L2D_CDN.cubism2),
          window.Live2DCubismCore ? Promise.resolve() : loadScriptWithFallback(L2D_CDN.cubism4)
        ]);
        if (!window.PIXI.live2d) await loadScriptWithFallback(L2D_CDN.display);
        if (window.PIXI?.live2d?.Live2DModel && window.PIXI?.Ticker) {
          window.PIXI.live2d.Live2DModel.registerTicker(window.PIXI.Ticker);
        }
      })().catch(err => { l2dSdkPromise = null; throw err; });
    }
    return l2dSdkPromise;
  }

  const PARAM_ALIASES = {
    EyeLOpen: ['ParamEyeLOpen', 'PARAM_EYE_L_OPEN'],
    EyeROpen: ['ParamEyeROpen', 'PARAM_EYE_R_OPEN'],
    EyeLSmile: ['ParamEyeLSmile', 'PARAM_EYE_L_SMILE'],
    EyeRSmile: ['ParamEyeRSmile', 'PARAM_EYE_R_SMILE'],
    BrowLY: ['ParamBrowLY', 'PARAM_BROW_L_Y'],
    BrowRY: ['ParamBrowRY', 'PARAM_BROW_R_Y'],
    BrowLAngle: ['ParamBrowLAngle', 'PARAM_BROW_L_ANGLE'],
    BrowRAngle: ['ParamBrowRAngle', 'PARAM_BROW_R_ANGLE'],
    MouthForm: ['ParamMouthForm', 'PARAM_MOUTH_FORM'],
    MouthOpenY: ['ParamMouthOpenY', 'PARAM_MOUTH_OPEN_Y'],
    Cheek: ['ParamCheek', 'PARAM_CHEEK'],
    AngleX: ['ParamAngleX', 'PARAM_ANGLE_X'],
    AngleY: ['ParamAngleY', 'PARAM_ANGLE_Y'],
    AngleZ: ['ParamAngleZ', 'PARAM_ANGLE_Z'],
    BodyAngleX: ['ParamBodyAngleX', 'PARAM_BODY_ANGLE_X']
  };

  function setCoreParam(coreModel, canonicalKey, value) {
    if (!coreModel) return;
    const candidates = PARAM_ALIASES[canonicalKey] || [canonicalKey];
    for (const id of candidates) {
      try {
        if (typeof coreModel.setParameterValueById === 'function') {
          if (typeof coreModel.getParameterIndex === 'function') {
            const idx = coreModel.getParameterIndex(id);
            if (idx >= 0) { coreModel.setParameterValueByIndex(idx, value); return; }
          } else {
            coreModel.setParameterValueById(id, value);
          }
        } else if (typeof coreModel.setParamFloat === 'function') {
          if (typeof coreModel.getParamIndex === 'function') {
            const idx = coreModel.getParamIndex(id);
            if (idx >= 0) { coreModel.setParamFloat(idx, value); return; }
          } else {
            coreModel.setParamFloat(id, value);
          }
        }
      } catch (_) {}
    }
  }

  function resetLive2DExpressionState(entry) {
    if (!entry || !entry.model) return;
    try {
      const em = entry.model.internalModel?.motionManager?.expressionManager;
      if (em) {
        if (typeof em.resetExpression === 'function') em.resetExpression();
        else if (em.defaultExpression && typeof em.setExpression === 'function') em.setExpression(em.defaultExpression);
        if ('currentExpression' in em) em.currentExpression = em.defaultExpression || null;
        if ('reserveExpressionIndex' in em) em.reserveExpressionIndex = -1;
        if (Array.isArray(em.expressionWeights)) {
          for (let i = 0; i < em.expressionWeights.length; i++) em.expressionWeights[i] = 0;
        }
      }
    } catch (_) {}
    entry.targetParams = { ...NEUTRAL_PARAMS };
  }

  let stageActive = false;
  let stageFullscreen = false;
  let currentIdx = 0;
  let typingTimer = null;
  let typingFullText = '';
  let typingPos = 0;
  let typingDone = true;
  let currentCharIsPause = false;
  let autoPlay = false;
  let autoTimer = null;
  let pixiApp = null;
  let stageResizeObserver = null;
  let activeSpeakerName = '';
  let syncEpoch = 0;
  const l2dModels = new Map();
  const l2dLoading = new Map();

  function setL2dToast(msg) {
    const el = document.getElementById('galL2dToast');
    if (!el) return;
    if (!msg) { el.classList.remove('show'); el.textContent = ''; }
    else { el.textContent = msg; el.classList.add('show'); }
  }

  function destroyLive2DEntry(entry) {
    if (!entry) return;
    entry.destroyed = true;
    try {
      if (entry.beforeUpdateHook && entry.model?.internalModel?.off) {
        entry.model.internalModel.off('beforeModelUpdate', entry.beforeUpdateHook);
      }
    } catch (_) {}
    try {
      if (pixiApp && entry.model?.parent) entry.model.parent.removeChild(entry.model);
    } catch (_) {}
    try { entry.model?.destroy(); } catch (_) {}
  }

  function destroyLive2DStage(preserveEpoch) {
    if (!preserveEpoch) syncEpoch++;
    l2dLoading.clear();
    l2dModels.forEach(entry => destroyLive2DEntry(entry));
    l2dModels.clear();
    if (stageResizeObserver) {
      try { stageResizeObserver.disconnect(); } catch (_) {}
      stageResizeObserver = null;
    }
    if (pixiApp) {
      try { pixiApp.destroy(false, { children: true, texture: true, baseTexture: true }); } catch (_) {}
      pixiApp = null;
    }
    setL2dToast('');
  }

  const ANIM_DURATIONS = Object.freeze({
    jump: 520,
    shake: 520,
    nod: 560,
    shakehead: 620,
    lean: 520,
    recoil: 540,
    sway: 1200,
    flash: 420,
    enter: 420,
    exit: 360
  });

  function computeOneShotAnimOffsets(anim, now) {
    const out = { dx: 0, dy: 0, scale: 1, rot: 0, angleX: null, angleY: 0, angleZ: 0, flash: 0 };
    if (!anim || !anim.type) return out;
    const dur = anim.duration || ANIM_DURATIONS[anim.type] || 520;
    const elapsed = now - anim.startTime;
    if (elapsed < 0 || elapsed >= dur) return out;
    const p = elapsed / dur;

    if (anim.type === 'jump') {
      const arc = Math.abs(Math.sin(p * Math.PI * 2));
      out.dy = -arc * (1 - p * 0.35) * 58;
      out.scale = 1 + Math.sin(p * Math.PI * 2) * 0.03;
    } else if (anim.type === 'shake') {
      const decay = 1 - p;
      out.dx = Math.sin(p * Math.PI * 10) * decay * 22;
      out.dy = Math.cos(p * Math.PI * 12) * decay * 4;
    } else if (anim.type === 'nod') {
      const w = Math.sin(p * Math.PI * 2);
      const dip = w * w;
      out.dy = dip * 20;
      out.angleY = -dip * 22;
    } else if (anim.type === 'shakehead') {
      const wave = Math.sin(p * Math.PI * 3) * (1 - p * 0.25);
      out.dx = wave * 8;
      out.angleX = wave * 26;
    } else if (anim.type === 'lean') {
      const wave = Math.sin(p * Math.PI);
      out.scale = 1 + wave * 0.09;
      out.dy = wave * 20;
    } else if (anim.type === 'recoil') {
      const wave = Math.sin(p * Math.PI);
      out.scale = 1 - wave * 0.07;
      out.dy = -wave * 24;
      out.dx = Math.sin(p * Math.PI * 6) * (1 - p) * 12;
    } else if (anim.type === 'sway') {
      const wave = Math.sin(p * Math.PI * 2);
      out.rot = wave * 0.055;
      out.dx = wave * 16;
      out.angleZ = wave * 8;
    } else if (anim.type === 'flash') {
      out.flash = Math.sin(p * Math.PI * 3) > 0 ? 1 : 0;
    }
    return out;
  }

  function triggerEntryAnimation(entry, animType) {
    if (!entry || !animType) return;
    const now = performance.now();
    entry.activeAnim = {
      type: animType,
      startTime: now,
      duration: ANIM_DURATIONS[animType] || 520
    };
    if (animType === 'enter' && entry.targetPose) {
      const slideSign = entry.targetPose.x < (entry.stageW || 1024) * 0.5 ? -1 : 1;
      entry.currentPose = {
        ...entry.targetPose,
        x: entry.targetPose.x + slideSign * 140,
        alpha: 0
      };
    }
  }

  function applyFrameParametersToEntry(entry, name) {
    if (!stageActive || entry.destroyed) return;
    const m = entry.model;
    const core = m?.internalModel?.coreModel;
    const now = performance.now();
    const dt = entry.lastFrameTime ? clampNum((now - entry.lastFrameTime) / 1000, 0.004, 0.12) : 0.016;
    entry.lastFrameTime = now;

    // 1. 帧率无关的丝滑插值 L2D 舞台变换姿态（站位、缩放、翻转、旋转、进退场透明度）
    const animOff = computeOneShotAnimOffsets(entry.activeAnim, now);
    if (entry.activeAnim && (now - entry.activeAnim.startTime) >= (entry.activeAnim.duration || 520)) {
      entry.activeAnim = null;
    }

    if (entry.targetPose && m) {
      const tp = entry.targetPose;
      if (!entry.currentPose) {
        entry.currentPose = { ...tp };
      } else {
        const cp = entry.currentPose;
        const pLerp = 1 - Math.exp(-11.5 * dt);
        const aLerp = 1 - Math.exp(-14.0 * dt);
        cp.x += (tp.x - cp.x) * pLerp;
        cp.y += (tp.y - cp.y) * pLerp;
        cp.scaleX += (tp.scaleX - cp.scaleX) * pLerp;
        cp.scaleY += (tp.scaleY - cp.scaleY) * pLerp;
        cp.rotation += (tp.rotation - cp.rotation) * pLerp;
        cp.alpha += (tp.alpha - cp.alpha) * aLerp;
        if (Math.abs(tp.alpha - cp.alpha) < 0.03) cp.alpha = tp.alpha;
      }
      const cp = entry.currentPose;
      m.x = cp.x + animOff.dx;
      m.y = cp.y + animOff.dy;
      m.scale.set(cp.scaleX * animOff.scale, cp.scaleY * animOff.scale);
      m.rotation = cp.rotation + animOff.rot;
      m.alpha = clampNum(cp.alpha, 0, 1);
      m.visible = m.alpha > 0.04;
      if (animOff.flash) {
        m.tint = 0xffffff;
      } else if (m.alpha < 0.95) {
        const base = entry.baseTint != null ? entry.baseTint : 0xffffff;
        const f = clampNum(m.alpha, 0.15, 1);
        const r = Math.round(((base >> 16) & 255) * f);
        const g = Math.round(((base >> 8) & 255) * f);
        const b = Math.round((base & 255) * f);
        m.tint = (r << 16) | (g << 8) | b;
      } else {
        m.tint = entry.baseTint != null ? entry.baseTint : 0xffffff;
      }
    }

    if (!core) return;

    // 2. 骨骼表情与口型同步插值（帧率无关）
    const target = entry.targetParams || NEUTRAL_PARAMS;
    const cur = entry.currentParams;
    const lerp = 1 - Math.exp(-13.0 * dt);

    for (const k of Object.keys(NEUTRAL_PARAMS)) {
      const tVal = target[k] != null ? target[k] : NEUTRAL_PARAMS[k];
      cur[k] = cur[k] == null ? tVal : (cur[k] + (tVal - cur[k]) * lerp);
    }

    let blinkMul = 1.0;
    if (cur.EyeLOpen > 0.4) {
      const phase = ((now + (entry.blinkSeed || 0)) % 4200);
      if (phase > 4040) blinkMul = Math.abs(Math.cos(((phase - 4040) / 160) * Math.PI));
    }

    const breathWave = Math.sin((now + (entry.blinkSeed || 0)) / 1200);
    setCoreParam(core, 'EyeLOpen', cur.EyeLOpen * blinkMul);
    setCoreParam(core, 'EyeROpen', cur.EyeROpen * blinkMul);
    setCoreParam(core, 'EyeLSmile', cur.EyeLSmile);
    setCoreParam(core, 'EyeRSmile', cur.EyeRSmile);
    setCoreParam(core, 'BrowLY', cur.BrowLY);
    setCoreParam(core, 'BrowRY', cur.BrowRY);
    setCoreParam(core, 'BrowLAngle', cur.BrowLAngle);
    setCoreParam(core, 'BrowRAngle', cur.BrowRAngle);
    setCoreParam(core, 'MouthForm', cur.MouthForm);
    setCoreParam(core, 'Cheek', cur.Cheek);
    if (animOff.angleX !== null) {
      setCoreParam(core, 'AngleX', animOff.angleX);
    }
    setCoreParam(core, 'AngleZ', (cur.AngleZ || 0) + breathWave * 1.1 + animOff.angleZ);
    setCoreParam(core, 'AngleY', (cur.AngleY || 0) + Math.cos(now / 1550) * 1.4 + animOff.angleY);
    setCoreParam(core, 'BodyAngleX', (cur.BodyAngleX || 0) + breathWave * 0.9);

    let mouthOpen = cur.BaseMouthOpen || 0;
    if (name === activeSpeakerName && !typingDone && !currentCharIsPause) {
      mouthOpen = Math.min(1.0, 0.16 + Math.abs(Math.sin(now / 70) * Math.cos(now / 112)) * 0.80);
    }
    setCoreParam(core, 'MouthOpenY', mouthOpen);
  }

  function applyEmotionToEntry(entry, emotion, customExp) {
    if (!entry || !entry.model || entry.destroyed) return;
    const emoKey = emotion || '默认';
    const expSig = emoKey + '::' + (customExp || '');
    if (entry.appliedEmotion === expSig) return;

    resetLive2DExpressionState(entry);

    const emoInfo = EMO_CONFIG[emoKey] || EMO_CONFIG['默认'];
    entry.targetParams = { ...NEUTRAL_PARAMS, ...(emoInfo.params || {}) };
    entry.appliedEmotion = expSig;

    try {
      const em = entry.model.internalModel?.motionManager?.expressionManager;
      if (em && Array.isArray(em.definitions) && em.definitions.length > 0) {
        const names = em.definitions.map(d => String(d.Name || d.name || d.File || d.file || ''));
        if (customExp) {
          const targetLower = customExp.toLowerCase();
          const idx = names.findIndex(n => n.toLowerCase().includes(targetLower));
          if (idx >= 0) { entry.model.expression(idx); return; }
        }
        if (emoKey !== '默认' && emoInfo.l2dNames && emoInfo.l2dNames.length > 0) {
          for (const alias of emoInfo.l2dNames) {
            const idx = names.findIndex(n => n.toLowerCase().includes(alias));
            if (idx >= 0) { entry.model.expression(idx); break; }
          }
        }
      }
    } catch (_) {}
  }

  function triggerLive2DMotion(entry, motionName) {
    if (!entry || !entry.model || entry.destroyed || !motionName) return;
    try {
      if (typeof entry.model.motion === 'function') {
        entry.model.motion(motionName);
      }
    } catch (_) {}
  }

  async function loadOrGetLive2DModel(name, url, myEpoch) {
    const existing = l2dModels.get(name);
    if (existing && existing.url === url && !existing.destroyed) return existing;
    if (existing) { destroyLive2DEntry(existing); l2dModels.delete(name); }

    const loadKey = name + '::' + url;
    if (l2dLoading.has(loadKey)) return l2dLoading.get(loadKey);

    const promise = (async () => {
      try {
        setL2dToast('正在加载 ' + name + ' 的 Live2D 立绘…');
        const model = await window.PIXI.live2d.Live2DModel.from(url, { autoInteract: false });
        if (!stageActive || !pixiApp || myEpoch !== syncEpoch) {
          try { model.destroy(); } catch (_) {}
          return null;
        }
        const dup = l2dModels.get(name);
        if (dup) { destroyLive2DEntry(dup); l2dModels.delete(name); }

        model.anchor.set(0.5, 1.0);
        const natW = model.internalModel?.originalWidth || model.internalModel?.width || model.width || 800;
        const natH = model.internalModel?.originalHeight || model.internalModel?.height || model.height || 1000;

        const entry = {
          model, url, natW, natH,
          aspect: natW / Math.max(1, natH),
          appliedEmotion: '',
          targetParams: { ...NEUTRAL_PARAMS },
          currentParams: { ...NEUTRAL_PARAMS },
          targetPose: null,
          currentPose: null,
          activeAnim: null,
          baseTint: 0xffffff,
          stageW: 1024,
          blinkSeed: Math.floor(Math.random() * 3500),
          destroyed: false,
          beforeUpdateHook: null,
          justCreated: true
        };

        if (model.internalModel && typeof model.internalModel.on === 'function') {
          entry.beforeUpdateHook = function () { applyFrameParametersToEntry(entry, name); };
          model.internalModel.on('beforeModelUpdate', entry.beforeUpdateHook);
        }

        pixiApp.stage.addChild(model);
        l2dModels.set(name, entry);
        return entry;
      } catch (_) {
        setL2dToast(name + ' 的 Live2D 加载失败，已降级静态立绘');
        return null;
      } finally {
        l2dLoading.delete(loadKey);
      }
    })();

    l2dLoading.set(loadKey, promise);
    return promise;
  }

  const ALWAYS_ACTOR = (ADAPTER.protagonistAlwaysOnStage && ADAPTER.protagonistName)
    ? String(ADAPTER.protagonistName).trim()
    : '';

  function resolveEffectiveOutfit(name, stageState) {
    const tr = stageState && stageState.actors ? stageState.actors[name] : null;
    if (tr && tr.outfit) return tr.outfit;
    if (ALWAYS_ACTOR && name === ALWAYS_ACTOR && stageState && stageState.actors) {
      const c = userCfg.characters[name] || {};
      for (const [otherName, otherTr] of Object.entries(stageState.actors)) {
        if (otherName !== name && otherTr && otherTr.outfit && pickOutfitAsset(c, otherTr.outfit)) {
          return otherTr.outfit;
        }
      }
    }
    return '';
  }

  function getActiveStageCast() {
    const maxSlots = ALWAYS_ACTOR ? 4 : 3;
    const list = castNames.slice(0, maxSlots);
    if (ALWAYS_ACTOR && !list.includes(ALWAYS_ACTOR)) {
      list.unshift(ALWAYS_ACTOR);
      if (list.length > maxSlots) list.length = maxSlots;
    }
    const cur = scriptLines[currentIdx];
    if (cur && cur.type === 'dialogue' && !list.includes(cur.speaker)) {
      if (list.length < maxSlots) list.push(cur.speaker);
      else list[list.length - 1] = cur.speaker;
    }
    return list;
  }

  function getSlotXRatio(index, total, explicitSlot) {
    if (explicitSlot && SLOT_RATIOS[explicitSlot] != null) return SLOT_RATIOS[explicitSlot];
    if (total <= 1) return 0.5;
    if (total === 2) return index === 0 ? 0.29 : 0.71;
    if (total === 3) return index === 0 ? 0.22 : (index === 1 ? 0.5 : 0.78);
    const four = [0.15, 0.38, 0.62, 0.85];
    return four[Math.min(index, four.length - 1)];
  }

  function getSlotClass(index, total, explicitSlot) {
    if (explicitSlot === 'farleft' || explicitSlot === 'left') return 'pos-left';
    if (explicitSlot === 'center') return 'pos-center';
    if (explicitSlot === 'right' || explicitSlot === 'farright') return 'pos-right';
    if (total <= 1) return 'pos-center';
    if (total === 2) return index === 0 ? 'pos-left' : 'pos-right';
    return index === 0 ? 'pos-left' : (index === 1 ? 'pos-mid' : 'pos-right');
  }

  function computeActorTargetPose(entry, slotIndex, total, w, h, asset, isSpeaking, hasSpeaker, tr, camZoom) {
    const t = tr || createDefaultActorTransform();
    const isChibi = entry.aspect >= 0.78;
    const targetH = isChibi ? (h * 0.72) : (h * 1.26);
    const scaleMul = t.scaleMul || 1.0;
    const focusScale = isSpeaking ? 1.04 : 0.96;
    const absScale = (targetH / Math.max(1, entry.natH)) * asset.scale * focusScale * scaleMul * (camZoom || 1.0);

    // 放大/特写时自动向下补偿 Y 坐标，保证角色脸部与双眼居中不被顶边裁切
    let zoomCompY = 0;
    if (scaleMul > 1.0) {
      zoomCompY = (scaleMul - 1.0) * targetH * (isChibi ? 0.52 : 0.84);
    } else if (scaleMul < 1.0) {
      zoomCompY = (scaleMul - 1.0) * targetH * 0.18;
    }

    const xRatio = getSlotXRatio(slotIndex, total, t.slot);
    const baseX = w * xRatio + asset.offsetX + (t.dx || 0);
    const baseY = (isChibi ? (h * 0.90) : (h * 1.32)) + asset.offsetY + (t.dy || 0) + zoomCompY;
    const exitOffsetY = t.hidden ? 60 : 0;

    return {
      x: baseX,
      y: baseY + exitOffsetY,
      scaleX: t.flipX ? -absScale : absScale,
      scaleY: absScale,
      rotation: ((t.rotDeg || 0) * Math.PI) / 180,
      alpha: t.hidden ? 0 : clampNum(t.alpha != null ? t.alpha : 1.0, 0, 1)
    };
  }

  function layoutLive2DEntry(entry, slotIndex, total, w, h, asset, isSpeaking, hasSpeaker, tr, camZoom, snapImmediate) {
    const m = entry.model;
    entry.stageW = w;
    entry.baseTint = (isSpeaking || !hasSpeaker) ? 0xffffff : 0x8f9cb2;
    m.zIndex = isSpeaking ? 20 : (5 + slotIndex);

    const nextPose = computeActorTargetPose(entry, slotIndex, total, w, h, asset, isSpeaking, hasSpeaker, tr, camZoom);
    entry.targetPose = nextPose;

    // 当角色需要重新显示时立刻恢复 visible，确保 PIXI 恢复帧更新与渐入动画
    if (nextPose.alpha > 0.04) {
      m.visible = true;
    }

    if (snapImmediate || !entry.currentPose) {
      entry.currentPose = { ...nextPose };
      m.x = nextPose.x;
      m.y = nextPose.y;
      m.scale.set(nextPose.scaleX, nextPose.scaleY);
      m.rotation = nextPose.rotation;
      m.alpha = nextPose.alpha;
      m.visible = nextPose.alpha > 0.04;
      m.tint = entry.baseTint;
    }
  }

  function triggerStageCameraEffects(cameraAnims) {
    const stageEl = document.getElementById('galStage');
    if (!stageEl || !Array.isArray(cameraAnims) || cameraAnims.length === 0) return;
    if (cameraAnims.includes('shake')) {
      WsTheaterAudio.playCameraSfx('shake');
      stageEl.classList.remove('cam-shake');
      void stageEl.offsetWidth;
      stageEl.classList.add('cam-shake');
      setTimeout(() => stageEl.classList.remove('cam-shake'), 520);
    }
    if (cameraAnims.includes('flash')) {
      WsTheaterAudio.playCameraSfx('flash');
      stageEl.classList.remove('cam-flash');
      void stageEl.offsetWidth;
      stageEl.classList.add('cam-flash');
      setTimeout(() => stageEl.classList.remove('cam-flash'), 440);
    }
  }

  function applySlotTransformStyle(slot, idx, total, asset, isSpeaking, hasSpeaker, tr, camZoom) {
    slot.style.setProperty('--char-color', asset.color);
    if ((tr.slot && SLOT_RATIOS[tr.slot] != null) || total >= 4) {
      slot.style.left = (getSlotXRatio(idx, total, tr.slot) * 100 - 18).toFixed(1) + '%';
    } else {
      slot.style.left = '';
    }
    const baseScale = asset.scale || 1;
    const rawScaleMul = clampNum(tr.scaleMul || 1, 0.65, 1.20);
    const spScale = baseScale * rawScaleMul * (hasSpeaker ? (isSpeaking ? 1.02 : 0.97) : 1.0) * (camZoom || 1);
    const spFlip = tr.flipX ? -1 : 1;
    // 放大靠近时轻微下移，避免发顶撞到舞台上沿
    const zoomDropY = rawScaleMul > 1.01 ? Math.round((rawScaleMul - 1.0) * 180) : 0;
    const tx = Math.round((asset.offsetX || 0) + (tr.dx || 0));
    const ty = Math.round((asset.offsetY || 0) + (tr.dy || 0) + zoomDropY + (tr.hidden ? 40 : 0));
    // 2D 全身立绘以脚底为轴心，不做 ±10° 以内的“歪头”整身倾斜（仅保留给 Live2D 头部骨骼）
    const domRotDeg = Math.abs(tr.rotDeg || 0) <= 10 ? 0 : Math.round(tr.rotDeg || 0);
    slot.style.transform =
      'translate(' + tx + 'px,' + ty + 'px) ' +
      'scaleX(' + (spScale * spFlip).toFixed(3) + ') scaleY(' + spScale.toFixed(3) + ') ' +
      (domRotDeg ? ('rotate(' + domRotDeg + 'deg)') : '');
    slot.style.opacity = tr.hidden ? '0' : String(clampNum(tr.alpha != null ? tr.alpha : 1, 0, 1));
  }

  function buildStandeeCard(name, asset, emo) {
    const card = document.createElement('div');
    card.className = 'gal-standee-card';
    const av = document.createElement('div');
    av.className = 'gal-standee-avatar';
    const embAv = getEmbeddedAvatar(name);
    if (asset.avatar || embAv) {
      const img = document.createElement('img');
      img.alt = name;
      img.onerror = function () {
        if (embAv && img.dataset.fbUsed !== '1') {
          img.dataset.fbUsed = '1';
          img.src = embAv;
          return;
        }
        av.textContent = name.slice(-1);
      };
      img.src = asset.avatar || embAv;
      av.appendChild(img);
    } else {
      av.textContent = name.slice(-1);
    }
    const nm = document.createElement('div');
    nm.className = 'gal-standee-name';
    nm.textContent = name;
    const sub = document.createElement('div');
    sub.className = 'gal-standee-sub';
    sub.textContent = CIRCLE_TAGS[name] || '';
    const em = document.createElement('div');
    em.className = 'gal-standee-emo';
    em.textContent = emo;
    card.appendChild(av);
    card.appendChild(nm);
    if (sub.textContent) card.appendChild(sub);
    card.appendChild(em);
    return card;
  }

  function renderSlotMedia(slot, name, asset, emo) {
    const fallbackToStaticImg = () => {
      slot.innerHTML = '';
      const embSp = getEmbeddedSprite(asset.sprite, name);
      if (asset.sprite || embSp) {
        const img = document.createElement('img');
        img.className = 'gal-sprite-img' + (IS_IOS_WEBKIT ? ' is-ios-breath' : '');
        img.alt = name;
        img.onerror = function () {
          if (embSp && img.dataset.fbUsed !== '1') {
            img.dataset.fbUsed = '1';
            img.src = embSp;
            return;
          }
          slot.innerHTML = '';
          slot.appendChild(buildStandeeCard(name, asset, emo));
        };
        img.src = asset.sprite || embSp;
        slot.appendChild(img);
      } else {
        slot.appendChild(buildStandeeCard(name, asset, emo));
      }
    };

    if (asset.dynamicVideo && !IS_IOS_WEBKIT) {
      const targetUrl = asset.dynamicVideo;
      const curVid = slot.querySelector('video.gal-sprite-video:not(.is-incoming)');
      if (curVid && curVid.dataset.src === targetUrl) {
        if (curVid.paused) {
          const p = curVid.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        return;
      }

      // 清理尚未完成的旧预加载节点
      slot.querySelectorAll('video.gal-sprite-video.is-incoming').forEach(v => v.remove());

      const nextVid = document.createElement('video');
      nextVid.className = 'gal-sprite-video' + (curVid ? ' is-incoming' : '');
      nextVid.autoplay = true;
      nextVid.loop = true;
      nextVid.muted = true;
      nextVid.playsInline = true;
      nextVid.preload = 'auto';
      nextVid.setAttribute('autoplay', '');
      nextVid.setAttribute('loop', '');
      nextVid.setAttribute('muted', '');
      nextVid.setAttribute('playsinline', '');
      nextVid.dataset.src = targetUrl;
      nextVid.src = targetUrl;

      let settled = false;
      const promote = () => {
        if (settled || !nextVid.parentNode) return;
        settled = true;
        nextVid.classList.remove('is-incoming');
        Array.from(slot.children).forEach(ch => {
          if (ch !== nextVid) ch.remove();
        });
        const p = nextVid.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      };

      nextVid.addEventListener('loadeddata', promote, { once: true });
      nextVid.addEventListener('canplay', promote, { once: true });
      nextVid.onerror = function () {
        if (settled) return;
        settled = true;
        nextVid.remove();
        if (!curVid) fallbackToStaticImg();
      };

      if (!curVid) {
        slot.innerHTML = '';
      }
      slot.appendChild(nextVid);
      const p = nextVid.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return;
    }

    if (asset.sprite) {
      let img = slot.querySelector('img.gal-sprite-img');
      if (!img) {
        slot.innerHTML = '';
        img = document.createElement('img');
        img.className = 'gal-sprite-img' + (IS_IOS_WEBKIT ? ' is-ios-breath' : '');
        img.alt = name;
        slot.appendChild(img);
      }
      const embSp = getEmbeddedSprite(asset.sprite, name);
      img.onerror = function () {
        if (embSp && img.dataset.fbUsed !== '1') {
          img.dataset.fbUsed = '1';
          img.src = embSp;
          return;
        }
        slot.innerHTML = '';
        slot.appendChild(buildStandeeCard(name, asset, emo));
      };
      if (img.dataset.src !== asset.sprite) {
        img.dataset.src = asset.sprite;
        img.dataset.fbUsed = '0';
        img.src = asset.sprite;
      }
      return;
    }

    slot.innerHTML = '';
    slot.appendChild(buildStandeeCard(name, asset, emo));
  }

  function updateActiveSpeakerVideoState(isTalking) {
    if (!stageActive || !activeSpeakerName) return;
    const spritesHost = document.getElementById('galSpritesHost');
    if (!spritesHost) return;
    const slot = Array.from(spritesHost.children).find(el => el.dataset && el.dataset.actor === activeSpeakerName);
    if (!slot) return;
    const cur = scriptLines[currentIdx] || {};
    if (cur.type !== 'dialogue' || cur.speaker !== activeSpeakerName) return;
    const emo = cur.emotion || '默认';
    const stageState = computeStageStateAt(currentIdx);
    const activeOutfit = resolveEffectiveOutfit(activeSpeakerName, stageState);
    const asset = getCharAsset(activeSpeakerName, emo, { isTalking: Boolean(isTalking), outfit: activeOutfit });
    renderSlotMedia(slot, activeSpeakerName, asset, emo);
  }

  function relayoutAllLive2D() {
    if (!stageActive) return;
    const stageEl = document.getElementById('galStage');
    const w = stageEl.clientWidth || 1024;
    const h = stageEl.clientHeight || 576;
    if (pixiApp) pixiApp.renderer.resize(w, h);

    const actors = getActiveStageCast();
    const cur = scriptLines[currentIdx] || {};
    const speaker = cur.type === 'dialogue' ? cur.speaker : '';
    const emo = cur.type === 'dialogue' ? (cur.emotion || '默认') : '默认';
    const stageState = computeStageStateAt(currentIdx);
    const spritesHost = document.getElementById('galSpritesHost');

    actors.forEach((name, idx) => {
      const isSpeaking = speaker === name;
      const tr = stageState.actors[name] || createDefaultActorTransform();
      const effOutfit = resolveEffectiveOutfit(name, stageState);
      const asset = getCharAsset(name, isSpeaking ? emo : '默认', { isTalking: isSpeaking && !typingDone, outfit: effOutfit });
      const entry = l2dModels.get(name);
      if (entry && !entry.destroyed) {
        layoutLive2DEntry(entry, idx, actors.length, w, h, asset, isSpeaking, Boolean(speaker), stageState.actors[name], stageState.camera.zoom, true);
        return;
      }
      if (spritesHost) {
        const slot = Array.from(spritesHost.children).find(el => el.dataset && el.dataset.actor === name);
        if (slot) {
          const tr = stageState.actors[name] || createDefaultActorTransform();
          applySlotTransformStyle(slot, idx, actors.length, asset, isSpeaking, Boolean(speaker), tr, stageState.camera.zoom);
        }
      }
    });
    if (pixiApp) pixiApp.stage.sortableChildren = true;
  }

  async function syncStageActors(speaker, emotion, triggerStepAnims) {
    const myEpoch = ++syncEpoch;
    activeSpeakerName = speaker || '';
    const actors = getActiveStageCast();
    const stageState = computeStageStateAt(currentIdx);
    const spritesHost = document.getElementById('galSpritesHost');

    if (triggerStepAnims && stageState.cameraAnims.length > 0) {
      triggerStageCameraEffects(stageState.cameraAnims);
    }

    const aura = document.getElementById('galSpeakerAura');
    if (aura) {
      const spIdx = actors.indexOf(speaker);
      const spTr = speaker ? stageState.actors[speaker] : null;
      if (spIdx >= 0 && (!spTr || !spTr.hidden)) {
        const asset = getCharAsset(speaker, emotion);
        aura.style.left = (getSlotXRatio(spIdx, actors.length, spTr?.slot) * 100) + '%';
        aura.style.setProperty('--active-aura', asset.color + '44');
        aura.style.opacity = '0.78';
      } else {
        aura.style.opacity = '0';
      }
    }

    Array.from(l2dModels.keys()).forEach(name => {
      if (!actors.includes(name)) {
        destroyLive2DEntry(l2dModels.get(name));
        l2dModels.delete(name);
      }
    });

    const hasAnyL2d = actors.some(name => {
      const baseUrl = getCharAsset(name, emotion).live2dUrl;
      const overrideUrl = stageState.actors[name]?.modelUrl;
      return Boolean(overrideUrl || baseUrl);
    });
    const canvas = document.getElementById('galL2dCanvas');
    const stageEl = document.getElementById('galStage');

    if (hasAnyL2d) {
      try {
        if (!pixiApp) setL2dToast('正在初始化 Live2D 舞台…');
        await ensureLive2DSdk();
        if (!stageActive || myEpoch !== syncEpoch) return;
        if (!pixiApp) {
          pixiApp = new window.PIXI.Application({
            view: canvas,
            width: stageEl.clientWidth || 1024,
            height: stageEl.clientHeight || 576,
            transparent: true,
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            resolution: Math.min(window.devicePixelRatio || 1, 2)
          });
          if (typeof ResizeObserver === 'function') {
            stageResizeObserver = new ResizeObserver(() => relayoutAllLive2D());
            stageResizeObserver.observe(stageEl);
          }
        }
      } catch (_) {
        setL2dToast('Live2D SDK 加载受限，已自动降级动态/静态立绘');
      }
    } else if (pixiApp || l2dModels.size > 0 || l2dLoading.size > 0) {
      destroyLive2DStage(true);
    }

    const w = stageEl.clientWidth || 1024;
    const h = stageEl.clientHeight || 576;

    const loadResults = await Promise.all(actors.map(async (name, idx) => {
      const isSpeaking = speaker === name;
      const tr = stageState.actors[name] || createDefaultActorTransform();
      const emo = isSpeaking ? (emotion || '默认') : '默认';
      const effOutfit = resolveEffectiveOutfit(name, stageState);
      const baseAsset = getCharAsset(name, emo, { isTalking: isSpeaking, outfit: effOutfit });
      const effectiveUrl = (tr.modelUrl || baseAsset.live2dUrl || '').trim();
      const asset = { ...baseAsset, live2dUrl: effectiveUrl };
      if (effectiveUrl && pixiApp && window.PIXI?.live2d?.Live2DModel) {
        const entry = await loadOrGetLive2DModel(name, effectiveUrl, myEpoch);
        return { name, idx, isSpeaking, emo, asset, tr, entry };
      }
      if (l2dModels.has(name)) {
        destroyLive2DEntry(l2dModels.get(name));
        l2dModels.delete(name);
      }
      return { name, idx, isSpeaking, emo, asset, tr, entry: null };
    }));

    if (!stageActive || myEpoch !== syncEpoch) return;

    if (pixiApp) {
      const validSet = new Set(Array.from(l2dModels.values()).map(e => e.model));
      pixiApp.stage.children.slice().forEach(ch => {
        if (!validSet.has(ch)) {
          pixiApp.stage.removeChild(ch);
          try { ch.destroy(); } catch (_) {}
        }
      });
    }

    const existingSlots = new Map();
    Array.from(spritesHost.children).forEach(el => {
      if (el.dataset && el.dataset.actor) existingSlots.set(el.dataset.actor, el);
      else el.remove();
    });
    const activeDomActors = new Set();

    let anyL2dLoaded = false;
    const debugSnapshot = {};

    for (const item of loadResults) {
      const { name, idx, isSpeaking, emo, asset, tr, entry } = item;
      const stepAnim = triggerStepAnims ? stageState.stepAnims[name] : null;
      const stepMotion = triggerStepAnims ? stageState.stepMotions[name] : null;

      debugSnapshot[name] = {
        slot: tr.slot || 'auto',
        scaleMul: tr.scaleMul,
        dx: tr.dx,
        dy: tr.dy,
        rotDeg: tr.rotDeg,
        flipX: tr.flipX,
        alpha: tr.hidden ? 0 : tr.alpha,
        hidden: tr.hidden,
        anim: stepAnim || '',
        media: (entry && entry.model && !entry.destroyed) ? 'live2d' : (asset.dynamicVideo ? 'video' : (asset.sprite ? 'sprite' : 'standee'))
      };

      if (entry && entry.model && !entry.destroyed) {
        anyL2dLoaded = true;
        const snapNow = Boolean(entry.justCreated);
        entry.justCreated = false;
        layoutLive2DEntry(entry, idx, actors.length, w, h, asset, isSpeaking, Boolean(speaker), tr, stageState.camera.zoom, snapNow);
        applyEmotionToEntry(entry, emo, tr.customExp);
        if (stepAnim) triggerEntryAnimation(entry, stepAnim);
        if (stepMotion) triggerLive2DMotion(entry, stepMotion);
        continue;
      }

      activeDomActors.add(name);
      let slot = existingSlots.get(name);
      if (!slot) {
        slot = document.createElement('div');
        slot.dataset.actor = name;
        spritesHost.appendChild(slot);
      }

      const baseClasses = 'gal-sprite-slot ' + getSlotClass(idx, actors.length, tr.slot) +
        (speaker ? (isSpeaking ? ' is-speaking' : ' is-dim') : '');
      slot.className = baseClasses;
      if (stepAnim) {
        void slot.offsetWidth;
        slot.classList.add('gal-anim-' + stepAnim);
      }

      applySlotTransformStyle(slot, idx, actors.length, asset, isSpeaking, Boolean(speaker), tr, stageState.camera.zoom);
      renderSlotMedia(slot, name, asset, emo);
    }

    existingSlots.forEach((el, actorName) => {
      if (!activeDomActors.has(actorName)) el.remove();
    });

    stageEl.dataset.l2dSummary = JSON.stringify(debugSnapshot);
    if (pixiApp) pixiApp.stage.sortableChildren = true;
    if (anyL2dLoaded) setL2dToast('');
  }

  // ==================== 打字机与舞台交互 ====================
  function clearTimers() {
    if (typingTimer) { clearTimeout(typingTimer); typingTimer = null; }
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  }

  function startTypewriter(text, speakerName) {
    clearTimers();
    typingFullText = text;
    typingPos = 0;
    typingDone = false;
    currentCharIsPause = false;
    const contentEl = document.getElementById('galTextContent');
    contentEl.textContent = '';

    function tick() {
      if (typingPos >= typingFullText.length) {
        typingDone = true;
        currentCharIsPause = true;
        updateActiveSpeakerVideoState(false);
        document.getElementById('galHintText').textContent =
          currentIdx >= scriptLines.length - 1 ? '演出完毕 · 点击重播' : '点击继续';
        if (autoPlay && currentIdx < scriptLines.length - 1) {
          autoTimer = setTimeout(() => { if (stageActive && autoPlay) showLine(currentIdx + 1); }, 1650);
        } else if (theaterPrefs.autoClose && currentIdx >= scriptLines.length - 1 && stageActive) {
          const closeIdx = currentIdx;
          autoTimer = setTimeout(() => {
            if (stageActive && currentIdx === closeIdx && typingDone) exitStage();
          }, 2200);
        }
        return;
      }
      const ch = typingFullText[typingPos++];
      contentEl.textContent += ch;
      if (ch && !/\s/.test(ch)) {
        WsTheaterAudio.playTypeTick(speakerName || '');
      }
      const isMajor = /[。！？…\n]/.test(ch);
      const isMinor = /[，、；：—]/.test(ch);
      currentCharIsPause = isMajor || isMinor;
      typingTimer = setTimeout(tick, isMajor ? 125 : (isMinor ? 75 : 36));
    }
    tick();
  }

  function finishTypewriterNow() {
    clearTimers();
    typingDone = true;
    currentCharIsPause = true;
    updateActiveSpeakerVideoState(false);
    document.getElementById('galTextContent').textContent = typingFullText;
    document.getElementById('galHintText').textContent =
      currentIdx >= scriptLines.length - 1 ? '演出完毕 · 点击重播' : '点击继续';
  }

  function renderStageLogList() {
    const list = document.getElementById('logList');
    if (!list) return;
    list.innerHTML = '';
    scriptLines.forEach((item, idx) => {
      const div = document.createElement('div');
      div.className = 'log-item' + (idx === currentIdx ? ' current' : '');
      const sp = document.createElement('div');
      sp.className = 'log-speaker';
      sp.textContent = item.type === 'dialogue'
        ? (item.speaker + '（' + (item.emotion || '默认') + '）')
        : (item.type === 'stage' ? '【L2D 舞台变换】' : '【旁白】');
      if (item.type === 'dialogue') sp.style.color = getCharAsset(item.speaker, item.emotion).color;
      const tx = document.createElement('div');
      tx.className = 'log-text';
      tx.textContent = item.text;
      div.appendChild(sp);
      div.appendChild(tx);
      div.addEventListener('click', () => {
        document.getElementById('stageLogModal').classList.remove('open');
        showLine(idx);
      });
      list.appendChild(div);
    });
  }

  function resolveStageBackdropMeta() {
    const list = Array.isArray(ADAPTER.backdrops) ? ADAPTER.backdrops : [];
    const narrText = scriptLines.filter(x => x.type === 'narration').map(x => String(x.text || '')).join(' ');
    const fullText = scriptLines.map(x => String(x.text || '')).join(' ');
    let bestItem = null;
    let bestScore = 0;
    for (const item of list) {
      if (!item || !item.file || !Array.isArray(item.keywords)) continue;
      let score = 0;
      for (const kw of item.keywords) {
        if (!kw) continue;
        if (narrText.includes(kw)) score += 3;
        else if (fullText.includes(kw)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }
    if (bestItem) return { id: bestItem.id || '', url: resolveAssetUrl(bestItem.file) };
    if (typeof ADAPTER.defaultBackdrop === 'string' && ADAPTER.defaultBackdrop.trim()) {
      const defFile = ADAPTER.defaultBackdrop.trim();
      const matched = list.find(x => x && x.file === defFile);
      return { id: (matched && matched.id) || 'dojo_night', url: resolveAssetUrl(defFile) };
    }
    return { id: '', url: '' };
  }

  function detectStageAtmosphere(bgId) {
    const fullText = scriptLines.map(x => String(x.text || '')).join(' ');
    const isRain = /(下雨|暴雨|太阳雨|雨丝|台风|雨水|撑伞|躲雨)/.test(fullText);
    let timeCls = '';
    if (/(夏夜|夜训|夜晚|晚上|路灯|星空|夜风|深夜|睡前)/.test(fullText) || bgId === 'dojo_night') {
      timeCls = 'atmo-night';
    } else if (/(傍晚|黄昏|晚霞|夕阳|日落|落日)/.test(fullText)) {
      timeCls = 'atmo-dusk';
    } else if (/(清晨|早功|早晨|晨练|上午|早霞)/.test(fullText) || bgId === 'dojo_morning') {
      timeCls = 'atmo-morning';
    } else if (/(午后|下午|正午|烈日)/.test(fullText)) {
      timeCls = 'atmo-afternoon';
    }
    return { isRain, timeCls };
  }

  function applyStageBackdrop() {
    const bgEl = document.querySelector('#galStage .gal-bg');
    if (!bgEl) return;
    const meta = resolveStageBackdropMeta();
    const embBg = meta.id ? getEmbeddedBg(meta.id) : '';
    const layers = [];
    if (meta.url) {
      const localBg = localAssetMap.get(meta.url) || meta.url;
      layers.push('url("' + localBg.replace(/"/g, '\\"') + '")');
    }
    if (embBg) layers.push('url("' + embBg + '")');
    if (layers.length) {
      bgEl.style.backgroundImage = layers.join(', ');
      bgEl.classList.add('has-photo');
    } else {
      bgEl.style.backgroundImage = '';
      bgEl.classList.remove('has-photo');
    }
    const atmo = detectStageAtmosphere(meta.id);
    const atmoEl = document.getElementById('galAtmoOverlay');
    if (atmoEl) {
      atmoEl.className = 'gal-atmo-overlay' + (atmo.timeCls ? ' ' + atmo.timeCls : '') + (atmo.isRain ? ' atmo-rain' : '');
    }
    if (stageActive) {
      WsTheaterAudio.startAmbient(meta.id, atmo.isRain);
    }
  }

  function showLine(index) {
    if (scriptLines.length === 0) return;
    applyStageBackdrop();
    currentIdx = Math.max(0, Math.min(scriptLines.length - 1, index));
    // 推进剧情时提前预热后续 1-3 句对应的换装立绘与口型差分
    for (let k = currentIdx + 1; k <= Math.min(scriptLines.length - 1, currentIdx + 3); k++) {
      collectOutfitAssetsForBeat(k, { staticOnly: false, highPriority: true });
    }
    const item = scriptLines[currentIdx];

    document.getElementById('stageProgressText').textContent = (currentIdx + 1) + ' / ' + scriptLines.length;
    document.getElementById('galProgressFill').style.width = (((currentIdx + 1) / scriptLines.length) * 100) + '%';

    const dockInner = document.getElementById('galDialogueInner');
    const dockAvatar = document.getElementById('galDockAvatar');
    const dockAvatarImg = document.getElementById('galDockAvatarImg');
    const dockAvatarFb = document.getElementById('galDockAvatarFb');
    const nameplate = document.getElementById('galNameplate');
    const emoTag = document.getElementById('galEmoTag');
    const metaTag = document.getElementById('galMetaTag');

    const cueLabels = [];
    (item.cues || []).forEach(c => {
      if (c.labels && c.labels.length) {
        if (item.type === 'dialogue' && c.target === item.speaker) cueLabels.push(...c.labels);
        else cueLabels.push(c.target + ':' + c.labels.join('/'));
      }
    });

    if (item.type === 'dialogue') {
      const outfit = resolveEffectiveOutfit(item.speaker, computeStageStateAt(currentIdx));
      const asset = getCharAsset(item.speaker, item.emotion, { outfit });
      if (dockInner) dockInner.style.setProperty('--char-color', asset.color);
      nameplate.classList.remove('is-narr');
      nameplate.textContent = item.speaker;
      nameplate.style.setProperty('--char-color', asset.color);

      if (dockAvatar) {
        dockAvatar.classList.remove('is-hidden');
        if (dockAvatarImg && dockAvatarFb) {
          const embAv = getEmbeddedAvatar(item.speaker, item.emotion, asset.avatarOutfit);
          const primaryAv = asset.avatar || embAv;
          if (primaryAv) {
            dockAvatarImg.style.display = 'block';
            dockAvatarFb.style.display = 'none';
            if (dockAvatarImg.dataset.src !== primaryAv) {
              dockAvatarImg.dataset.src = primaryAv;
              dockAvatarImg.dataset.fbUsed = '0';
              dockAvatarImg.src = primaryAv;
            }
            dockAvatarImg.alt = item.speaker;
            dockAvatarImg.onerror = function () {
              if (embAv && dockAvatarImg.dataset.fbUsed !== '1') {
                dockAvatarImg.dataset.fbUsed = '1';
                dockAvatarImg.src = embAv;
                return;
              }
              dockAvatarImg.style.display = 'none';
              dockAvatarFb.style.display = 'flex';
              dockAvatarFb.textContent = item.speaker.slice(-1);
            };
          } else {
            dockAvatarImg.style.display = 'none';
            dockAvatarFb.style.display = 'flex';
            dockAvatarFb.textContent = item.speaker.slice(-1);
          }
        }
      }

      emoTag.classList.remove('hidden');
      emoTag.textContent = item.emotion || '默认';

      const metaParts = [];
      if (CIRCLE_TAGS[item.speaker]) metaParts.push(CIRCLE_TAGS[item.speaker]);
      if (cueLabels.length > 0) metaParts.push(cueLabels.join(' · '));
      if (metaParts.length > 0) {
        metaTag.classList.remove('hidden');
        metaTag.textContent = metaParts.join(' · ');
      } else {
        metaTag.classList.add('hidden');
      }
      syncStageActors(item.speaker, item.emotion, true);
    } else {
      if (dockInner) dockInner.style.setProperty('--char-color', '#d9a45b');
      if (dockAvatar) dockAvatar.classList.add('is-hidden');
      nameplate.classList.add('is-narr');
      emoTag.classList.add('hidden');
      if (cueLabels.length > 0) {
        metaTag.classList.remove('hidden');
        metaTag.textContent = cueLabels.join(' · ');
      } else {
        metaTag.classList.add('hidden');
      }
      syncStageActors('', '默认', true);
    }

    startTypewriter(item.text, item.type === 'dialogue' ? item.speaker : '');
  }

  let localOverlayCleanup = null;
  let stageControlsBound = false;

  function closeAvatarZoom() {
    const stageZoom = document.getElementById('avatarZoomModal');
    if (stageZoom && stageZoom.classList.contains('open')) {
      stageZoom.classList.remove('open');
      stageZoom.setAttribute('aria-hidden', 'true');
      return true;
    }
    try {
      const hd = hostDocument();
      const hostZoom = hd && hd.getElementById('st-gal-avatar-zoom-overlay');
      if (hostZoom) {
        hostZoom.remove();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function openAvatarZoom(imgUrl, titleText, subText) {
    if (!imgUrl) return;
    const stageZoom = document.getElementById('avatarZoomModal');
    if ((stageActive || isPortalMode) && stageZoom) {
      const zImg = document.getElementById('avatarZoomImg');
      const zTitle = document.getElementById('avatarZoomTitle');
      const zSub = document.getElementById('avatarZoomSub');
      if (zImg) {
        zImg.src = imgUrl;
        zImg.alt = titleText || '';
      }
      if (zTitle) zTitle.textContent = titleText || '';
      if (zSub) {
        zSub.textContent = subText || '';
        zSub.style.display = subText ? '' : 'none';
      }
      stageZoom.classList.add('open');
      stageZoom.setAttribute('aria-hidden', 'false');
      return;
    }
    try {
      const hd = hostDocument();
      const hw = hostWindow();
      if (hd && hd.body) {
        const prev = hd.getElementById('st-gal-avatar-zoom-overlay');
        if (prev) prev.remove();
        const overlay = hd.createElement('div');
        overlay.id = 'st-gal-avatar-zoom-overlay';
        overlay.style.cssText =
          'position:fixed;inset:0;z-index:2147483500;display:flex;align-items:center;justify-content:center;padding:24px;' +
          'background:rgba(14,11,8,0.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);cursor:zoom-out;box-sizing:border-box;';
        const card = hd.createElement('div');
        card.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:14px;max-width:min(86vw,480px);';
        const im = hd.createElement('img');
        im.src = imgUrl;
        im.alt = titleText || '';
        im.style.cssText =
          'width:min(76vw,420px);height:min(76vw,420px);max-width:70vh;max-height:70vh;object-fit:cover;' +
          'border-radius:20px;border:2.5px solid rgba(236,214,178,0.78);' +
          'box-shadow:0 0 0 1px rgba(20,15,10,0.75),0 26px 72px rgba(0,0,0,0.7);background:#f5efe4;';
        const cap = hd.createElement('div');
        cap.style.cssText = 'text-align:center;color:#f6eedf;font-family:system-ui,-apple-system,sans-serif;';
        const tEl = hd.createElement('div');
        tEl.textContent = titleText || '';
        tEl.style.cssText = 'font-size:18px;font-weight:700;letter-spacing:0.06em;color:#fff6e4;';
        cap.appendChild(tEl);
        if (subText) {
          const sEl = hd.createElement('div');
          sEl.textContent = subText;
          sEl.style.cssText = 'margin-top:4px;font-size:12.5px;color:rgba(236,222,198,0.78);';
          cap.appendChild(sEl);
        }
        const hEl = hd.createElement('div');
        hEl.textContent = '点击任意处或按 Esc 关闭';
        hEl.style.cssText = 'margin-top:8px;font-size:11px;letter-spacing:0.08em;color:rgba(224,206,176,0.52);';
        cap.appendChild(hEl);
        card.appendChild(im);
        card.appendChild(cap);
        overlay.appendChild(card);
        const onKey = (ev) => {
          if (ev.key === 'Escape') {
            overlay.remove();
            hw.removeEventListener('keydown', onKey);
          }
        };
        overlay.addEventListener('click', () => {
          overlay.remove();
          hw.removeEventListener('keydown', onKey);
        });
        hw.addEventListener('keydown', onKey);
        hd.body.appendChild(overlay);
        return;
      }
    } catch (_) {}
  }

  function exitStage() {
    stageActive = false;
    autoPlay = false;
    WsTheaterAudio.stopAmbient();
    const autoBtn = document.getElementById('btnAuto');
    if (autoBtn) autoBtn.classList.remove('active');
    clearTimers();
    destroyLive2DStage();

    if (isPortalMode) {
      try {
        window.parent.postMessage({ type: 'st-gal-portal-close', portalId: portalBootData.portalId }, '*');
      } catch (_) {}
      return;
    }
    if (typeof localOverlayCleanup === 'function') {
      localOverlayCleanup();
      return;
    }
    document.getElementById('theaterShell').classList.remove('is-inline-playing');
    const playBtn = document.getElementById('playToggleBtn');
    if (playBtn) playBtn.innerHTML = '<svg class="ui-ico filled" viewBox="0 0 24 24"><polygon points="6,4 20,12 6,20"/></svg><span>播放本场剧场</span>';
  }

  function bindStageControls() {
    const stageEl = document.getElementById('galStage');
    stageEl.addEventListener('click', function (e) {
      if (e.target.closest('button') || e.target.closest('.stage-overlay-modal')) return;
      if (stageEl.classList.contains('ui-hidden')) { stageEl.classList.remove('ui-hidden'); return; }
      if (!typingDone) { finishTypewriterNow(); return; }
      if (currentIdx < scriptLines.length - 1) showLine(currentIdx + 1);
      else if (theaterPrefs.autoClose) exitStage();
      else showLine(0);
    });

    stageEl.addEventListener('mousemove', function (e) {
      if (!stageActive || l2dModels.size === 0) return;
      const rect = stageEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      l2dModels.forEach(entry => {
        if (!entry.destroyed) { try { entry.model.focus(x, y); } catch (_) {} }
      });
    });

    document.addEventListener('keydown', function (e) {
      if (!stageActive) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (!typingDone) finishTypewriterNow();
        else if (currentIdx < scriptLines.length - 1) showLine(currentIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIdx > 0) showLine(currentIdx - 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (closeAvatarZoom()) return;
        const logM = document.getElementById('stageLogModal');
        if (logM && logM.classList.contains('open')) logM.classList.remove('open');
        else exitStage();
      }
    });

    const btnPrev = document.getElementById('btnPrev');
    if (btnPrev) btnPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentIdx > 0) showLine(currentIdx - 1);
    });
    const btnAuto = document.getElementById('btnAuto');
    if (btnAuto) btnAuto.addEventListener('click', function (e) {
      e.stopPropagation();
      autoPlay = !autoPlay;
      this.classList.toggle('active', autoPlay);
      if (autoPlay && typingDone && currentIdx < scriptLines.length - 1) showLine(currentIdx + 1);
    });
    const btnSound = document.getElementById('btnSound');
    if (btnSound) {
      const syncSoundLabel = () => {
        const m = WsTheaterAudio.isMuted();
        btnSound.textContent = m ? '音效：关' : '音效：开';
        btnSound.classList.toggle('active', !m);
      };
      syncSoundLabel();
      btnSound.addEventListener('click', (e) => {
        e.stopPropagation();
        const meta = resolveStageBackdropMeta();
        const atmo = detectStageAtmosphere(meta.id);
        WsTheaterAudio.toggleMute(meta.id, atmo.isRain);
        syncSoundLabel();
      });
    }
    const btnHideUi = document.getElementById('btnHideUi');
    const btnAutoClose = document.getElementById('btnAutoClose');
    if (btnAutoClose) {
      const syncAc = () => {
        btnAutoClose.classList.toggle('active', theaterPrefs.autoClose);
        btnAutoClose.textContent = theaterPrefs.autoClose ? '播完关闭：开' : '播完关闭：关';
      };
      syncAc();
      btnAutoClose.addEventListener('click', (e) => {
        e.stopPropagation();
        theaterPrefs.autoClose = !theaterPrefs.autoClose;
        saveTheaterPrefs();
        syncAc();
      });
    }
    const btnLocalCache = document.getElementById('btnLocalCache');
    if (btnLocalCache) {
      const syncLc = () => {
        btnLocalCache.classList.toggle('active', theaterPrefs.localCache);
        btnLocalCache.textContent = theaterPrefs.localCache ? '本地缓存：开' : '本地缓存：关';
      };
      syncLc();
      btnLocalCache.addEventListener('click', (e) => {
        e.stopPropagation();
        theaterPrefs.localCache = !theaterPrefs.localCache;
        saveTheaterPrefs();
        if (!theaterPrefs.localCache) clearLocalAssetCache();
        syncLc();
      });
    }
    if (btnHideUi) btnHideUi.addEventListener('click', (e) => {
      e.stopPropagation();
      stageEl.classList.add('ui-hidden');
    });
    const btnUnhideUi = document.getElementById('btnUnhideUi');
    if (btnUnhideUi) btnUnhideUi.addEventListener('click', (e) => {
      e.stopPropagation();
      stageEl.classList.remove('ui-hidden');
    });
    const btnStageLog = document.getElementById('btnStageLog');
    if (btnStageLog) btnStageLog.addEventListener('click', (e) => {
      e.stopPropagation();
      renderStageLogList();
      const logM = document.getElementById('stageLogModal');
      if (logM) logM.classList.add('open');
    });
    const closeStageLogBtn = document.getElementById('closeStageLogBtn');
    if (closeStageLogBtn) closeStageLogBtn.addEventListener('click', () => {
      const logM = document.getElementById('stageLogModal');
      if (logM) logM.classList.remove('open');
    });

    const fsBtn = document.getElementById('btnToggleFullscreen');
    if (fsBtn) {
      if (!isPortalMode) {
        fsBtn.style.display = 'none';
      } else {
        fsBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          stageFullscreen = !stageFullscreen;
          this.textContent = stageFullscreen ? '还原' : '全屏';
          this.classList.toggle('active', stageFullscreen);
          try {
            window.parent.postMessage({ type: 'st-gal-portal-fullscreen', portalId: portalBootData.portalId, fullscreen: stageFullscreen }, '*');
          } catch (_) {}
        });
      }
    }

    const dockAvatar = document.getElementById('galDockAvatar');
    if (dockAvatar) {
      dockAvatar.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = scriptLines[currentIdx];
        if (!cur || cur.type !== 'dialogue') return;
        const outfit = resolveEffectiveOutfit(cur.speaker, computeStageStateAt(currentIdx));
        const asset = getCharAsset(cur.speaker, cur.emotion, { outfit });
        const imgUrl = asset.avatar || getEmbeddedAvatar(cur.speaker, cur.emotion, asset.avatarOutfit) || getEmbeddedSprite(asset.sprite, cur.speaker) || asset.sprite;
        if (!imgUrl) return;
        const tag = CIRCLE_TAGS[cur.speaker] || '';
        openAvatarZoom(imgUrl, cur.speaker, tag + (cur.emotion ? ((tag ? ' · ' : '') + cur.emotion) : ''));
      });
    }

    const avatarZoomModal = document.getElementById('avatarZoomModal');
    if (avatarZoomModal) {
      avatarZoomModal.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAvatarZoom();
      });
    }

    const btnExitStage = document.getElementById('btnExitStage');
    if (btnExitStage) btnExitStage.addEventListener('click', (e) => {
      e.stopPropagation();
      exitStage();
    });
  }

  if (isPortalMode) {
    bindStageControls();
    stageActive = true;
    const bootIdx = Number(portalBootData?.startIndex) || 0;
    startStageWithPreload(bootIdx, () => {
      setTimeout(() => document.getElementById('galStage').focus(), 40);
    });
    window.addEventListener('pagehide', () => { clearTimers(); clearPreloadPool(); WsTheaterAudio.stopAmbient(); destroyLive2DStage(); });
    return;
  }

  // ==================== 楼层默认态小剧场 + 宿主窗口大屏 Portal 发射器 ====================
  const theaterSignature = scriptLines.map(x => x.speaker + x.text).join('|').slice(0, 120);
  document.getElementById('theaterShell').setAttribute('data-theater-sig', theaterSignature);

  function normalizeDuplicateTheaterInMessage() {
    try {
      const frame = window.frameElement;
      const message = frame && frame.closest ? frame.closest('.mes') : null;
      if (!frame || !message) return;
      const frames = Array.from(message.querySelectorAll('iframe'));
      const sameFrames = frames.filter(item => {
        try {
          const shell = item.contentDocument && item.contentDocument.getElementById('theaterShell');
          return shell && shell.getAttribute('data-theater-sig') === theaterSignature;
        } catch (_) { return false; }
      });
      if (sameFrames.length <= 1) return;
      sameFrames.forEach(item => { if (item !== frame) item.remove(); });
    } catch (_) {}
  }

  normalizeDuplicateTheaterInMessage();
  setTimeout(normalizeDuplicateTheaterInMessage, 120);
  setTimeout(normalizeDuplicateTheaterInMessage, 500);

  function renderTheaterView() {
    const countPill = document.getElementById('hCountPill');
    if (countPill) countPill.textContent = scriptLines.length + ' 句';

    const streamHost = document.getElementById('dialogueStream');
    streamHost.innerHTML = '';

    if (displayLines.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'dlg-narr';
      empty.textContent = '（小剧场暂无台词）';
      streamHost.appendChild(empty);
      return;
    }

    displayLines.forEach(item => {
      if (item.type === 'cue' && item.cue) {
        const cueEl = document.createElement('div');
        cueEl.className = 'dlg-cue';
        cueEl.innerHTML =
          '<span class="dlg-cue-icon">舞台调度</span>' +
          '<span class="dlg-cue-target">' + esc(item.cue.target) + '</span>' +
          '<span class="dlg-cue-tags">' + (item.cue.labels || []).map(l => '<span class="badge cue">' + esc(l) + '</span>').join('') + '</span>';
        streamHost.appendChild(cueEl);
        return;
      }

      if (item.type === 'narration') {
        const narr = document.createElement('div');
        narr.className = 'dlg-narr';
        narr.textContent = item.text;
        streamHost.appendChild(narr);
        return;
      }

      const outfit = resolveEffectiveOutfit(item.speaker, computeStageStateAt(scriptLines.indexOf(item)));
      const asset = getCharAsset(item.speaker, item.emotion, { outfit });
      const emoStyle = EMO_CONFIG[item.emotion] || EMO_CONFIG['默认'];
      const circleTag = CIRCLE_TAGS[item.speaker] || '';

      const row = document.createElement('div');
      row.className = 'dlg-row';
      row.style.setProperty('--char-color', asset.color);

      const avWrap = document.createElement('div');
      avWrap.className = 'dlg-avatar-wrap';
      avWrap.title = item.speaker + '（点击放大头像）';

      const embAv = getEmbeddedAvatar(item.speaker, item.emotion, asset.avatarOutfit);
      const primaryAv = asset.avatar || embAv;
      if (primaryAv) {
        const img = document.createElement('img');
        img.className = 'dlg-avatar-img';
        img.alt = item.speaker;
        img.onerror = function () {
          if (embAv && img.dataset.fbUsed !== '1') {
            img.dataset.fbUsed = '1';
            img.src = embAv;
            return;
          }
          avWrap.innerHTML = '<span class="dlg-avatar-fallback">' + esc(item.speaker.slice(-1)) + '</span>';
        };
        img.src = primaryAv;
        avWrap.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'dlg-avatar-fallback';
        fb.textContent = item.speaker.slice(-1);
        avWrap.appendChild(fb);
      }

      avWrap.addEventListener('click', function (e) {
        e.stopPropagation();
        const imgUrl = asset.avatar || embAv || getEmbeddedSprite(asset.sprite, item.speaker) || asset.sprite;
        if (imgUrl) {
          openAvatarZoom(imgUrl, item.speaker, circleTag + (item.emotion ? ((circleTag ? ' · ' : '') + item.emotion) : ''));
        }
      });

      const main = document.createElement('div');
      main.className = 'dlg-main';

      const meta = document.createElement('div');
      meta.className = 'dlg-meta';

      const nameEl = document.createElement('span');
      nameEl.className = 'dlg-name';
      nameEl.textContent = item.speaker;
      meta.appendChild(nameEl);

      if (circleTag) {
        const cEl = document.createElement('span');
        cEl.className = 'dlg-circle';
        cEl.textContent = circleTag;
        meta.appendChild(cEl);
      }

      if (item.emotion) {
        const emoEl = document.createElement('span');
        emoEl.className = 'badge emo';
        emoEl.style.setProperty('--emo-bg', emoStyle.bg);
        emoEl.style.setProperty('--emo-fg', emoStyle.fg);
        emoEl.style.setProperty('--emo-border', emoStyle.border);
        emoEl.textContent = item.emotion;
        meta.appendChild(emoEl);
      }

      if (Array.isArray(item.inlineLabels) && item.inlineLabels.length > 0) {
        item.inlineLabels.forEach(lbl => {
          const tEl = document.createElement('span');
          tEl.className = 'badge cue';
          tEl.textContent = lbl;
          meta.appendChild(tEl);
        });
      }

      const bubble = document.createElement('div');
      bubble.className = 'dlg-bubble';
      bubble.textContent = item.text;

      main.appendChild(meta);
      main.appendChild(bubble);
      row.appendChild(avWrap);
      row.appendChild(main);
      streamHost.appendChild(row);
    });
  }

  const closePreviewBtn = document.getElementById('closePreviewBtn');
  if (closePreviewBtn) {
    closePreviewBtn.addEventListener('click', () => {
      document.getElementById('inlinePreviewBar').classList.remove('open');
    });
  }

  let activePortalCleanup = null;

  function resolvePortalBaseHref() {
    try {
      if (document.baseURI && /^(https?:|file:)/i.test(document.baseURI)) return document.baseURI;
    } catch (_) {}
    try {
      const hw = hostWindow();
      if (hw && hw.location && /^(https?:|file:)/i.test(hw.location.href)) return hw.location.href;
    } catch (_) {}
    return '';
  }

  function buildPortalSrcdoc(payload) {
    const styleText = document.getElementById('wsTheaterStyle')?.textContent || '';
    const scriptText = document.getElementById('wsTheaterScript')?.textContent || '';
    const stageHtml = document.getElementById('galStage')?.outerHTML || '';
    const cfgTplHtml = document.getElementById('wsCfgContentTpl')?.outerHTML || '';
    const safeJson = JSON.stringify(payload).replace(new RegExp('<' + '/script', 'gi'), '<\\' + '/script');
    const closeScriptTag = '<' + '/script>';
    const baseHref = resolvePortalBaseHref();
    const baseTag = baseHref ? '<base href="' + esc(baseHref) + '" />' : '';

    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8" />' +
      baseTag +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
      '<style id="wsTheaterStyle">' + styleText + '</style></head><body>' +
      '<script id="wsPortalBootJson" type="application/json">' + safeJson + closeScriptTag +
      stageHtml + cfgTplHtml +
      '<script id="wsTheaterScript">' + scriptText + closeScriptTag +
      '</body></html>';
  }

  function launchGalgamePortal(startIndex) {
    const hw = hostWindow();
    const hd = hostDocument();
    const isLocalFile = window.location.protocol === 'file:';

    // 本地 file:// 预览直接在本页挂载全屏浮层，避免 about:srcdoc 跨源拦截本地 .webm 动态立绘
    if (isLocalFile) {
      if (typeof localOverlayCleanup === 'function') localOverlayCleanup();
      const stageEl = document.getElementById('galStage');
      if (!stageEl) return;
      const origParent = stageEl.parentNode;
      const origNext = stageEl.nextSibling;
      const prevOverflow = document.body.style.overflow;

      const root = document.createElement('div');
      root.id = 'st-galgame-local-overlay';
      root.style.cssText =
        'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
        'background:rgba(4,9,18,0.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
        'padding:20px;box-sizing:border-box;';

      const box = document.createElement('div');
      box.style.cssText =
        'width:94vw;height:88vh;max-width:1540px;max-height:920px;border:1px solid rgba(236,221,194,0.28);' +
        'border-radius:16px;overflow:hidden;box-shadow:0 28px 84px rgba(0,0,0,0.72);background:#12151f;position:relative;';

      stageEl.style.display = 'block';
      stageEl.style.width = '100%';
      stageEl.style.height = '100%';
      box.appendChild(stageEl);
      root.appendChild(box);
      document.body.appendChild(root);
      document.body.style.overflow = 'hidden';

      if (!stageControlsBound) {
        bindStageControls();
        stageControlsBound = true;
      }

      const fsBtn = document.getElementById('btnToggleFullscreen');
      if (fsBtn) {
        fsBtn.style.display = '';
        fsBtn.onclick = function (e) {
          e.stopPropagation();
          stageFullscreen = !stageFullscreen;
          this.textContent = stageFullscreen ? '还原' : '全屏';
          this.classList.toggle('active', stageFullscreen);
          if (stageFullscreen) {
            root.style.padding = '0';
            box.style.width = '100vw';
            box.style.height = '100vh';
            box.style.maxWidth = 'none';
            box.style.maxHeight = 'none';
            box.style.borderRadius = '0';
            box.style.border = 'none';
          } else {
            root.style.padding = '20px';
            box.style.width = '94vw';
            box.style.height = '88vh';
            box.style.maxWidth = '1540px';
            box.style.maxHeight = '920px';
            box.style.borderRadius = '16px';
            box.style.border = '1px solid rgba(236,221,194,0.28)';
          }
        };
      }

      localOverlayCleanup = function () {
        localOverlayCleanup = null;
        stageFullscreen = false;
        stageEl.style.display = '';
        stageEl.style.width = '';
        stageEl.style.height = '';
        if (origParent) origParent.insertBefore(stageEl, origNext);
        if (root.parentNode) root.parentNode.removeChild(root);
        document.body.style.overflow = prevOverflow;
      };

      root.addEventListener('click', (ev) => { if (ev.target === root) exitStage(); });
      stageActive = true;
      startStageWithPreload(startIndex || 0, () => {
        setTimeout(() => stageEl.focus(), 40);
      });
      return;
    }

    if (hd && hd.body) {
      try {
        if (typeof hw.__ST_GAL_PORTAL_CLOSE__ === 'function') hw.__ST_GAL_PORTAL_CLOSE__();
        const stale = hd.getElementById('st-galgame-portal-root');
        if (stale) stale.remove();

        const portalId = 'portal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const prevOverflow = hd.body.style.overflow;

        const isNarrowMobile = (hw.innerWidth || 1024) <= 680;
        const root = hd.createElement('div');
        root.id = 'st-galgame-portal-root';
        root.style.cssText =
          'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
          'background:rgba(4,9,18,0.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
          'padding:' + (isNarrowMobile ? '6px' : '20px') + ';box-sizing:border-box;';

        const iframe = hd.createElement('iframe');
        iframe.id = 'st-galgame-portal-iframe';
        iframe.setAttribute('allowfullscreen', 'true');
        iframe.style.cssText = isNarrowMobile
          ? 'width:98vw;height:88dvh;border:1px solid rgba(180,214,255,0.22);border-radius:12px;box-shadow:0 16px 48px rgba(0,0,0,0.72);background:#070c16;'
          : 'width:94vw;height:88vh;max-width:1540px;max-height:920px;border:1px solid rgba(180,214,255,0.22);border-radius:18px;box-shadow:0 28px 84px rgba(0,0,0,0.72);background:#070c16;';

        iframe.srcdoc = buildPortalSrcdoc({
          portalId,
          startIndex: startIndex || 0,
          scriptLines,
          castNames,
          userCfg: loadSharedConfig()
        });
        root.appendChild(iframe);
        hd.body.appendChild(root);
        hd.body.style.overflow = 'hidden';

        function closePortal() {
          hw.removeEventListener('message', onPortalMsg);
          hd.body.style.overflow = prevOverflow;
          if (root.parentNode) root.parentNode.removeChild(root);
          if (hw.__ST_GAL_PORTAL_CLOSE__ === closePortal) hw.__ST_GAL_PORTAL_CLOSE__ = null;
          activePortalCleanup = null;
        }

        function onPortalMsg(ev) {
          const d = ev && ev.data;
          if (!d || d.portalId !== portalId) return;
          if (d.type === 'st-gal-portal-close') {
            closePortal();
          } else if (d.type === 'st-gal-portal-fullscreen') {
            if (d.fullscreen) {
              root.style.padding = '0';
              iframe.style.width = '100vw';
              iframe.style.height = '100vh';
              iframe.style.maxWidth = 'none';
              iframe.style.maxHeight = 'none';
              iframe.style.borderRadius = '0';
              iframe.style.border = 'none';
            } else {
              root.style.padding = '20px';
              iframe.style.width = '94vw';
              iframe.style.height = '88vh';
              iframe.style.maxWidth = '1540px';
              iframe.style.maxHeight = '920px';
              iframe.style.borderRadius = '18px';
              iframe.style.border = '1px solid rgba(180,214,255,0.22)';
            }
          } else if (d.type === 'st-gal-portal-save-cfg' && d.cfg) {
            userCfg = d.cfg;
            saveSharedConfig(userCfg);
            renderTheaterView();
          }
        }

        root.addEventListener('click', (ev) => { if (ev.target === root) closePortal(); });
        hw.addEventListener('message', onPortalMsg);
        hw.__ST_GAL_PORTAL_CLOSE__ = closePortal;
        activePortalCleanup = closePortal;
        return;
      } catch (_) {}
    }

    const mount = document.getElementById('inlineStageMount');
    const stageEl = document.getElementById('galStage');
    if (mount && stageEl && stageEl.parentNode !== mount) {
      mount.appendChild(stageEl);
      bindStageControls();
    }
    document.getElementById('theaterShell').classList.add('is-inline-playing');
    stageActive = true;
    startStageWithPreload(startIndex || 0);
  }

  const playToggleBtnEl = document.getElementById('playToggleBtn');
  if (playToggleBtnEl) {
    const warmAll = () => preloadSceneOutfits(0, { staticOnly: false });
    playToggleBtnEl.addEventListener('pointerenter', warmAll, { passive: true });
    playToggleBtnEl.addEventListener('touchstart', warmAll, { passive: true });
    playToggleBtnEl.addEventListener('focus', warmAll, { passive: true });
    playToggleBtnEl.addEventListener('click', () => {
      if (document.getElementById('theaterShell').classList.contains('is-inline-playing')) exitStage();
      else launchGalgamePortal(0);
    });
  }

  // 支持由外部整体「播放剧场」按键正则触发演出
  window.addEventListener('message', (ev) => {
    const d = ev && ev.data;
    if (d && d.type === 'ws-launch-theater') {
      launchGalgamePortal(Number(d.startIndex) || 0);
    }
  });
  window.__WS_LAUNCH_THEATER__ = function (startIndex) {
    launchGalgamePortal(Number(startIndex) || 0);
  };

  let externalSyncRaf = 0;
  function onExternalConfigSync() {
    if (externalSyncRaf) return;
    externalSyncRaf = requestAnimationFrame(() => {
      externalSyncRaf = 0;
      userCfg = loadSharedConfig();
      clearPreloadPool();
      preloadedUrls.clear();
      renderTheaterView();
      preloadSceneOutfits(0, { staticOnly: !shouldEagerPreloadTheater() });
    });
  }

  function initSyncBindings() {
    const hw = hostWindow();
    const evOn = typeof eventOn === 'function' ? eventOn : hw.eventOn;
    const tEvents = window.tavern_events || hw.tavern_events || {};

    if (typeof evOn === 'function') {
      try {
        const d = evOn(SYNC_EVENT, onExternalConfigSync);
        if (d?.stop) disposers.push(() => d.stop());
      } catch (_) {}
      if (tEvents.CHAT_CHANGED) {
        try {
          const dChat = evOn(tEvents.CHAT_CHANGED, () => {
            if (typeof activePortalCleanup === 'function') activePortalCleanup();
          });
          if (dChat?.stop) disposers.push(() => dChat.stop());
        } catch (_) {}
      }
    } else {
      try {
        hw.addEventListener(SYNC_EVENT, onExternalConfigSync);
        disposers.push(() => hw.removeEventListener(SYNC_EVENT, onExternalConfigSync));
      } catch (_) {}
    }
  }

  window.addEventListener('pagehide', function () {
    if (externalSyncRaf) {
      try { cancelAnimationFrame(externalSyncRaf); } catch (_) {}
      externalSyncRaf = 0;
    }
    clearTimers();
    clearPreloadPool();
    destroyLive2DStage();
    if (typeof activePortalCleanup === 'function') activePortalCleanup();
    while (disposers.length) { try { disposers.pop()?.(); } catch (_) {} }
  });

  renderTheaterView();
  preloadSceneOutfits(0, { staticOnly: !shouldEagerPreloadTheater() });
  initSyncBindings();
})();
