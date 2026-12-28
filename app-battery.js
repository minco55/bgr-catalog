/* 봉금리리 v21 · app-battery.js — 전체화면 태블릿(레노버·갤럭시탭) 실시간 시계 & 배터리 현황 표시 */
'use strict';

let deviceBatteryObj = null;
let batterySupported = false;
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

function getBatteryShortLabel() {
  if (!batterySupported || !deviceBatteryObj) return '';
  const pct = Math.round(Math.max(0, Math.min(1, Number(deviceBatteryObj.level) || 0)) * 100);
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
  const showBat = Boolean(slideOpts.showBattery !== false && batterySupported && deviceBatteryObj);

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
    pct = Math.round(Math.max(0, Math.min(1, Number(deviceBatteryObj.level) || 0)) * 100);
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

  // 15% 이하 미충전 상태일 때 10분마다 1회 충전 알림 토스트
  if (showBat && !charging && pct <= 15 && (Date.now() - lastLowBatteryToastTs) > 10 * 60 * 1000) {
    lastLowBatteryToastTs = Date.now();
    showToast(`🔋 배터리 잔량 ${pct}%! 충전기 연결을 확인해 주세요.`);
  }
}

function showBatteryDetailToast() {
  const parts = [`🕒 ${formatKoreanDateTimeFull(new Date())}`];

  if (batterySupported && deviceBatteryObj && slideOpts.showBattery !== false) {
    const pct = Math.round(Math.max(0, Math.min(1, Number(deviceBatteryObj.level) || 0)) * 100);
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
  }
  showToast(parts.join(' · '));
}

function initBatteryMonitor() {
  // 실시간 시계는 브라우저 배터리 API 지원 여부와 관계없이 항상 동작 (10초 주기 갱신)
  updateBatteryUi();
  clearInterval(statusClockTimer);
  statusClockTimer = setInterval(updateBatteryUi, 10 * 1000);

  if (typeof navigator === 'undefined' || typeof navigator.getBattery !== 'function') {
    batterySupported = false;
    updateBatteryUi();
    return;
  }

  navigator.getBattery().then(bat => {
    deviceBatteryObj = bat;
    batterySupported = true;
    updateBatteryUi();

    bat.addEventListener('levelchange', updateBatteryUi);
    bat.addEventListener('chargingchange', () => {
      updateBatteryUi();
      if (slideOpts.showBattery !== false) {
        const pct = Math.round((Number(bat.level) || 0) * 100);
        showToast(bat.charging ? `⚡ 충전기 연결됨 (${pct}%)` : `🔋 충전기 분리됨 (${pct}%)`);
      }
    });
  }).catch(() => {
    batterySupported = false;
    updateBatteryUi();
  });
}

(function bindBatteryEvents() {
  const sp = $('slideBatteryPill');
  if (sp) sp.onclick = e => { e.stopPropagation(); showBatteryDetailToast(); };
  const mp = $('magBatteryPill');
  if (mp) mp.onclick = e => { e.stopPropagation(); showBatteryDetailToast(); };
})();
