/* 봉금리리 v28 · app-vip.js — VIP 롱프레스/잠금 · 유휴복귀 · QR/카톡 모달 · 전체 이벤트 연결 및 시작 */
'use strict';

// ==================== VIP 3초 롱프레스 & 자동 잠금 ====================
function bindLogoLongPress(el, ringEl) {
  let startAt = 0;
  let raf = null;
  const DURATION = 3000;

  const tick = () => {
    const elapsed = Date.now() - startAt;
    const pct = Math.min(100, (elapsed / DURATION) * 100);
    ringEl.style.width = pct + '%';
    if (elapsed >= DURATION) {
      cancel();
      if (isVip) {
        lockVipMode(true);
      } else {
        $('vipPinInput').value = '';
        $('vipErr').textContent = '';
        $('vipModal').classList.add('open');
        setTimeout(() => $('vipPinInput').focus(), 80);
      }
      return;
    }
    raf = requestAnimationFrame(tick);
  };

  const start = e => {
    if (e.button && e.button !== 0) return;
    startAt = Date.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  };
  const cancel = () => {
    cancelAnimationFrame(raf);
    ringEl.style.width = '0%';
  };

  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
}

function updateVipUi() {
  document.body.classList.toggle('vip-active', isVip);
  $('slideVipBadge').style.display = isVip ? 'inline-flex' : 'none';
  $('optVipExitWrap').style.display = isVip ? 'flex' : 'none';
}

function resetCatalogFiltersState() {
  pinnedSlideItemId = '';
  selCat = '';
  onlyNew = false;
  onlyBest = false;
  selMetal = '';
  weightRange = '';
  selGem = '';
  includeOrderable = false;
  $('qInput').value = '';
  $('chkOrderable').checked = false;
  $('gemSel').value = '';
  $('chipNew').classList.remove('active');
  $('chipBest').classList.remove('active');
  document.querySelectorAll('.w-chip, .m-chip').forEach(c => c.classList.remove('active'));
}

async function lockVipMode(notify = false) {
  if (!isVip) return;
  const wasInSlide = $('slideshowView').classList.contains('active');
  $('moreMenuPop').classList.remove('open');
  $('optModal').classList.remove('open');
  isVip = false;
  currentVipPin = '';
  wishlist.clear();
  compareSet.clear();
  $('wishCount').textContent = '0';
  resetCatalogFiltersState();
  updateVipUi();
  if (notify) showToast('VIP 모드에서 나왔습니다. 일반 카탈로그를 불러옵니다...');
  try {
    await fetchCatalog('', false);
    if (wasInSlide) startSlideshow();
    if (notify) showToast('일반 모드로 전환되었습니다.');
  } catch (_) {
    if (notify) showToast('일반 카탈로그 불러오기에 실패했습니다. 새로고침해 주세요.');
  }
}

function resetIdleTimer() {
  clearTimeout(idleTimer);
  if (isAppExited || !conn.padMode || singleMode.active) return;
  if ($('slideshowView').classList.contains('active')) return;
  const sec = (settings && settings.idleSec) || 90;
  idleTimer = setTimeout(async () => {
    document.querySelectorAll('.overlay.open').forEach(m => m.classList.remove('open'));
    if (wishlist.size > 0) {
      wishlist.clear();
      $('wishCount').textContent = '0';
    }
    if (isVip) await lockVipMode(false);
    selCat = ''; onlyNew = false; onlyBest = false; selMetal = ''; weightRange = ''; selGem = ''; includeOrderable = false;
    $('qInput').value = ''; $('chkOrderable').checked = false;
    $('chipNew').classList.remove('active'); $('chipBest').classList.remove('active');
    document.querySelectorAll('.w-chip, .m-chip').forEach(c => c.classList.remove('active'));
    applyFilters();
    startSlideshow();
    if (typeof isAwayActive === 'function' && isAwayActive() && typeof restoreAwayNoticeFullscreen === 'function') {
      restoreAwayNoticeFullscreen();
    }
  }, sec * 1000);
}

