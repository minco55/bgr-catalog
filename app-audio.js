/* 봉금리리 v26 · app-audio.js — 100% 무광고 라디오 + 구글 시트 스트림/유튜브 URL 연동 + 오디오 페이드 */
'use strict';

// ==================== 유튜브 IFrame Player API + 무광고 매장 BGM 사운드 제어 ====================
window.onYouTubeIframeAPIReady = function () {
  ytApiReady = true;
  if (pendingAdPlay) {
    const p = pendingAdPlay;
    pendingAdPlay = null;
    playYoutubeAd(p.vid, p.startSec);
  }
  if (shouldPlayBgmNow()) syncBgmPlayback();
};

function isSoundAllowed() {
  return slideOpts.soundMode !== 'mute';
}

function getDayOfYear() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

function getTimeMoodPeriod() {
  return new Date().getHours() < 13 ? 'morning' : 'afternoon';
}

function isAdFreeBgmMode() {
  return slideOpts.bgmSource !== 'youtube';
}

function isCurrentBgmStream() {
  const cur = getCurrentBgmItem();
  return Boolean(cur && (cur.type === 'stream' || cur.url));
}

function normalizeDirectAudioUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  // 구글 드라이브 파일 공유 링크 자동 변환
  const gdMatch = u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdMatch) return `https://drive.google.com/uc?export=open&id=${gdMatch[1]}`;
  // Dropbox 공유 링크 자동 변환
  if (u.includes('dropbox.com') && u.includes('dl=0')) {
    return u.replace('dl=0', 'raw=1');
  }
  return u;
}

function normalizeSheetBgmSourceValue(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'youtube' || s === '유튜브' || s.includes('유튜브') || s.includes('youtube')) return 'youtube';
  if (s === 'adfree' || s === '무광고' || s.includes('무광고') || s.includes('라디오') || s.includes('스트림')) return 'adfree';
  return '';
}

function syncBgmSourceFromSheet(st) {
  if (!st) return false;
  const sheetSrc = normalizeSheetBgmSourceValue(st.bgmSource || st.bgmMode || st.bgmPlayMode || '');
  if (!sheetSrc) return false;
  let prevSheetSrc = '';
  try { prevSheetSrc = localStorage.getItem('bgr_sheet_bgm_source') || ''; } catch (_) {}
  if (sheetSrc !== prevSheetSrc) {
    try { localStorage.setItem('bgr_sheet_bgm_source', sheetSrc); } catch (_) {}
    if (slideOpts.bgmSource !== sheetSrc) {
      slideOpts.bgmSource = sheetSrc;
      try { localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts)); } catch (_) {}
      return true;
    }
  }
  return false;
}

function parseSheetStreamEntries(st) {
  const out = [];
  if (!st) return out;
  const rawList = [];

  const pushRaw = val => {
    if (Array.isArray(val)) {
      val.forEach(x => rawList.push(x));
    } else if (typeof val === 'string' && val.trim()) {
      val.split(/\s*\|\s*|\r?\n/).forEach(x => {
        const t = x.trim();
        if (t) rawList.push(t);
      });
    }
  };

  pushRaw(st.bgmStreamUrls);
  pushRaw(st.bgmStreamUrl);
  pushRaw(st.bgmStreams);

  const seenUrl = new Set();
  rawList.forEach((entry, idx) => {
    let label = '';
    let url = '';
    if (entry && typeof entry === 'object') {
      label = String(entry.label || entry.name || entry.title || '').trim();
      url = normalizeDirectAudioUrl(entry.url || entry.src || '');
    } else {
      const text = String(entry || '').trim();
      if (!text) return;
      const eqIdx = text.indexOf('=');
      if (eqIdx > 0 && /^https?:\/\//i.test(text.slice(eqIdx + 1).trim())) {
        label = text.slice(0, eqIdx).trim();
        url = normalizeDirectAudioUrl(text.slice(eqIdx + 1).trim());
      } else if (/^https?:\/\//i.test(text)) {
        url = normalizeDirectAudioUrl(text);
      }
    }
    if (!url || seenUrl.has(url)) return;
    seenUrl.add(url);
    out.push({
      id: `sheet_stream_${idx + 1}`,
      type: 'stream',
      url,
      fallbacks: [],
      label: label || `시트 지정 음악 ${idx + 1}`,
      mood: 'both'
    });
  });
  return out;
}

