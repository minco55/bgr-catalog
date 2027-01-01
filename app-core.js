/* 봉금리리 v28 · app-core.js — 전역 상태 · 포맷터 · 보석태그 추출 · 주얼리 필터 · 연결/설정 로드 */
'use strict';

const APP_BUILD_VER = 28;
const PAGE_SIZE = 24;
const IMG_CACHE_NAME = 'bgr-img-v1';
const AUTO_CACHE_LIMIT = 30;

let conn = { url: '', key: '', padMode: false };
let singleMode = { active: false, pid: '', ask: false };
let settings = null;
let prices = null;
let allItems = [];
let adItems = [];
let lookbookItems = [];
let compareSet = new Set();
let prevImgMap = new Map();
let filteredItems = [];
let renderedCount = 0;
let isVip = false;
let currentVipPin = '';
let wishlist = new Set();

// 필터 상태
let selCat = '';
let onlyNew = false;
let onlyBest = false;
let selMetal = '';
let weightRange = '';
let selGem = '';
let includeOrderable = false;

// 슬라이드쇼 상태 (신상 30%·BEST 30% + 안내 화보 12초 + 유튜브 광고 15초 + 사운드/BGM + 주얼리 전용 필터)
let slideOpts = { ver: 28, sec: 8, interludeSec: 12, showNaverSlide: true, showKakaoSlide: true, naverStoreUrl: '', adSec: 15, adEvery: 15, lbEvery: 10, soundMode: 'all', volume: 55, adVolRatio: 0.5, bgmSource: 'adfree', bgmRotateMin: 30, bgmTimeMood: true, burnInProtect: true, offHoursBlackout: true, autoRefreshMode: 'preopen', autoUpdateCheck: true, showClock: true, showBattery: true, jewelryOnly: true, photoFit: 'smart', order: 'smart', cat: '', filter: 'all', includeOrder: false };
let excludedCats = null; // null이면 자동 주얼리 판별 사용, Set이면 사용자 맞춤 제외 품목
let hiddenIds = new Set();
let badImgSessionSet = new Set();
let slideSkipStreak = 0;
let slidePool = [];
let slideIdx = 0;
let adIdx = 0;
let currentSlideItem = null;
let slideHistory = [];
let slideHistoryPos = -1;
let pinnedSlideItemId = '';
let slideSwipeSuppressClick = false;
let slideCountSinceInterlude = 0;
let interludePageIdx = 0;
let slideCountSinceAd = 0;
let slideCountSinceLb = 0;
let lbIdx = 0;

// 유튜브 플레이어 & 오디오 상태
let ytApiReady = Boolean(window.YT && window.YT.Player);
let adPlayer = null;
let bgmPlayer = null;
let bgmAudioEl = null;
let bgmAudioPausedAt = 0;
let bgmAudioLoadTimer = null;
let bgmAudioFallbackIdx = 0;
let bgmVideoId = '';
let bgmPlaylist = [];
let bgmIdx = 0;
let bgmRotateTimer = null;
let bgmWatcherInterval = null;
let bgmLastSwitchTs = 0;
let bgmCurrentPeriod = ''; // 'morning' | 'afternoon' | 'all' | 'custom'
let bgmPendingSwitch = false;
let bgmAwaitingFadeIn = false;
let bgmFadeInFallbackTimer = null;
let bgmErrStreak = 0;

