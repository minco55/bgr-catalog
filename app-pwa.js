/* 봉금리리 v18 · app-pwa.js — 바탕화면 바로가기(PWA) 원터치 앱 설치 & 브라우저별 안내 */
'use strict';

let deferredInstallPrompt = null;
const PWA_DISMISS_KEY = 'bgr_pwa_banner_dismiss_ts';

function isRunningAsInstalledApp() {
  return Boolean(
    (window.matchMedia && (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    )) ||
    window.navigator.standalone === true
  );
}

function detectInstallPlatform() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isEdge = /Edg\//i.test(ua);
  if (isIOS) return 'ios';
  if (isSamsung) return 'samsung';
  if (isAndroid) return 'android_chrome';
  if (isEdge) return 'desktop_edge';
  return 'desktop_chrome';
}

function isBannerDismissedRecently() {
  try {
    const ts = Number(localStorage.getItem(PWA_DISMISS_KEY) || 0);
    return ts > 0 && (Date.now() - ts) < 24 * 60 * 60 * 1000;
  } catch (_) {
    return false;
  }
}

function updatePwaInstallUi() {
  const installed = isRunningAsInstalledApp();
  const canDirect = Boolean(deferredInstallPrompt && !installed);
  const magBtn = $('magInstallAppBtn');
  const optBtn = $('optInstallAppBtn');
  const optStatus = $('optPwaStatus');
  const banner = $('pwaInstallBanner');

  if (installed) {
    if (magBtn) {
      magBtn.textContent = '✅ 바탕화면 앱 실행 중';
      magBtn.style.opacity = '0.75';
    }
    if (optBtn) {
      optBtn.textContent = '✅ 설치 완료';
      optBtn.disabled = true;
    }
    if (optStatus) optStatus.textContent = '현재 바탕화면 전용 앱(전체화면)으로 실행 중입니다.';
    if (banner) banner.classList.remove('show');
    return;
  }

  if (magBtn) {
    magBtn.textContent = canDirect ? '📲 바탕화면 앱 바로 설치' : '📲 바탕화면 앱 설치 방법';
    magBtn.style.opacity = '1';
  }
  if (optBtn) {
    optBtn.disabled = false;
    optBtn.textContent = canDirect ? '📲 지금 바로 설치' : '📲 설치 방법 보기';
  }
  if (optStatus) {
    optStatus.textContent = canDirect
      ? '원터치 설치 준비 완료! 버튼을 누르면 바탕화면에 앱 아이콘이 생성됩니다.'
      : '버튼을 누르면 현재 기기에 맞는 바탕화면 설치 안내가 열립니다.';
  }

  // 웹 브라우저로 접속했고 단품 QR 모드가 아니며 최근에 닫지 않았으면 하단 원터치 배너 노출
  if (banner) {
    const showBanner = Boolean(!installed && !singleMode.active && !isBannerDismissedRecently() && canDirect);
    banner.classList.toggle('show', showBanner);
  }
}

function buildInstallGuideHtml() {
  const pf = detectInstallPlatform();
  const cards = [
    {
      id: 'android_chrome',
      title: '📱 갤럭시탭 · 안드로이드 (크롬 Chrome)',
      body: '1) 오른쪽 위 <strong>점 3개(⋮)</strong> 메뉴 터치<br>2) <strong>[홈 화면에 추가]</strong> 또는 <strong>[앱 설치]</strong> 선택 → <strong>[설치]</strong>'
    },
    {
      id: 'samsung',
      title: '🌐 갤럭시탭 · 안드로이드 (삼성 인터넷)',
      body: '1) 주소창 오른쪽 <strong>다운로드(↓)</strong> 아이콘 또는 우측 하단 <strong>줄 3개(≡)</strong> 메뉴 터치<br>2) <strong>[현재 페이지 추가]</strong> → <strong>[홈 화면]</strong> 선택'
    },
    {
      id: 'ios',
      title: '🍎 아이폰 · 아이패드 (Safari)',
      body: '1) 브라우저 하단(또는 상단) <strong>공유 버튼(□↑)</strong> 터치<br>2) 아래로 내려 <strong>[홈 화면에 추가]</strong> 선택 → 오른쪽 위 <strong>[추가]</strong>'
    },
    {
      id: 'desktop_chrome',
      title: '💻 PC (크롬 · 엣지)',
      body: '1) 주소창 오른쪽 끝의 <strong>앱 설치 아이콘(모니터+↓)</strong> 클릭<br>2) 또는 우측 상단 메뉴(⋮) → <strong>[전송, 저장 및 공유] → [앱으로 페이지 설치]</strong>'
    }
  ];

  // 현재 사용 중인 기기 안내를 맨 위로 강조 배치
  const matchKey = pf === 'desktop_edge' ? 'desktop_chrome' : pf;
  cards.sort((a, b) => (a.id === matchKey ? -1 : b.id === matchKey ? 1 : 0));

  return cards.map((c, idx) => `
    <div class="install-guide-card ${idx === 0 ? 'highlight' : ''}">
      <strong>${c.title}${idx === 0 ? ' (현재 기기)' : ''}</strong>
      <div>${c.body}</div>
    </div>
  `).join('');
}

function openInstallGuideModal() {
  const installed = isRunningAsInstalledApp();
  const canDirect = Boolean(deferredInstallPrompt && !installed);
  $('installDirectWrap').style.display = canDirect ? 'block' : 'none';
  $('installAlreadyWrap').style.display = installed ? 'block' : 'none';
  $('installGuideBody').innerHTML = buildInstallGuideHtml();
  $('installModal').classList.add('open');
}

async function triggerPwaInstall() {
  if (isRunningAsInstalledApp()) {
    showToast('✅ 이미 바탕화면 전용 앱으로 실행 중입니다.');
    return;
  }

  if (deferredInstallPrompt) {
    try {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      updatePwaInstallUi();
      if (choice && choice.outcome === 'accepted') {
        $('installModal').classList.remove('open');
        showToast('📲 바탕화면에 봉금리리 앱을 설치하고 있습니다!');
      } else {
        showToast('설치를 취소했습니다. 언제든 ☰ 메뉴에서 다시 설치할 수 있습니다.');
      }
      return;
    } catch (_) {
      deferredInstallPrompt = null;
      updatePwaInstallUi();
    }
  }

  // 자동 설치 팝업이 지원되지 않거나 이미 한 번 닫은 경우 기기별 2단계 안내 모달 표시
  openInstallGuideModal();
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updatePwaInstallUi();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  $('installModal').classList.remove('open');
  updatePwaInstallUi();
  showToast('🎉 봉금리리 바로가기 앱이 바탕화면에 설치되었습니다!');
});

(function bindPwaInstallEvents() {
  const magBtn = $('magInstallAppBtn');
  if (magBtn) magBtn.onclick = triggerPwaInstall;

  const optBtn = $('optInstallAppBtn');
  if (optBtn) optBtn.onclick = () => {
    $('optModal').classList.remove('open');
    triggerPwaInstall();
  };

  const modalDirectBtn = $('installModalDirectBtn');
  if (modalDirectBtn) modalDirectBtn.onclick = triggerPwaInstall;

  const bannerAction = $('pwaBannerActionBtn');
  if (bannerAction) bannerAction.onclick = triggerPwaInstall;

  const bannerClose = $('pwaBannerCloseBtn');
  if (bannerClose) bannerClose.onclick = () => {
    try { localStorage.setItem(PWA_DISMISS_KEY, String(Date.now())); } catch (_) {}
    $('pwaInstallBanner').classList.remove('show');
  };

  updatePwaInstallUi();
})();
