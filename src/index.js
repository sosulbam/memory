import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
import reportWebVitals from './reportWebVitals';
import { applySafeArea, loadSafeArea } from './utils/safeArea';
import { handleInAppBrowser } from './utils/inAppBrowser';
import { syncOnStart } from './api/syncApi';
import { ThemeProvider, CssBaseline, GlobalStyles } from '@mui/material';
import { IS_LAMP, LAMP_LOOK } from './edition';
import { lampTheme, lampBaseTheme } from './lampTheme';

// 카톡 안 브라우저로 열렸으면 크롬으로 넘기거나(안드로이드) Safari 안내(아이폰)
handleInAppBrowser();

// 화면 그리기 전에 사용자가 고른 위/아래 여백을 먼저 적용
applySafeArea(loadSafeArea());

// --- 👇 아래 로그들을 추가해주세요 ---
console.log("1. index.js 파일 실행 시작");

const root = ReactDOM.createRoot(document.getElementById('root'));

console.log("2. React root 생성 완료");

// 동기화 코드를 쓰는 기기면 다른 기기의 변경을 먼저 받고(최대 3초) 그린다 (#396)
syncOnStart().then(() => root.render(
  <React.StrictMode>
    {LAMP_LOOK ? (
      // 등불판 먹색·아이보리 테마(지금은 꺼 둠 — edition.js LAMP_LOOK)
      <ThemeProvider theme={lampTheme}><CssBaseline /><App /></ThemeProvider>
    ) : IS_LAMP ? (
      // 등불판: 겉모양은 기존 암송앱 그대로 + 한국어 표기·낱말 단위 줄바꿈
      <ThemeProvider theme={lampBaseTheme}><GlobalStyles styles={{ body: { wordBreak: 'keep-all', overflowWrap: 'anywhere' } }} /><App /></ThemeProvider>
    ) : (
      <App />
    )}
  </React.StrictMode>
));

console.log("3. App 컴포넌트 렌더링 시도");
// --- 👆 여기까지 ---

// If you want your app to work offline and load faster, you can change
// unregister() to register() below. Note this comes with some pitfalls.
// Learn more about service workers: https://cra.link/PWA
serviceWorkerRegistration.register({
  onUpdate: (registration) => {
    // 새 버전이 대기 중임을 앱에 알림
    window.dispatchEvent(new CustomEvent('swUpdateAvailable', { detail: registration }));
  },
});

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();