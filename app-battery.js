/* 봉금리리 v24 · app-battery.js — 전체화면 시계 & 실시간 배터리 표시 (갤럭시탭 0% 오표시 차단 · 지연 재시도) */
'use strict';

let deviceBatteryObj = null;
let batterySupported = false;
let batteryZeroBlocked = false;
let lastLowBatteryToastTs = 0;
let statusClockTimer = null;

function formatKoreanClockShort(now = new Date()) {
  const h24 = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  const ampm = h24 < 12 ? '오전' : '오후';
  const h12 = h24 % 12 || 12;
  return `${ampm} ${h12}:${m}`;
}

function formatKoreanDateTimeFull(now = new Date()) {
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const mo = now.getMonth() + 1;
  const da = now.getDate();
  const dy = days[now.getDay()];
  return `${mo}월 ${da}일 (${dy}) ${formatKoreanClockShort(now)}`;
}

// 켜져 있는 태블릿은 물리적으로 0%가 될 수 없으므로, 0% 또는 NaN은 브라우저/OS 차단(미초기화) 값으로 판별
function isValidBatteryReading(bat) {
  if (!bat) return false;
  const raw = Number(bat.level);
  if (!isFinite(raw)) return false;
  const pct = Math.round(raw * 100);
  if (pct <= 0) return false;
  return true;
}

function getBatteryShortLabel() {
  if (!batterySupported || !isValidBatteryReading(deviceBatteryObj)) return '';
  const pct = Math.round(Math.max(0, Math.min(1, Number(deviceBatteryObj.level))) * 100);
  return deviceBatteryObj.charging ? `⚡ ${pct}%` : `🔋 ${pct}%`;
}

function formatBatteryMinutes(sec) {
  if (!isFinite(sec) || sec <= 0 || sec > 48 * 3600) return '';
  const mins = Math.round(sec / 60);
  if (mins < 60) return `약 ${mins}분`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `약 ${h}시간 ${m}분` : `약 ${h}시간`;
}

function updateBatteryUi() {
  const pills = [$('slideBatteryPill'), $('magBatteryPill')].filter(Boolean);
  const showClock = Boolean(slideOpts.showClock !== false);
  const validBat = isValidBatteryReading(deviceBatteryObj);
  batteryZeroBlocked = Boolean(batterySupported && deviceBatteryObj && !validBat);
  const showBat = Boolean(slideOpts.showBattery !== false && batterySupported && validBat);

  if (!showClock && !showBat) {
    pills.forEach(p => { p.style.display = 'none'; });
    document.body.classList.remove('bat-critical');
    return;
  }

  const clockTxt = formatKoreanClockShort(new Date());
  let pct = 100;
  let charging = false;
  let isLow = false;
  let isWarn = false;

  if (showBat) {
    pct = Math.round(Math.max(0.01, Math.min(1, Number(deviceBatteryObj.level))) * 100);
    charging = Boolean(deviceBatteryObj.charging);
    isLow = !charging && pct <= 20;
    isWarn = !charging && pct > 20 && pct <= 30;
  }

  document.body.classList.toggle('bat-critical', isLow);

  pills.forEach(pill => {
    pill.style.display = 'inline-flex';
    pill.classList.toggle('is-charging', showBat && charging);
    pill.classList.toggle('is-warn', showBat && isWarn);
    pill.classList.toggle('is-low', showBat && isLow);

    const clockEl = pill.querySelector('.clock-part');
    const sepEl = pill.querySelector('.status-sep');
    const batPart = pill.querySelector('.bat-part');

    if (clockEl) {
      clockEl.style.display = showClock ? 'inline' : 'none';
      clockEl.textContent = clockTxt;
    }
    if (sepEl) {
      sepEl.style.display = (showClock && showBat) ? 'inline-block' : 'none';
    }
    if (batPart) {
      batPart.style.display = showBat ? 'inline-flex' : 'none';
      if (showBat) {
        const fill = batPart.querySelector('.bat-fill');
        const pctEl = batPart.querySelector('.bat-pct');
        if (fill) fill.style.width = `${Math.max(8, pct)}%`;
        if (pctEl) pctEl.textContent = isLow ? `${pct}% 충전` : `${pct}%`;
      }
    }
  });

  // 실제 유효 잔량(1%~15%)이 미충전 상태일 때만 10분마다 1회 충전 알림 토스트 (0% 가짜값 제외)
  if (showBat && !charging && pct >= 1 && pct <= 15 && (Date.now() - lastLowBatteryToastTs) > 10 * 60 * 1000) {
    lastLowBatteryToastTs = Date.now();
    showToast(`🔋 배터리 잔량 ${pct}%! 충전기 연결을 확인해 주세요.`);
  }
}