function setupBgmPlaylistFromSettings(st, forceRebuild = false) {
  let nextList = [];
  let nextPeriod = 'all';
  const useMood = slideOpts.bgmTimeMood !== false;

  if (isAdFreeBgmMode()) {
    const sheetStreams = parseSheetStreamEntries(st);
    if (sheetStreams.length > 0) {
      nextPeriod = 'custom';
      nextList = sheetStreams;
    } else {
      nextPeriod = useMood ? getTimeMoodPeriod() : 'all';
      const basePool = useMood
        ? ADFREE_BGM_PLAYLIST.filter(x => x.mood === nextPeriod || x.mood === 'both')
        : ADFREE_BGM_PLAYLIST.slice();
      nextList = basePool.slice();
    }
  } else {
    const sheetIds = [];
    if (st && Array.isArray(st.bgmVideoIds)) {
      st.bgmVideoIds.forEach(id => {
        const clean = String(id || '').trim();
        if (clean && !sheetIds.includes(clean)) sheetIds.push(clean);
      });
    }
    if (st && st.bgmVideoId) {
      const single = String(st.bgmVideoId).trim();
      if (single && !sheetIds.includes(single)) sheetIds.unshift(single);
    }

    if (sheetIds.length >= 1) {
      // 구글 시트 [배경음악_유튜브URL]에 1곡 이상 입력된 경우 시트 곡을 최우선 재생
      nextPeriod = 'custom';
      nextList = sheetIds.map((id, idx) => ({
        id,
        type: 'youtube',
        label: KNOWN_BGM_LABELS[id] || `시트 지정 BGM ${idx + 1}`
      }));
    } else {
      nextPeriod = useMood ? getTimeMoodPeriod() : 'all';
      const basePool = useMood
        ? DEFAULT_BGM_PLAYLIST.filter(x => x.mood === nextPeriod || x.mood === 'both')
        : DEFAULT_BGM_PLAYLIST.slice();

      const seen = new Set();
      for (const item of basePool) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          nextList.push(Object.assign({ type: 'youtube' }, item));
        }
      }
    }
  }

  const prevSig = bgmPlaylist.map(x => `${x.type || ''}:${x.id}:${x.url || ''}`).join(',');
  const nextSig = nextList.map(x => `${x.type || ''}:${x.id}:${x.url || ''}`).join(',');
  const playlistChanged = prevSig !== nextSig;
  const periodChanged = bgmCurrentPeriod && bgmCurrentPeriod !== nextPeriod;
  bgmPlaylist = nextList;
  bgmCurrentPeriod = nextPeriod;

  if (playlistChanged || forceRebuild) {
    const offset = nextPeriod === 'custom' ? 0 : (getDayOfYear() + (nextPeriod === 'afternoon' ? 1 : 0));
    bgmIdx = bgmPlaylist.length > 0 ? (offset % bgmPlaylist.length) : 0;
  } else if (bgmIdx >= bgmPlaylist.length) {
    bgmIdx = 0;
  }
  bgmVideoId = bgmPlaylist[bgmIdx] ? bgmPlaylist[bgmIdx].id : '';
  updateBgmLabelUi();
  return { periodChanged: Boolean(periodChanged), playlistChanged: Boolean(playlistChanged) };
}

function getCurrentBgmItem() {
  return bgmPlaylist[bgmIdx] || (bgmVideoId ? { id: bgmVideoId, type: isAdFreeBgmMode() ? 'stream' : 'youtube', label: '매장 BGM' } : null);
}