async function requestWakeLock() {
  if (isAppExited || !conn.padMode || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
}

// ==================== QR & 카톡 문의 모달 ====================
function openKakaoChannelModal() {
  const url = (settings && settings.kakaoUrl) || 'https://pf.kakao.com/_fxcGvX';
  $('qrModalTitle').textContent = '카카오톡 봉금리리 채널';
  $('qrBigBox').innerHTML = makeQrSvg(url, 5);
  $('qrModalDesc').innerHTML = '스마트폰 카메라로 QR을 비추면<br><strong>봉금리리 카카오톡 채널</strong>로 바로 연결됩니다.';
  $('qrActionRow').innerHTML = `<a class="btn btn-kakao" href="${escapeHtml(getKakaoChatUrl())}" target="_blank" rel="noopener" style="text-decoration:none;">💬 1:1 채팅 바로 열기</a>`;
  $('qrModal').classList.add('open');
}

function openSingleProductQrModal(it, isKakaoAsk) {
  const url = buildSingleProductUrl(it[0], isKakaoAsk);
  const idLabel = fmtProductId(it[0]);
  $('qrModalTitle').textContent = isKakaoAsk
    ? `카톡 문의 (${idLabel})`
    : `내 폰으로 보기 (${idLabel})`;
  $('qrBigBox').innerHTML = makeQrSvg(url, 4);
  $('qrModalDesc').innerHTML = isKakaoAsk
    ? `스마트폰 카메라로 QR을 찍으시면 <strong>${escapeHtml(idLabel)}</strong> 화면이 열리고<br>제품번호가 자동 복사되어 카톡 1:1 문의가 바로 가능합니다.`
    : `스마트폰 카메라로 QR을 비추시면<br><strong>${escapeHtml(idLabel)}</strong> 이 제품 하나만 휴대폰에서 편하게 보실 수 있습니다.`;
  $('qrActionRow').innerHTML = isKakaoAsk
    ? `<button id="qrCopyIdBtn" class="btn btn-kakao" type="button">📋 문의 문구 복사 (${escapeHtml(idLabel)})</button>`
    : '';
  const cb = $('qrCopyIdBtn');
  if (cb) {
    cb.onclick = async () => {
      await copyText(buildInquiryText(it));
      showToast(`${idLabel} 문의 문구가 복사되었습니다.`);
    };
  }
  $('qrModal').classList.add('open');
}

async function openProductKakaoDirect(it) {
  const text = buildInquiryText(it);
  await copyText(text);
  const idLabel = fmtProductId(it[0]);
  showToast(`${idLabel} 복사 완료! 카톡 채팅창에 '붙여넣기' 해주세요.`);
  setTimeout(() => { window.open(getKakaoChatUrl(), '_blank', 'noopener'); }, 450);
}

// ==================== 이벤트 연결 ====================
bindLogoLongPress($('magLogoHold'), $('magHoldRing'));
bindLogoLongPress($('slideLogoHold'), $('slideHoldRing'));

function cycleSoundButton() {
  if (!userAudioUnlocked && isSoundAllowed()) {
    unlockAudioAndApply(false);
    return;
  }
  const order = ['all', 'ad_only', 'mute'];
  const curIdx = order.indexOf(slideOpts.soundMode);
  slideOpts.soundMode = order[(curIdx + 1) % order.length];
  localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts));
  userAudioUnlocked = true;
  applyLiveAudioStates();
  const msgs = {
    all: '🎵 매장 BGM + 유튜브 광고 소리가 모두 켜졌습니다.',
    ad_only: '🔊 유튜브 광고 소리만 켜졌습니다 (매장 BGM 꺼짐).',
    mute: '🔇 전체 음소거 상태입니다.'
  };
  showToast(msgs[slideOpts.soundMode]);
}

$('slideSoundBtn').onclick = e => { e.stopPropagation(); cycleSoundButton(); };
$('magSoundBtn').onclick = cycleSoundButton;
$('slideNextBgmBtn').onclick = e => { e.stopPropagation(); switchToNextBgm(true); };
$('magNextBgmBtn').onclick = () => switchToNextBgm(true);
$('optNextBgmBtn').onclick = () => switchToNextBgm(true);
$('soundUnlockBanner').onclick = e => { e.stopPropagation(); unlockAudioAndApply(false); };

// 첫 화면 터치 시 사운드 자동 해제 (브라우저 자동재생 정책 대응)
window.addEventListener('pointerdown', () => {
  if (!userAudioUnlocked && isSoundAllowed() && !singleMode.active) {
    unlockAudioAndApply(true);
  }
}, { once: true, passive: true });

