/* 봉금리리 v26 · app-exit.js — 상시 노출 앱 완전 종료 버튼 & 종료 완료 화면 */
'use strict';

function openExitConfirmModal() {
  if (isAppExited) return;
  const pop = $('moreMenuPop');
  if (pop) pop.classList.remove('open');
  if (typeof closeAwayPop === 'function') closeAwayPop();
  const modal = $('exitConfirmModal');
  if (modal) modal.classList.add('open');
}

async function releaseAllResourcesForExit() {
  isAppExited = true;

  // 1. 슬라이드쇼·유휴·BGM·자동새로고침·데이터 갱신·시계 타이머 전체 정지
  try { clearTimeout(slideTimer); slideTimer = null; } catch (_) {}
  try { clearTimeout(idleTimer); idleTimer = null; } catch (_) {}
  try { clearTimeout(bgmRotateTimer); bgmRotateTimer = null; } catch (_) {}
  try { clearInterval(bgmWatcherInterval); bgmWatcherInterval = null; } catch (_) {}
  try { clearTimeout(bgmAudioLoadTimer); bgmAudioLoadTimer = null; } catch (_) {}
  try { clearTimeout(bgmFadeInFallbackTimer); bgmFadeInFallbackTimer = null; } catch (_) {}
  try { if (typeof autoRefreshWatcher !== 'undefined') { clearInterval(autoRefreshWatcher); autoRefreshWatcher = null; } } catch (_) {}
  try { if (typeof updateCheckInterval !== 'undefined') { clearInterval(updateCheckInterval); updateCheckInterval = null; } } catch (_) {}
  try { if (typeof statusClockTimer !== 'undefined') { clearInterval(statusClockTimer); statusClockTimer = null; } } catch (_) {}
  try { clearInterval(priceRefreshTimer); priceRefreshTimer = null; } catch (_) {}
  try { clearInterval(catalogRefreshTimer); catalogRefreshTimer = null; } catch (_) {}

  // 2. BGM·유튜브 광고 오디오 즉시 완전 정지
  try { if (typeof pauseBgmImmediately === 'function') pauseBgmImmediately(); } catch (_) {}
  try { if (typeof hideAdSlide === 'function') hideAdSlide(true); } catch (_) {}
  try {
    if (bgmAudioEl) {
      bgmAudioEl.pause();
      bgmAudioEl.removeAttribute('src');
      bgmAudioEl.load();
    }
  } catch (_) {}
  try {
    if (bgmPlayer && typeof bgmPlayer.stopVideo === 'function') bgmPlayer.stopVideo();
  } catch (_) {}

  // 3. OLED 번인 방지·부재중 안내·슬라이드쇼·모달 정리
  try { if (typeof stopBurnInGuard === 'function') stopBurnInGuard(); } catch (_) {}
  try { if (typeof stopAwayTimers === 'function') stopAwayTimers(); } catch (_) {}
  document.querySelectorAll('.overlay.open').forEach(ov => ov.classList.remove('open'));
  document.body.classList.remove('in-slideshow');
  if (typeof hideAllInterludeCards === 'function') hideAllInterludeCards();
  const sv = $('slideshowView');
  if (sv) sv.classList.remove('active');
  const awayOv = $('awayNoticeOverlay');
  if (awayOv) { awayOv.classList.remove('active'); awayOv.setAttribute('aria-hidden', 'true'); }
  const awayMini = $('awayMiniBanner');
  if (awayMini) awayMini.classList.remove('show');
  const soundBanner = $('soundUnlockBanner');
  if (soundBanner) soundBanner.classList.remove('show');
  const updBanner = $('appUpdateBanner');
  if (updBanner) updBanner.classList.remove('show');
  const pwaBanner = $('pwaInstallBanner');
  if (pwaBanner) pwaBanner.classList.remove('show');

  // 4. 화면 꺼짐 방지(WakeLock) 해제
  try {
    if (wakeLock && typeof wakeLock.release === 'function') {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (_) {}

  // 5. 전체화면 해제
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      await document.webkitExitFullscreen();
    }
  } catch (_) {}
}

async function performFullAppExit() {
  await releaseAllResourcesForExit();

  // 6. 브라우저/PWA 창 닫기 시도
  try { window.open('', '_self'); } catch (_) {}
  try { window.close(); } catch (_) {}

  // 7. 안드로이드·iOS 브라우저 보안 정책상 창 닫힘이 차단된 경우 완전 종료 블랙 화면 표시
  const closedEl = $('appClosedScreen');
  if (closedEl) {
    closedEl.classList.add('active');
    closedEl.setAttribute('aria-hidden', 'false');
  }
}

function initAppExitModule() {
  const slideExitBtn = $('slideExitAppBtn');
  const magExitBtn = $('magExitAppBtn');
  const confirmBtn = $('exitConfirmRunBtn');
  const relaunchBtn = $('appClosedRelaunchBtn');

  if (slideExitBtn) {
    slideExitBtn.onclick = e => {
      e.stopPropagation();
      openExitConfirmModal();
    };
  }
  if (magExitBtn) {
    magExitBtn.onclick = e => {
      e.stopPropagation();
      openExitConfirmModal();
    };
  }
  if (confirmBtn) {
    confirmBtn.onclick = () => performFullAppExit();
  }
  if (relaunchBtn) {
    relaunchBtn.onclick = () => window.location.reload();
  }
}