function updateBgmLabelUi() {
  const cur = getCurrentBgmItem();
  const total = bgmPlaylist.length;
  const moodPrefix = bgmCurrentPeriod === 'morning' ? '☀오전 · '
    : bgmCurrentPeriod === 'afternoon' ? '🌙오후 · ' : '';
  const text = cur ? `${moodPrefix}${cur.label} (${bgmIdx + 1}/${total})` : '재생 목록 없음';
  const optEl = $('optCurrentBgm');
  if (optEl) optEl.textContent = text;
  const magNext = $('magNextBgmBtn');
  if (magNext) magNext.textContent = cur ? `⏭ 다음 음악 · ${cur.label}` : '⏭ 다음 배경음악';
}

function startBgmWatcher() {
  if (bgmWatcherInterval) return;
  bgmWatcherInterval = setInterval(() => {
    if (!isBgmEnabled() || !userAudioUnlocked) return;

    // 1) 오전(~13시) -> 오후(13시~) 시간대 분위기 자동 전환 체크
    if (slideOpts.bgmTimeMood !== false && (bgmCurrentPeriod === 'morning' || bgmCurrentPeriod === 'afternoon')) {
      const nowPeriod = getTimeMoodPeriod();
      if (nowPeriod !== bgmCurrentPeriod) {
        setupBgmPlaylistFromSettings(settings, true);
        if (isAdPlaying) {
          bgmPendingSwitch = true;
        } else {
          loadCurrentBgmSmooth(false, nowPeriod === 'afternoon' ? '🌙 오후 차분한 재즈·라운지(무광고)로 자동 전환' : '☀ 오전 산뜻한 클래식·멜로우(무광고)로 자동 전환');
        }
        return;
      }
    }

    // 2) 설정된 주기(기본 30분) 경과 시 다음 채널/음악으로 자동 전환
    const mins = Number(slideOpts.bgmRotateMin);
    if (mins > 0 && bgmPlaylist.length >= 2 && bgmLastSwitchTs > 0) {
      if ((Date.now() - bgmLastSwitchTs) >= mins * 60 * 1000) {
        if (isAdPlaying) {
          bgmPendingSwitch = true;
        } else {
          switchToNextBgm(false);
        }
      }
    }
  }, 30000);
}

function scheduleBgmAutoRotate() {
  clearTimeout(bgmRotateTimer);
  bgmRotateTimer = null;
  startBgmWatcher();
  if (!bgmLastSwitchTs) bgmLastSwitchTs = Date.now();
  const mins = Number(slideOpts.bgmRotateMin);
  if (!mins || mins <= 0 || bgmPlaylist.length < 2 || !isBgmEnabled()) return;
  bgmRotateTimer = setTimeout(() => {
    if (!isBgmEnabled() || !userAudioUnlocked) return;
    if (isAdPlaying) {
      bgmPendingSwitch = true;
      return;
    }
    switchToNextBgm(false);
  }, mins * 60 * 1000);
}

function getBgmTargetVol() {
  const vol = Math.max(10, Math.min(100, Number(slideOpts.volume) || 55));
  return Math.round(vol * 0.72);
}

function getBgmTargetVol01() {
  return Math.max(0.05, Math.min(1, getBgmTargetVol() / 100));
}

function getAdTargetVol() {
  const vol = Math.max(10, Math.min(100, Number(slideOpts.volume) || 55));
  const ratio = Math.max(0.2, Math.min(1.0, Number(slideOpts.adVolRatio) || 0.5));
  return Math.max(5, Math.round(vol * ratio));
}