$('slideFullscreenBtn').onclick = e => { e.stopPropagation(); toggleFullscreen(); };
$('magFullscreenBtn').onclick = toggleFullscreen;

$('fontToggleBtn').onclick = () => {
  const on = document.body.classList.toggle('extra-large');
  $('fontToggleBtn').classList.toggle('active-toggle', on);
  $('fontToggleBtn').textContent = on ? '가 보통 글씨' : '가+ 아주 큰 글씨';
  localStorage.setItem('bgr_extra_large', on ? '1' : '0');
};
if (localStorage.getItem('bgr_extra_large') === '1') {
  document.body.classList.add('extra-large');
  $('fontToggleBtn').classList.add('active-toggle');
  $('fontToggleBtn').textContent = '가 보통 글씨';
}

// 하단 시세 자막 터치 시 일시정지 토글 (50대+ 가독성 배려)
$('tickerBar').onclick = () => {
  const paused = $('tickerBar').classList.toggle('paused');
  showToast(paused ? '시세 자막이 잠시 멈췄습니다. 다시 누르면 흐릅니다.' : '시세 자막을 다시 재생합니다.');
};

$('slidePhoneQrBtn').onclick = e => {
  e.stopPropagation();
  if (!currentSlideItem) return;
  clearTimeout(slideTimer);
  openSingleProductQrModal(currentSlideItem, false);
};

$('slideHideBtn').onclick = e => {
  e.stopPropagation();
  if (!currentSlideItem || !isVip) return;
  hideProductForever(currentSlideItem);
};

$('resetCatFilterBtn').onclick = () => {
  excludedCats = null;
  $('optJewelryOnly').checked = true;
  slideOpts.jewelryOnly = true;
  saveFilterPrefs();
  renderCatChecklist();
  showToast('주얼리 품목 기본 필터로 복원했습니다.');
};

$('clearHiddenBtn').onclick = () => {
  if (hiddenIds.size === 0) { showToast('숨김 처리된 사진이 없습니다.'); return; }
  if (!confirm(`수동 숨김 처리한 ${hiddenIds.size}건의 사진을 모두 다시 표시할까요?`)) return;
  hiddenIds.clear();
  badImgSessionSet.clear();
  saveFilterPrefs();
  renderCatChecklist();
  populateCategoriesAndGems();
  applyFilters();
  showToast('숨김 목록을 초기화했습니다.');
};

$('optCatChecklist').onchange = e => {
  const chk = e.target.closest('input[data-cat-chk]');
  if (!chk) return;
  const label = chk.closest('.cat-pill-chk');
  if (label) label.classList.toggle('off', !chk.checked);
};