// 봉금리리 100% 무광고 24시간 공영·후원 클래식/재즈/라운지 스트림 (광고 0% · 유튜브 프리미엄 불필요)
const ADFREE_BGM_PLAYLIST = [
  {
    id: 'radio_swiss_classic',
    type: 'stream',
    url: 'https://stream.srg-ssr.ch/m/rsc_de/mp3_128',
    fallbacks: ['https://stream.srg-ssr.ch/m/rsc_de/aacp_96'],
    label: '스위스 국영 클래식 (무광고)',
    mood: 'both'
  },
  {
    id: 'rp_mellow',
    type: 'stream',
    url: 'https://stream.radioparadise.com/mellow-128',
    fallbacks: ['https://stream.radioparadise.com/mellow-320'],
    label: '멜로우 어쿠스틱 라운지 (무광고)',
    mood: 'morning'
  },
  {
    id: 'somafm_gsclassic',
    type: 'stream',
    url: 'https://ice1.somafm.com/gsclassic-128-mp3',
    fallbacks: ['https://ice2.somafm.com/gsclassic-128-mp3', 'https://ice4.somafm.com/gsclassic-128-mp3'],
    label: '부티크 모닝 칠아웃 (무광고)',
    mood: 'morning'
  },
  {
    id: 'radio_swiss_jazz',
    type: 'stream',
    url: 'https://stream.srg-ssr.ch/m/rsj/mp3_128',
    fallbacks: ['https://stream.srg-ssr.ch/m/rsj/aacp_96'],
    label: '스위스 국영 재즈·보사노바 (무광고)',
    mood: 'both'
  },
  {
    id: 'somafm_groovesalad',
    type: 'stream',
    url: 'https://ice1.somafm.com/groovesalad-128-mp3',
    fallbacks: ['https://ice2.somafm.com/groovesalad-128-mp3', 'https://ice4.somafm.com/groovesalad-128-mp3'],
    label: '호텔 로비 라운지 (무광고)',
    mood: 'afternoon'
  },
  {
    id: 'somafm_illstreet',
    type: 'stream',
    url: 'https://ice1.somafm.com/illstreet-128-mp3',
    fallbacks: ['https://ice2.somafm.com/illstreet-128-mp3', 'https://ice4.somafm.com/illstreet-128-mp3'],
    label: '빈티지 칵테일 재즈 (무광고)',
    mood: 'afternoon'
  }
];

// 기존 유튜브 BGM 리스트 (유튜브 프리미엄 로그인 환경용)
const DEFAULT_BGM_PLAYLIST = [
  { id: 'Yym65c-KVpI', label: '비엔나 모닝 클래식 왈츠', mood: 'morning' },
  { id: 'G6gRMc6v0mI', label: '산뜻한 보사노바 카페', mood: 'morning' },
  { id: 'QA9FpizKFeU', label: '파리 부티크 프렌치 연주', mood: 'morning' },
  { id: 'fSvi8PdwxhA', label: '호텔 로비 피아노·현악', mood: 'both' },
  { id: 'OSFiM2Hxds0', label: '부드러운 재즈 기타', mood: 'afternoon' },
  { id: 'nmZ1_rg9zG4', label: '클래식 첼로 명곡', mood: 'afternoon' },
  { id: 'UNll41WfYyY', label: '파리 호텔 로비 재즈 피아노', mood: 'afternoon' }
];
const KNOWN_BGM_LABELS = Object.fromEntries(DEFAULT_BGM_PLAYLIST.map(x => [x.id, x.label]));
let userAudioUnlocked = false;
let isAdPlaying = false;
let pendingAdPlay = null;
let adFadeOutTimer = null;
let adFallbackShowTimer = null;
let bgmFadeRaf = null;
let adFadeRaf = null;
let slideTimer = null;
let idleTimer = null;
let wakeLock = null;
let cacheAbort = false;
let isCachingNow = false;
let isAppExited = false;
let priceRefreshTimer = null;
let catalogRefreshTimer = null;

const $ = id => document.getElementById(id);

function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.remove('show'), 2800);
}

function makeQrSvg(text, cellSize = 4) {
  if (!window.qrcode || !text) return '';
  const qr = window.qrcode(0, 'L');
  qr.addData(String(text));
  qr.make();
  return qr.createSvgTag(cellSize, 2);
}

function fmtNum(n) {
  const v = Number(n) || 0;
  return v ? v.toLocaleString('ko-KR') : '-';
}

function fmtDon(don) {
  const v = Number(don) || 0;
  return v > 0 ? `${Number(v.toFixed(2))}돈` : '';
}