// 유튜브 플레이어 부드러운 볼륨 페이드
function fadePlayerVol(player, targetVol, durationMs, kind, onDone) {
  if (kind === 'bgm' && bgmFadeRaf) { cancelAnimationFrame(bgmFadeRaf); bgmFadeRaf = null; }
  if (kind === 'ad' && adFadeRaf) { cancelAnimationFrame(adFadeRaf); adFadeRaf = null; }
  if (!player || typeof player.setVolume !== 'function') {
    if (onDone) onDone();
    return;
  }
  let startVol = 0;
  try { startVol = Number(player.getVolume()) || 0; } catch (_) {}
  const t0 = performance.now();
  const dur = Math.max(120, durationMs);

  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const v = Math.round(startVol + (targetVol - startVol) * eased);
    try { player.setVolume(Math.max(0, Math.min(100, v))); } catch (_) {}
    if (p < 1) {
      const id = requestAnimationFrame(step);
      if (kind === 'bgm') bgmFadeRaf = id; else adFadeRaf = id;
    } else {
      if (kind === 'bgm') bgmFadeRaf = null; else adFadeRaf = null;
      if (onDone) onDone();
    }
  };
  const id = requestAnimationFrame(step);
  if (kind === 'bgm') bgmFadeRaf = id; else adFadeRaf = id;
}

// HTML5 무광고 스트림 오디오 부드러운 볼륨 페이드
function fadeAudioElVol(audioEl, target01, durationMs, onDone) {
  if (bgmFadeRaf) { cancelAnimationFrame(bgmFadeRaf); bgmFadeRaf = null; }
  if (!audioEl) {
    if (onDone) onDone();
    return;
  }
  let startVol = 0;
  try { startVol = Number(audioEl.volume) || 0; } catch (_) {}
  const t0 = performance.now();
  const dur = Math.max(120, durationMs);

  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const v = Math.max(0, Math.min(1, startVol + (target01 - startVol) * eased));
    try { audioEl.volume = v; } catch (_) {}
    if (p < 1) {
      bgmFadeRaf = requestAnimationFrame(step);
    } else {
      bgmFadeRaf = null;
      if (onDone) onDone();
    }
  };
  bgmFadeRaf = requestAnimationFrame(step);
}

// ==================== HTML5 무광고 라디오 스트림 엔진 ====================
function ensureBgmAudioEl() {
  if (bgmAudioEl) return bgmAudioEl;
  const audio = document.createElement('audio');
  audio.preload = 'none';
  audio.playsInline = true;
  audio.crossOrigin = 'anonymous';
  audio.style.display = 'none';
  document.body.appendChild(audio);

  audio.addEventListener('playing', () => {
    clearTimeout(bgmAudioLoadTimer);
    bgmErrStreak = 0;
    bgmAudioPausedAt = 0;
    if (shouldPlayBgmNow() && isCurrentBgmStream()) {
      fadeAudioElVol(audio, getBgmTargetVol01(), 1200);
    }
  });

  audio.addEventListener('error', () => {
    if (!shouldPlayBgmNow() || !isCurrentBgmStream()) return;
    handleStreamFailover();
  });

  bgmAudioEl = audio;
  return audio;
}

function getStreamUrlsForItem(item) {
  if (!item) return [];
  const list = [];
  if (item.url) list.push(item.url);
  if (Array.isArray(item.fallbacks)) {
    item.fallbacks.forEach(u => { if (u && !list.includes(u)) list.push(u); });
  }
  return list;
}

function handleStreamFailover() {
  clearTimeout(bgmAudioLoadTimer);
  const cur = getCurrentBgmItem();
  const urls = getStreamUrlsForItem(cur);

  // 1) 같은 채널의 예비 서버 URL 먼저 시도
  if (bgmAudioFallbackIdx + 1 < urls.length) {
    bgmAudioFallbackIdx++;
    playStreamUrlNow(urls[bgmAudioFallbackIdx]);
    return;
  }

  // 2) 다음 무광고 채널로 자동 전환 (무한 루프 방지)
  if (bgmPlaylist.length > 1 && bgmErrStreak < bgmPlaylist.length) {
    bgmErrStreak++;
    setTimeout(() => {
      if (shouldPlayBgmNow() && isCurrentBgmStream()) {
        switchToNextBgm(false);
      }
    }, 800);
  }
}

