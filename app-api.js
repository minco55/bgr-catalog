/* 봉금리리 v15 · app-api.js — 시트 API 호출 · 실시간 금 시세 · 단품 스마트폰 뷰 · 패드 로컬 이미지 캐시 */
'use strict';

// ==================== API 호출 ====================
async function fetchCatalog(vipPin = '', silent = false) {
  if (!silent && !singleMode.active) {
    $('statusEmpty').style.display = 'block';
    $('statusEmpty').textContent = vipPin ? 'VIP 전용관 컬렉션을 불러오는 중...' : '봉금리리 컬렉션을 불러오는 중...';
  }
  const qs = new URLSearchParams({ api: 'catalog', k: conn.key });
  if (vipPin && !singleMode.active) qs.set('vipPin', vipPin);

  const res = await fetch(`${conn.url}?${qs.toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || '데이터 로드 실패');

  settings = data.settings;
  prices = data.prices;

  // 단품 스마트폰 모드: 해당 제품 1개만 남기고 나머지 목록 즉시 폐기
  if (singleMode.active) {
    const target = (data.items || []).find(it => String(it[0]) === singleMode.pid) || null;
    if (target) enrichItemGemTags(target);
    allItems = target ? [target] : [];
    document.body.classList.remove('in-slideshow');
    $('magazineView').style.display = 'none';
    $('slideshowView').classList.remove('active');
    $('singleProductView').classList.add('active');
    renderTicker();
    renderSingleProductView(target);
    return { changedImgCount: 0, addedCount: 0 };
  }

  const incomingItems = data.items || [];
  for (const it of incomingItems) enrichItemGemTags(it);
  let changedImgCount = 0;
  let addedCount = 0;
  const hadPrev = prevImgMap.size > 0;
  const nextImgMap = new Map();

  for (const it of incomingItems) {
    const key = it[0];
    const imgSig = String(it[7] || '');
    nextImgMap.set(key, imgSig);
    if (hadPrev) {
      if (!prevImgMap.has(key)) addedCount++;
      else if (prevImgMap.get(key) !== imgSig) changedImgCount++;
    }
  }
  prevImgMap = nextImgMap;

  isVip = Boolean(data.isVip);
  currentVipPin = isVip ? vipPin : '';
  // VIP 모드일 때는 VIP 전용 상품(it[15] === 1)만 표시!
  allItems = isVip ? incomingItems.filter(it => Number(it[15]) === 1) : incomingItems;
  adItems = Array.isArray(data.ads) ? data.ads : [];
  lookbookItems = Array.isArray(data.lookbooks) ? data.lookbooks : [];

  const sheetBgmSrcChanged = (typeof syncBgmSourceFromSheet === 'function')
    ? syncBgmSourceFromSheet(settings)
    : false;
  const bgmSetupRes = setupBgmPlaylistFromSettings(settings, sheetBgmSrcChanged);
  if (!localStorage.getItem('bgr_slide_opts')) {
    if (settings.slideSec) slideOpts.sec = settings.slideSec;
    if (settings.adSec) slideOpts.adSec = settings.adSec;
    if (settings.adEvery !== undefined) slideOpts.adEvery = settings.adEvery;
    if (settings.lbEvery !== undefined) slideOpts.lbEvery = settings.lbEvery;
    if (settings.features) {
      if (!settings.features.adSound && !settings.features.bgm) slideOpts.soundMode = 'mute';
      else if (!settings.features.bgm) slideOpts.soundMode = 'ad_only';
      else slideOpts.soundMode = 'all';
    }
  }
  updateSoundButtons();
  if ((sheetBgmSrcChanged || (bgmSetupRes && bgmSetupRes.playlistChanged)) && userAudioUnlocked && shouldPlayBgmNow()) {
    loadCurrentBgmSmooth(false);
  }

  applySettingsToUi();
  renderTicker();
  populateCategoriesAndGems();
  updateVipUi();

  const modalOpen = Boolean(document.querySelector('.overlay.open'));
  const inSlide = $('slideshowView').classList.contains('active');

  if (!silent) {
    applyFilters();
  } else if (changedImgCount > 0 || addedCount > 0) {
    if (inSlide) buildSlidePool();
    else if (!modalOpen) applyFilters();
    showToast(`카탈로그 자동 갱신: 이미지 수정 ${changedImgCount}건 · 신규 ${addedCount}건`);
  }

  if (conn.padMode && allItems.length > 0) {
    syncPadCacheQuietly();
  }

  return { changedImgCount, addedCount };
}

// ==================== 단품 전용 스마트폰 화면 렌더링 ====================
function renderSingleProductView(it) {
  const wrap = $('spWrap');
  if (!it) {
    wrap.innerHTML = `
      <div class="sp-card" style="padding:36px 22px;text-align:center;">
        <h2 style="margin:0 0 10px;font-size:21px;">제품을 확인할 수 없습니다</h2>
        <p style="color:var(--muted);font-size:16px;line-height:1.6;">
          VIP 전용 상품이거나 품절된 제품입니다.<br>봉금리리 매장에 직접 문의해 주세요.
        </p>
        <a class="btn btn-kakao" style="margin-top:14px;text-decoration:none;width:100%;" href="${escapeHtml(getKakaoChatUrl())}" target="_blank" rel="noopener">💬 카카오톡 봉금리리 문의하기</a>
      </div>
    `;
    return;
  }

  const badges = [];
  if (it[9]) badges.push(renderNewBadge(true));
  if (it[10]) badges.push(renderBestBadge(true));
  if (it[3] <= 0) badges.push('<span class="badge badge-order">주문 제작 가능</span>');
  (it[11] || []).forEach(t => badges.push(renderGemBadge(t, false)));

  const donTxt = fmtDon(it[5]);
  const inquiryText = buildInquiryText(it);
  const chatUrl = getKakaoChatUrl();

  wrap.innerHTML = `
    <div class="sp-card">
      <div id="spPhoto" class="sp-photo" title="터치하여 확대">
        <img src="${escapeHtml(it[7])}" alt="${escapeHtml(fmtProductId(it[0]))}">
      </div>
      <div style="text-align:center;font-size:13.5px;color:var(--muted);padding:8px 0 0;">사진을 터치하시면 크게 확대됩니다</div>
      <div class="sp-body">
        <div class="badge-row">${badges.join('')}</div>
        <div style="margin-top:10px;font-size:15px;font-weight:800;color:var(--gold);letter-spacing:1px;">${escapeHtml(it[2] || 'FINE JEWELRY')}</div>
        <div class="sp-id">${escapeHtml(fmtProductId(it[0]))}</div>
        ${donTxt ? `<div class="sp-don">${donTxt}</div>` : ''}
        <table class="spec-list">
          <tr><th>제품번호</th><td><strong>${escapeHtml(fmtProductId(it[0]))}</strong></td></tr>
          <tr><th>상태</th><td>${it[3] > 0 ? '<strong style="color:#15803d;">매장 보유 (즉시 확인 가능)</strong>' : `<strong>주문 제작 가능</strong>${getSoldDateLabel(it) ? ` <span class="sold-date-pill">최근 판매 ${escapeHtml(getSoldDateLabel(it))}</span>` : ''}`}</td></tr>
          <tr><th>금속구성</th><td>${escapeHtml(it[4] || '-')}</td></tr>
          <tr><th>스톤구성</th><td>${escapeHtml(it[6] || '-')}</td></tr>
          <tr><th>가격안내</th><td style="color:var(--burgundy);font-weight:700;">당일 시세 적용 · 카카오톡 또는 매장으로 문의해 주세요</td></tr>
        </table>

        <div class="sp-ask-box">
          <p>아래 버튼을 누르면 <strong>제품번호(${escapeHtml(fmtProductId(it[0]))})</strong>가 자동 복사되고<br>봉금리리 카카오톡 1:1 채팅으로 바로 연결됩니다.</p>
          <button id="spKakaoAskBtn" class="btn btn-kakao" style="width:100%;padding:14px;font-size:18px;" type="button">💬 카톡으로 ${escapeHtml(fmtProductId(it[0]))} 문의하기</button>
          <button id="spCopyOnlyBtn" class="btn" style="width:100%;margin-top:8px;" type="button">📋 문의 문구만 먼저 복사하기</button>
        </div>
      </div>
    </div>

    <div class="sp-store-box">
      <strong style="color:var(--gold-light);font-size:18px;">${escapeHtml((settings && settings.storeName) || '봉금리리')} · SINCE 1982</strong><br>
      ${escapeHtml((settings && settings.address) || '대구 중구 큰장로26길 65 동산상가 1층 8열 188호')}<br>
      영업시간: ${escapeHtml((settings && settings.hours) || '월~토 10:00~18:00 / 일 12:00~18:00')}<br>
      전화문의: <a href="tel:${escapeHtml(((settings && settings.phone) || '053-253-8731').replace(/[^0-9]/g, ''))}" style="color:var(--gold-light);font-weight:700;">${escapeHtml((settings && settings.phone) || '053-253-8731')}</a>
    </div>
  `;

  $('spPhoto').onclick = () => $('spPhoto').classList.toggle('zoomed');
  $('spCopyOnlyBtn').onclick = async () => {
    await copyText(inquiryText);
    showToast(`${fmtProductId(it[0])} 문의 문구가 복사되었습니다!`);
  };
  $('spKakaoAskBtn').onclick = async () => {
    await copyText(inquiryText);
    showToast(`${fmtProductId(it[0])} 복사 완료! 카톡 채팅창에 '붙여넣기' 해주세요.`);
    setTimeout(() => { window.open(chatUrl, '_blank', 'noopener'); }, 450);
  };

  if (singleMode.ask) {
    copyText(inquiryText).then(ok => {
      if (ok) showToast(`${fmtProductId(it[0])} 복사됨 · 아래 노란 버튼을 눌러 카톡 문의하세요!`);
    });
  }
}

async function refreshPricesOnly() {
  if (!conn.url || !conn.key) return;
  try {
    const qs = new URLSearchParams({ api: 'prices', k: conn.key });
    const res = await fetch(`${conn.url}?${qs.toString()}`);
    const data = await res.json();
    if (data && data.ok) {
      prices = data.prices;
      if (settings) {
        settings.notices = data.notices || [];
        settings.features.ticker = data.tickerEnabled;
      }
      renderTicker();
    }
  } catch (_) {}
}

function applySettingsToUi() {
  if (!settings) return;
  const f = settings.features || {};
  $('tickerBar').classList.toggle('hidden', !f.ticker);
  $('wishBtn').style.display = f.wishlist ? 'inline-flex' : 'none';
  $('kakaoBtn').style.display = f.kakao ? 'flex' : 'none';
  $('weightChips').style.display = f.weightFilter ? 'inline-flex' : 'none';
  $('orderableLabel').style.display = f.orderableOption ? 'inline-flex' : 'none';
  $('padCacheBox').style.display = conn.padMode ? 'block' : 'none';

  $('ilName').textContent = settings.storeName || '봉금리리';
  $('ilSub').textContent = settings.subtitle;
  $('ilAddr').textContent = `주소: ${settings.address}`;
  $('ilHours').textContent = `영업시간: ${settings.hours}`;
  $('ilPhone').textContent = `문의전화: ${settings.phone}`;
  if (f.kakao && settings.kakaoUrl) {
    $('ilKakaoWrap').style.display = 'inline-flex';
    $('ilKakaoQr').innerHTML = makeQrSvg(settings.kakaoUrl, 3);
  } else {
    $('ilKakaoWrap').style.display = 'none';
  }

  // v28: 네이버 플레이스(봉금리리) & 카카오채널 안내 페이지(각 1 page) 동기화
  const naverUrl = typeof getNaverStoreUrl === 'function' ? getNaverStoreUrl() : DEFAULT_NAVER_PLACE_URL;
  const naverQrTarget = naverUrl || DEFAULT_NAVER_PLACE_URL;
  const isSmartStore = /smartstore\.naver\.com/i.test(naverQrTarget);
  if ($('nsQrBox')) $('nsQrBox').innerHTML = makeQrSvg(naverQrTarget, 5);
  if ($('nsQrCaption')) {
    $('nsQrCaption').textContent = isSmartStore
      ? '스마트폰 카메라로 QR을 비춰 네이버 스토어에 바로 방문하세요'
      : '스마트폰 카메라로 QR을 비추면 네이버 [봉금리리]가 바로 열립니다';
  }
  if ($('nsUrlBadge')) {
    $('nsUrlBadge').textContent = naverQrTarget.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }
  if ($('nsStorePhone')) {
    $('nsStorePhone').textContent = settings.address
      ? `📍 ${settings.address}${settings.phone ? ' · ' + settings.phone : ''}`
      : '';
  }

  const kakaoChannelUrl = (settings.kakaoUrl || 'https://pf.kakao.com/_fxcGvX').trim();
  if ($('kkQrBox')) $('kkQrBox').innerHTML = makeQrSvg(kakaoChannelUrl, 5);
  if ($('kkStorePhone')) {
    $('kkStorePhone').textContent = settings.phone ? `전화 문의: ${settings.phone} · ${settings.hours || ''}` : '';
  }
}

function renderTicker() {
  if (!settings || !settings.features.ticker) return;
  const parts = [];
  if (prices && !prices.error) {
    const addP = (label, val, diff, unit = '원') => {
      if (!val) return;
      let diffHtml = '';
      if (diff > 0) diffHtml = `<span class="t-up">▲${fmtNum(diff)}</span>`;
      else if (diff < 0) diffHtml = `<span class="t-down">▼${fmtNum(Math.abs(diff))}</span>`;
      parts.push(`<span class="t-item"><span class="t-name">${label}</span><span class="t-val">${fmtNum(val)}${unit}</span>${diffHtml}</span>`);
    };
    addP('순금 판매 (3.75g)', prices.goldSell, prices.goldSellDiff);
    addP('순금 매입 (3.75g)', prices.goldBuy, prices.goldBuyDiff);
    addP('고금 매입', prices.oldGoldBuy, prices.oldGoldBuyDiff);
    if (prices.updatedAt) {
      parts.push(`<span class="t-item"><span class="t-name">기준 ${prices.updatedAt}</span></span>`);
    }
  }
  (settings.notices || []).forEach(n => {
    parts.push(`<span class="t-notice">✦ ${escapeHtml(n)}</span>`);
  });
  const inner = parts.join('<span style="color:#6d5b44;">◆</span>');
  $('tickerTrack').innerHTML = `<div class="ticker-group">${inner}</div><div class="ticker-group">${inner}</div>`;
}

// ==================== 패드 로컬 이미지 영구 캐시 & 용량 초과 방지 (v24) ====================
let storagePersistRequested = false;

async function ensurePersistentStorage() {
  if (!navigator.storage) return { persisted: false, usage: 0, quota: 0 };
  let persisted = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && !storagePersistRequested && typeof navigator.storage.persist === 'function') {
      storagePersistRequested = true;
      persisted = await navigator.storage.persist();
    }
  } catch (_) {}

  let usage = 0, quota = 0;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usage = Number(est && est.usage) || 0;
      quota = Number(est && est.quota) || 0;
    }
  } catch (_) {}
  return { persisted, usage, quota };
}

async function isStorageNearLimit() {
  try {
    if (!navigator.storage || typeof navigator.storage.estimate !== 'function') return false;
    const est = await navigator.storage.estimate();
    const usage = Number(est && est.usage) || 0;
    const quota = Number(est && est.quota) || 0;
    if (quota <= 0) return false;
    // 크롬 opaque(no-cors) 이미지 7MB 가상 패딩으로 인한 전체 캐시 강제삭제(Eviction)를 막기 위해 72%에서 미리 중단
    return (usage / quota) >= 0.72 || (quota - usage) < 350 * 1024 * 1024;
  } catch (_) {
    return false;
  }
}

function collectValidImageUrls() {
  const valid = new Set();
  for (const it of allItems) {
    if (it[7]) valid.add(it[7]);
  }
  return valid;
}

async function pruneObsoleteCache() {
  // 안전장치: VIP 모드(일부 상품만 로드됨)이거나 목록이 비정상적으로 적을 때는 절대 기존 일반 상품 캐시를 지우지 않음!
  if (!('caches' in window) || isVip || allItems.length < 100) return 0;
  const valid = collectValidImageUrls();
  const cache = await caches.open(IMG_CACHE_NAME);
  const keys = await cache.keys();
  let removed = 0;
  for (const req of keys) {
    if (!valid.has(req.url)) {
      await cache.delete(req);
      removed++;
    }
  }
  return removed;
}

async function cacheSingleUrl(cache, url) {
  let res = null;
  try {
    res = await fetch(url, { mode: 'cors' });
    if (!res.ok) res = null;
  } catch (_) {
    res = await fetch(url, { mode: 'no-cors' });
  }
  if (res) {
    await cache.put(url, res);
    return true;
  }
  return false;
}

async function syncPadCacheQuietly() {
  // VIP 모드 전환 시나 이미 저장 중일 때는 건드리지 않음 (일반 상품 캐시 보호)
  if (!('caches' in window) || isCachingNow || isVip) return;
  isCachingNow = true;
  try {
    await ensurePersistentStorage();
    if (await isStorageNearLimit()) return;

    const cache = await caches.open(IMG_CACHE_NAME);
    const existing = new Set((await cache.keys()).map(k => k.url));
    const missingInStock = [];
    const seen = new Set();
    for (const it of allItems) {
      if (it[3] > 0 && it[7] && !existing.has(it[7]) && !seen.has(it[7])) {
        seen.add(it[7]);
        missingInStock.push(it[7]);
      }
    }
    // 백그라운드에서 회당 최대 AUTO_CACHE_LIMIT(30장)씩 안전 용량 내에서 꾸준히 자동 누적 저장
    const batch = missingInStock.slice(0, AUTO_CACHE_LIMIT);
    for (let i = 0; i < batch.length; i++) {
      if (cacheAbort) break;
      if (i > 0 && i % 10 === 0 && (await isStorageNearLimit())) break;
      try { await cacheSingleUrl(cache, batch[i]); } catch (err) {
        if (err && err.name === 'QuotaExceededError') break;
      }
      await new Promise(r => setTimeout(r, 350));
    }
  } catch (_) {
  } finally {
    isCachingNow = false;
  }
}

async function updateCacheStats() {
  if (!('caches' in window)) {
    $('cacheStats').textContent = '이 브라우저는 로컬 캐시를 지원하지 않습니다.';
    return;
  }
  const st = await ensurePersistentStorage();
  const cache = await caches.open(IMG_CACHE_NAME);
  const keys = await cache.keys();
  const cachedSet = new Set(keys.map(k => k.url));
  const inStockUrls = allItems.filter(it => it[3] > 0 && it[7]).map(it => it[7]);
  const cachedInStock = inStockUrls.filter(u => cachedSet.has(u)).length;
  $('cacheStats').textContent = `현재 패드 저장: ${keys.length.toLocaleString()}장 (재고상품 ${cachedInStock.toLocaleString()}/${inStockUrls.length.toLocaleString()}장 완료)`;

  const persistEl = $('cachePersistInfo');
  if (persistEl) {
    const usedGb = st.usage > 0 ? (st.usage / (1024 * 1024 * 1024)).toFixed(2) : '0.00';
    const quotaGb = st.quota > 0 ? (st.quota / (1024 * 1024 * 1024)).toFixed(1) : '?';
    if (st.persisted) {
      persistEl.textContent = `🔒 영구 저장 보호 활성화됨 (새로고침 유지 · 브라우저 할당 ${usedGb}GB / ${quotaGb}GB)`;
      persistEl.style.color = '#166534';
    } else {
      persistEl.textContent = `⚠️ 임시 저장 모드 (바탕화면 앱 설치 시 영구 보호 · 할당 ${usedGb}GB / ${quotaGb}GB)`;
      persistEl.style.color = '#9a3412';
    }
  }

  const pct = inStockUrls.length ? Math.min(100, (cachedInStock / inStockUrls.length) * 100) : 0;
  $('cacheBar').style.width = `${pct.toFixed(1)}%`;
}

async function startIncrementalCache() {
  if (!('caches' in window) || isCachingNow) return;
  if (isVip) {
    showToast('VIP 모드를 나간 일반 모드에서 저장해 주세요. (일반 상품 캐시 보호)');
    return;
  }
  isCachingNow = true;
  cacheAbort = false;
  $('cacheStartBtn').style.display = 'none';
  $('cacheStopBtn').style.display = 'inline-flex';

  try {
    await ensurePersistentStorage();
    $('cacheStats').textContent = '수정·삭제된 구버전 이미지 정리 중...';
    const removed = await pruneObsoleteCache();

    const cache = await caches.open(IMG_CACHE_NAME);
    const existing = new Set((await cache.keys()).map(k => k.url));

    // 크롬 opaque 7MB 용량 패딩으로 전체 캐시가 날아가지 않도록 '매장 보유 재고상품' 우선 저장
    const inStockOrdered = allItems.filter(it => it[3] > 0 && it[7]).map(it => it[7]);
    const uniqueMissing = [];
    const seen = new Set();
    for (const u of inStockOrdered) {
      if (!existing.has(u) && !seen.has(u)) {
        seen.add(u);
        uniqueMissing.push(u);
      }
    }

    if (uniqueMissing.length === 0) {
      await updateCacheStats();
      showToast(removed > 0 ? `구이미지 ${removed}장 정리 완료 (매장 재고 이미지 모두 최신)` : '매장 재고 이미지가 이미 모두 저장되어 있습니다.');
      return;
    }

    let done = 0;
    let failed = 0;
    let stoppedByQuota = false;
    for (let i = 0; i < uniqueMissing.length; i++) {
      if (cacheAbort) break;
      if (i > 0 && i % 10 === 0 && (await isStorageNearLimit())) {
        stoppedByQuota = true;
        break;
      }
      const url = uniqueMissing[i];
      try {
        const ok = await cacheSingleUrl(cache, url);
        if (ok) done++; else failed++;
      } catch (err) {
        if (err && err.name === 'QuotaExceededError') {
          stoppedByQuota = true;
          break;
        }
        failed++;
      }

      if ((i + 1) % 5 === 0 || i === uniqueMissing.length - 1) {
        const pct = ((i + 1) / uniqueMissing.length) * 100;
        $('cacheBar').style.width = `${pct.toFixed(1)}%`;
        $('cacheStats').textContent = `매장 재고 이미지 저장 중: ${(i + 1).toLocaleString()} / ${uniqueMissing.length.toLocaleString()}장 (성공 ${done}, 실패 ${failed})`;
      }
      await new Promise(r => setTimeout(r, 250));
    }

    await updateCacheStats();
    const tail = removed > 0 ? ` · 구이미지 ${removed}장 정리` : '';
    if (stoppedByQuota) {
      showToast(`안전 용량 한도(72%) 도달로 ${done}장 저장 후 중단 (기존 캐시 삭제 방지)`);
    } else {
      showToast(cacheAbort ? `중지됨 (${done}장 저장${tail})` : `매장 재고 ${done}장 저장 완료${tail}`);
    }
  } finally {
    isCachingNow = false;
    $('cacheStartBtn').style.display = 'inline-flex';
    $('cacheStopBtn').style.display = 'none';
  }
}