function fmtSoldDate(raw, short = false) {
  const s = String(raw || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return short ? s.slice(2).replace(/-/g, '.') : s.replace(/-/g, '.');
}

function getSoldDateLabel(it, short = false) {
  if (!it || it[3] > 0 || !it[16]) return '';
  const mode = String((settings && settings.features && settings.features.soldDateMode) || 'ON').toUpperCase();
  if (mode === 'OFF') return '';
  if (mode === 'VIP' && !isVip) return '';
  return fmtSoldDate(it[16], short);
}

function fmtProductId(id) {
  return `NO. ${String(id || '').trim()}`;
}


// ==================== 랩다이아 · 모이사나이트 · 스왈진주 등 보석/소재 자동 추출 ====================
const GEM_SYNONYM_RULES = [
  { label: '랩다이아', keys: ['랩다이아몬드', '랩다이아', '랩그로운', 'labdiamond', 'labgrown', '랩다이'] },
  { label: '모이사나이트', keys: ['모이사나이트', '모이사나', '모이사', 'moissanite'] },
  { label: '스왈진주', keys: ['스왈진주', '스와로브스키', '스왈로브스키', 'swarovski', '스왈'] },
  { label: '천연진주', keys: ['천연진주', '해수진주', '아코야진주', '아코야', '남양진주', '타히티진주'] },
  { label: '담수진주', keys: ['담수진주', '담수'] },
  { label: '천연다이아', keys: ['천연다이아몬드', '천연다이아'] },
  { label: '청다이아', keys: ['청다이아', '블루다이아'] },
  { label: '꼬냑다이아', keys: ['꼬냑다이아', '브라운다이아'] },
  { label: '블랙다이아', keys: ['블랙다이아'] },
  { label: '그린다이아', keys: ['그린다이아'] },
  { label: '루비', keys: ['루비', 'ruby'] },
  { label: '사파이어', keys: ['사파이어', 'sapphire'] },
  { label: '에메랄드', keys: ['에메랄드', 'emerald'] },
  { label: '오닉스', keys: ['오닉스', 'onyx'] },
  { label: '자개', keys: ['자개', '마더오브펄'] },
  { label: '말라카이트', keys: ['말라카이트', '공작석'] },
  { label: '커넬리언', keys: ['커넬리언', '카넬리언', '홍옥수'] },
  { label: '터키석', keys: ['터키석', '터콰이즈'] }
];

const SPECIAL_GEM_SET = new Set(['랩다이아', '모이사나이트', '천연다이아', '스왈진주', '천연진주', '담수진주']);

function enrichItemGemTags(it) {
  if (!it) return;
  const found = new Set(Array.isArray(it[11]) ? it[11].filter(Boolean) : []);
  // 제품이름(it[1] - 내부 분석 전용, 화면 비노출), 금속(it[4]), 스톤(it[6]), 기존태그(it[11])에서 띄어쓰기 무시하고 탐지
  const rawCombined = `${it[1] || ''} ${it[4] || ''} ${it[6] || ''} ${[...found].join(' ')}`;
  const compact = rawCombined.toLowerCase().replace(/\s+/g, '');

  for (const rule of GEM_SYNONYM_RULES) {
    if (rule.keys.some(k => compact.includes(k))) {
      found.add(rule.label);
    }
  }

  // 일반 '다이아'는 랩다이아·천연다이아·유색다이아가 없을 때만 추가 (중복 혼동 방지)
  const hasSpecificDia = [...found].some(t => t.includes('다이아'));
  if (!hasSpecificDia && (compact.includes('다이아') || compact.includes('diamond'))) {
    found.add('다이아');
  }

  // 일반 '진주'는 스왈진주·천연진주·담수진주가 없을 때만 추가
  const hasSpecificPearl = [...found].some(t => t.includes('진주'));
  if (!hasSpecificPearl && (compact.includes('진주') || compact.includes('pearl'))) {
    found.add('진주');
  }

  // 전시설정 시트의 사용자 지정 허용 키워드도 공백 무시하고 매칭
  const customKws = (settings && settings.allowedKeywords) || [];
  for (const kw of customKws) {
    const ck = String(kw || '').trim();
    if (!ck) continue;
    const ckCompact = ck.toLowerCase().replace(/\s+/g, '');
    if (ckCompact && compact.includes(ckCompact)) {
      if (ck === '다이아' && [...found].some(t => t.includes('다이아'))) continue;
      if (ck === '진주' && [...found].some(t => t.includes('진주'))) continue;
      found.add(ck);
    }
  }

  // 랩다이아·모이사나이트·스왈진주 등 핵심 키워드를 맨 앞으로 정렬
  const priority = ['랩다이아', '모이사나이트', '천연다이아', '스왈진주', '천연진주', '담수진주', '다이아'];
  it[11] = [...found].sort((a, b) => {
    const pa = priority.indexOf(a);
    const pb = priority.indexOf(b);
    return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
  });
}

function renderGemBadge(tag, dark = false) {
  const isSpec = SPECIAL_GEM_SET.has(tag);
  let icon = '#';
  if (tag.includes('랩다이아') || tag.includes('다이아')) icon = '💎 ';
  else if (tag.includes('모이사')) icon = '✨ ';
  else if (tag.includes('진주')) icon = '🦪 ';
  else if (['루비', '사파이어', '에메랄드'].includes(tag)) icon = '♦ ';
  const cls = (dark ? 'badge badge-gem-dark' : 'badge badge-gem-light') + (isSpec ? ' special-gem' : '');
  return `<span class="${cls}">${icon}${escapeHtml(tag)}</span>`;
}

function renderNewBadge(large = false) {
  return `<span class="badge ${large ? 'badge-lg ' : ''}badge-new"><span class="sparkle-star">✦</span> ${large ? 'NEW 신상품' : 'NEW'}</span>`;
}

function renderBestBadge(large = false) {
  return `<span class="badge ${large ? 'badge-lg ' : ''}badge-best"><span class="sparkle-star">★</span> ${large ? 'BEST 인기상품' : 'BEST'}</span>`;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}


// ==================== 주얼리 제품 전용 자동 판별 필터 ====================
const NON_JEWELRY_CAT_KEYWORDS = [
  '케이스', '포장', '박스', '상자', '쇼핑백', '파우치', '부자재', '부속', '소모품',
  '수리', '수선', 'a/s', 'as', '공임', '세공', '매입', '고금', '기타', '잡화',
  '사은품', '증정', '보증서', '감정서', '증서', '라벨', '결제', '차액', '배송', '택배',
  '트레이', '거치대', '진열', '샘플', '메모', '영수증', '시세', '서비스', '할인', '쿠폰',
  '미분류', '안내', '공지', '테스트'
];
const NON_JEWELRY_CODE_KEYWORDS = [
  '케이스', '쇼핑백', '파우치', '보증서', '감정서', '영수증', '수리', '수선',
  '고금', '매입', '택배', '배송', '포장', '부자재', '사은품', '차액', '결제', '테스트', '샘플'
];
const BAD_IMG_URL_KEYWORDS = ['no_image', 'noimage', 'no-image', 'placeholder', 'default_img', 'blank.', 'empty.'];

function isNonJewelryCategoryName(cat) {
  const s = String(cat || '').trim().toLowerCase();
  if (!s) return true;
  return NON_JEWELRY_CAT_KEYWORDS.some(k => s.includes(k));
}

function isCategoryExcluded(cat) {
  const c = String(cat || '').trim();
  if (excludedCats instanceof Set) {
    return excludedCats.has(c || '(미분류)');
  }
  if (!slideOpts.jewelryOnly) return false;
  return isNonJewelryCategoryName(c);
}

function isJewelryProduct(it, forSlide = false) {
  if (!it || !it[0]) return false;
  const id = String(it[0]);
  if (hiddenIds.has(id)) return false;
  if (forSlide && Number(it[17]) === 1) return false;
  if (forSlide && badImgSessionSet.has(id)) return false;

  const imgUrl = String(it[7] || '').trim();
  if (!imgUrl) return false;
  const urlLow = imgUrl.toLowerCase();
  if (BAD_IMG_URL_KEYWORDS.some(k => urlLow.includes(k))) return false;

  if (isCategoryExcluded(it[2])) return false;

  if (slideOpts.jewelryOnly) {
    const codeLow = String(it[1] || '').trim().toLowerCase();
    if (NON_JEWELRY_CODE_KEYWORDS.some(k => codeLow.includes(k))) return false;

    // 금속구성·중량(돈)·스톤구성이 모두 비어 있는 무스펙 항목(메모·안내판·부자재 등) 제외
    const hasMetal = Boolean(String(it[4] || '').trim());
    const hasDon = Number(it[5]) > 0;
    const hasStone = Boolean(String(it[6] || '').trim());
    if (!hasMetal && !hasDon && !hasStone) return false;
  }
  return true;
}

function saveFilterPrefs() {
  localStorage.setItem('bgr_hidden_ids', JSON.stringify([...hiddenIds]));
  if (excludedCats instanceof Set) {
    localStorage.setItem('bgr_excluded_cats', JSON.stringify([...excludedCats]));
  } else {
    localStorage.removeItem('bgr_excluded_cats');
  }
}

async function syncHiddenToSheet(pid, status, imgUrl = '') {
  if (!isVip || !currentVipPin || !conn.url || !conn.key) return;
  try {
    const qs = new URLSearchParams({
      api: 'setHidden',
      k: conn.key,
      vipPin: currentVipPin,
      pid: String(pid),
      status: status,
      img: String(imgUrl || '')
    });
    await fetch(`${conn.url}?${qs.toString()}`);
  } catch (_) {}
}

function hideProductForever(it) {
  if (!it || !it[0]) return;
  const id = String(it[0]);
  hiddenIds.add(id);
  wishlist.delete(id);
  $('wishCount').textContent = wishlist.size;
  saveFilterPrefs();
  syncHiddenToSheet(id, 'ON', it[7] || '');
  showToast(`🚫 ${fmtProductId(id)} 사진을 숨겼습니다. (구글시트 [숨김목록]에도 자동 저장)`);
  applyFilters();
  if ($('slideshowView').classList.contains('active')) {
    buildSlidePool();
    showNextSlide();
  }
}

function getKakaoChatUrl() {
  const base = ((settings && settings.kakaoUrl) || 'https://pf.kakao.com/_fxcGvX').replace(/\/+$/, '');
  return base.endsWith('/chat') ? base : (base + '/chat');
}

const DEFAULT_NAVER_PLACE_URL = 'https://naver.me/xnhZq3O0';

function getNaverStoreUrl() {
  const custom = String(slideOpts.naverStoreUrl || '').trim();
  if (custom) return /^https?:\/\//i.test(custom) ? custom : ('https://' + custom);
  const sheetUrl = String((settings && (settings.naverPlaceUrl || settings.naverStoreUrl || settings.smartstoreUrl)) || '').trim();
  if (sheetUrl) return /^https?:\/\//i.test(sheetUrl) ? sheetUrl : ('https://' + sheetUrl);
  return DEFAULT_NAVER_PLACE_URL;
}

function buildInquiryText(it) {
  const specs = [it[2], it[4], fmtDon(it[5])].filter(Boolean).join(' · ');
  return `[봉금리리 제품 문의] 제품번호 ${fmtProductId(it[0])}${specs ? ' (' + specs + ')' : ''} 가격 및 제작 문의드립니다.`;
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
  return ok;
}

function buildSingleProductUrl(pid, ask = false) {
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ u: conn.url, k: conn.key, p: String(pid), a: ask ? 1 : 0 }))));
  return `${location.origin}${location.pathname}#p=${payload}`;
}

