/* 봉금리리 v23 · app-autorefresh.js — 매일 오픈 전 자동 새로고침 · 깃허브 새 버전 자동 감지 · 와이파이 자동 복구 */
'use strict';

const AUTO_RELOAD_DAY_KEY = 'bgr_last_auto_reload_day';
const UPDATE_RELOAD_GUARD_KEY = 'bgr_update_reloaded_ver';

let swRegistrationObj = null;
let pendingUpdateVerLabel = '';
let pendingUpdateDismissed = false;
let lastUserTouchTs = Date.now();
let autoRefreshWatcher = null;
let updateCheckInterval = null;
let lastUpdateCheckTs = 0;

function getTodayDateKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSafeToAutoReloadNow() {
  if (typeof isAppExited !== 'undefined' && isAppExited) return false;
  // 1) 오프라인이면 절대 새로고침하지 않음 (화면 끊김 방지)
  if (navigator.onLine === false) return false;
  // 2) 단품 QR 페이지나 로컬 이미지 캐시 저장 중이면 보류
  if (singleMode.active || isCachingNow) return false;
  // 3) 설정·상세·비교·연결 팝업 또는 자리비움(화장실·식사 등) 안내 화면이 켜져 있으면 보류
  if (document.querySelector('.overlay.open')) return false;
  if (typeof isAwayBlockingReload === 'function' && isAwayBlockingReload()) return false;
  // 4) 직원이 방금 터치했다면(최근 3분 이내) 보류
  if ((Date.now() - lastUserTouchTs) < 3 * 60 * 1000) return false;
  return true;
}

function isQuietOffHoursWindow(now = new Date()) {
  if (typeof oledIsNightBlackout !== 'undefined' && oledIsNightBlackout) return true;
  if (typeof isStoreOffHoursForScreen === 'function') return isStoreOffHoursForScreen(now);
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins < (9 * 60 + 45) || mins >= (18 * 60 + 15);
}

function isDailyRefreshWindowNow(now = new Date()) {
  const mode = slideOpts.autoRefreshMode || 'preopen';
  if (mode === 'off') return false;
  const mins = now.getHours() * 60 + now.getMinutes();

  if (mode === 'dawn') {
    // 매일 04:00 ~ 04:19 사이 1회
    return mins >= (4 * 60) && mins < (4 * 60 + 20);
  }
  // preopen (기본 추천): 평일·토 09:30~09:44 / 일요일 11:30~11:44 (오픈 15~30분 전)
  const isSun = now.getDay() === 0;
  const startMin = isSun ? (11 * 60 + 30) : (9 * 60 + 30);
  return mins >= startMin && mins < (startMin + 15);
}

function performCleanAppReload(reasonTag = 'auto') {
  try {
    if (reasonTag === 'daily') {
      localStorage.setItem(AUTO_RELOAD_DAY_KEY, getTodayDateKey());
    }
    if (pendingUpdateVerLabel) {
      sessionStorage.setItem(UPDATE_RELOAD_GUARD_KEY, String(pendingUpdateVerLabel));
    }
  } catch (_) {}

  // 서비스워커가 대기 중이면 즉시 활성화 후 리로드
  if (swRegistrationObj && swRegistrationObj.waiting) {
    try { swRegistrationObj.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
  }

  window.location.reload();
}

function checkDailyPreOpenRefresh() {
  if (slideOpts.autoRefreshMode === 'off') return;
  // 앱이 켜진 지 2분 미만이면 방금 로드된 상태이므로 건너뜀 (루프 방지)
  if (performance.now() < 120 * 1000) return;

  const now = new Date();
  if (!isDailyRefreshWindowNow(now)) return;

  const todayKey = getTodayDateKey(now);
  try {
    if (localStorage.getItem(AUTO_RELOAD_DAY_KEY) === todayKey) return;
  } catch (_) {}

  if (!isSafeToAutoReloadNow()) return;

  showToast('🔄 오픈 전 메모리 정리 및 최신화 중...');
  setTimeout(() => {
    if (navigator.onLine !== false) {
      performCleanAppReload('daily');
    }
  }, 1500);
}

function updateVersionStatusUi(statusMsg = '') {
  const verBadge = $('optAppVerBadge');
  if (verBadge) verBadge.textContent = `(v${APP_BUILD_VER})`;

  const statusEl = $('optUpdateStatus');
  if (statusEl) {
    if (pendingUpdateVerLabel) {
      statusEl.textContent = `✨ 새 버전(${pendingUpdateVerLabel}) 감지됨 · 적용 대기 중`;
      statusEl.style.color = '#9a3412';
      statusEl.style.borderColor = '#fdba74';
      statusEl.style.background = '#fff7ed';
    } else if (statusMsg) {
      statusEl.textContent = statusMsg;
      statusEl.style.color = '#334155';
      statusEl.style.borderColor = '#cbd5e1';
      statusEl.style.background = '#fff';
    } else {
      const checkedStr = lastUpdateCheckTs
        ? `최근 확인 ${new Date(lastUpdateCheckTs).toTimeString().slice(0, 5)}`
        : '1시간마다 자동 확인';
      statusEl.textContent = `현재 최신 버전 (v${APP_BUILD_VER}) · ${checkedStr}`;
      statusEl.style.color = '#334155';
      statusEl.style.borderColor = '#cbd5e1';
      statusEl.style.background = '#fff';
    }
  }

  const banner = $('appUpdateBanner');
  const applyBtn = $('appUpdateApplyBtn');
  if (banner && applyBtn) {
    if (pendingUpdateVerLabel && !pendingUpdateDismissed && !singleMode.active) {
      applyBtn.textContent = `✨ 새 버전(${pendingUpdateVerLabel}) 준비됨 · 터치해 적용`;
      banner.classList.add('show');
    } else {
      banner.classList.remove('show');
    }
  }
}

function handleDetectedNewVersion(verLabel) {
  const label = String(verLabel || '신규');
  try {
    if (sessionStorage.getItem(UPDATE_RELOAD_GUARD_KEY) === label) {
      return; // 같은 버전으로 이미 한 번 리로드 시도함 (무한 루프 차단)
    }
  } catch (_) {}

  pendingUpdateVerLabel = label;
  updateVersionStatusUi();

  // 영업 외 시간(야간 절전 등)이고 안전하면 자동으로 즉시 업데이트 적용
  if (isQuietOffHoursWindow() && isSafeToAutoReloadNow() && performance.now() > 45 * 1000) {
    showToast(`✨ 새 버전(${label}) 자동 적용 중...`);
    setTimeout(() => performCleanAppReload('update'), 1800);
    return;
  }

  // 영업 중에는 음악·손님 화면을 끊지 않고 배너로만 안내
  if (!pendingUpdateDismissed && !singleMode.active) {
    showToast(`✨ 깃허브 새 버전(${label})이 감지되었습니다. 편하실 때 적용 버튼을 눌러주세요.`);
  }
}

async function checkAppUpdateNow(fromUser = false) {
  if (navigator.onLine === false) {
    if (fromUser) showToast('오프라인 상태입니다. 와이파이 연결 후 확인해 주세요.');
    return;
  }
  if (!fromUser && slideOpts.autoUpdateCheck === false) return;

  lastUpdateCheckTs = Date.now();
  if (fromUser) updateVersionStatusUi('깃허브 새 버전 확인 중...');

  // 1) Service Worker 업데이트 확인
  if (swRegistrationObj && typeof swRegistrationObj.update === 'function') {
    try { await swRegistrationObj.update(); } catch (_) {}
  }

  // 2) version.json 직접 비교 (SW 캐시 지연 보완)
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res && res.ok) {
      const data = await res.json();
      const remoteVer = Number(data && data.ver) || 0;
      if (remoteVer > APP_BUILD_VER) {
        const label = (data && data.label) ? String(data.label) : `v${remoteVer}`;
        pendingUpdateDismissed = false;
        handleDetectedNewVersion(label);
        return;
      }
    }
  } catch (_) {}

  updateVersionStatusUi();
  if (fromUser) {
    if (pendingUpdateVerLabel) {
      showToast(`✨ 새 버전(${pendingUpdateVerLabel})이 준비되어 있습니다!`);
    } else {
      showToast(`✅ 현재 최신 버전(v${APP_BUILD_VER})을 사용 중입니다.`);
    }
  }
}

