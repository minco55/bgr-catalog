/* 봉금리리 v19 · app-burnin.js — OLED/AMOLED 종일 전시 번인 방지 엔진 (실시간 시세 바 상하·좌우 4단계 교대 포함) */
'use strict';

let oledOrbitTimer = null;
let oledFlipTimer = null;
let oledRestInterval = null;
let oledRestEndTimer = null;
let oledFloatMoveTimer = null;
let oledTopDimTimer = null;
let oledOffHoursTimer = null;
let oledOrbitStep = 0;
let oledPhase = 0; // 0: 하단·좌 | 1: 하단·우(반전) | 2: 상단·우(반전) | 3: 상단·좌
let oledIsResting = false;
let oledIsNightBlackout = false;
let oledManualWakeUntil = 0;

function isStoreOffHoursForScreen(now = new Date()) {
  const day = now.getDay(); // 0=일
  const mins = now.getHours() * 60 + now.getMinutes();
  const openMin = day === 0 ? (11 * 60 + 45) : (9 * 60 + 45); // 오픈 15분 전 자동 기상
  const closeMin = 18 * 60 + 15; // 마감 15분 후 자동 블랙 절전
  return mins < openMin || mins >= closeMin;
}

function applyOledPhase(phase) {
  oledPhase = ((phase % 4) + 4) % 4;
  const isFlip = (oledPhase === 1 || oledPhase === 2);
  const isTickerTop = (oledPhase === 2 || oledPhase === 3);
  document.body.classList.toggle('oled-flip', isFlip);
  document.body.classList.toggle('oled-ticker-top', isTickerTop);
}

function cycleOledLayoutNow(notify = false) {
  applyOledPhase(oledPhase + 1);
  if (notify) {
    const labels = [
      '하단 시세바 · 사진 왼쪽',
      '하단 시세바 · 사진 오른쪽 (좌우 반전)',
      '상단 시세바 · 사진 오른쪽 (상하·좌우 교대)',
      '상단 시세바 · 사진 왼쪽 (상단 시세바)'
    ];
    showToast(`🛡️ 번인 방지 배치 변경: ${labels[oledPhase]}`);
  }
}

function applyOledOrbitStep() {
  if (slideOpts.burnInProtect === false || !$('slideshowView').classList.contains('active')) {
    document.documentElement.style.setProperty('--oled-ox', '0px');
    document.documentElement.style.setProperty('--oled-oy', '0px');
    return;
  }
  oledOrbitStep = (oledOrbitStep + 1) % 16;
  const angle = (oledOrbitStep / 16) * Math.PI * 2;
  const ox = Math.round(Math.cos(angle) * 8);
  const oy = Math.round(Math.sin(angle) * 5);
  document.documentElement.style.setProperty('--oled-ox', `${ox}px`);
  document.documentElement.style.setProperty('--oled-oy', `${oy}px`);
}

function resetOledTopDimTimer() {
  clearTimeout(oledTopDimTimer);
  document.body.classList.remove('oled-top-dim');
  if (slideOpts.burnInProtect === false || !$('slideshowView').classList.contains('active')) return;
  oledTopDimTimer = setTimeout(() => {
    if ($('slideshowView').classList.contains('active') && !document.querySelector('.overlay.open')) {
      document.body.classList.add('oled-top-dim');
    }
  }, 12000);
}

function moveOledRestFloater() {
  const el = $('oledRestFloater');
  if (!el) return;
  const maxX = Math.max(40, Math.round(window.innerWidth * 0.28));
  const maxY = Math.max(30, Math.round(window.innerHeight * 0.25));
  const rx = Math.round((Math.random() * 2 - 1) * maxX);
  const ry = Math.round((Math.random() * 2 - 1) * maxY);
  el.style.transform = `translate(${rx}px, ${ry}px)`;
}

function formatClockNow() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function enterOledRest(mode = 'refresh', durationMs = 20000) {
  const ov = $('oledRestOverlay');
  if (!ov) return;
  clearTimeout(oledRestEndTimer);
  clearInterval(oledFloatMoveTimer);

  oledIsResting = true;
  oledIsNightBlackout = (mode === 'night');
  clearTimeout(slideTimer);
  hideAdSlide(true);

  // 야간 영업 종료 절전 시 배경음악(무광고 스트림·유튜브 모두) 자동 일시정지
  if (oledIsNightBlackout) {
    if (typeof pauseBgmImmediately === 'function') pauseBgmImmediately();
    else if (bgmPlayer && typeof bgmPlayer.pauseVideo === 'function') {
      try { bgmPlayer.pauseVideo(); } catch (_) {}
    }
  }

  ov.classList.toggle('night-mode', oledIsNightBlackout);
  const batSuffix = (typeof getBatteryShortLabel === 'function' && slideOpts.showBattery !== false)
    ? getBatteryShortLabel() : '';
  $('oledRestTitle').textContent = oledIsNightBlackout
    ? `봉금리리 · ${formatClockNow()}${batSuffix ? ' · ' + batSuffix : ''}`
    : '봉금리리 JEWELRY';
  $('oledRestSub').textContent = oledIsNightBlackout
    ? '영업 외 시간 OLED 화면 보호 절전 중 · 터치하면 바로 켜집니다'
    : 'OLED 번인 방지 화면 휴식 중 · 터치하면 바로 이어서 표시됩니다';

  ov.classList.add('mounted');
  moveOledRestFloater();
  requestAnimationFrame(() => ov.classList.add('active'));

  oledFloatMoveTimer = setInterval(() => {
    moveOledRestFloater();
    if (oledIsNightBlackout) {
      const bTxt = (typeof getBatteryShortLabel === 'function' && slideOpts.showBattery !== false)
        ? getBatteryShortLabel() : '';
      $('oledRestTitle').textContent = `봉금리리 · ${formatClockNow()}${bTxt ? ' · ' + bTxt : ''}`;
    }
  }, oledIsNightBlackout ? 45000 : 6000);

  if (!oledIsNightBlackout && durationMs > 0) {
    oledRestEndTimer = setTimeout(() => {
      exitOledRest(false);
    }, durationMs);
  }
}

