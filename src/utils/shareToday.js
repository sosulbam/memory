// src/utils/shareToday.js
// 「오늘 복습한 내용 보내기」(#342) — 오늘 복습한 구절을 카테고리별로 묶고, 암송짝에게 보낼 글을 만든다.
// ⚠️ 오늘 복습한 구절은 구절의 복습날짜("YYYY. M. D", 로컬)로 찾는다.
//    REVIEW_LOG(키 YYYY-MM-DD)는 모드별 개수만 들고 있어 어느 구절인지 모른다.
import { getReviewDateStr } from './reviewScope';
import { T } from '../terms';

export const SHARE_PREFS_KEY = 'recitation-app-share-prefs';

export const catName = (v) => (v.카테고리 || '').trim() || '기타';

export const getTodayReviewed = (verses) => {
  const today = getReviewDateStr();
  return (verses || []).filter(v => v.복습날짜 === today);
};

// [{ name, verses }] — 카테고리 순서·묶음 안 순서 모두 번호순
export const groupByCategory = (verses) => {
  const byNum = [...verses].sort((a, b) => (a.번호 ?? Infinity) - (b.번호 ?? Infinity));
  const groups = [];
  const index = new Map();
  byNum.forEach(v => {
    const name = catName(v);
    if (!index.has(name)) { index.set(name, groups.length); groups.push({ name, verses: [] }); }
    groups[index.get(name)].verses.push(v);
  });
  return groups;
};

// 보내는 순서(#461) — 'category' = 카테고리별 묶음(종전) / 'mark' = 뉴구절 묶음 → 최근구절 묶음 → 나머지는 카테고리별.
// 뉴이면서 최근인 구절은 뉴 묶음에만. 묶음 안은 번호순. key 는 화면 목록용(카테고리 이름과 안 겹치게)
export const SHARE_ORDERS = ['category', 'mark'];
export const groupForShare = (verses, order = 'category') => {
  const withKey = (gs) => gs.map(g => ({ ...g, key: `cat:${g.name}` }));
  if (order !== 'mark') return withKey(groupByCategory(verses));
  const byNum = [...verses].sort((a, b) => (a.번호 ?? Infinity) - (b.번호 ?? Infinity));
  const news = byNum.filter(v => v.뉴구절여부);
  const recents = byNum.filter(v => !v.뉴구절여부 && v.최근구절여부);
  const rest = verses.filter(v => !v.뉴구절여부 && !v.최근구절여부);
  return [
    ...(news.length ? [{ key: 'mark:new', name: T.newV, verses: news }] : []),
    ...(recents.length ? [{ key: 'mark:recent', name: T.recent, verses: recents }] : []),
    ...withKey(groupByCategory(rest)),
  ];
};

// 뉴구절·최근구절 표시(#349) — 보내는 글·고르는 목록 공통. 기본판 「뉴」, 등불판 「새」
export const verseMarks = (v) => [v.뉴구절여부 && T.newShort, v.최근구절여부 && T.recentShort].filter(Boolean);
const marksText = (v) => verseMarks(v).map(m => ` [${m}]`).join('');

const todayMD = () => { const n = new Date(); return `${n.getMonth() + 1}/${n.getDate()}`; };

// format: 'full' = 장절 + 본문 / 'ref' = 장절만(확인용 본문은 아래에 따로)
export const buildShareText = (groups, selectedIds, { format = 'full', withTitle = false } = {}) => {
  const picked = groups
    .map(g => ({ name: g.name, verses: g.verses.filter(v => selectedIds.has(v.id)) }))
    .filter(g => g.verses.length);
  const total = picked.reduce((s, g) => s + g.verses.length, 0);
  if (!total) return '';

  const all = picked.flatMap(g => g.verses);
  const markCounts = [
    [T.newShort, all.filter(v => v.뉴구절여부).length],
    [T.recentShort, all.filter(v => v.최근구절여부).length],
  ].filter(([, c]) => c).map(([m, c]) => ` · ${m} ${c}`).join('');
  // 머리줄은 보내는 순서와 상관없이 카테고리별 수(#461)
  const head = `${todayMD()} 오늘 복습 ${total}구절 (${groupByCategory(all).map(g => `${g.name} ${g.verses.length}`).join(' · ')})${markCounts}`;
  const titleOf = v => (withTitle && v.제목 ? ` ${v.제목}` : '');
  const lines = [head];
  let n = 0;
  const numbered = [];

  picked.forEach(g => {
    lines.push('', `[${g.name}]`);
    g.verses.forEach(v => {
      n += 1;
      numbered.push({ n, v });
      if (format === 'ref') {
        lines.push(`${n}. ${v.장절}${marksText(v)}${titleOf(v)}`);
      } else {
        lines.push(`${n}. ${v.장절}${marksText(v)}${titleOf(v)}`, v.본문 || '', '');
      }
    });
    if (format !== 'ref') lines.pop(); // 묶음 끝 빈 줄은 다음 머리 앞 빈 줄과 겹친다
  });

  if (format === 'ref') {
    lines.push('', '', '── 확인용 본문 ──');
    numbered.forEach(({ n: k, v }) => lines.push('', `${k}. ${v.장절}${marksText(v)}`, v.본문 || ''));
  }
  return lines.join('\n').trim();
};

export const copyText = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* 아래 방법으로 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
};