function initAutoRefreshAndUpdates() {
  // 사용자 터치 시각 추적 (자동 새로고침 시 손님·직원 방해 방지)
  ['pointerdown', 'keydown'].forEach(ev => {
    window.addEventListener(ev, () => { lastUserTouchTs = Date.now(); }, { passive: true });
  });

  // 1) Service Worker 등록 및 새 버전(controllerchange / waiting) 자동 감지
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('./sw.js').then(reg => {
      swRegistrationObj = reg;
      if (reg.waiting && hadController) {
        handleDetectedNewVersion('최신');
      }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            handleDetectedNewVersion('최신');
          }
        });
      });
    }).catch(() => {});

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !pendingUpdateVerLabel) {
        handleDetectedNewVersion('최신');
      }
    });
  }

  // 2) 1분마다 오픈 전 자동 새로고침 시각 & 대기 중 업데이트(영업 종료 후 자동 반영) 감시
  clearInterval(autoRefreshWatcher);
  autoRefreshWatcher = setInterval(() => {
    checkDailyPreOpenRefresh();
    if (pendingUpdateVerLabel && isQuietOffHoursWindow() && isSafeToAutoReloadNow()) {
      performCleanAppReload('update');
    }
  }, 60 * 1000);

  // 3) 1시간마다 깃허브 새 버전 자동 확인 (앱 시작 90초 후 1회 점검)
  clearInterval(updateCheckInterval);
  setTimeout(() => checkAppUpdateNow(false), 90 * 1000);
  updateCheckInterval = setInterval(() => checkAppUpdateNow(false), 60 * 60 * 1000);

  // 4) 와이파이 끊김 후 재연결 시 자동 복구 (시세·카탈로그·무광고 BGM·업데이트)
  window.addEventListener('online', () => {
    setTimeout(() => {
      if (navigator.onLine === false) return;
      showToast('📶 와이파이 재연결됨 · 시세와 음악을 자동 복구합니다.');
      if (typeof refreshPricesOnly === 'function') refreshPricesOnly();
      if (typeof syncBgmPlayback === 'function' && shouldPlayBgmNow()) syncBgmPlayback(true);
      checkAppUpdateNow(false);
    }, 2500);
  });

  // 버튼 이벤트 연결
  const checkBtn = $('checkUpdateNowBtn');
  if (checkBtn) checkBtn.onclick = () => checkAppUpdateNow(true);

  const applyBtn = $('appUpdateApplyBtn');
  if (applyBtn) applyBtn.onclick = e => {
    e.stopPropagation();
    showToast('✨ 새 버전을 적용합니다...');
    setTimeout(() => performCleanAppReload('manual'), 250);
  };

  const laterBtn = $('appUpdateLaterBtn');
  if (laterBtn) laterBtn.onclick = e => {
    e.stopPropagation();
    pendingUpdateDismissed = true;
    $('appUpdateBanner').classList.remove('show');
    showToast('영업 종료 후 자동으로 새 버전이 적용됩니다.');
  };

  updateVersionStatusUi();
}