function exitOledRest(fromUserTouch = false) {
  const ov = $('oledRestOverlay');
  clearTimeout(oledRestEndTimer);
  clearInterval(oledFloatMoveTimer);
  oledRestEndTimer = null;
  oledFloatMoveTimer = null;

  const wasNight = oledIsNightBlackout;
  oledIsResting = false;
  oledIsNightBlackout = false;

  if (fromUserTouch && wasNight) {
    // 영업 외 시간에 직원이 직접 터치해 깨운 경우 30분간 절전 재진입 보류
    oledManualWakeUntil = Date.now() + 30 * 60 * 1000;
  }

  if (ov) {
    ov.classList.remove('active');
    setTimeout(() => {
      if (!oledIsResting) ov.classList.remove('mounted', 'night-mode');
    }, 820);
  }

  if ($('slideshowView').classList.contains('active')) {
    if (wasNight) syncBgmPlayback(true);
    resetOledTopDimTimer();
    showNextSlide();
  }
}

function checkOffHoursBlackout() {
  if (singleMode.active || !$('slideshowView').classList.contains('active')) return;
  if (typeof isAwayFullscreenActive === 'function' && isAwayFullscreenActive()) return;
  if (!slideOpts.offHoursBlackout) {
    if (oledIsNightBlackout) exitOledRest(false);
    return;
  }
  const offNow = isStoreOffHoursForScreen();
  if (offNow && !oledIsNightBlackout && Date.now() > oledManualWakeUntil) {
    enterOledRest('night', 0);
  } else if (!offNow && oledIsNightBlackout) {
    exitOledRest(false);
  }
}

function startBurnInGuard() {
  stopBurnInGuard();
  const enabled = slideOpts.burnInProtect !== false;
  document.body.classList.toggle('oled-protect', enabled);

  if (enabled) {
    // 시작 시 현재 시각(5분 블록)에 맞춰 초기 위치 분산
    applyOledPhase(Math.floor(Date.now() / (5 * 60 * 1000)) % 4);
    applyOledOrbitStep();
    resetOledTopDimTimer();

    // 1) 1분마다 와이드 픽셀 오빗 (±8px / ±5px · 시세 바 자막도 상하 미세 이동)
    oledOrbitTimer = setInterval(applyOledOrbitStep, 60 * 1000);

    // 2) 5분마다 4단계 교대 (하단·좌 -> 하단·우 -> 상단·우 -> 상단·좌)
    oledFlipTimer = setInterval(() => {
      if (!$('slideshowView').classList.contains('active') || oledIsResting) return;
      cycleOledLayoutNow(false);
    }, 5 * 60 * 1000);

    // 3) 30분마다 20초간 순수 블랙 OLED 픽셀 휴식 (시세 바 포함 화면 전체 소등)
    oledRestInterval = setInterval(() => {
      if (!$('slideshowView').classList.contains('active') || oledIsResting || isAdPlaying) return;
      if (document.querySelector('.overlay.open')) return;
      if (typeof isAwayFullscreenActive === 'function' && isAwayFullscreenActive()) return;
      enterOledRest('refresh', 20000);
    }, 30 * 60 * 1000);
  }

  // 4) 영업 외 시간 자동 블랙 절전 감시 (1분 주기)
  if (slideOpts.offHoursBlackout !== false) {
    oledOffHoursTimer = setInterval(checkOffHoursBlackout, 60 * 1000);
    setTimeout(checkOffHoursBlackout, 3000);
  }
}

function stopBurnInGuard() {
  clearInterval(oledOrbitTimer); oledOrbitTimer = null;
  clearInterval(oledFlipTimer); oledFlipTimer = null;
  clearInterval(oledRestInterval); oledRestInterval = null;
  clearTimeout(oledRestEndTimer); oledRestEndTimer = null;
  clearInterval(oledFloatMoveTimer); oledFloatMoveTimer = null;
  clearTimeout(oledTopDimTimer); oledTopDimTimer = null;
  clearInterval(oledOffHoursTimer); oledOffHoursTimer = null;

  oledIsResting = false;
  oledIsNightBlackout = false;
  document.body.classList.remove('oled-protect', 'oled-top-dim', 'oled-flip', 'oled-ticker-top', 'oled-ad-playing');
  document.documentElement.style.setProperty('--oled-ox', '0px');
  document.documentElement.style.setProperty('--oled-oy', '0px');
  const ov = $('oledRestOverlay');
  if (ov) ov.classList.remove('mounted', 'active', 'night-mode');
}