function playStreamUrlNow(url) {
  if (!url || !shouldPlayBgmNow()) return;
  const audio = ensureBgmAudioEl();
  clearTimeout(bgmAudioLoadTimer);
  try {
    audio.pause();
    audio.volume = 0;
    audio.src = url;
    audio.load();
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
  } catch (_) {}

  // 9초 이내 재생 시작 안 되면 자동 예비서버/다음 채널 전환
  bgmAudioLoadTimer = setTimeout(() => {
    if (!shouldPlayBgmNow() || !isCurrentBgmStream()) return;
    if (audio.paused || audio.readyState < 2) {
      handleStreamFailover();
    }
  }, 9000);
}

function stopStreamBgm(smooth = false) {
  clearTimeout(bgmAudioLoadTimer);
  if (!bgmAudioEl) return;
  const audio = bgmAudioEl;
  if (smooth && !audio.paused) {
    fadeAudioElVol(audio, 0, 850, () => {
      if (!shouldPlayBgmNow() || !isCurrentBgmStream()) {
        try { audio.pause(); bgmAudioPausedAt = Date.now(); } catch (_) {}
      }
    });
  } else {
    try {
      audio.volume = 0;
      audio.pause();
      bgmAudioPausedAt = Date.now();
    } catch (_) {}
  }
}

function stopYoutubeBgm(smooth = false) {
  if (!bgmPlayer || typeof bgmPlayer.pauseVideo !== 'function') return;
  if (smooth) {
    fadePlayerVol(bgmPlayer, 0, 850, 'bgm', () => {
      if (!shouldPlayBgmNow() || isCurrentBgmStream()) {
        try { bgmPlayer.pauseVideo(); } catch (_) {}
      }
    });
  } else {
    try { bgmPlayer.setVolume(0); bgmPlayer.pauseVideo(); } catch (_) {}
  }
}

// 야간 절전 등 외부 모듈(app-burnin.js)에서 모든 BGM을 즉시 정지할 때 호출
function pauseBgmImmediately() {
  stopStreamBgm(false);
  stopYoutubeBgm(false);
}

function fadeInBgmNow(playerInstance) {
  clearTimeout(bgmFadeInFallbackTimer);
  bgmAwaitingFadeIn = false;
  if (!shouldPlayBgmNow() || !playerInstance || isCurrentBgmStream()) return;
  try {
    playerInstance.unMute();
    fadePlayerVol(playerInstance, getBgmTargetVol(), 1200, 'bgm');
  } catch (_) {}
}

function loadCurrentBgmSmooth(fromUser = false, toastMsg = '') {
  bgmPendingSwitch = false;
  bgmLastSwitchTs = Date.now();
  bgmAudioFallbackIdx = 0;
  updateBgmLabelUi();
  if (toastMsg) showToast(toastMsg);

  if (!shouldPlayBgmNow()) {
    scheduleBgmAutoRotate();
    return;
  }

  if (isCurrentBgmStream()) {
    // 유튜브 BGM이 혹시 켜져 있었다면 즉시 정지
    stopYoutubeBgm(false);
    const cur = getCurrentBgmItem();
    const urls = getStreamUrlsForItem(cur);
    if (urls.length === 0) return;

    const audio = ensureBgmAudioEl();
    if (!audio.paused) {
      fadeAudioElVol(audio, 0, fromUser ? 320 : 800, () => {
        if (shouldPlayBgmNow() && isCurrentBgmStream()) {
          playStreamUrlNow(urls[0]);
        }
      });
    } else {
      playStreamUrlNow(urls[0]);
    }
    scheduleBgmAutoRotate();
    return;
  }

  // 유튜브 BGM 모드
  stopStreamBgm(false);
  if (!ytApiReady) {
    scheduleBgmAutoRotate();
    return;
  }

  if (bgmPlayer && typeof bgmPlayer.loadVideoById === 'function') {
    fadePlayerVol(bgmPlayer, 0, fromUser ? 350 : 850, 'bgm', () => {
      if (!shouldPlayBgmNow() || isCurrentBgmStream()) return;
      try {
        bgmAwaitingFadeIn = true;
        bgmPlayer.unMute();
        bgmPlayer.setVolume(0);
        bgmPlayer.loadVideoById(bgmVideoId);
        clearTimeout(bgmFadeInFallbackTimer);
        bgmFadeInFallbackTimer = setTimeout(() => {
          if (bgmAwaitingFadeIn) fadeInBgmNow(bgmPlayer);
        }, 1800);
      } catch (_) {}
    });
  } else {
    syncBgmPlayback(true);
  }
  scheduleBgmAutoRotate();
}

