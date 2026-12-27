/* 봉금리리 v15 · app-catalog.js — 매거진 목록/필터 · 상세 · 찜 · 비교 · 직원카드 · 태그사진 정리 */
'use strict';

// ==================== 필터 & 매거진 렌더링 (제품이름 비노출 -> 제품ID 표시) ====================
function renderCatChecklist() {
  const allCounts = new Map();
  for (const it of allItems) {
    const c = String(it[2] || '').trim() || '(미분류)';
    allCounts.set(c, (allCounts.get(c) || 0) + 1);
  }
  const sortedAll = [...allCounts.entries()].sort((a, b) => b[1] - a[1]);
  $('optCatChecklist').innerHTML = sortedAll.map(([cat, cnt]) => {
    const excluded = isCategoryExcluded(cat === '(미분류)' ? '' : cat);
    return `<label class="cat-pill-chk ${excluded ? 'off' : ''}">
      <input type="checkbox" data-cat-chk="${escapeHtml(cat)}" ${excluded ? '' : 'checked'}>
      ${escapeHtml(cat)} (${cnt})
    </label>`;
  }).join('');
  $('hiddenCountText').textContent = `VIP 수동 숨김 사진: ${hiddenIds.size}건`;
}

function populateCategoriesAndGems() {
  const counts = new Map();
  for (const it of allItems) {
    if (!isJewelryProduct(it, false)) continue;
    if (Number(it[17]) === 1) continue;
    if (it[2]) counts.set(it[2], (counts.get(it[2]) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (selCat && !counts.has(selCat)) selCat = '';

  const tabs = [`<button class="cat-tab ${selCat === '' ? 'active' : ''}" data-cat="">전체</button>`];
  const optCats = ['<option value="">전체 주얼리 종류</option>'];
  for (const [cat, cnt] of sorted) {
    tabs.push(`<button class="cat-tab ${selCat === cat ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`);
    optCats.push(`<option value="${escapeHtml(cat)}">${escapeHtml(cat)} (${cnt})</option>`);
  }
  $('catTabs').innerHTML = tabs.join('');
  $('optCat').innerHTML = optCats.join('');
  if (slideOpts.cat && !counts.has(slideOpts.cat)) slideOpts.cat = '';
  $('optCat').value = slideOpts.cat;
  renderCatChecklist();

  const gemCounts = new Map();
  for (const it of allItems) {
    if (!isJewelryProduct(it, false)) continue;
    (it[11] || []).forEach(g => gemCounts.set(g, (gemCounts.get(g) || 0) + 1));
  }
  const kws = (settings && settings.allowedKeywords) || [];
  kws.forEach(k => { if (k && !gemCounts.has(k)) gemCounts.set(k, 0); });
  const priorityGems = ['랩다이아', '모이사나이트', '스왈진주', '천연진주', '담수진주', '천연다이아', '다이아'];
  const sortedGems = [...gemCounts.entries()].sort((a, b) => {
    if ((b[1] > 0) !== (a[1] > 0)) return b[1] - a[1];
    const pa = priorityGems.indexOf(a[0]);
    const pb = priorityGems.indexOf(b[0]);
    if (pa !== -1 || pb !== -1) return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
    return b[1] - a[1];
  });
  const gemOpts = ['<option value="">보석·소재 전체</option>'];
  sortedGems.forEach(([k, cnt]) => {
    gemOpts.push(`<option value="${escapeHtml(k)}">${escapeHtml(k)}${cnt > 0 ? ` (${cnt})` : ''}</option>`);
  });
  $('gemSel').innerHTML = gemOpts.join('');
  $('gemSel').value = selGem;
}

function updateFilterBtnBadge() {
  let activeCnt = 0;
  if (onlyNew) activeCnt++;
  if (onlyBest) activeCnt++;
  if (selMetal) activeCnt++;
  if (weightRange) activeCnt++;
  if (selGem) activeCnt++;
  if (includeOrderable) activeCnt++;
  if ($('qInput').value.trim()) activeCnt++;
  const btn = $('toggleFilterBtn');
  const isOpen = $('filterDrawer').classList.contains('open');
  btn.classList.toggle('active-toggle', isOpen || activeCnt > 0);
  btn.textContent = activeCnt > 0 ? `🔍 필터 (${activeCnt})` : (isOpen ? '🔍 필터 닫기' : '🔍 필터');
}

function applyFilters() {
  const q = $('qInput').value.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/) : [];
  let minD = null, maxD = null;
  if (weightRange) {
    const [a, b] = weightRange.split('-').map(Number);
    minD = a; maxD = b;
  }

  const res = [];
  for (const it of allItems) {
    if (!isJewelryProduct(it, false)) continue;
    // 숨김목록(슬라이드만 제외) 상품은 일반 둘러보기에서는 감추고, 검색어 입력 시 카탈로그 검색 결과에 표시
    if (Number(it[17]) === 1 && tokens.length === 0) continue;
    if (!includeOrderable && it[3] <= 0) continue;
    if (selCat && it[2] !== selCat) continue;
    if (onlyNew && !it[9]) continue;
    if (onlyBest && !it[10]) continue;
    if (selMetal && !String(it[4] || '').toLowerCase().includes(selMetal)) continue;
    if (minD !== null && (it[5] <= 0 || it[5] < minD || it[5] > maxD)) continue;
    if (selGem && !(it[11] || []).includes(selGem)) continue;
    if (tokens.length > 0) {
      // 제품이름(it[1]) 대신 제품ID(it[0]), 종류, 금속, 스톤, 키워드로 검색
      const hay = `${it[0]} no.${it[0]} ${it[2]} ${it[4]} ${it[6]} ${(it[11] || []).join(' ')}`.toLowerCase();
      if (!tokens.every(t => hay.includes(t))) continue;
    }
    res.push(it);
  }

  res.sort((a, b) => (b[12] || '').localeCompare(a[12] || '') || Number(b[0]) - Number(a[0]));

  // 슬라이드쇼에서 화면을 눌러 이동한 경우, 방금 보던 제품을 목록 1번째로 고정 배치
  if (pinnedSlideItemId) {
    const pIdx = res.findIndex(x => String(x[0]) === pinnedSlideItemId);
    if (pIdx > 0) {
      const [found] = res.splice(pIdx, 1);
      res.unshift(found);
    } else if (pIdx === -1) {
      const exact = allItems.find(x => String(x[0]) === pinnedSlideItemId && !hiddenIds.has(String(x[0])));
      if (exact) res.unshift(exact);
    }
  }

  filteredItems = res;
  renderedCount = 0;
  $('grid').innerHTML = '';
  $('countLabel').textContent = `${filteredItems.length.toLocaleString()}점`;

  updateFilterBtnBadge();
  if (filteredItems.length === 0) {
    $('statusEmpty').style.display = 'block';
    $('statusEmpty').textContent = isVip && allItems.length === 0
      ? 'VIP 전용관 상품이 없습니다. 시트 [전시설정]의 VIP 항목을 확인해 주세요.'
      : '선택하신 조건의 제품이 없습니다.';
    $('loadMoreWrap').style.display = 'none';
    return;
  }
  $('statusEmpty').style.display = 'none';
  renderMore();
}

function renderMore() {
  if (renderedCount >= filteredItems.length) return;
  const end = Math.min(renderedCount + PAGE_SIZE, filteredItems.length);
  const frag = document.createDocumentFragment();
  const showWish = settings && settings.features.wishlist;

  for (let i = renderedCount; i < end; i++) {
    const it = filteredItems[i];
    const isPinnedFirst = Boolean(pinnedSlideItemId && i === 0 && String(it[0]) === pinnedSlideItemId);
    const card = document.createElement('article');
    card.className = isPinnedFirst ? 'card pinned-slide-card' : 'card';
    card.onclick = () => openDetail(it);

    const badges = [];
    if (isPinnedFirst) badges.push('<span class="badge badge-pinned">✨ 방금 본 제품</span>');
    if (it[9]) badges.push(renderNewBadge(false));
    if (it[10]) badges.push(renderBestBadge(false));
    if (it[3] <= 0) badges.push('<span class="badge badge-order">주문가능</span>');
    if (isVip && it[15]) badges.push('<span class="badge badge-vip">★ VIP</span>');
    if (Number(it[17]) === 1) badges.push('<span class="badge badge-slide-hidden">슬라이드 제외</span>');

    const tagsHtml = (it[11] || []).slice(0, 4)
      .map(t => renderGemBadge(t, false)).join('');
    const donTxt = fmtDon(it[5]);
    const liked = wishlist.has(it[0]);

    card.innerHTML = `
      <div class="card-thumb">
        <img src="${escapeHtml(it[7])}" data-pid="${escapeHtml(it[0])}" loading="lazy" decoding="async" alt="${escapeHtml(fmtProductId(it[0]))}">
        <div class="card-badges">${badges.join('')}</div>
        ${showWish ? `<button class="heart-btn ${liked ? 'liked' : ''}" data-hid="${escapeHtml(it[0])}" type="button">${liked ? '♥' : '♡'}</button>` : ''}
      </div>
      <div class="card-body">
        <div class="card-top-meta">
          <span class="card-cat">${escapeHtml(it[2] || 'JEWELRY')}</span>
          <span class="card-id">${escapeHtml(fmtProductId(it[0]))}</span>
        </div>
        ${donTxt ? `<div class="card-don">${donTxt}</div>` : ''}
        ${getSoldDateLabel(it, true) ? `<div class="card-sold-date">판매완료 · ${escapeHtml(getSoldDateLabel(it, true))}</div>` : ''}
        <div class="card-metal">${escapeHtml(it[4] || it[6] || '')}</div>
        ${tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : ''}
      </div>
    `;

    const hBtn = card.querySelector('.heart-btn');
    if (hBtn) {
      hBtn.onclick = e => {
        e.stopPropagation();
        toggleWish(it[0], hBtn);
      };
    }
    frag.appendChild(card);
  }

  $('grid').appendChild(frag);
  renderedCount = end;
  $('loadMoreWrap').style.display = renderedCount < filteredItems.length ? 'block' : 'none';
}

// ==================== 상세 모달 (원래 보던 대표이미지 1장만 표시 + 단품 QR + 카톡 제품ID 문의) ====================
function openDetail(it) {
  $('detailTitle').textContent = `${it[2] ? '[' + it[2] + '] ' : ''}${fmtProductId(it[0])}`;

  const badges = [];
  if (it[9]) badges.push(renderNewBadge(true));
  if (it[10]) badges.push(renderBestBadge(true));
  if (it[3] <= 0) badges.push(`<span class="badge badge-lg badge-order">주문 제작 가능${getSoldDateLabel(it, true) ? ` · ${escapeHtml(getSoldDateLabel(it, true))} 판매` : ''}</span>`);
  if (isVip && it[15]) badges.push('<span class="badge badge-lg badge-vip">★ VIP 전용</span>');
  if (Number(it[17]) === 1) badges.push('<span class="badge badge-lg badge-slide-hidden">슬라이드 제외 · 검색전용</span>');
  (it[11] || []).forEach(t => badges.push(renderGemBadge(t, false)));

  const donTxt = fmtDon(it[5]);
  const liked = wishlist.has(it[0]);
  const isVipBrandItem = Boolean(isVip && it[15]);

  // 매장 직원 검색용 재고 QR & 4자리 재고코드 (일반 모드·VIP 모드 모두 표시)
  const codes = Array.isArray(it[13]) ? it[13] : [];
  const showStaffBox = Boolean(codes.length > 0 || it[3] > 0 || isVip);
  let vipHtml = '';
  if (showStaffBox) {
    const qrHtml = codes.length > 0
      ? `<div class="qr-cards">${codes.map(c => `<div class="qr-chip">${makeQrSvg(c, 3)}<strong>${escapeHtml(c)}</strong><span>젬프로 재고코드</span></div>`).join('')}</div>`
      : `<div style="font-size:14.5px;color:#6e4e18;line-height:1.5;">${it[3] > 0 ? '등록된 4자리 재고 QR이 없습니다. (PC 탬퍼몽키에서 [재고·QR 동기화] 실행 또는 Code.gs 새 버전 배포 확인)' : `주문 제작 가능 상품 (매장 실물 재고 없음${getSoldDateLabel(it) ? ` · 최근 판매일: <strong>${escapeHtml(getSoldDateLabel(it))}</strong>` : ''})`}</div>`;
    const vipCtrlBtns = isVip ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="forcePhotoBtn" class="btn" style="padding:5px 11px;min-height:36px;font-size:13px;" type="button">↻ 사진 갱신</button>
            <button id="detailHideBtn" class="btn btn-burgundy" style="padding:5px 11px;min-height:36px;font-size:13px;" type="button">🚫 태그·비제품 숨김</button>
          </div>` : '';
    const boxTitle = isVip
      ? `★ VIP 직원 재고 QR ${it[14] ? `· 보관위치: ${escapeHtml(it[14])}` : ''}`
      : '직원 검색용 재고 QR · 재고번호 (젬프로 앱)';
    vipHtml = `
      <div class="staff-qr-box ${isVip ? 'vip-accent' : ''}">
        <div class="vip-qr-box-head">
          <h4>${boxTitle}</h4>
          ${vipCtrlBtns}
        </div>
        ${qrHtml}
      </div>
    `;
  }

  const showPhoneQrBtn = settings && settings.features.mobileQr && !isVipBrandItem;

  $('detailBody').innerHTML = `
    <div class="detail-grid">
      <div>
        <div id="zoomStage" class="zoom-stage" title="클릭하여 확대">
          <img id="detailMainImg" src="${escapeHtml(it[7])}" alt="${escapeHtml(fmtProductId(it[0]))}">
        </div>
        <div style="text-align:center;font-size:14px;color:var(--muted);margin-top:8px;">사진을 터치하시면 크게 확대됩니다</div>
      </div>
      <div>
        <div class="badge-row" style="margin-bottom:8px;">${badges.join('')}</div>
        <div class="detail-id-big">${escapeHtml(fmtProductId(it[0]))}</div>
        ${donTxt ? `<div class="detail-don-big">${donTxt}</div>` : '<div style="height:8px;"></div>'}
        <table class="spec-list">
          <tr><th>제품번호</th><td><strong>${escapeHtml(fmtProductId(it[0]))}</strong></td></tr>
          <tr><th>상태</th><td>${it[3] > 0 ? '<strong style="color:#15803d;">매장 보유 (즉시 확인 가능)</strong>' : `<strong>주문 제작 가능</strong>${getSoldDateLabel(it) ? ` <span class="sold-date-pill">최근 판매 ${escapeHtml(getSoldDateLabel(it))}</span>` : ''}`}</td></tr>
          <tr><th>금속구성</th><td>${escapeHtml(it[4] || '-')}</td></tr>
          <tr><th>스톤구성</th><td>${escapeHtml(it[6] || '-')}</td></tr>
          <tr><th>가격안내</th><td style="color:var(--burgundy);font-weight:700;">당일 시세 적용 · 매장 직원에게 문의해 주세요</td></tr>
        </table>
        ${vipHtml}
        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;">
          <button id="detailStaffCardBtn" class="btn btn-gold" type="button">📢 직원에게 크게 보여주기</button>
          ${settings && settings.features.wishlist ? `<button id="detailWishBtn" class="btn btn-burgundy" type="button">${liked ? '♥ 찜 해제' : '♡ 관심 상품 담기'}</button>` : ''}
          ${showPhoneQrBtn ? `<button id="detailPhoneQrBtn" class="btn btn-dark" type="button">📱 내 폰으로 이 제품 보기</button>` : ''}
          ${settings && settings.features.kakao ? `<button id="detailKakaoBtn" class="btn btn-kakao" type="button">💬 카톡으로 이 제품 문의</button>` : ''}
        </div>
      </div>
    </div>
  `;

  $('zoomStage').onclick = () => $('zoomStage').classList.toggle('zoomed');

  const dhBtn = $('detailHideBtn');
  if (dhBtn) {
    dhBtn.onclick = () => {
      $('detailModal').classList.remove('open');
      hideProductForever(it);
    };
  }

  const fpBtn = $('forcePhotoBtn');
  if (fpBtn) {
    fpBtn.onclick = async () => {
      fpBtn.disabled = true;
      fpBtn.textContent = '갱신 중...';
      try {
        await forceRefreshPhoto(it);
        showToast('이 제품의 최신 이미지를 다시 불러왔습니다.');
      } catch (_) {
        showToast('이미지 갱신에 실패했습니다.');
      } finally {
        fpBtn.disabled = false;
        fpBtn.textContent = '↻ 사진 강제 갱신';
      }
    };
  }

  const scBtn = $('detailStaffCardBtn');
  if (scBtn) scBtn.onclick = () => openStaffCardModal(it);

  const dwBtn = $('detailWishBtn');
  if (dwBtn) {
    dwBtn.onclick = () => {
      toggleWish(it[0]);
      dwBtn.textContent = wishlist.has(it[0]) ? '♥ 찜 해제' : '♡ 관심 상품 담기';
    };
  }

  const dpBtn = $('detailPhoneQrBtn');
  if (dpBtn) dpBtn.onclick = () => openSingleProductQrModal(it, false);

  const dkBtn = $('detailKakaoBtn');
  if (dkBtn) {
    dkBtn.onclick = () => {
      if (conn.padMode && !isVipBrandItem) {
        openSingleProductQrModal(it, true);
      } else {
        openProductKakaoDirect(it);
      }
    };
  }

  $('detailModal').classList.add('open');
}

async function forceRefreshPhoto(it) {
  const url = it[7];
  const bust = Date.now();
  if ('caches' in window && url) {
    const cache = await caches.open(IMG_CACHE_NAME);
    await cache.delete(url);
    try {
      const freshUrl = url + (url.includes('?') ? '&' : '?') + 'refresh=' + bust;
      let res = null;
      try {
        res = await fetch(freshUrl, { mode: 'cors', cache: 'reload' });
        if (!res.ok) res = null;
      } catch (_) {
        res = await fetch(freshUrl, { mode: 'no-cors', cache: 'reload' });
      }
      if (res) await cache.put(url, res);
    } catch (_) {}
  }
  const busted = url + (url.includes('?') ? '&' : '?') + 'refresh=' + bust;
  const mainImg = $('detailMainImg');
  if (mainImg) mainImg.src = busted;
  document.querySelectorAll(`img[data-pid="${CSS.escape(it[0])}"]`).forEach(el => { el.src = busted; });
}

// ==================== 찜하기 트레이 ====================
function toggleWish(id, btnEl) {
  if (wishlist.has(id)) wishlist.delete(id);
  else wishlist.add(id);
  $('wishCount').textContent = wishlist.size;
  if (btnEl) {
    const liked = wishlist.has(id);
    btnEl.classList.toggle('liked', liked);
    btnEl.textContent = liked ? '♥' : '♡';
  }
  showToast(wishlist.has(id) ? '관심 상품 트레이에 담았습니다.' : '관심 상품에서 제외했습니다.');
}

function updateCompareBtnState() {
  const btn = $('openCompareBtn');
  const items = allItems.filter(it => wishlist.has(it[0]));
  if (items.length < 2) {
    btn.style.display = 'none';
    $('wishCmpTip').style.display = 'none';
    return;
  }
  $('wishCmpTip').style.display = 'block';
  btn.style.display = 'inline-flex';
  btn.textContent = `⚖ 2개 나란히 비교 (${compareSet.size}/2)`;
  btn.disabled = compareSet.size !== 2;
  btn.style.opacity = compareSet.size === 2 ? '1' : '0.5';
}

function openWishModal() {
  const items = allItems.filter(it => wishlist.has(it[0]));
  // 찜 목록에 없는 비교 선택 정리
  for (const cid of [...compareSet]) {
    if (!wishlist.has(cid)) compareSet.delete(cid);
  }
  // 딱 2개만 담겨 있고 선택이 비어 있으면 자동 2개 선택 -> 원터치 비교 가능
  if (items.length === 2 && compareSet.size === 0) {
    compareSet.add(items[0][0]);
    compareSet.add(items[1][0]);
  }

  if (items.length === 0) {
    $('wishList').innerHTML = '<div style="text-align:center;padding:34px;color:var(--muted);font-size:16.5px;line-height:1.6;">마음에 드는 제품에 하트(♡)를 눌러 담아보세요.<br>2개를 나란히 비교하거나 직원에게 크게 보여줄 수 있습니다.</div>';
  } else {
    $('wishList').innerHTML = items.map(it => {
      const pid = it[0];
      const checked = compareSet.has(pid);
      const vipQr = (it[13] || []).length > 0
        ? `<div class="wish-qr-mini">${it[13].map(c => `<div class="qr-chip">${makeQrSvg(c, 2)}<strong>${escapeHtml(c)}</strong></div>`).join('')}</div>`
        : '';
      const loc = isVip && it[14] ? ` · 위치: ${escapeHtml(it[14])}` : '';
      return `
        <div class="wish-item">
          ${items.length >= 2 ? `<label class="wish-chk-wrap" title="비교할 제품 선택"><input class="wish-cmp-chk" type="checkbox" data-cmp="${escapeHtml(pid)}" ${checked ? 'checked' : ''}></label>` : ''}
          <img src="${escapeHtml(it[7])}" alt="" data-open-id="${escapeHtml(pid)}" style="cursor:pointer;">
          <div class="wish-info">
            <div style="font-weight:800;font-size:18px;font-family:'Cinzel',serif;cursor:pointer;" data-open-id="${escapeHtml(pid)}">${escapeHtml(fmtProductId(pid))} ${it[3] <= 0 ? `<span class="badge badge-order" style="font-size:12px;padding:3px 9px;">주문가능${getSoldDateLabel(it, true) ? ` · ${escapeHtml(getSoldDateLabel(it, true))} 판매` : ''}</span>` : ''}</div>
            <div style="font-size:15px;color:var(--muted);margin-top:3px;">${escapeHtml(it[2])} · ${fmtDon(it[5]) || '중량 문의'}${loc}</div>
            ${vipQr}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0;">
            <button class="btn btn-gold" style="padding:6px 11px;min-height:36px;font-size:13px;" data-staff-id="${escapeHtml(pid)}" type="button">📢 크게보기</button>
            <button class="btn" style="padding:6px 11px;min-height:36px;font-size:13px;" data-rmwish="${escapeHtml(pid)}" type="button">삭제</button>
          </div>
        </div>
      `;
    }).join('');

    $('wishList').querySelectorAll('input[data-cmp]').forEach(chk => {
      chk.onchange = () => {
        const pid = chk.dataset.cmp;
        if (chk.checked) {
          if (compareSet.size >= 2) {
            chk.checked = false;
            showToast('비교는 최대 2개까지 선택할 수 있습니다.');
            return;
          }
          compareSet.add(pid);
        } else {
          compareSet.delete(pid);
        }
        updateCompareBtnState();
      };
    });

    $('wishList').querySelectorAll('[data-open-id]').forEach(el => {
      el.onclick = () => {
        const found = allItems.find(x => x[0] === el.dataset.openId);
        if (found) { $('wishModal').classList.remove('open'); openDetail(found); }
      };
    });

    $('wishList').querySelectorAll('[data-staff-id]').forEach(b => {
      b.onclick = () => {
        const found = allItems.find(x => x[0] === b.dataset.staffId);
        if (found) openStaffCardModal(found);
      };
    });

    $('wishList').querySelectorAll('[data-rmwish]').forEach(b => {
      b.onclick = () => {
        wishlist.delete(b.dataset.rmwish);
        compareSet.delete(b.dataset.rmwish);
        $('wishCount').textContent = wishlist.size;
        openWishModal();
        applyFilters();
      };
    });
  }
  updateCompareBtnState();
  $('wishModal').classList.add('open');
}

// ==================== 2개 제품 나란히 비교 모달 ====================
function openCompareModal() {
  const picked = [...compareSet]
    .map(id => allItems.find(it => it[0] === id))
    .filter(Boolean)
    .slice(0, 2);
  if (picked.length < 2) {
    showToast('비교할 제품 2개를 선택해 주세요.');
    return;
  }

  $('compareBody').innerHTML = `
    <div class="compare-grid">
      ${picked.map((it, idx) => {
        const badges = [];
        if (it[9]) badges.push(renderNewBadge(false));
        if (it[10]) badges.push(renderBestBadge(false));
        if (it[3] <= 0) badges.push('<span class="badge badge-order">주문가능</span>');
        (it[11] || []).slice(0, 3).forEach(t => badges.push(renderGemBadge(t, false)));
        const codes = Array.isArray(it[13]) ? it[13] : [];
        const qrBlock = codes.length > 0
          ? `<div class="cmp-qr-strip">${codes.map(c => `<div class="qr-chip">${makeQrSvg(c, 2)}<strong>${escapeHtml(c)}</strong></div>`).join('')}</div>`
          : `<div style="font-size:13.5px;color:var(--muted);">${it[3] > 0 ? '재고 QR 미등록' : '주문 제작 가능'}</div>`;
        return `
          <div class="cmp-col">
            <div class="cmp-photo" data-cmp-zoom="${idx}" title="터치하여 확대">
              <img src="${escapeHtml(it[7])}" alt="${escapeHtml(fmtProductId(it[0]))}">
            </div>
            <div class="cmp-body">
              <div class="badge-row">${badges.join('')}</div>
              <div class="cmp-head-row">
                <span class="cmp-id">${escapeHtml(fmtProductId(it[0]))}</span>
                <span class="cmp-don">${fmtDon(it[5]) || '중량 문의'}</span>
              </div>
              <table class="spec-list" style="font-size:15.5px;">
                <tr><th>종류</th><td>${escapeHtml(it[2] || '-')}</td></tr>
                <tr><th>상태</th><td>${it[3] > 0 ? '<strong style="color:#15803d;">매장 보유</strong>' : `<strong>주문 제작</strong>${getSoldDateLabel(it, true) ? ` <span class="sold-date-pill">${escapeHtml(getSoldDateLabel(it, true))} 판매</span>` : ''}`}</td></tr>
                <tr><th>금속</th><td>${escapeHtml(it[4] || '-')}</td></tr>
                <tr><th>스톤</th><td>${escapeHtml(it[6] || '-')}</td></tr>
                ${isVip && it[14] ? `<tr><th>위치</th><td><strong>${escapeHtml(it[14])}</strong></td></tr>` : ''}
              </table>
              ${qrBlock}
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:8px;">
                <button class="btn btn-gold" style="flex:1;" data-cmp-staff="${idx}" type="button">📢 직원에게 크게 보여주기</button>
                <button class="btn" data-cmp-detail="${idx}" type="button">상세 보기</button>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  $('compareBody').querySelectorAll('[data-cmp-zoom]').forEach(el => {
    el.onclick = () => el.classList.toggle('zoomed');
  });
  $('compareBody').querySelectorAll('[data-cmp-staff]').forEach(btn => {
    btn.onclick = () => openStaffCardModal(picked[Number(btn.dataset.cmpStaff)]);
  });
  $('compareBody').querySelectorAll('[data-cmp-detail]').forEach(btn => {
    btn.onclick = () => {
      $('compareModal').classList.remove('open');
      openDetail(picked[Number(btn.dataset.cmpDetail)]);
    };
  });

  $('wishModal').classList.remove('open');
  $('compareModal').classList.add('open');
}

// ==================== 직원용 초대형 번호·QR 카드 모달 ====================
function openStaffCardModal(it) {
  if (!it) return;
  const codes = Array.isArray(it[13]) ? it[13] : [];
  const qrHtml = codes.length > 0
    ? `<div class="sc-qr-row">${codes.map(c => `<div class="sc-qr-big">${makeQrSvg(c, 5)}<strong>${escapeHtml(c)}</strong><span>젬프로 재고 QR</span></div>`).join('')}</div>`
    : `<div style="padding:14px 18px;border:1px dashed rgba(229,202,143,0.45);border-radius:14px;color:#e5ca8f;font-size:17px;">${it[3] > 0 ? '4자리 재고 코드 미등록 · 제품번호(ID)로 조회해 주세요' : `주문 제작 가능 상품 (매장 실물 재고 없음${getSoldDateLabel(it) ? ` · 최근 판매 ${escapeHtml(getSoldDateLabel(it))}` : ''})`}</div>`;

  $('staffCardBody').innerHTML = `
    <div class="sc-photo-box">
      <img src="${escapeHtml(it[7])}" alt="${escapeHtml(fmtProductId(it[0]))}">
    </div>
    <div class="sc-right">
      <div class="sc-label">${escapeHtml(it[2] || 'FINE JEWELRY')} ${isVip && it[14] ? `· 위치: ${escapeHtml(it[14])}` : ''}</div>
      <div class="sc-huge-id">${escapeHtml(fmtProductId(it[0]))}</div>
      ${fmtDon(it[5]) ? `<div class="sc-huge-don">${fmtDon(it[5])}</div>` : ''}
      <div class="sc-meta">${escapeHtml([it[4], it[6]].filter(Boolean).join(' · ') || '당일 시세 적용')}</div>
      ${(it[11] || []).length ? `<div class="badge-row">${it[11].map(t => renderGemBadge(t, true)).join('')}</div>` : ''}
      ${qrHtml}
      <div style="margin-top:8px;font-size:14.5px;color:#b8ae9e;">
        이 화면을 매장 직원에게 보여주시면 바로 실물을 찾아드립니다.
      </div>
    </div>
  `;
  $('staffCardModal').classList.add('open');
}

// ==================== 태그·불량 사진 고속 일괄 정리 모달 ====================
let cullList = [];
let cullRendered = 0;
const CULL_PAGE = 120;

function openCullModal() {
  $('optModal').classList.remove('open');
  // 품목 선택 옵션 갱신
  const counts = new Map();
  for (const it of allItems) {
    if (it[2]) counts.set(it[2], (counts.get(it[2]) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  $('cullCatSel').innerHTML = '<option value="">전체 품목</option>' +
    sorted.map(([c, cnt]) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${cnt})</option>`).join('');
  $('cullSearch').value = '';
  $('cullHiddenOnly').checked = false;
  $('cullStockOnly').checked = true;
  rebuildCullGrid();
  $('cullModal').classList.add('open');
}

function rebuildCullGrid() {
  const stockOnly = $('cullStockOnly').checked;
  const hiddenOnly = $('cullHiddenOnly').checked;
  const cat = $('cullCatSel').value;
  const q = $('cullSearch').value.trim().toLowerCase();

  cullList = allItems.filter(it => {
    if (!it[7]) return false;
    const id = String(it[0]);
    const isHid = hiddenIds.has(id);
    if (hiddenOnly && !isHid) return false;
    if (!hiddenOnly && isCategoryExcluded(it[2])) return false;
    if (stockOnly && it[3] <= 0) return false;
    if (cat && it[2] !== cat) return false;
    if (q && !id.toLowerCase().includes(q) && !String(it[2] || '').toLowerCase().includes(q)) return false;
    return true;
  });

  cullRendered = 0;
  $('cullGrid').innerHTML = '';
  updateCullSummary();
  renderMoreCull();
}

function updateCullSummary() {
  $('cullSummary').textContent = `대상 ${cullList.length.toLocaleString()}점 · 현재 숨김 ${hiddenIds.size.toLocaleString()}점`;
  $('hiddenCountText').textContent = `숨김 처리된 사진: ${hiddenIds.size}건`;
}

function renderMoreCull() {
  const end = Math.min(cullRendered + CULL_PAGE, cullList.length);
  const frag = document.createDocumentFragment();
  for (let i = cullRendered; i < end; i++) {
    const it = cullList[i];
    const id = String(it[0]);
    const isHid = hiddenIds.has(id);
    const div = document.createElement('div');
    div.className = 'cull-card' + (isHid ? ' is-hidden' : '');
    div.innerHTML = `
      <img src="${escapeHtml(it[7])}" loading="lazy" decoding="async" alt="${escapeHtml(id)}">
      <div class="cull-stamp"><span>🚫 숨김됨</span></div>
      <div class="cull-foot">
        <span>NO.${escapeHtml(id)}</span>
        <span style="color:var(--muted);font-weight:600;">${escapeHtml(it[2] || '')}</span>
      </div>
    `;
    div.onclick = () => {
      if (hiddenIds.has(id)) {
        hiddenIds.delete(id);
        div.classList.remove('is-hidden');
        syncHiddenToSheet(id, 'OFF', it[7] || '');
      } else {
        hiddenIds.add(id);
        wishlist.delete(id);
        $('wishCount').textContent = wishlist.size;
        div.classList.add('is-hidden');
        syncHiddenToSheet(id, 'ON', it[7] || '');
      }
      saveFilterPrefs();
      updateCullSummary();
    };
    frag.appendChild(div);
  }
  $('cullGrid').appendChild(frag);
  cullRendered = end;
  $('cullMoreBtn').style.display = cullRendered < cullList.length ? 'inline-flex' : 'none';
}

$('vipCullQuickBtn').onclick = openCullModal;
$('openCullBtn').onclick = openCullModal;
$('cullStockOnly').onchange = rebuildCullGrid;
$('cullHiddenOnly').onchange = rebuildCullGrid;
$('cullCatSel').onchange = rebuildCullGrid;
let cullTm = null;
$('cullSearch').oninput = () => { clearTimeout(cullTm); cullTm = setTimeout(rebuildCullGrid, 150); };
$('cullMoreBtn').onclick = renderMoreCull;
$('cullDoneBtn').onclick = () => {
  $('cullModal').classList.remove('open');
  populateCategoriesAndGems();
  applyFilters();
  if ($('slideshowView').classList.contains('active')) startSlideshow();
  showToast(`사진 정리 완료! (숨김 ${hiddenIds.size}건 반영됨)`);
};
