/* 봉금리리 v15 · app-audio.js — 유튜브 광고 · 7장르 시간대별 BGM 자동 전환 · 오디오 페이드 */
'use strict';

// ==================== 유튜브 IFrame Player API + 매장 BGM 사운드 제어 ====================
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

function setupBgmPlaylistFromSettings(st, forceRebuild = false) {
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

  let nextList = [];
  let nextPeriod = 'custom';
  if (sheetIds.length >= 2) {
    // 시트에 2곡 이상 직접 등록한 경우 사용자 지정 목록을 자동 순환
    nextList = sheetIds.map((id, idx) => ({
      id,
      label: KNOWN_BGM_LABELS[id] || `매장 맞춤 BGM ${idx + 1}`
    }));
  } else {
    const useMood = slideOpts.bgmTimeMood !== false;
    nextPeriod = useMood ? getTimeMoodPeriod() : 'all';
    const basePool = useMood
      ? DEFAULT_BGM_PLAYLIST.filter(x => x.mood === nextPeriod || x.mood === 'both')
      : DEFAULT_BGM_PLAYLIST.slice();

    const seen = new Set();
    for (const item of basePool) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        nextList.push(item);
      }
    }
    // 시트에 1곡이 지정되어 있고 목록에 없으면 함께 포함
    if (sheetIds.length === 1 && !seen.has(sheetIds[0])) {
      const sid = sheetIds[0];
      nextList.push({ id: sid, label: KNOWN_BGM_LABELS[sid] || '시트 지정 매장 BGM' });
    }
  }

  const prevSig = bgmPlaylist.map(x => x.id).join(',');
  const nextSig = nextList.map(x => x.id).join(',');
  const periodChanged = bgmCurrentPeriod && bgmCurrentPeriod !== nextPeriod;
  bgmPlaylist = nextList;
  bgmCurrentPeriod = nextPeriod;

  if (prevSig !== nextSig || forceRebuild) {
    const offset = getDayOfYear() + (nextPeriod === 'afternoon' ? 2 : 0);
    bgmIdx = bgmPlaylist.length > 0 ? (offset % bgmPlaylist.length) : 0;
  } else if (bgmIdx >= bgmPlaylist.length) {
    bgmIdx = 0;
  }
  bgmVideoId = bgmPlaylist[bgmIdx] ? bgmPlaylist[bgmIdx].id : '';
  updateBgmLabelUi();
  return periodChanged;
}

function getCurrentBgmItem() {
  return bgmPlaylist[bgmIdx] || (bgmVideoId ? { id: bgmVideoId, label: '매장 BGM' } : null);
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
  // 30초마다 주기 도달 및 오전->오후 시간대 전환 감시 (태블릿 절전·광고 중에도 누락 방지)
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
          loadCurrentBgmSmooth(false, nowPeriod === 'afternoon' ? '🌙 오후 차분한 라운지 음악으로 자동 전환' : '☀ 오전 산뜻한 음악으로 자동 전환');
        }
        return;
      }
    }

    // 2) 설정된 주기(기본 30분) 경과 시 다음 음악으로 자동 전환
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

function fadeInBgmNow(playerInstance) {
  clearTimeout(bgmFadeInFallbackTimer);
  bgmAwaitingFadeIn = false;
  if (!shouldPlayBgmNow() || !playerInstance) return;
  try {
    playerInstance.unMute();
    fadePlayerVol(playerInstance, getBgmTargetVol(), 1200, 'bgm');
  } catch (_) {}
}

function loadCurrentBgmSmooth(fromUser = false, toastMsg = '') {
  bgmPendingSwitch = false;
  bgmLastSwitchTs = Date.now();
  updateBgmLabelUi();
  if (toastMsg) showToast(toastMsg);

  if (!ytApiReady || !shouldPlayBgmNow()) {
    scheduleBgmAutoRotate();
    return;
  }

  if (bgmPlayer && typeof bgmPlayer.loadVideoById === 'function') {
    fadePlayerVol(bgmPlayer, 0, fromUser ? 350 : 850, 'bgm', () => {
      if (!shouldPlayBgmNow()) return;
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
    slideOpts.soundMode === 'all' &&
    bgmVideoId &&
    settings && settings.features && settings.features.bgm !== false &&
    navigator.onLine !== false &&
    !singleMode.active
  );
}

function shouldPlayBgmNow() {
  return Boolean(isBgmEnabled() && userAudioUnlocked && !isAdPlaying);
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

function getBgmTargetVol() {
  const vol = Math.max(10, Math.min(100, Number(slideOpts.volume) || 55));
  return Math.round(vol * 0.72);
}

function getAdTargetVol() {
  const vol = Math.max(10, Math.min(100, Number(slideOpts.volume) || 55));
  const ratio = Math.max(0.2, Math.min(1.0, Number(slideOpts.adVolRatio) || 0.5));
  return Math.max(5, Math.round(vol * ratio));
}

// 부드러운 오디오 페이드 인/아웃 헬퍼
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
  if (!ytApiReady) return;
  const bgmVol = getBgmTargetVol();

  if (!shouldPlayBgmNow()) {
    if (!isAdPlaying) { clearTimeout(bgmRotateTimer); bgmRotateTimer = null; }
    if (bgmPlayer && typeof bgmPlayer.pauseVideo === 'function') {
      if (smooth) {
        fadePlayerVol(bgmPlayer, 0, 900, 'bgm', () => {
          if (!shouldPlayBgmNow()) {
            try { bgmPlayer.pauseVideo(); } catch (_) {}
          }
        });
      } else {
        try { bgmPlayer.setVolume(0); bgmPlayer.pauseVideo(); } catch (_) {}
      }
    }
    return;
  }

  // 광고 재생 중 자동 전환 시점이 지났다면 광고 종료 직후 바로 새 곡으로 전환
  if (bgmPendingSwitch && bgmPlayer && typeof bgmPlayer.loadVideoById === 'function') {
    const cur = getCurrentBgmItem();
    loadCurrentBgmSmooth(false, cur ? `🎵 배경음악 자동 전환: ${cur.label}` : '');
    return;
  }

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
            if (shouldPlayBgmNow()) {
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
          } else if (e.data === YT.PlayerState.ENDED && shouldPlayBgmNow()) {
            if (bgmPlaylist.length > 1) {
              switchToNextBgm(false);
            } else {
              try { e.target.playVideo(); } catch (_) {}
            }
          }
        },
        onError: () => {
          if (bgmPlaylist.length > 1 && bgmErrStreak < bgmPlaylist.length) {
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
