/* 봉금리리 v25 · app-away.js — 잠시 자리비움(화장실·식사 중 등) 바로가기 메뉴 & 전체화면 안내 화면 */
'use strict';

const AWAY_STORAGE_KEY = 'bgr_away_state_v1';

const AWAY_PRESETS = [
  {
    id: 'restroom',
    featured: true,
    icon: '🚻',
    shortLabel: '화장실 · 자리비움',
    tag: '잠시 자리비움',
    headline: '잠시 자리를 비웠습니다',
    sub: '화장실에 다녀오겠습니다. 조금만 기다려 주시면 바로 응대해 드리겠습니다.',
    defaultEtaMin: 5
  },
  {
    id: 'meal',
    featured: true,
    icon: '🍽️',
    shortLabel: '식사 중 안내',
    tag: '식사 시간 안내',
    headline: '식사 중입니다',
    sub: '식사를 마친 후 정성껏 응대해 드리겠습니다. 잠시만 기다려 주세요.',
    defaultEtaMin: 30
  },
  {
    id: 'consulting',
    featured: false,
    icon: '💬',
    shortLabel: '다른 고객님 상담 중',
    tag: '응대 중',
    headline: '다른 고객님 상담 중입니다',
    sub: '조금만 기다려 주시면 순서대로 친절하게 응대해 드리겠습니다.',
    defaultEtaMin: 10
  },
  {
    id: 'errand',
    featured: false,
    icon: '🏦',
    shortLabel: '잠시 외출 (은행·거래처)',
    tag: '잠시 외출',
    headline: '잠시 외출 중입니다',
    sub: '은행·택배·거래처 업무로 잠시 자리를 비웠습니다. 급하신 문의는 아래로 연락 주세요.',
    defaultEtaMin: 20
  },
  {
    id: 'repair',
    featured: false,
    icon: '🔧',
    shortLabel: '상품 확인 · A/S 작업 중',
    tag: '작업 · 확인 중',
    headline: '상품 확인 · A/S 작업 중입니다',
    sub: '창고 및 수리 공간에서 작업 중입니다. 곧 자리로 돌아오겠습니다.',
    defaultEtaMin: 10
  },
  {
    id: 'closed',
    featured: false,
    icon: '🌙',
    shortLabel: '금일 영업 종료 안내',
    tag: '영업 종료',
    headline: '금일 영업이 종료되었습니다',
    sub: '오늘도 봉금리리를 찾아주셔서 감사합니다. 영업시간에 다시 모시겠습니다.',
    defaultEtaMin: 0
  }
];

let awayState = null; // { id, icon, tag, headline, sub, startedAt, etaTs, minimized, etaMin }
let awayTickTimer = null;
let awayOrbitTimer = null;

function isAwayActive() {
  return Boolean(awayState && awayState.id);
}

function isAwayFullscreenActive() {
  return Boolean(awayState && awayState.id && !awayState.minimized);
}

function isAwayBlockingReload() {
  // '영업 종료' 상태일 때는 오전 오픈 전 자동 새로고침을 허용해 아침에 깔끔히 초기화
  return Boolean(awayState && awayState.id && awayState.id !== 'closed');
}