function switchToNextBgm(fromUser = false) {
  if (bgmPlaylist.length === 0) return;
  bgmIdx = (bgmIdx + 1) % bgmPlaylist.length;
  const nextItem = bgmPlaylist[bgmIdx];
  bgmVideoId = nextItem.id;

  if (fromUser) {
    userAudioUnlocked = true;
    bgmErrStreak = 0;
    if (slideOpts.soundMode !== 'all') {
      slideOpts.soundMode = 'all';
      localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts));
    }
    updateSoundButtons();
  }

  const msg = fromUser
    ? `🎵 다음 배경음악 (${bgmIdx + 1}/${bgmPlaylist.length}): ${nextItem.label}`
    : `🎵 배경음악 자동 전환: ${nextItem.label}`;
  loadCurrentBgmSmooth(fromUser, msg);
}

function isBgmEnabled() {
  return Boolean(
    !isAppExited &&
    slideOpts.soundMode === 'all' &&
    bgmVideoId &&
    settings && settings.features && settings.features.bgm !== false &&
    navigator.onLine !== false &&
    !singleMode.active
  );
}

function shouldPlayBgmNow() {
  return Boolean(!isAppExited && isBgmEnabled() && userAudioUnlocked && !isAdPlaying);
}

function updateSoundButtons() {
  let label = '🔇 음소거';
  if (slideOpts.soundMode === 'all') label = userAudioUnlocked ? '🎵 음악 ON' : '🔊 소리 켜기';
  else if (slideOpts.soundMode === 'ad_only') label = userAudioUnlocked ? '🔊 광고소리 ON' : '🔊 소리 켜기';
  $('slideSoundBtn').textContent = label;
  $('magSoundBtn').textContent = label;

  const showNext = Boolean(bgmPlaylist.length > 1 && slideOpts.soundMode === 'all' && !singleMode.active);
  $('slideNextBgmBtn').style.display = showNext ? 'inline-flex' : 'none';
  $('magNextBgmBtn').style.display = showNext ? 'flex' : 'none';
  updateBgmLabelUi();

  const needBanner = Boolean(
    isSoundAllowed() && !userAudioUnlocked &&
    !singleMode.active &&
    $('slideshowView').classList.contains('active')
  );
  $('soundUnlockBanner').classList.toggle('show', needBanner);
}

function unlockAudioAndApply(quiet = false) {
  if (!userAudioUnlocked) {
    userAudioUnlocked = true;
    updateSoundButtons();
    if (!quiet && isSoundAllowed()) {
      const cur = getCurrentBgmItem();
      showToast(slideOpts.soundMode === 'all'
        ? `🎵 매장 배경음악 시작${cur ? ' · ' + cur.label : ''}`
        : '🔊 유튜브 광고 소리가 켜졌습니다.');
    }
  }
  applyLiveAudioStates();
  scheduleBgmAutoRotate();
}

function applyLiveAudioStates() {
  if (adPlayer && typeof adPlayer.unMute === 'function') {
    try {
      if (isSoundAllowed() && userAudioUnlocked) {
        adPlayer.unMute();
        fadePlayerVol(adPlayer, getAdTargetVol(), 500, 'ad');
      } else {
        adPlayer.mute();
      }
    } catch (_) {}
  }
  syncBgmPlayback(true);
  updateSoundButtons();
}

