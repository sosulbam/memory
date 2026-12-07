import { useState, useEffect, useCallback, useMemo } from 'react';
import { loadDataFromLocal, saveDataToLocal } from '../api/localStorageApi';
import {
  VERSES_DATA_KEY,
  REVIEW_STATUS_KEY,
  TAGS_DATA_KEY,
  TURN_SCHEDULE_KEY,
  REVIEW_LOG_KEY,
} from '../constants';
import { getKSTDateString } from '../utils/dateUtils';
import { IS_LAMP, PUBLIC_URL } from '../edition';
import { applyVerseFixes } from '../utils/verseFixes';
import { TURN_UNDO_LOG } from '../utils/reviewActions';

export const useVerseData = () => {
  const [isLoading, setIsLoading] = useState(true);

  const [rawVerses, setRawVerses] = useState([]);
  const [reviewStatusData, setReviewStatusData] = useState({});
  const [tagsData, setTagsData] = useState({});
  const [turnScheduleData, setTurnScheduleData] = useState({});
  const [reviewLogData, setReviewLogData] = useState({});

  // 구절 + 복습 상태 — 같은 렌더에서 바로 합친다(2026-12-08). 전엔 이펙트로 한 박자 늦게 합쳐서,
  // 상태와 목표 차수를 함께 바꾸면(오늘 되돌리기) 새 차수 + 옛 상태로 한 번 렌더돼 「완주 → 다음 차수」가 잘못 돌았다
  const originalVerses = useMemo(() => {
    if (rawVerses.length === 0) return [];
    // '암송시작일'이 rawVerses에 있으므로, reviewStatusData와 합칠 때 덮어쓰지 않도록 함
    return rawVerses.map(v => ({ ...v, ...(reviewStatusData[v.id] || {}) }));
  }, [rawVerses, reviewStatusData]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    
    const verses = loadDataFromLocal(VERSES_DATA_KEY);
    const statusData = loadDataFromLocal(REVIEW_STATUS_KEY);
    const tags = loadDataFromLocal(TAGS_DATA_KEY);
    const schedule = loadDataFromLocal(TURN_SCHEDULE_KEY);
    const reviewLog = loadDataFromLocal(REVIEW_LOG_KEY);

    let finalVerses = Array.isArray(verses) ? verses : [];
    
    // 등불 암송(lamp)은 빈 상태로 시작한다 — 구절은 사용자가 「암송 팩」이나 직접 입력으로 넣는다
    if (finalVerses.length === 0 && !IS_LAMP) {
      try {
        const res = await fetch(`${PUBLIC_URL}/data/verses.json`); 
        if (res.ok) {
          const localJson = await res.json();
          finalVerses = localJson.map(v => ({ ...v, id: v.id || `verse-${Math.random().toString(36).substr(2, 9)}` }));
          saveDataToLocal(VERSES_DATA_KEY, finalVerses); 
        } else {
          console.error('Failed to fetch initial verses:', res.status, res.statusText);
        }
      } catch (error) { 
        console.error('Error fetching initial verses', error); 
      }
    }

    // 이미 받아 둔 구절에 고침을 한 번 반영(#409) — 소카테고리만 바뀌고 기록은 id 로 그대로
    const fixed = applyVerseFixes(finalVerses);
    if (fixed.changed) {
      finalVerses = fixed.verses;
      saveDataToLocal(VERSES_DATA_KEY, finalVerses);
    }

    setRawVerses(finalVerses);
    setReviewStatusData(statusData || {});
    setTagsData(tags || {});
    setTurnScheduleData(schedule || {});
    setReviewLogData(reviewLog || {});
    setIsLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const updateVerseStatus = useCallback(
    (verseId, updates) => {
      setReviewStatusData(prev => {
        const currentStatus = prev[verseId] || {};
        const newUpdates = { ...updates };

        // --- 👇 [수정] '암송시작일' 자동 기록 로직 제거 ---
        // '암송시작일'은 VerseManager에서 수동으로 VERSES_DATA_KEY에 저장됩니다.
        // --- 👆 [수정] 완료 ---

        return { ...prev, [verseId]: { ...currentStatus, ...newUpdates } };
      });
    },
    [] // 의존성 배열은 비워 둡니다 (setState의 함수형 업데이트 사용)
  );
  
  useEffect(() => {
      if (Object.keys(reviewStatusData).length === 0) return;
      const handler = setTimeout(() => {
          saveDataToLocal(REVIEW_STATUS_KEY, reviewStatusData);
      }, 1000);
      return () => clearTimeout(handler);
  }, [reviewStatusData]);

  const updateTags = useCallback(
    (verseId, newTags) => {
      const newTagsData = { ...tagsData, [verseId]: newTags };
      setTagsData(newTagsData);
      saveDataToLocal(TAGS_DATA_KEY, newTagsData);
    },
    [tagsData]
  );

  // options.verseIds: 지정 시 해당 구절만 리셋 (카테고리 자동 리셋용 — 선택 범위 밖 구절 보존)
  // options.skipLog: 오늘 통계 기록을 건드리지 않음 (자동 리셋은 실제 복습 실적이므로 유지)
  const resetReviewStatus = useCallback(
    (type, showSnackbar, options = {}) => {
      if (!showSnackbar) { console.error("showSnackbar function is not provided."); alert("오류가 발생했습니다."); return; }
      const { verseIds = null, skipLog = false } = options;

      if (type === 'reviewLog') {
        // skipConfirm: 등불판 초기화 창은 자체 확인 단계를 거친 뒤 부른다
        if (options.skipConfirm || window.confirm('정말로 모든 통계 기록을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) {
          saveDataToLocal(REVIEW_LOG_KEY, {});
          setReviewLogData({});
          showSnackbar('통계 기록이 초기화되었습니다.', 'success');
        }
        return;
      }
      
      const turnKeys = ['currentReviewTurn', 'maxCompletedTurn', 'currentReviewTurnForNew', 'maxCompletedTurnForNew', 'currentReviewTurnForRecent', 'maxCompletedTurnForRecent'];
      const boolKeys = ['복습여부', '뉴구절복습여부', '오답복습여부', '최근구절복습여부', '즐겨찾기복습여부'];

      const logResetTypes = {
        category: 'general',
        new: 'new',
        wrong: 'wrong',
        recent: 'recent',
        favorite: 'favorite',
      };

      const logCategoryToReset = logResetTypes[type];
      const isFullReset = type === 'all';

      if (!skipLog && (logCategoryToReset || isFullReset)) {
        const log = loadDataFromLocal(REVIEW_LOG_KEY) || {};
        const kst = getKSTDateString();

        if (log[kst] && typeof log[kst] === 'object') {
          if (isFullReset) {
            Object.keys(log[kst]).forEach(key => {
              if (key !== 'total') {
                log[kst][key] = 0;
              }
            });
          } else if (logCategoryToReset) {
            log[kst][logCategoryToReset] = 0;
          }

          const totalCount = Object.keys(log[kst]).reduce((sum, key) => key !== 'total' ? sum + (log[kst][key] || 0) : sum, 0);
          log[kst].total = totalCount;
          
          saveDataToLocal(REVIEW_LOG_KEY, log);
          setReviewLogData(log); 
        }
      }

      const resetMap = {
        new: ['뉴구절복습여부'],
        wrong: ['오답복습여부'],
        recent: ['최근구절복습여부'],
        favorite: ['즐겨찾기복습여부'],
        category: ['복습여부'],
        all_turns: [...turnKeys.filter(k => !k.includes('New') && !k.includes('Recent')), '복습여부'],
        all_turns_new: [...turnKeys.filter(k => k.includes('New')), '뉴구절복습여부'],
        all_turns_recent: [...turnKeys.filter(k => k.includes('Recent')), '최근구절복습여부'],
        all: [...turnKeys, ...boolKeys],
        // 등불판 「차수를 1차부터 다시」: 세 가지 차수 기록을 한 번에(따로 세 번 부르면 앞의 결과가 덮인다)
        all_turns_every: [...turnKeys, '복습여부', '뉴구절복습여부', '최근구절복습여부'],
        // 날이 바뀌면 뉴·최근 「했음」 표시만(useDailyNewRecentReset, #351) — 두 번 따로 부르면 앞의 결과가 덮인다
        daily_new_recent: ['뉴구절복습여부', '최근구절복습여부'],
      };

      const keysToReset = resetMap[type];
      if (!keysToReset) {
        if (showSnackbar) showSnackbar('알 수 없는 초기화 타입입니다.', 'error');
        return;
      }

      const newStatusData = JSON.parse(JSON.stringify(reviewStatusData));
      const targetIdSet = verseIds ? new Set(verseIds) : null;

      for (const verse of rawVerses) {
        if (targetIdSet && !targetIdSet.has(verse.id)) continue;
        if (!newStatusData[verse.id]) newStatusData[verse.id] = {};
        keysToReset.forEach((prop) => {
          if (prop.includes('maxCompletedTurn')) {
            newStatusData[verse.id][prop] = 0;
          } else if (prop.includes('currentReviewTurn')) {
            newStatusData[verse.id][prop] = 1;
          } else {
            newStatusData[verse.id][prop] = false;
          }
        });
      }

      saveDataToLocal(REVIEW_STATUS_KEY, newStatusData);
      setReviewStatusData(newStatusData); 
      if (showSnackbar) showSnackbar('선택한 복습 기록이 초기화되었습니다.', 'success');
      
    },
    [reviewStatusData, rawVerses]
  );
  
  // 「오늘 차수 복습 되돌리기」(2026-12-08): 오늘(KST) 차수 완료로 넘긴 구절만 그 전 상태로, 통계도 그만큼 뺀다.
  // 반환: { verses: 되돌린 구절 수, minTurn: { 모드: 되돌린 가장 낮은 차수 } } — 목표 차수는 부르는 쪽(App)이 맞춘다
  const undoTodayTurns = useCallback(() => {
    const today = getKSTDateString();
    const newStatusData = JSON.parse(JSON.stringify(reviewStatusData));
    const minus = {};
    const minTurn = {};
    let count = 0;
    Object.keys(newStatusData).forEach((id) => {
      const st = newStatusData[id];
      const undo = st && st.turnUndo;
      if (!undo || typeof undo !== 'object') return;
      let hit = false;
      Object.keys(TURN_UNDO_LOG).forEach((mode) => {
        const r = undo[mode];
        if (!r || r.d !== today || !r.p) return;
        Object.assign(st, r.p);
        const cat = TURN_UNDO_LOG[mode];
        minus[cat] = (minus[cat] || 0) + (r.n || 1);
        if (r.t) minTurn[mode] = Math.min(minTurn[mode] || Infinity, r.t);
        delete undo[mode];
        hit = true;
      });
      if (hit) count += 1;
    });
    if (count === 0) return { verses: 0, minTurn };

    saveDataToLocal(REVIEW_STATUS_KEY, newStatusData);
    setReviewStatusData(newStatusData);

    const log = loadDataFromLocal(REVIEW_LOG_KEY) || {};
    if (log[today] && typeof log[today] === 'object') {
      Object.keys(minus).forEach((cat) => { log[today][cat] = Math.max(0, (log[today][cat] || 0) - minus[cat]); });
      log[today].total = Object.keys(log[today]).reduce((sum, key) => key !== 'total' ? sum + (log[today][key] || 0) : sum, 0);
      saveDataToLocal(REVIEW_LOG_KEY, log);
      setReviewLogData(log);
    }
    return { verses: count, minTurn };
  }, [reviewStatusData]);

  return {
    isLoading,
    originalVerses,
    reviewStatusData,
    tagsData,
    turnScheduleData,
    reviewLogData,
    setTurnScheduleData,
    updateVerseStatus,
    updateTags,
    loadData,
    resetReviewStatus,
    undoTodayTurns,
  };
};