function formatAwayClockHm(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getAwayPreset(id) {
  return AWAY_PRESETS.find(p => p.id === id) || null;
}

function saveAwayState() {
  try {
    if (awayState) localStorage.setItem(AWAY_STORAGE_KEY, JSON.stringify(awayState));
    else localStorage.removeItem(AWAY_STORAGE_KEY);
  } catch (_) {}
}

function loadAwayState() {
  try {
    const raw = localStorage.getItem(AWAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.id || !parsed.startedAt) return null;
    // 14시간 이상 지난 오래된 부재중 화면은 자동 해제 (다음날 영업 방해 방지)
    if ((Date.now() - Number(parsed.startedAt)) > 14 * 60 * 60 * 1000) {
      localStorage.removeItem(AWAY_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

function renderAwayPresetGrid() {
  const grid = $('awayPresetGrid');
  if (!grid) return;
  const activeId = awayState ? awayState.id : '';
  grid.innerHTML = AWAY_PRESETS.map(p => {
    const etaLabel = p.defaultEtaMin > 0 ? `기본 ${p.defaultEtaMin}분` : '시간 미표시';
    const cls = [
      'away-preset-card',
      p.featured ? 'featured' : '',
      activeId === p.id ? 'is-selected' : ''
    ].filter(Boolean).join(' ');
    return `
      <button class="${cls}" data-away-preset="${escapeHtml(p.id)}" type="button">
        <div class="away-preset-head">
          <span>${p.icon} ${escapeHtml(p.shortLabel)}</span>
          <span class="away-preset-eta">${escapeHtml(etaLabel)}</span>
        </div>
        <div class="away-preset-desc">${escapeHtml(p.sub)}</div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-away-preset]').forEach(btn => {
    btn.onclick = () => {
      const pid = btn.dataset.awayPreset;
      $('awayPickerModal').classList.remove('open');
      activateAwayPreset(pid);
    };
  });
}

function updateAwayContactArea() {
  const phone = (settings && settings.phone) || '053-253-8731';
  const hours = (settings && settings.hours) || '월~토 10:00~18:00 / 일 12:00~18:00';
  const addr = (settings && settings.address) || '대구 중구 큰장로26길 65 동산상가 1층 8열 188호';
  const phoneEl = $('awayStorePhone');
  const hoursEl = $('awayStoreHours');
  const addrEl = $('awayStoreAddr');
  if (phoneEl) phoneEl.textContent = `📞 문의전화: ${phone}`;
  if (hoursEl) hoursEl.textContent = `영업시간: ${hours}`;
  if (addrEl) addrEl.textContent = addr;

  const qrWrap = $('awayQrWrap');
  const qrBox = $('awayKakaoQr');
  const canKakao = Boolean(!settings || !settings.features || settings.features.kakao !== false);
  const kakaoUrl = (settings && settings.kakaoUrl) || 'https://pf.kakao.com/_fxcGvX';
  if (qrWrap && qrBox) {
    if (canKakao && kakaoUrl && typeof makeQrSvg === 'function') {
      qrWrap.style.display = 'flex';
      qrBox.innerHTML = makeQrSvg(kakaoUrl, 2);
    } else {
      qrWrap.style.display = 'none';
    }
  }
}

function updateAwayClockAndBadges() {
  if (!awayState) return;
  const now = Date.now();
  const clockEl = $('awayLiveClock');
  if (clockEl) {
    const baseClock = (typeof formatKoreanClockShort === 'function')
      ? formatKoreanClockShort(new Date(now))
      : formatAwayClockHm(now);
    const batLabel = (typeof getBatteryShortLabel === 'function' && slideOpts.showBattery !== false)
      ? getBatteryShortLabel() : '';
    clockEl.textContent = batLabel ? `${baseClock} · ${batLabel}` : baseClock;
  }

  const sinceEl = $('awaySinceBadge');
  if (sinceEl) {
    const elapsedMin = Math.max(0, Math.floor((now - Number(awayState.startedAt)) / 60000));
    const startedHm = formatAwayClockHm(awayState.startedAt);
    sinceEl.textContent = elapsedMin > 0
      ? `${startedHm} 안내 시작 (${elapsedMin}분 경과)`
      : `${startedHm} 안내 시작`;
  }

  const etaEl = $('awayEtaBadge');
  const miniTxt = $('awayMiniText');
  let etaSummary = '';
  if (awayState.etaTs && Number(awayState.etaTs) > 0) {
    const remMin = Math.ceil((Number(awayState.etaTs) - now) / 60000);
    const etaHm = formatAwayClockHm(awayState.etaTs);
    etaSummary = remMin > 0
      ? `${etaHm} 복귀 예정 (약 ${remMin}분 후)`
      : `${etaHm} 복귀 예정 (곧 돌아오겠습니다)`;
    if (etaEl) {
      etaEl.style.display = 'inline-flex';
      etaEl.textContent = etaSummary;
    }
  } else {
    if (etaEl) etaEl.style.display = 'none';
  }

  if (miniTxt) {
    miniTxt.textContent = etaSummary
      ? `${awayState.headline} · ${etaSummary}`
      : `${awayState.headline} · 터치하면 안내 크게 보기`;
  }
}

function moveAwayCardSlightly() {
  const card = $('awayNoticeCard');
  if (!card || !isAwayFullscreenActive()) return;
  if (slideOpts.burnInProtect === false) {
    card.style.transform = 'translate(0px, 0px)';
    return;
  }
  const rx = Math.round((Math.random() * 2 - 1) * 14);
  const ry = Math.round((Math.random() * 2 - 1) * 10);
  card.style.transform = `translate(${rx}px, ${ry}px)`;
}

function stopAwayTimers() {
  clearInterval(awayTickTimer); awayTickTimer = null;
  clearInterval(awayOrbitTimer); awayOrbitTimer = null;
}

function startAwayTimers() {
  stopAwayTimers();
  updateAwayClockAndBadges();
  awayTickTimer = setInterval(updateAwayClockAndBadges, 15 * 1000);
  awayOrbitTimer = setInterval(moveAwayCardSlightly, 45 * 1000);
}

function syncAwayEtaChips() {
  const activeMin = (awayState && Number(awayState.etaMin) > 0) ? Number(awayState.etaMin) : 0;
  document.querySelectorAll('[data-away-eta]').forEach(chip => {
    const val = Number(chip.dataset.awayEta) || 0;
    chip.classList.toggle('active', val === activeMin);
  });
}

function renderAwayUi() {
  const ov = $('awayNoticeOverlay');
  const mini = $('awayMiniBanner');
  const trigBtn = $('slideAwayMenuBtn');
  const etaBar = $('awayQuickEtaBar');

  if (!awayState) {
    stopAwayTimers();
    if (ov) {
      ov.classList.remove('active', 'theme-closed');
      ov.setAttribute('aria-hidden', 'true');
      setTimeout(() => { if (!awayState || awayState.minimized) ov.classList.remove('mounted'); }, 360);
    }
    if (mini) mini.classList.remove('show');
    if (trigBtn) trigBtn.classList.remove('is-away-on');
    return;
  }

  if (trigBtn) trigBtn.classList.add('is-away-on');
  $('awayIconCircle').textContent = awayState.icon || '💬';
  $('awayTagPill').textContent = awayState.tag || '매장 안내';
  $('awayHeadline').textContent = awayState.headline || '잠시 자리를 비웠습니다';
  $('awaySubmsg').textContent = awayState.sub || '';
  $('awayMiniIcon').textContent = awayState.icon || '💬';
  if (etaBar) etaBar.style.display = awayState.id === 'closed' ? 'none' : 'flex';
  updateAwayContactArea();
  syncAwayEtaChips();

  if (awayState.minimized) {
    if (ov) {
      ov.classList.remove('active');
      ov.setAttribute('aria-hidden', 'true');
      setTimeout(() => { if (!awayState || awayState.minimized) ov.classList.remove('mounted'); }, 360);
    }
    if (mini) mini.classList.add('show');
  } else {
    if (mini) mini.classList.remove('show');
    if (ov) {
      ov.classList.toggle('theme-closed', awayState.id === 'closed');
      ov.classList.add('mounted');
      ov.setAttribute('aria-hidden', 'false');
      requestAnimationFrame(() => ov.classList.add('active'));
    }
    moveAwayCardSlightly();
  }

  startAwayTimers();
}

function showAwayNotice(config) {
  if (!config || !config.id) return;
  closeAwayPop();

  const now = Date.now();
  const etaMin = Number(config.etaMin) || 0;
  let etaTs = 0;
  if (config.etaTs && Number(config.etaTs) > now) {
    etaTs = Number(config.etaTs);
  } else if (etaMin > 0) {
    etaTs = now + etaMin * 60 * 1000;
  }

  awayState = {
    id: String(config.id),
    icon: config.icon || '💬',
    tag: config.tag || '매장 안내',
    headline: String(config.headline || '잠시 자리를 비웠습니다').trim(),
    sub: String(config.sub || '').trim(),
    startedAt: now,
    etaMin: etaMin,
    etaTs: etaTs,
    minimized: false
  };
  saveAwayState();

  // 슬라이드쇼 타이머·광고·OLED 휴식 잠시 멈춤
  clearTimeout(slideTimer);
  if (typeof hideAdSlide === 'function') hideAdSlide(true);
  if (typeof oledIsResting !== 'undefined' && oledIsResting && typeof exitOledRest === 'function') {
    exitOledRest(false);
  }
  // 영업 종료 안내 시 배경음악도 자동 일시정지
  if (awayState.id === 'closed' && typeof pauseBgmImmediately === 'function') {
    pauseBgmImmediately();
  }

  renderAwayUi();
  showToast(`${awayState.icon} ${awayState.headline} 화면을 켰습니다.`);
}

function activateAwayPreset(presetId) {
  const p = getAwayPreset(presetId);
  if (!p) return;
  showAwayNotice({
    id: p.id,
    icon: p.icon,
    tag: p.tag,
    headline: p.headline,
    sub: p.sub,
    etaMin: p.defaultEtaMin
  });
}

function setAwayEtaMinutes(minutes) {
  if (!awayState) return;
  const m = Math.max(0, Number(minutes) || 0);
  awayState.etaMin = m;
  awayState.etaTs = m > 0 ? (Date.now() + m * 60 * 1000) : 0;
  saveAwayState();
  syncAwayEtaChips();
  updateAwayClockAndBadges();
  showToast(m > 0 ? `복귀 예정 시각을 약 ${m}분 후(${formatAwayClockHm(awayState.etaTs)})로 설정했습니다.` : '복귀 예정 시각 표시를 껐습니다.');
}

function minimizeAwayNoticeForBrowse() {
  if (!awayState) return;
  awayState.minimized = true;
  saveAwayState();
  renderAwayUi();
  // 슬라이드쇼 중이었다면 바로 카탈로그 목록으로 전환해 기다리는 동안 편히 구경 가능
  if ($('slideshowView').classList.contains('active') && typeof stopSlideshow === 'function') {
    stopSlideshow();
  }
  showToast('하단에 부재중 안내를 유지한 채 카탈로그를 엽니다.');
}

function restoreAwayNoticeFullscreen() {
  if (!awayState) return;
  awayState.minimized = false;
  saveAwayState();
  clearTimeout(slideTimer);
  if (typeof hideAdSlide === 'function') hideAdSlide(true);
  renderAwayUi();
}

function dismissAwayNotice() {
  const prevId = awayState ? awayState.id : '';
  const wasActive = Boolean(awayState);
  awayState = null;
  saveAwayState();
  renderAwayUi();
  if (wasActive) {
    showToast('✓ 응대 복귀 · 안내 화면을 닫았습니다.');
    if (prevId === 'closed' && typeof syncBgmPlayback === 'function') {
      syncBgmPlayback(true);
    }
    if ($('slideshowView').classList.contains('active') && typeof showNextSlide === 'function') {
      if (typeof resetOledTopDimTimer === 'function') resetOledTopDimTimer();
      showNextSlide();
    }
  }
}

function openAwayPickerModal() {
  closeAwayPop();
  renderAwayPresetGrid();
  if (awayState && awayState.id === 'custom') {
    $('awayCustomTitle').value = awayState.headline || '';
    $('awayCustomSub').value = awayState.sub || '';
  }
  $('awayPickerModal').classList.add('open');
}

function closeAwayPop() {
  const pop = $('slideAwayPop');
  if (pop) pop.classList.remove('open');
}

function applyAwayCustomForm() {
  const title = ($('awayCustomTitle').value || '').trim();
  const sub = ($('awayCustomSub').value || '').trim();
  if (!title) {
    showToast('큰 제목 문구를 입력해 주세요. (예: 잠시 외출 중입니다)');
    $('awayCustomTitle').focus();
    return;
  }

  let etaMin = Number($('awayCustomEtaMin').value) || 0;
  let etaTs = 0;
  const clockVal = ($('awayCustomClockTime').value || '').trim();
  if (clockVal && /^\d{2}:\d{2}$/.test(clockVal)) {
    const [hh, mm] = clockVal.split(':').map(Number);
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (target.getTime() < Date.now() - 5 * 60 * 1000) {
      target.setDate(target.getDate() + 1);
    }
    etaTs = target.getTime();
    etaMin = 0;
  }

  $('awayPickerModal').classList.remove('open');
  showAwayNotice({
    id: 'custom',
    icon: '📌',
    tag: '매장 안내',
    headline: title,
    sub: sub || '잠시만 기다려 주시면 정성껏 응대해 드리겠습니다.',
    etaMin: etaMin,
    etaTs: etaTs
  });
}

function initAwayModule() {
  const trigBtn = $('slideAwayMenuBtn');
  if (trigBtn) {
    trigBtn.onclick = e => {
      e.stopPropagation();
      const pop = $('slideAwayPop');
      if (pop) pop.classList.toggle('open');
      if (typeof resetOledTopDimTimer === 'function') resetOledTopDimTimer();
    };
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('.away-pop-wrap')) closeAwayPop();
  });

  // 1-tap 바로가기 버튼들 (슬라이드쇼 팝오버 + 카탈로그 ☰ 메뉴 공통)
  document.querySelectorAll('[data-away-quick]').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      closeAwayPop();
      const morePop = $('moreMenuPop');
      if (morePop) morePop.classList.remove('open');
      activateAwayPreset(btn.dataset.awayQuick);
    };
  });

  const sCustom = $('slideAwayCustomBtn');
  if (sCustom) sCustom.onclick = e => { e.stopPropagation(); openAwayPickerModal(); };

  const mMore = $('magAwayMoreBtn');
  if (mMore) mMore.onclick = () => openAwayPickerModal();

  // 전체화면 안내 카드 내 컨트롤
  const swBtn = $('awaySwitchModeBtn');
  if (swBtn) swBtn.onclick = () => openAwayPickerModal();

  const brBtn = $('awayBrowseBtn');
  if (brBtn) brBtn.onclick = () => minimizeAwayNoticeForBrowse();

  const dmBtn = $('awayDismissBtn');
  if (dmBtn) dmBtn.onclick = () => dismissAwayNotice();

  document.querySelectorAll('[data-away-eta]').forEach(chip => {
    chip.onclick = () => setAwayEtaMinutes(Number(chip.dataset.awayEta) || 0);
  });

  // 최소화 리본 배너
  const miniRestore = $('awayMiniRestoreBtn');
  if (miniRestore) miniRestore.onclick = () => restoreAwayNoticeFullscreen();

  const miniClose = $('awayMiniCloseBtn');
  if (miniClose) miniClose.onclick = () => dismissAwayNotice();

  // 직접 입력 모달 적용
  const applyCustomBtn = $('awayApplyCustomBtn');
  if (applyCustomBtn) applyCustomBtn.onclick = applyAwayCustomForm;

  // 이전 세션에 켜두었던 유효 부재중 안내 복원 (단품 QR 모드 제외)
  if (!singleMode.active) {
    const saved = loadAwayState();
    if (saved) {
      awayState = saved;
      setTimeout(() => {
        if (awayState) renderAwayUi();
      }, 400);
    }
  }
}