function syncBgmPlayback(smooth = true) {
  if (!shouldPlayBgmNow()) {
    if (!isAdPlaying) { clearTimeout(bgmRotateTimer); bgmRotateTimer = null; }
    stopStreamBgm(smooth);
    stopYoutubeBgm(smooth);
    return;
  }

  // 광고 재생 중 자동 전환 시점이 지났다면 광고 종료 직후 바로 새 채널/곡으로 전환
  if (bgmPendingSwitch) {
    const cur = getCurrentBgmItem();
    loadCurrentBgmSmooth(false, cur ? `🎵 배경음악 자동 전환: ${cur.label}` : '');
    return;
  }

  // 1) 무광고 HTML5 스트림 모드 (기본)
  if (isCurrentBgmStream()) {
    stopYoutubeBgm(false);
    const cur = getCurrentBgmItem();
    const urls = getStreamUrlsForItem(cur);
    if (urls.length === 0) return;

    const audio = ensureBgmAudioEl();
    const expectedUrl = urls[bgmAudioFallbackIdx] || urls[0];
    const stalledLong = bgmAudioPausedAt > 0 && (Date.now() - bgmAudioPausedAt) > 45000;

    if (!audio.src || audio.src !== expectedUrl || stalledLong || audio.error) {
      bgmLastSwitchTs = bgmLastSwitchTs || Date.now();
      playStreamUrlNow(expectedUrl);
    } else if (audio.paused) {
      try {
        audio.volume = smooth ? 0 : getBgmTargetVol01();
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => playStreamUrlNow(expectedUrl));
        }
        if (smooth) fadeAudioElVol(audio, getBgmTargetVol01(), 1200);
      } catch (_) {
        playStreamUrlNow(expectedUrl);
      }
    } else {
      // 이미 재생 중인 경우 변경된 음량만 부드럽게 반영
      fadeAudioElVol(audio, getBgmTargetVol01(), 450);
    }
    if (!bgmRotateTimer) scheduleBgmAutoRotate();
    return;
  }

  // 2) 기존 유튜브 BGM 모드 (옵션에서 직접 선택 시)
  stopStreamBgm(false);
  if (!ytApiReady) return;
  const bgmVol = getBgmTargetVol();

  if (!bgmPlayer) {
    bgmLastSwitchTs = Date.now();
    bgmPlayer = new YT.Player('bgmPlayerHost', {
      width: '220',
      height: '140',
      videoId: bgmVideoId,
      playerVars: {
        autoplay: 1,
        mute: 0,
        controls: 0,
        playsinline: 1,
        rel: 0
      },
      events: {
        onReady: e => {
          try {
            e.target.setVolume(0);
            if (shouldPlayBgmNow() && !isCurrentBgmStream()) {
              e.target.unMute();
              e.target.playVideo();
              fadePlayerVol(e.target, getBgmTargetVol(), 1400, 'bgm');
              scheduleBgmAutoRotate();
            } else {
              e.target.pauseVideo();
            }
          } catch (_) {}
        },
        onStateChange: e => {
          if (e.data === YT.PlayerState.PLAYING) {
            bgmErrStreak = 0;
            if (bgmAwaitingFadeIn) fadeInBgmNow(e.target);
          } else if (e.data === YT.PlayerState.ENDED && shouldPlayBgmNow() && !isCurrentBgmStream()) {
            if (bgmPlaylist.length > 1) {
              switchToNextBgm(false);
            } else {
              try { e.target.playVideo(); } catch (_) {}
            }
          }
        },
        onError: () => {
          if (!isCurrentBgmStream() && bgmPlaylist.length > 1 && bgmErrStreak < bgmPlaylist.length) {
            bgmErrStreak++;
            setTimeout(() => switchToNextBgm(false), 600);
          }
        }
      }
    });
  } else if (typeof bgmPlayer.playVideo === 'function') {
    try {
      bgmPlayer.unMute();
      if (smooth) {
        bgmPlayer.setVolume(0);
        bgmPlayer.playVideo();
        fadePlayerVol(bgmPlayer, bgmVol, 1300, 'bgm');
      } else {
        bgmPlayer.setVolume(bgmVol);
        bgmPlayer.playVideo();
      }
      if (!bgmRotateTimer) scheduleBgmAutoRotate();
    } catch (_) {}
  }
}