$('slideStage').onclick = stopSlideshow;
$('interludeCard').onclick = stopSlideshow;
$('naverStoreCard').onclick = stopSlideshow;
$('kakaoChannelCard').onclick = stopSlideshow;
$('lookbookCard').onclick = stopSlideshow;
$('openCompareBtn').onclick = openCompareModal;
$('adTouchShield').onclick = stopSlideshow;
$('adSkipBtn').onclick = e => { e.stopPropagation(); showNextProductManual(); };
$('slidePrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('slideNextBtn').onclick = e => { e.stopPropagation(); showNextProductManual(); };
$('adPrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('ilPrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('nsPrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('kkPrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('lbPrevBtn').onclick = e => { e.stopPropagation(); showPrevSlide(); };
$('enterMagBtn').onclick = stopSlideshow;

// 슬라이드쇼 좌우 스와이프(밀기)로 이전/다음 제품 이동 (태블릿 터치 지원)
(function bindSlideshowSwipe() {
  const sv = $('slideshowView');
  let sx = 0, sy = 0, tracking = false;
  sv.addEventListener('touchstart', e => {
    if (!sv.classList.contains('active') || e.touches.length !== 1) return;
    if (e.target.closest('button, #slideLogoHold')) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });
  sv.addEventListener('touchend', e => {
    if (!tracking || !e.changedTouches.length) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      slideSwipeSuppressClick = true;
      setTimeout(() => { slideSwipeSuppressClick = false; }, 320);
      if (dx > 0) showPrevSlide();
      else showNextProductManual();
    }
  }, { passive: true });
})();

// 키보드 좌우 화살표 지원 (PC·리모컨)
window.addEventListener('keydown', e => {
  if (!$('slideshowView').classList.contains('active')) return;
  if (document.querySelector('.overlay.open')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); showPrevSlide(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); showNextProductManual(); }
});
$('startSlideBtn').onclick = startSlideshow;
$('wishBtn').onclick = openWishModal;
$('kakaoBtn').onclick = openKakaoChannelModal;
$('vipExitBarBtn').onclick = () => lockVipMode(true);
$('vipMenuExitBtn').onclick = () => lockVipMode(true);
$('optVipExitBtn').onclick = () => lockVipMode(true);
$('slideVipBadge').onclick = e => { e.stopPropagation(); lockVipMode(true); };
$('slideVipRibbon').onclick = e => { e.stopPropagation(); lockVipMode(true); };

// 접이식 필터 드로어 & 더보기 메뉴(☰) 제어
$('toggleFilterBtn').onclick = () => {
  $('moreMenuPop').classList.remove('open');
  $('filterDrawer').classList.toggle('open');
  updateFilterBtnBadge();
};
$('closeFilterBtn').onclick = () => {
  $('filterDrawer').classList.remove('open');
  updateFilterBtnBadge();
};
$('resetFilterBtn').onclick = () => {
  pinnedSlideItemId = '';
  resetCatalogFiltersState();
  populateCategoriesAndGems();
  applyFilters();
  showToast('필터를 초기화했습니다.');
};
$('moreMenuBtn').onclick = e => {
  e.stopPropagation();
  $('moreMenuPop').classList.toggle('open');
};
document.addEventListener('click', e => {
  if (!e.target.closest('.more-menu-wrap')) {
    $('moreMenuPop').classList.remove('open');
  }
});
$('moreMenuPop').addEventListener('click', e => {
  if (e.target.closest('button')) $('moreMenuPop').classList.remove('open');
});

const openOptions = () => {
  $('optSec').value = String(slideOpts.sec);
  $('optInterludeSec').value = String(slideOpts.interludeSec || 12);
  $('optShowNaverSlide').checked = slideOpts.showNaverSlide !== false;
  $('optShowKakaoSlide').checked = slideOpts.showKakaoSlide !== false;
  $('optNaverStoreUrl').value = slideOpts.naverStoreUrl || ((settings && (settings.naverPlaceUrl || settings.naverStoreUrl || settings.smartstoreUrl)) || DEFAULT_NAVER_PLACE_URL);
  $('optAdSec').value = String(slideOpts.adSec || 15);
  $('optAdEvery').value = String(slideOpts.adEvery !== undefined ? slideOpts.adEvery : 6);
  $('optSoundMode').value = slideOpts.soundMode || 'all';
  $('optVolume').value = String(slideOpts.volume || 55);
  $('optBgmSource').value = slideOpts.bgmSource || 'adfree';
  $('optBgmRotate').value = String(slideOpts.bgmRotateMin !== undefined ? slideOpts.bgmRotateMin : 30);
  $('optBgmTimeMood').checked = slideOpts.bgmTimeMood !== false;
  updateBgmLabelUi();
  $('optAdVolRatio').value = String(slideOpts.adVolRatio || 0.5);
  $('optLbEvery').value = String(slideOpts.lbEvery !== undefined ? slideOpts.lbEvery : 10);
  $('optOrder').value = slideOpts.order || 'smart';
  const pItems = allItems.filter(it => isJewelryProduct(it, true) && (slideOpts.includeOrder || it[3] > 0) && (!slideOpts.cat || it[2] === slideOpts.cat));
  const nCnt = pItems.filter(it => Number(it[9]) === 1).length;
  const bCnt = pItems.filter(it => Number(it[10]) === 1).length;
  $('optPoolInfo').textContent = `대상 ${pItems.length.toLocaleString()}점 (신상 ${nCnt} · BEST ${bCnt})`;
  $('optCat').value = slideOpts.cat;
  $('optFilter').value = slideOpts.filter;
  $('optPhotoFit').value = slideOpts.photoFit || 'smart';
  $('optJewelryOnly').checked = slideOpts.jewelryOnly !== false;
  $('optIncludeOrder').checked = slideOpts.includeOrder;
  $('optPadMode').checked = conn.padMode;
  $('optBurnIn').checked = slideOpts.burnInProtect !== false;
  $('optOffHoursBlack').checked = slideOpts.offHoursBlackout !== false;
  $('optShowClock').checked = slideOpts.showClock !== false;
  $('optShowBattery').checked = slideOpts.showBattery !== false;
  $('optAutoRefresh').value = slideOpts.autoRefreshMode || 'preopen';
  $('optAutoUpdateCheck').checked = slideOpts.autoUpdateCheck !== false;
  if (typeof updateVersionStatusUi === 'function') updateVersionStatusUi();
  renderCatChecklist();
  $('padCacheBox').style.display = conn.padMode ? 'block' : 'none';
  if (conn.padMode) updateCacheStats();
  $('optModal').classList.add('open');
};
$('openOptBtn').onclick = openOptions;
$('slideOptBtn').onclick = e => { e.stopPropagation(); openOptions(); };

$('saveOptBtn').onclick = () => {
  slideOpts.sec = Number($('optSec').value) || 8;
  slideOpts.interludeSec = Number($('optInterludeSec').value) || 12;
  slideOpts.showNaverSlide = $('optShowNaverSlide').checked;
  slideOpts.showKakaoSlide = $('optShowKakaoSlide').checked;
  slideOpts.naverStoreUrl = $('optNaverStoreUrl').value.trim();
  slideOpts.adSec = Number($('optAdSec').value) || 15;
  slideOpts.adEvery = Number($('optAdEvery').value);
  slideOpts.soundMode = $('optSoundMode').value;
  slideOpts.volume = Number($('optVolume').value) || 55;
  const prevBgmSource = slideOpts.bgmSource || 'adfree';
  const prevTimeMood = slideOpts.bgmTimeMood !== false;
  slideOpts.bgmSource = $('optBgmSource').value || 'adfree';
  slideOpts.bgmRotateMin = Number($('optBgmRotate').value);
  slideOpts.bgmTimeMood = $('optBgmTimeMood').checked;
  slideOpts.adVolRatio = Number($('optAdVolRatio').value) || 0.5;
  slideOpts.lbEvery = Number($('optLbEvery').value);
  slideOpts.ver = 13;
  slideOpts.order = $('optOrder').value;
  slideOpts.cat = $('optCat').value;
  slideOpts.filter = $('optFilter').value;
  slideOpts.photoFit = $('optPhotoFit').value || 'smart';
  slideOpts.jewelryOnly = $('optJewelryOnly').checked;
  slideOpts.includeOrder = $('optIncludeOrder').checked;
  slideOpts.burnInProtect = $('optBurnIn').checked;
  slideOpts.offHoursBlackout = $('optOffHoursBlack').checked;
  slideOpts.showClock = $('optShowClock').checked;
  slideOpts.showBattery = $('optShowBattery').checked;
  slideOpts.autoRefreshMode = $('optAutoRefresh').value || 'preopen';
  slideOpts.autoUpdateCheck = $('optAutoUpdateCheck').checked;
  slideOpts.ver = 28;
  localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts));
  if (typeof updateBatteryUi === 'function') updateBatteryUi();

  const chks = $('optCatChecklist').querySelectorAll('input[data-cat-chk]');
  if (chks.length > 0) {
    const nextEx = new Set();
    chks.forEach(c => { if (!c.checked) nextEx.add(c.dataset.catChk); });
    excludedCats = nextEx;
    saveFilterPrefs();
  }
  populateCategoriesAndGems();
  applyFilters();

  conn.padMode = $('optPadMode').checked;
  localStorage.setItem('bgr_conn', JSON.stringify(conn));
  applySettingsToUi();
  $('optModal').classList.remove('open');
  userAudioUnlocked = true;
  if (prevTimeMood !== slideOpts.bgmTimeMood || prevBgmSource !== slideOpts.bgmSource) {
    setupBgmPlaylistFromSettings(settings, true);
    loadCurrentBgmSmooth(true);
  } else {
    applyLiveAudioStates();
    scheduleBgmAutoRotate();
  }
  if ($('slideshowView').classList.contains('active')) startSlideshow();
  showToast('설정이 적용되었습니다.');
};