// ==================== 전체화면 제어 ====================
function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function updateFullscreenButtons() {
  const txt = isFullscreen() ? '✕ 전체화면 해제' : '⛶ 전체화면';
  $('slideFullscreenBtn').textContent = txt;
  $('magFullscreenBtn').textContent = txt;
}

async function toggleFullscreen() {
  try {
    if (!isFullscreen()) {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    }
  } catch (_) {
    showToast('브라우저 메뉴에서 [홈 화면에 추가]로 실행하면 완전 전체화면이 됩니다.');
  }
  updateFullscreenButtons();
}

document.addEventListener('fullscreenchange', updateFullscreenButtons);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);

// ==================== 연결 정보 로드 (단품 QR #p= 우선 -> localStorage) ====================
function loadConnection() {
  if (location.hash && location.hash.startsWith('#p=')) {
    try {
      const json = decodeURIComponent(escape(atob(location.hash.slice(3))));
      const parsed = JSON.parse(json);
      if (parsed.u && parsed.k && parsed.p) {
        conn = { url: parsed.u, key: parsed.k, padMode: false };
        singleMode = { active: true, pid: String(parsed.p), ask: Boolean(parsed.a) };
        return true;
      }
    } catch (_) {}
  }
  try {
    const saved = JSON.parse(localStorage.getItem('bgr_conn') || 'null');
    if (saved && saved.url && saved.key) {
      conn = saved;
      return true;
    }
  } catch (_) {}
  return false;
}