function showBatteryDetailToast() {
  const parts = [`🕒 ${formatKoreanDateTimeFull(new Date())}`];

  if (slideOpts.showBattery !== false) {
    if (batterySupported && isValidBatteryReading(deviceBatteryObj)) {
      const pct = Math.round(Math.max(0.01, Math.min(1, Number(deviceBatteryObj.level))) * 100);
      const charging = Boolean(deviceBatteryObj.charging);
      if (charging) {
        if (pct >= 100) {
          parts.push('⚡ 충전 완료 100%');
        } else {
          const rem = formatBatteryMinutes(deviceBatteryObj.chargingTime);
          parts.push(`⚡ 충전 중 ${pct}%${rem ? ` (완충 ${rem})` : ''}`);
        }
      } else {
        const rem = formatBatteryMinutes(deviceBatteryObj.dischargingTime);
        parts.push(`🔋 배터리 ${pct}%${rem ? ` (잔여 ${rem})` : ''}`);
      }
    } else if (batteryZeroBlocked) {
      parts.push('🔋 이 기기/브라우저에서 배터리 수치 제공이 제한됨 (크롬 앱 사용 권장)');
    }
  }
  showToast(parts.join(' · '));
}

function attachBatteryObj(bat) {
  if (!bat) return;
  const isNewObj = (deviceBatteryObj !== bat);
  deviceBatteryObj = bat;
  batterySupported = true;
  updateBatteryUi();

  if (isNewObj) {
    bat.addEventListener('levelchange', updateBatteryUi);
    bat.addEventListener('chargingchange', () => {
      updateBatteryUi();
      if (slideOpts.showBattery !== false && isValidBatteryReading(bat)) {
        const pct = Math.round((Number(bat.level) || 0) * 100);
        showToast(bat.charging ? `⚡ 충전기 연결됨 (${pct}%)` : `🔋 충전기 분리됨 (${pct}%)`);
      }
    });
  }
}

function queryBatterySafe() {
  if (typeof navigator === 'undefined' || typeof navigator.getBattery !== 'function') {
    batterySupported = false;
    updateBatteryUi();
    return;
  }
  navigator.getBattery().then(bat => {
    attachBatteryObj(bat);
  }).catch(() => {
    batterySupported = false;
    updateBatteryUi();
  });
}

function initBatteryMonitor() {
  // 실시간 시계는 배터리 API 지원 여부와 무관하게 항상 10초 주기 갱신
  updateBatteryUi();
  clearInterval(statusClockTimer);
  statusClockTimer = setInterval(updateBatteryUi, 10 * 1000);

  queryBatterySafe();

  // 일부 삼성 태블릿에서 초기 getBattery()가 0으로 먼저 응답하는 지연 현상 보완 (3초·10초 후 재조회)
  setTimeout(() => {
    if (!isValidBatteryReading(deviceBatteryObj)) queryBatterySafe();
  }, 3000);
  setTimeout(() => {
    if (!isValidBatteryReading(deviceBatteryObj)) queryBatterySafe();
  }, 10000);
}

(function bindBatteryEvents() {
  const sp = $('slideBatteryPill');
  if (sp) sp.onclick = e => { e.stopPropagation(); showBatteryDetailToast(); };
  const mp = $('magBatteryPill');
  if (mp) mp.onclick = e => { e.stopPropagation(); showBatteryDetailToast(); };
})();