$('cacheStartBtn').onclick = startIncrementalCache;
$('cacheStopBtn').onclick = () => { cacheAbort = true; };
$('cacheClearBtn').onclick = async () => {
  if (!confirm('패드에 저장된 캐시 이미지를 모두 지울까요?')) return;
  await caches.delete(IMG_CACHE_NAME);
  await updateCacheStats();
  showToast('패드 이미지 캐시를 비웠습니다.');
};

$('refreshDataBtn').onclick = async () => {
  $('optModal').classList.remove('open');
  try {
    const { changedImgCount, addedCount } = await fetchCatalog(currentVipPin, false);
    const extra = (changedImgCount || addedCount) ? ` (수정 ${changedImgCount} · 신규 ${addedCount})` : '';
    showToast('최신 시트 데이터로 갱신했습니다.' + extra);
  } catch (err) {
    showToast('갱신 실패: ' + err.message);
  }
};

$('openConnBtn').onclick = () => {
  $('optModal').classList.remove('open');
  $('connUrlInput').value = conn.url;
  $('connKeyInput').value = conn.key;
  $('connPadCheck').checked = conn.padMode;
  $('connModal').classList.add('open');
};

$('connSaveBtn').onclick = async () => {
  const u = $('connUrlInput').value.trim();
  const k = $('connKeyInput').value.trim();
  if (!u.startsWith('https://script.google.com/')) {
    $('connErr').textContent = '올바른 구글 Apps Script 웹 앱 URL(/exec)을 입력하세요.';
    return;
  }
  if (!k) { $('connErr').textContent = '전시 접속 키를 입력하세요.'; return; }
  $('connErr').textContent = '연결 확인 중...';
  conn = { url: u, key: k, padMode: $('connPadCheck').checked };
  try {
    await fetchCatalog('');
    localStorage.setItem('bgr_conn', JSON.stringify(conn));
    $('connModal').classList.remove('open');
    if (conn.padMode) startSlideshow();
  } catch (err) {
    $('connErr').textContent = '연결 실패: ' + err.message;
  }
};