function loadSlideOpts() {
  try {
    const saved = JSON.parse(localStorage.getItem('bgr_slide_opts') || 'null');
    if (saved) {
      Object.assign(slideOpts, saved);
      if ((Number(saved.ver) || 0) < 13) {
        if (slideOpts.order === 'random') slideOpts.order = 'smart';
        if (Number(slideOpts.adEvery) > 0 && Number(slideOpts.adEvery) < 12) slideOpts.adEvery = 15;
        if (!slideOpts.adVolRatio) slideOpts.adVolRatio = 0.5;
        if (slideOpts.bgmRotateMin === undefined || slideOpts.bgmRotateMin === 60) slideOpts.bgmRotateMin = 30;
        if (slideOpts.bgmSource === undefined) slideOpts.bgmSource = 'adfree';
    if (slideOpts.bgmTimeMood === undefined) slideOpts.bgmTimeMood = true;
    if (slideOpts.burnInProtect === undefined) slideOpts.burnInProtect = true;
    if (slideOpts.offHoursBlackout === undefined) slideOpts.offHoursBlackout = true;
    if (slideOpts.showClock === undefined) slideOpts.showClock = true;
    if (slideOpts.showBattery === undefined) slideOpts.showBattery = true;
    if (slideOpts.autoRefreshMode === undefined) slideOpts.autoRefreshMode = 'preopen';
    if (slideOpts.autoUpdateCheck === undefined) slideOpts.autoUpdateCheck = true;
        slideOpts.ver = 13;
        localStorage.setItem('bgr_slide_opts', JSON.stringify(slideOpts));
      }
    }
    if (!slideOpts.interludeSec) slideOpts.interludeSec = 12;
    if (!slideOpts.adSec) slideOpts.adSec = 15;
    if (slideOpts.adEvery === undefined || slideOpts.adEvery === null) slideOpts.adEvery = 15;
    if (!slideOpts.soundMode) slideOpts.soundMode = 'all';
    if (!slideOpts.volume) slideOpts.volume = 55;
    if (!slideOpts.adVolRatio) slideOpts.adVolRatio = 0.5;
    if (slideOpts.lbEvery === undefined || slideOpts.lbEvery === null) slideOpts.lbEvery = 10;
    if (slideOpts.bgmRotateMin === undefined || slideOpts.bgmRotateMin === null) slideOpts.bgmRotateMin = 30;
    if (slideOpts.bgmTimeMood === undefined) slideOpts.bgmTimeMood = true;
    if (slideOpts.jewelryOnly === undefined) slideOpts.jewelryOnly = true;
    if (!slideOpts.photoFit) slideOpts.photoFit = 'smart';
    if (!slideOpts.order) slideOpts.order = 'smart';
    if (slideOpts.showNaverSlide === undefined) slideOpts.showNaverSlide = true;
    if (slideOpts.showKakaoSlide === undefined) slideOpts.showKakaoSlide = true;
    if (typeof slideOpts.naverStoreUrl !== 'string') slideOpts.naverStoreUrl = '';
  } catch (_) {}
  try {
    const h = JSON.parse(localStorage.getItem('bgr_hidden_ids') || '[]');
    if (Array.isArray(h)) hiddenIds = new Set(h.map(String));
  } catch (_) {}
  try {
    const ec = JSON.parse(localStorage.getItem('bgr_excluded_cats') || 'null');
    if (Array.isArray(ec)) excludedCats = new Set(ec.map(String));
  } catch (_) {}
}
