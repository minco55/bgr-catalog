/* 봉금리리 v27 · app-slideshow.js — 스마트 슬라이드쇼 엔진 · 화보간지 · 실착화보 */
'use strict';

// ==================== 슬라이드쇼 엔진 (신상 30% · BEST 30% · 일반 40% 스마트 비율) ====================
function shuffleCopy(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let lastPoolStats = { total: 0, newCnt: 0, bestCnt: 0, regCnt: 0 };

function buildWeightedSmartPool(pool) {
  const newList = shuffleCopy(pool.filter(it => Number(it[9]) === 1));
  const bestOnly = shuffleCopy(pool.filter(it => Number(it[10]) === 1 && Number(it[9]) !== 1));
  const bestAll = shuffleCopy(pool.filter(it => Number(it[10]) === 1));
  const regList = shuffleCopy(pool.filter(it => Number(it[9]) !== 1 && Number(it[10]) !== 1));
  const fallbackAll = shuffleCopy(pool);

  const bestBucket = bestOnly.length > 0 ? bestOnly : bestAll;
  const regBucket = regList.length > 0 ? regList : fallbackAll;

  lastPoolStats = {
    total: pool.length,
    newCnt: newList.length,
    bestCnt: bestAll.length,
    regCnt: regList.length
  };

  // 정확히 10슬롯 중 NEW 3장(30%), BEST 3장(30%), 일반 4장(40%)
  const pattern = ['new', 'best', 'reg', 'new', 'reg', 'best', 'reg', 'new', 'best', 'reg'];
  const targetLen = 300;
  const out = [];
  const cursors = { n: 0, b: 0, r: 0, f: 0 };

  const pickDistinct = (bucket, key, prevId) => {
    if (bucket.length === 0) return null;
    let item = bucket[cursors[key] % bucket.length];
    cursors[key]++;
    if (prevId && item[0] === prevId && bucket.length > 1) {
      item = bucket[cursors[key] % bucket.length];
      cursors[key]++;
    }
    return item;
  };

  for (let i = 0; i < targetLen; i++) {
    const slot = pattern[i % pattern.length];
    const prevId = out.length > 0 ? out[out.length - 1][0] : null;
    let chosen = null;

    if (slot === 'new' && newList.length > 0) chosen = pickDistinct(newList, 'n', prevId);
    else if (slot === 'best' && bestBucket.length > 0) chosen = pickDistinct(bestBucket, 'b', prevId);
    else if (regBucket.length > 0) chosen = pickDistinct(regBucket, 'r', prevId);

    if (!chosen) chosen = pickDistinct(fallbackAll, 'f', prevId);
    if (chosen) out.push(chosen);
  }
  return out;
}

function buildSlidePool() {
  let pool = allItems.filter(it => {
    if (!isJewelryProduct(it, true)) return false;
    if (!slideOpts.includeOrder && it[3] <= 0) return false;
    if (slideOpts.cat && it[2] !== slideOpts.cat) return false;
    if (slideOpts.filter === 'new' && !it[9]) return false;
    if (slideOpts.filter === 'best' && !it[10]) return false;
    return true;
  });
  if (pool.length === 0) pool = allItems.filter(it => isJewelryProduct(it, true));
  if (pool.length === 0) pool = allItems.filter(it => Boolean(it[7]) && !hiddenIds.has(String(it[0])) && Number(it[17]) !== 1);

  if (slideOpts.filter === 'all' && slideOpts.order === 'smart') {
    slidePool = buildWeightedSmartPool(pool);
  } else if (slideOpts.order === 'newest') {
    slidePool = pool.slice().sort((a, b) => (b[12] || '').localeCompare(a[12] || ''));
  } else {
    slidePool = shuffleCopy(pool);
  }
  slideIdx = 0;
}

function updateSlideNavButtons() {
  const prevBtn = $('slidePrevBtn');
  if (prevBtn) {
    prevBtn.classList.toggle('nav-disabled', slideHistoryPos <= 0);
  }
  const hasAnyHistory = slideHistory.length > 0 && slideHistoryPos >= 0;
  ['adPrevBtn', 'ilPrevBtn', 'nsPrevBtn', 'kkPrevBtn', 'lbPrevBtn'].forEach(id => {
    const el = $(id);
    if (el) el.style.display = hasAnyHistory ? 'inline-flex' : 'none';
  });
}

function hideAllInterludeCards() {
  ['interludeCard', 'naverStoreCard', 'kakaoChannelCard'].forEach(id => {
    const el = $(id);
    if (el) el.classList.remove('active');
  });
}

function isAnyInterludeActive() {
  return ['interludeCard', 'naverStoreCard', 'kakaoChannelCard'].some(id => {
    const el = $(id);
    return Boolean(el && el.classList.contains('active'));
  });
}

function getEnabledInterludePages() {
  const pages = [];
  if (settings && settings.features && settings.features.interlude) {
    pages.push('interludeCard');
  }
  if (slideOpts.showNaverSlide !== false) {
    pages.push('naverStoreCard');
  }
  const kakaoFeatureOn = !settings || !settings.features || settings.features.kakao !== false;
  if (slideOpts.showKakaoSlide !== false && kakaoFeatureOn) {
    pages.push('kakaoChannelCard');
  }
  return pages;
}

function showPromoInterludePage(cardId, customSec = null) {
  const target = $(cardId);
  if (!target || !$('slideshowView').classList.contains('active')) return;
  clearTimeout(slideTimer);
  hideAdSlide(true);
  hideAllInterludeCards();
  $('lookbookCard').classList.remove('active');
  if (typeof applySettingsToUi === 'function') applySettingsToUi();
  const interludeMs = Math.max(5, Number(customSec) || Number(slideOpts.interludeSec) || 12) * 1000;
  updateSlideNavButtons();
  target.classList.add('active');
  animateProgress(interludeMs);
  slideTimer = setTimeout(() => {
    hideAllInterludeCards();
    showNextSlide();
  }, interludeMs);
}

function startSlideshow() {
  if (allItems.length === 0) return;
  buildSlidePool();
  pinnedSlideItemId = '';
  slideHistory = [];
  slideHistoryPos = -1;
  currentSlideItem = null;
  document.body.classList.add('in-slideshow');
  $('slideshowView').classList.add('active');
  slideCountSinceInterlude = 0;
  interludePageIdx = 0;
  slideCountSinceAd = 0;
  slideCountSinceLb = 0;
  hideAdSlide(true);
  hideAllInterludeCards();
  $('lookbookCard').classList.remove('active');
  updateSoundButtons();
  updateSlideNavButtons();
  if (typeof startBurnInGuard === 'function') startBurnInGuard();
  showNextSlide();
  requestWakeLock();
}

function stopSlideshow() {
  if (slideSwipeSuppressClick) return;
  clearTimeout(slideTimer);
  hideAdSlide(true);
  if (typeof stopBurnInGuard === 'function') stopBurnInGuard();
  document.body.classList.remove('in-slideshow');
  $('slideshowView').classList.remove('active');
  hideAllInterludeCards();
  $('lookbookCard').classList.remove('active');
  updateSoundButtons();

  // 슬라이드쇼에서 보던 현재 제품을 카탈로그 목록 1번째로 배치하고 맨 위로 스크롤
  const targetPin = currentSlideItem || (slideHistoryPos >= 0 ? slideHistory[slideHistoryPos] : null);
  if (targetPin && targetPin[0] && !hiddenIds.has(String(targetPin[0]))) {
    pinnedSlideItemId = String(targetPin[0]);
    applyFilters();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  resetIdleTimer();
}

function pushSlideHistory(it) {
  if (!it) return;
  const idStr = String(it[0]);
  if (slideHistoryPos >= 0 && slideHistory[slideHistoryPos] && String(slideHistory[slideHistoryPos][0]) === idStr) {
    return;
  }
  if (slideHistoryPos < slideHistory.length - 1) {
    slideHistory = slideHistory.slice(0, slideHistoryPos + 1);
  }
  slideHistory.push(it);
  if (slideHistory.length > 30) {
    slideHistory.shift();
  }
  slideHistoryPos = slideHistory.length - 1;
}

function renderProductSlide(it, customSec = null) {
  if (!it || !$('slideshowView').classList.contains('active')) return;
  clearTimeout(slideTimer);
  hideAdSlide(true);
  hideAllInterludeCards();
  $('lookbookCard').classList.remove('active');

  currentSlideItem = it;
  updateSlideNavButtons();

  if (slideOpts.burnInProtect === false) {
    const sx = (((slideHistoryPos + 1) % 5) - 2);
    const sy = ((((slideHistoryPos + 1) >> 1) % 3) - 1);
    $('slideStage').style.transform = `translate(${sx}px, ${sy}px)`;
  } else {
    $('slideStage').style.transform = '';
  }

  const frameEl = $('slidePhotoFrame');
  const bgEl = $('slideBgImg');
  const imgEl = $('slideImg');
  const sheenEl = $('slideSheen');
  const thisId = String(it[0]);
  const useCover = slideOpts.photoFit === 'cover';
  const showSec = Math.max(4, Number(customSec) || Number(slideOpts.sec) || 8);

  frameEl.classList.toggle('fit-cover', useCover);
  bgEl.style.display = useCover ? 'none' : 'block';
  if (!useCover) bgEl.src = it[7];

  const dropBadFromHistory = () => {
    if (slideHistoryPos >= 0 && slideHistory[slideHistoryPos] && String(slideHistory[slideHistoryPos][0]) === thisId) {
      slideHistory.splice(slideHistoryPos, 1);
      slideHistoryPos = Math.min(slideHistoryPos - 1, slideHistory.length - 1);
    }
  };

  imgEl.onload = () => {
    if (!currentSlideItem || String(currentSlideItem[0]) !== thisId) return;
    if (!$('slideshowView').classList.contains('active')) return;
    const nw = imgEl.naturalWidth || 0;
    const nh = imgEl.naturalHeight || 0;
    const ratio = nh > 0 ? (nw / nh) : 1;
    // 영수증·문서·배너처럼 극단적 비율이거나 초저해상도 아이콘 이미지 자동 스킵
    if (slideOpts.jewelryOnly && (nw < 140 || nh < 140 || ratio < 0.45 || ratio > 2.2)) {
      badImgSessionSet.add(thisId);
      dropBadFromHistory();
      if (slideSkipStreak < 12) {
        slideSkipStreak++;
        clearTimeout(slideTimer);
        showNextSlide();
        return;
      }
    }
    slideSkipStreak = 0;

    // 사진 비율(세로/정사각/가로)에 맞춰 제품 전체가 잘림 없이 가장 돋보이게 자동 프레이밍
    frameEl.classList.remove('ratio-portrait', 'ratio-square', 'ratio-landscape');
    if (ratio < 0.85) frameEl.classList.add('ratio-portrait');
    else if (ratio > 1.18) frameEl.classList.add('ratio-landscape');
    else frameEl.classList.add('ratio-square');
  };
  imgEl.onerror = () => {
    if (!currentSlideItem || String(currentSlideItem[0]) !== thisId) return;
    if (!$('slideshowView').classList.contains('active')) return;
    badImgSessionSet.add(thisId);
    dropBadFromHistory();
    if (slideSkipStreak < 12) {
      slideSkipStreak++;
      clearTimeout(slideTimer);
      showNextSlide();
    }
  };
  imgEl.style.animation = 'none';
  sheenEl.classList.remove('run');
  void imgEl.offsetWidth;
  imgEl.src = it[7];
  imgEl.style.animation = `showcaseFloat ${showSec + 2}s ease-out forwards`;
  if (!useCover) sheenEl.classList.add('run');

  const badges = [];
  if (it[9]) badges.push(renderNewBadge(true));
  if (it[10]) badges.push(renderBestBadge(true));
  if (it[3] <= 0) badges.push(`<span class="badge badge-lg badge-order">주문 제작 가능${getSoldDateLabel(it, true) ? ` · ${escapeHtml(getSoldDateLabel(it, true))} 판매` : ''}</span>`);
  if (isVip && it[15]) badges.push('<span class="badge badge-lg badge-vip">★ VIP 전용</span>');
  $('slideBadges').innerHTML = badges.join('');

  $('slideType').textContent = it[2] || 'FINE JEWELRY';
  $('slideId').textContent = fmtProductId(it[0]);
  $('slideDon').textContent = fmtDon(it[5]);
  $('slideMeta').textContent = [it[4], it[6]].filter(Boolean).join(' · ');
  $('slideGemTags').innerHTML = (it[11] || []).map(t => renderGemBadge(t, true)).join('');

  // VIP 전용 브랜드 상품은 고객 스마트폰 공유 버튼 자동 숨김 + VIP 모드에서만 숨기기 버튼 표시
  const canShare = Boolean(settings && settings.features.mobileQr && !(isVip && it[15]));
  $('slidePhoneQrBtn').style.display = canShare ? 'inline-flex' : 'none';
  $('slideHideBtn').style.display = isVip ? 'inline-flex' : 'none';

  const nextIt = slideHistoryPos < slideHistory.length - 1
    ? slideHistory[slideHistoryPos + 1]
    : slidePool[slideIdx % slidePool.length];
  if (nextIt && nextIt[7]) { const pre = new Image(); pre.src = nextIt[7]; }

  const ms = showSec * 1000;
  animateProgress(ms);
  slideTimer = setTimeout(showNextSlide, ms);
}

function showPrevSlide() {
  if (!$('slideshowView').classList.contains('active')) return;
  const onNonProductOverlay = Boolean(
    isAdPlaying ||
    isAnyInterludeActive() ||
    $('lookbookCard').classList.contains('active')
  );

  // 광고·화보·브랜드 카드 직후 뒤로가기를 누르면 방금 전 보던 제품으로 즉시 복귀
  if (onNonProductOverlay && slideHistoryPos >= 0 && slideHistory[slideHistoryPos]) {
    renderProductSlide(slideHistory[slideHistoryPos], Math.max(Number(slideOpts.sec) || 8, 12));
    return;
  }

  if (slideHistoryPos > 0) {
    slideHistoryPos--;
    const prevIt = slideHistory[slideHistoryPos];
    renderProductSlide(prevIt, Math.max(Number(slideOpts.sec) || 8, 12));
  } else {
    showToast('이전 제품 기록이 없습니다.');
  }
}

function showNextProductManual() {
  if (!$('slideshowView').classList.contains('active') || slidePool.length === 0) return;
  if (slideHistoryPos < slideHistory.length - 1) {
    slideHistoryPos++;
    renderProductSlide(slideHistory[slideHistoryPos]);
    return;
  }
  const it = slidePool[slideIdx % slidePool.length];
  slideIdx++;
  slideCountSinceInterlude++;
  slideCountSinceAd++;
  slideCountSinceLb++;
  pushSlideHistory(it);
  renderProductSlide(it);
}

function showNextSlide() {
  clearTimeout(slideTimer);
  hideAdSlide(true);
  hideAllInterludeCards();
  $('lookbookCard').classList.remove('active');
  if (!$('slideshowView').classList.contains('active') || slidePool.length === 0) return;

  // 사용자가 이전 제품으로 되돌아가 있던 상태라면 기록 순서대로 다시 앞으로 진행
  if (slideHistoryPos < slideHistory.length - 1) {
    slideHistoryPos++;
    renderProductSlide(slideHistory[slideHistoryPos]);
    return;
  }

  // 1) 유튜브 브랜드 캠페인 광고 슬라이드 체크
  const adEvery = Number(slideOpts.adEvery);
  const canShowAd = Boolean(
    settings && settings.features && settings.features.adSlide &&
    adItems.length > 0 && adEvery > 0 && navigator.onLine !== false
  );
  if (canShowAd && slideCountSinceAd >= adEvery) {
    slideCountSinceAd = 0;
    const ad = adItems[adIdx % adItems.length];
    adIdx++;
    const vid = ad[0];
    const title = ad[1] || 'HIGH JEWELRY CAMPAIGN';
    const startSec = Math.max(0, Number(ad[2]) || 0);
    const durSec = Math.max(5, Number(ad[3]) || Number(slideOpts.adSec) || 15);
    const adMs = durSec * 1000;

    isAdPlaying = true;
    document.body.classList.add('oled-ad-playing');
    syncBgmPlayback(true);
    updateSlideNavButtons();

    $('adTitleText').textContent = title;
    const adCard = $('adSlideCard');
    adCard.classList.remove('video-ready');
    adCard.classList.add('mounted');
    requestAnimationFrame(() => adCard.classList.add('visible'));

    playYoutubeAd(vid, startSec);
    animateProgress(adMs);

    const fadeOutLead = Math.min(1100, Math.max(400, adMs - 1500));
    adFadeOutTimer = setTimeout(() => {
      if (!isAdPlaying) return;
      adCard.classList.remove('visible');
      if (adPlayer && typeof adPlayer.setVolume === 'function') {
        fadePlayerVol(adPlayer, 0, fadeOutLead, 'ad');
      }
    }, adMs - fadeOutLead);

    slideTimer = setTimeout(() => {
      hideAdSlide(true);
      showNextSlide();
    }, adMs);
    return;
  }

  // 1-2) 매장 실착 베스트 화보 슬라이드 체크
  const lbEvery = Number(slideOpts.lbEvery);
  const canShowLb = Boolean(
    settings && settings.features && settings.features.lookbook !== false &&
    lookbookItems.length > 0 && lbEvery > 0
  );
  if (canShowLb && slideCountSinceLb >= lbEvery) {
    slideCountSinceLb = 0;
    const lb = lookbookItems[lbIdx % lookbookItems.length];
    lbIdx++;
    const lbTitle = lb[0] || '봉금리리 컬렉션 실착 화보';
    const lbSub = lb[1] || '모든 제품은 매장 방문 시 직접 착용해 보실 수 있습니다.';
    const lbUrl = lb[2];
    const lbMs = Math.max(5, Number(lb[3]) || 10) * 1000;

    updateSlideNavButtons();
    $('lbBgImg').src = lbUrl;
    $('lbImg').src = lbUrl;
    $('lbTitle').textContent = lbTitle;
    $('lbSub').textContent = lbSub;
    $('lookbookCard').classList.add('active');
    animateProgress(lbMs);
    slideTimer = setTimeout(() => {
      $('lookbookCard').classList.remove('active');
      showNextSlide();
    }, lbMs);
    return;
  }

  // 2) 봉금리리 브랜드 · 네이버 스마트스토어 · 카카오채널 안내 화보 1페이지씩 순환
  const interludeEvery = (settings && settings.interludeEvery) || 8;
  const interludePages = getEnabledInterludePages();
  const showInterlude = interludePages.length > 0 &&
    slideCountSinceInterlude >= interludeEvery;

  if (showInterlude) {
    slideCountSinceInterlude = 0;
    const pageId = interludePages[interludePageIdx % interludePages.length];
    interludePageIdx++;
    showPromoInterludePage(pageId);
    return;
  }

  // 3) 일반/신상/BEST 제품 슬라이드
  const it = slidePool[slideIdx % slidePool.length];
  slideIdx++;
  slideCountSinceInterlude++;
  slideCountSinceAd++;
  slideCountSinceLb++;
  pushSlideHistory(it);
  renderProductSlide(it);
}

function animateProgress(ms) {
  const bar = $('slideProgFill');
  bar.style.transition = 'none';
  bar.style.width = '0%';
  void bar.offsetWidth;
  bar.style.transition = `width ${ms}ms linear`;
  bar.style.width = '100%';
}