$('vipSubmitBtn').onclick = async () => {
  const pin = $('vipPinInput').value.trim();
  if (!pin) return;
  $('vipErr').textContent = '확인 중...';
  try {
    resetCatalogFiltersState();
    await fetchCatalog(pin, false);
    $('vipModal').classList.remove('open');
    showToast(`★ VIP 전용관(${allItems.length}점)이 열렸습니다.`);
    if ($('slideshowView').classList.contains('active')) startSlideshow();
  } catch (err) {
    $('vipErr').textContent = err.message;
  }
};
$('vipPinInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('vipSubmitBtn').click(); });

$('clearWishBtn').onclick = () => {
  wishlist.clear();
  compareSet.clear();
  $('wishCount').textContent = '0';
  openWishModal();
  applyFilters();
};

$('catTabs').onclick = e => {
  const btn = e.target.closest('.cat-tab');
  if (!btn) return;
  pinnedSlideItemId = '';
  selCat = btn.dataset.cat;
  $('catTabs').querySelectorAll('.cat-tab').forEach(b => b.classList.toggle('active', b === btn));
  applyFilters();
};
$('chipNew').onclick = () => { pinnedSlideItemId = ''; onlyNew = !onlyNew; $('chipNew').classList.toggle('active', onlyNew); applyFilters(); };
$('chipBest').onclick = () => { pinnedSlideItemId = ''; onlyBest = !onlyBest; $('chipBest').classList.toggle('active', onlyBest); applyFilters(); };
document.querySelectorAll('.m-chip').forEach(ch => {
  ch.onclick = () => {
    pinnedSlideItemId = '';
    selMetal = selMetal === ch.dataset.m ? '' : ch.dataset.m;
    document.querySelectorAll('.m-chip').forEach(x => x.classList.toggle('active', x.dataset.m === selMetal));
    applyFilters();
  };
});
document.querySelectorAll('.w-chip').forEach(ch => {
  ch.onclick = () => {
    pinnedSlideItemId = '';
    weightRange = weightRange === ch.dataset.w ? '' : ch.dataset.w;
    document.querySelectorAll('.w-chip').forEach(x => x.classList.toggle('active', x.dataset.w === weightRange));
    applyFilters();
  };
});
$('gemSel').onchange = () => { pinnedSlideItemId = ''; selGem = $('gemSel').value; applyFilters(); };
$('chkOrderable').onchange = () => { pinnedSlideItemId = ''; includeOrderable = $('chkOrderable').checked; applyFilters(); };
let qTm = null;
$('qInput').oninput = () => { pinnedSlideItemId = ''; clearTimeout(qTm); qTm = setTimeout(applyFilters, 140); };
$('moreBtn').onclick = renderMore;

document.querySelectorAll('[data-close]').forEach(b => {
  b.onclick = () => {
    const id = b.dataset.close;
    $(id).classList.remove('open');
    if (id === 'qrModal' && $('slideshowView').classList.contains('active')) showNextSlide();
  };
});
document.querySelectorAll('.overlay').forEach(ov => {
  if (ov.id === 'connModal') return;
  ov.onclick = e => {
    if (e.target === ov) {
      ov.classList.remove('open');
      if (ov.id === 'qrModal' && $('slideshowView').classList.contains('active')) showNextSlide();
    }
  };
});


// OLED 번인 휴식 화면 터치 시 즉시 복귀 & 상단 바 흐림 해제
$('oledRestOverlay').onclick = e => {
  e.stopPropagation();
  exitOledRest(true);
};
$('testOledFlipBtn').onclick = () => {
  $('optModal').classList.remove('open');
  if (!$('slideshowView').classList.contains('active')) startSlideshow();
  setTimeout(() => cycleOledLayoutNow(true), 150);
};
const previewPromoCard = cardId => {
  slideOpts.naverStoreUrl = $('optNaverStoreUrl').value.trim();
  slideOpts.showNaverSlide = $('optShowNaverSlide').checked;
  slideOpts.showKakaoSlide = $('optShowKakaoSlide').checked;
  localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts));
  applySettingsToUi();
  $('optModal').classList.remove('open');
  if (!$('slideshowView').classList.contains('active')) startSlideshow();
  setTimeout(() => showPromoInterludePage(cardId, Math.max(Number(slideOpts.interludeSec) || 12, 15)), 120);
};
$('previewBrandSlideBtn').onclick = () => previewPromoCard('interludeCard');
$('previewNaverSlideBtn').onclick = () => previewPromoCard('naverStoreCard');
$('previewKakaoSlideBtn').onclick = () => previewPromoCard('kakaoChannelCard');

