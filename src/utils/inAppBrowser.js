// 카톡 안 브라우저(인앱)로 열렸을 때 — 거기서는 홈 화면에 설치가 안 되므로 바깥 브라우저로 보낸다 (2026-12-17)
//  · 안드로이드: kakaotalk://web/openExternal 로 기본 브라우저(크롬)를 자동으로 열고,
//    1.5초 안에 화면이 가려지지 않으면(안 넘어갔으면) intent:// 로 크롬을 한 번 더 — 둘 다 이 탭에서 한 번만(sessionStorage)
//    카톡으로 돌아왔을 때를 위해 위에 「크롬에서 열기」 띠
//  · 아이폰: 위에 닫을 수 있는 안내 띠(Safari로 열어 홈 화면에 추가)
//  · 설치된 앱(standalone)·카톡이 아닌 브라우저·팀 시험 참가 화면은 아무것도 안 함
//  ※ 개인판(verse-app)·공개판(verse-app-public)에 같은 파일 — 고치면 양쪽
const TRIED_KEY = 'inapp-open-external-tried';
const CLOSED_KEY = 'inapp-banner-closed';
const BANNER_ID = 'inapp-banner';

const safeGet = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const safeSet = (s, k, v) => { try { s.setItem(k, v); } catch { /* 저장 못 하면 그냥 넘어감 */ } };

export const isKakaoInApp = (ua = navigator.userAgent) => /KAKAOTALK/i.test(ua);
export const isIOS = (ua = navigator.userAgent) =>
  /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

const kakaoExternalUrl = (href) => `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`;
const chromeIntentUrl = (href) => {
  const u = new URL(href);
  return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=${u.protocol.replace(':', '')};package=com.android.chrome;end`;
};

function showBanner(ios) {
  if (document.getElementById(BANNER_ID) || safeGet(localStorage, CLOSED_KEY)) return;
  const href = window.location.href;
  const bar = document.createElement('div');
  bar.id = BANNER_ID;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', '설치 안내');
  bar.style.cssText = [
    'box-sizing:border-box', 'width:100%', 'display:flex', 'align-items:flex-start', 'gap:10px',
    'padding:10px 12px', 'padding-top:calc(10px + var(--sat, env(safe-area-inset-top, 0px)))',
    'background:#fff8e1', 'color:#4e342e', 'border-bottom:1px solid #ffe082',
    'font-size:14px', 'line-height:1.5', 'word-break:keep-all', 'overflow-wrap:anywhere',
  ].join(';');

  const body = document.createElement('div');
  body.style.cssText = 'flex:1;min-width:0';
  const title = document.createElement('div');
  title.style.cssText = 'font-weight:700';
  const desc = document.createElement('div');
  desc.style.cssText = 'margin-top:2px';
  if (ios) {
    title.textContent = '📲 Safari에서 열어 홈 화면에 추가하세요';
    desc.textContent = '카톡 안에서는 앱을 설치할 수 없습니다. 오른쪽 아래 공유 → Safari로 열기 → 공유 → 홈 화면에 추가';
  } else {
    title.textContent = '📲 크롬에서 열어 설치하세요';
    desc.textContent = '카톡 안에서는 앱을 설치할 수 없습니다. 크롬에서 열린 뒤 메뉴(⋮) → 설치 또는 홈 화면에 추가';
  }
  body.append(title, desc);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = ios ? 'Safari로 열기' : '크롬에서 열기';
  btn.style.cssText = 'margin-top:8px;padding:6px 12px;border:1px solid #f9a825;border-radius:6px;background:#ffecb3;color:#4e342e;font-size:14px;font-weight:600';
  btn.addEventListener('click', () => {
    if (!ios) { tryOpenChrome(href); return; }
    window.location.href = kakaoExternalUrl(href);
  });
  body.append(btn);

  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', '안내 닫기');
  close.textContent = '✕';
  close.style.cssText = 'flex-shrink:0;width:36px;height:36px;margin:-6px -6px 0 0;border:0;background:transparent;color:#6d4c41;font-size:18px';
  close.addEventListener('click', () => { safeSet(localStorage, CLOSED_KEY, '1'); bar.remove(); });

  bar.append(body, close);
  document.body.insertBefore(bar, document.body.firstChild);
}

// 카톡 「외부 브라우저로 열기」 → 1.5초 안에 화면이 가려지지 않으면 크롬 intent 한 번
function tryOpenChrome(href) {
  let left = false;
  const onHide = () => { if (document.visibilityState === 'hidden') left = true; };
  document.addEventListener('visibilitychange', onHide);
  window.location.href = kakaoExternalUrl(href);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onHide);
    if (!left && document.visibilityState === 'visible') window.location.href = chromeIntentUrl(href);
  }, 1500);
}

export function handleInAppBrowser() {
  try {
    if (!isKakaoInApp() || isStandalone()) return;
    if (/\/team\/[A-Za-z0-9]{4,12}\/?$/.test(window.location.pathname)) return; // 팀 시험 참가 — 그 자리에서 바로 치른다
    const ios = isIOS();
    if (!ios && !safeGet(sessionStorage, TRIED_KEY)) {
      safeSet(sessionStorage, TRIED_KEY, '1');
      tryOpenChrome(window.location.href);
    }
    const show = () => showBanner(ios);
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  } catch { /* 안내는 덤 — 실패해도 앱은 그대로 */ }
}