function revealAdSmoothly(playerInstance) {
  clearTimeout(adFallbackShowTimer);
  if (!isAdPlaying) return;
  $('adSlideCard').classList.add('video-ready');
  if (isSoundAllowed() && userAudioUnlocked && playerInstance) {
    try {
      playerInstance.unMute();
      playerInstance.setVolume(0);
      fadePlayerVol(playerInstance, getAdTargetVol(), 1200, 'ad');
    } catch (_) {}
  }
}

function playYoutubeAd(vid, startSec) {
  const wantUnmute = Boolean(isSoundAllowed() && userAudioUnlocked);
  $('adSlideCard').classList.remove('video-ready');

  clearTimeout(adFallbackShowTimer);
  adFallbackShowTimer = setTimeout(() => {
    revealAdSmoothly(adPlayer);
  }, 2600);

  if (!ytApiReady || !window.YT || !window.YT.Player) {
    pendingAdPlay = { vid, startSec };
    const params = new URLSearchParams({
      autoplay: '1',
      mute: '1',
      controls: '0',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3',
      disablekb: '1',
      fs: '0',
      loop: '1',
      playlist: vid
    });
    if (startSec > 0) params.set('start', String(startSec));
    $('adPlayerHost').innerHTML = `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(vid)}?${params.toString()}" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    return;
  }

  if (adPlayer && typeof adPlayer.loadVideoById === 'function') {
    try {
      adPlayer.setVolume(0);
      if (wantUnmute) adPlayer.unMute(); else adPlayer.mute();
      adPlayer.loadVideoById({ videoId: vid, startSeconds: startSec });
      adPlayer.playVideo();
      return;
    } catch (_) {}
  }

  $('adPlayerHost').innerHTML = '';
  adPlayer = new YT.Player('adPlayerHost', {
    width: '100%',
    height: '100%',
    videoId: vid,
    playerVars: {
      autoplay: 1,
      mute: wantUnmute ? 0 : 1,
      controls: 0,
      rel: 0,
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3',
      disablekb: '1',
      fs: 0,
      start: startSec || 0,
      loop: 1,
      playlist: vid
    },
    events: {
      onReady: e => {
        try {
          e.target.setVolume(0);
          if (isSoundAllowed() && userAudioUnlocked) e.target.unMute();
          else e.target.mute();
          e.target.playVideo();
        } catch (_) {}
      },
      onStateChange: e => {
        if (e.data === YT.PlayerState.PLAYING && isAdPlaying) {
          revealAdSmoothly(e.target);
        }
      },
      onError: () => {
        if (isAdPlaying && $('slideshowView').classList.contains('active')) {
          clearTimeout(slideTimer);
          clearTimeout(adFadeOutTimer);
          slideTimer = setTimeout(() => {
            hideAdSlide(true);
            showNextSlide();
          }, 300);
        }
      }
    }
  });
}

function hideAdSlide(immediate = false) {
  clearTimeout(adFadeOutTimer);
  clearTimeout(adFallbackShowTimer);
  if (adFadeRaf) { cancelAnimationFrame(adFadeRaf); adFadeRaf = null; }
  isAdPlaying = false;
  document.body.classList.remove('oled-ad-playing');
  pendingAdPlay = null;
  const card = $('adSlideCard');
  card.classList.remove('visible', 'video-ready');
  if (immediate) {
    card.classList.remove('mounted');
  } else {
    setTimeout(() => { if (!isAdPlaying) card.classList.remove('mounted'); }, 950);
  }
  if (adPlayer && typeof adPlayer.stopVideo === 'function') {
    try { adPlayer.setVolume(0); adPlayer.stopVideo(); } catch (_) {}
  } else {
    const host = $('adPlayerHost');
    if (host && host.querySelector('iframe')) host.innerHTML = '';
  }
  syncBgmPlayback(true);
}