$('testOledRestBtn').onclick = () => {
  $('optModal').classList.remove('open');
  if (!$('slideshowView').classList.contains('active')) startSlideshow();
  setTimeout(() => enterOledRest('refresh', 10000), 120);
};
$('slideshowView').addEventListener('pointerdown', () => {
  if (typeof resetOledTopDimTimer === 'function') resetOledTopDimTimer();
}, { passive: true });

['pointerdown', 'keydown', 'scroll'].forEach(ev => window.addEventListener(ev, resetIdleTimer, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') requestWakeLock();
});

if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => {
    if (entries[0].isIntersecting) renderMore();
  }, { rootMargin: '300px' }).observe($('sentinel'));
}

// Service Worker 등록 · 오픈 전 자동 새로고침 · 새 버전 자동 감지는 app-autorefresh.js에서 통합 관리

priceRefreshTimer = setInterval(() => {
  if (!isAppExited) refreshPricesOnly();
}, 10 * 60 * 1000);
catalogRefreshTimer = setInterval(() => {
  if (!isAppExited && conn.url && conn.key && !singleMode.active) fetchCatalog(currentVipPin, true).catch(() => {});
}, 30 * 60 * 1000);

loadSlideOpts();
if (typeof initBatteryMonitor === 'function') initBatteryMonitor();
if (typeof initAutoRefreshAndUpdates === 'function') initAutoRefreshAndUpdates();
if (typeof ensurePersistentStorage === 'function') ensurePersistentStorage();
if (typeof initAwayModule === 'function') initAwayModule();
if (typeof initAppExitModule === 'function') initAppExitModule();
if (loadConnection()) {
  fetchCatalog('').then(() => {
    if (conn.padMode && !singleMode.active) startSlideshow();
  }).catch(err => {
    if (singleMode.active) {
      $('spWrap').innerHTML = `<div class="status-empty">불러오기 오류: ${escapeHtml(err.message)}</div>`;
      return;
    }
    $('statusEmpty').textContent = '연결 오류: ' + err.message;
    $('connUrlInput').value = conn.url;
    $('connKeyInput').value = conn.key;
    $('connModal').classList.add('open');
  });
} else {
  $('connModal').classList.add('open');
}
