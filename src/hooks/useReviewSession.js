// src/hooks/useReviewSession.js
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { saveDataToLocal, loadDataFromLocal } from '../api/localStorageApi';
import { REVIEW_LOG_KEY } from '../constants';
import { withTurnUndo } from '../utils/reviewActions';

export const useReviewSession = (originalVerses, settings, updateVerseStatus, showSnackbar, dailyProgress) => {
  const { mode, selectedCategories, selectedSubcategories, order, targetTurn, targetTurnForNew, targetTurnForRecent, completedSortOrder } = settings;

  const [versesToReview, setVersesToReview] = useState([]);
  const [completedInMode, setCompletedInMode] = useState([]);
  const [sessionCompleted, setSessionCompleted] = useState([]);

  const [index, setIndex] = useState(0);
  const [browseIndex, setBrowseIndex] = useState(0);

  const [showAnswer, setShowAnswer] = useState(false);
  const [isBrowsingCompleted, setIsBrowsingCompleted] = useState(false);

  const [todayCount, setTodayCount] = useState(0);
  const [totalTargetCount, setTotalTargetCount] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);

  const [isTurnCompleted, setIsTurnCompleted] = useState(false);

  const [isPeeking, setIsPeeking] = useState(false);
  const [peekIndex, setPeekIndex] = useState(0);

  const ignoreNextFilterRef = useRef(false);
  // 마지막 구절 완료 → 다음 필터 회차에서 건너뛰지 않고 재필터(완주 판정 포함) — 개인판 2026-11-08 수정과 같다
  const lastVerseCheckRef = useRef(false);
  const todayStr = `${new Date().getFullYear()}. ${new Date().getMonth() + 1}. ${new Date().getDate()}`;

  const resetTurnCompletion = useCallback(() => {
    setIsTurnCompleted(false);
  }, []);

  useEffect(() => {
    setSessionCompleted([]);
    setIndex(0);
    setIsTurnCompleted(false);
    setIsPeeking(false);
    setPeekIndex(0);
  }, [mode, selectedCategories, selectedSubcategories, order, targetTurn, targetTurnForNew, targetTurnForRecent]);

  useEffect(() => {
    if (ignoreNextFilterRef.current) {
      ignoreNextFilterRef.current = false;
      // 마지막 구절을 끝낸 직후면 건너뛰지 않고 아래 재필터로 완주를 판정한다 (남은 구절이 없어 순서가 섞일 일도 없다).
      // 전엔 여기서 항상 return 해서, 집중모드에서 다 마친 순간엔 어느 모드도 완주를 몰랐다(다음에 앱을 열 때에야 감지).
      if (!lastVerseCheckRef.current) return;
      lastVerseCheckRef.current = false;
    }

    if (!originalVerses || !originalVerses.length) {
      setVersesToReview([]);
      return;
    };

    setIsTurnCompleted(false);

    const activeVerses = originalVerses.filter(v => !v.미암송여부);

    const completionCheck = {
      category: v => v.복습여부,
      new: v => v.뉴구절복습여부,
      wrong: v => v.오답복습여부,
      favorite: v => v.즐겨찾기복습여부,
      recent: v => v.최근구절복습여부,
      turnBasedReview: v => (v.maxCompletedTurn || 0) >= targetTurn,
      turnBasedNew: v => (v.maxCompletedTurnForNew || 0) >= targetTurnForNew,
      turnBasedRecent: v => (v.maxCompletedTurnForRecent || 0) >= targetTurnForRecent,
      pending: v => false,
    };

    const categoryFilter = v =>
        (selectedCategories.includes('전체') || selectedCategories.length === 0 || selectedCategories.includes(v.카테고리)) &&
        (selectedSubcategories.includes('전체') || selectedSubcategories.length === 0 || selectedSubcategories.includes(v.소카테고리));

    const baseFilter = {
      turnBasedReview: v => !v.뉴구절여부 && !v.최근구절여부 && categoryFilter(v),
      turnBasedNew: v => v.뉴구절여부 && categoryFilter(v),
      turnBasedRecent: v => v.최근구절여부 && categoryFilter(v),
      new: v => v.뉴구절여부,
      wrong: v => v.오답여부,
      favorite: v => v.즐겨찾기,
      recent: v => v.최근구절여부,
      category: v => categoryFilter(v),
      pending: v => v.미암송여부 && categoryFilter(v),
    };

    const base = mode === 'pending' ? originalVerses.filter(baseFilter[mode]) : activeVerses.filter(baseFilter[mode] || (() => true));

    const notDoneList = base.filter(v => !completionCheck[mode](v));
    let remainingList = notDoneList;
    
    // --- [수정] 오답구절만보기 필터 적용 ---
    if (order === 'incorrect_only') {
      remainingList = remainingList.filter(v => v.오답여부);
    }

    const completedList = base.filter(v => completionCheck[mode](v));

    // 완주는 「오답구절만보기」로 거르기 전 목록으로 판정한다 — 거른 목록으로 보면 오답만 끝내도 차수 완주로 잡힌다
    if ((mode.startsWith('turnBased') || mode === 'category') && notDoneList.length === 0 && base.length > 0) {
        setIsTurnCompleted(true);
    }

    if (remainingList.length > 0) {
      switch (order) {
        case 'random':
          remainingList.sort(() => Math.random() - 0.5);
          break;
        case 'oldest_first':
          remainingList.sort((a, b) => {
            const dateA = a.복습날짜 ? new Date(a.복습날짜.replace(/\./g, '-')).getTime() : 0;
            const dateB = b.복습날짜 ? new Date(b.복습날짜.replace(/\./g, '-')).getTime() : 0;
            return dateA - dateB;
          });
          break;
        case 'grouped_random':
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const getDaysAgo = (verse) => {
              if (!verse.복습날짜) return Infinity;
              const reviewDate = new Date(verse.복습날짜.replace(/\.\s*/g, '-'));
              reviewDate.setHours(0, 0, 0, 0);
              return (today.getTime() - reviewDate.getTime()) / (1000 * 60 * 60 * 24);
          };
          const buckets = { b10: [], b8: [], b7: [], b6: [], b5: [], b4: [], b3: [], rest: [] };
          for (const verse of remainingList) {
              const daysAgo = getDaysAgo(verse);
              if (daysAgo >= 10) buckets.b10.push(verse);
              else if (daysAgo >= 8) buckets.b8.push(verse);
              else if (daysAgo >= 7) buckets.b7.push(verse);
              else if (daysAgo >= 6) buckets.b6.push(verse);
              else if (daysAgo >= 5) buckets.b5.push(verse);
              else if (daysAgo >= 4) buckets.b4.push(verse);
              else if (daysAgo >= 3) buckets.b3.push(verse);
              else buckets.rest.push(verse);
          }
          Object.values(buckets).forEach(bucket => bucket.sort(() => Math.random() - 0.5));
          remainingList = [ ...buckets.b10, ...buckets.b8, ...buckets.b7, ...buckets.b6, ...buckets.b5, ...buckets.b4, ...buckets.b3, ...buckets.rest ];
          break;
        case 'sequential':
        default:
          remainingList.sort((a,b) => (Number(a.번호) || 0) - (Number(b.번호) || 0));
          break;
      }
    }

    setVersesToReview(remainingList);
    setCompletedInMode(completedList);
    setTotalTargetCount(base.length);
    setReviewedCount(completedList.length);
    setTodayCount(base.filter(v => completionCheck[mode](v) && v.복습날짜 === todayStr).length);

    setShowAnswer(false);
    setIsBrowsingCompleted(false);
    setBrowseIndex(0);
    setIsPeeking(false);
    setPeekIndex(0);

  }, [mode, selectedCategories, selectedSubcategories, order, originalVerses, targetTurn, targetTurnForNew, targetTurnForRecent, todayStr]);

  const browsableCompletedList = useMemo(() => {
    const combined = [...completedInMode, ...sessionCompleted];
    if (completedSortOrder === 'sequential') {
        return combined.sort((a, b) => (Number(a.번호) || 0) - (Number(b.번호) || 0));
    }
    const sorted = combined.sort((a, b) => {
        const dateA = a.복습날짜 ? new Date(a.복습날짜.replace(/\./g, '-')).getTime() : 0;
        const dateB = b.복습날짜 ? new Date(b.복습날짜.replace(/\./g, '-')).getTime() : 0;
        return dateB - dateA;
    });
    return sorted;
  }, [completedInMode, sessionCompleted, completedSortOrder]);

  const toggleAnswer = useCallback(() => setShowAnswer(prev => !prev), []);

  const updateVerseInPlace = useCallback((updates) => {
    if (isBrowsingCompleted || !versesToReview[index]) return;
    ignoreNextFilterRef.current = true;
    setVersesToReview(currentList => {
      const newList = [...currentList];
      newList[index] = { ...newList[index], ...updates };
      return newList;
    });
    updateVerseStatus(versesToReview[index].id, updates);
  }, [index, versesToReview, isBrowsingCompleted, updateVerseStatus]);

  const updateCompletedVerse = useCallback((verseId, updates) => {
    ignoreNextFilterRef.current = true;
    setSessionCompleted(prev => prev.map(v => v.id === verseId ? { ...v, ...updates } : v));
    setCompletedInMode(prev => prev.map(v => v.id === verseId ? { ...v, ...updates } : v));
    updateVerseStatus(verseId, updates);
  }, [updateVerseStatus]);

  const browseNext = useCallback(() => {
    if (browsableCompletedList.length === 0) return;
    setBrowseIndex(prev => (prev + 1) % browsableCompletedList.length);
    setShowAnswer(false);
  }, [browsableCompletedList.length]);

  const browsePrev = useCallback(() => {
    if (browsableCompletedList.length === 0) return;
    setBrowseIndex(prev => (prev - 1 + browsableCompletedList.length) % browsableCompletedList.length);
    setShowAnswer(false);
  }, [browsableCompletedList.length]);

  const peekPrev = useCallback(() => {
    if (isBrowsingCompleted || sessionCompleted.length === 0) return;
    setShowAnswer(false);
    if (!isPeeking) {
      setPeekIndex(sessionCompleted.length - 1);
      setIsPeeking(true);
    } else {
      setPeekIndex(prev => Math.max(0, prev - 1));
    }
  }, [isBrowsingCompleted, sessionCompleted, isPeeking]);

  const peekNext = useCallback(() => {
    if (!isPeeking || sessionCompleted.length === 0) return;
    setShowAnswer(false);
    if (peekIndex >= sessionCompleted.length - 1) {
      // 가장 최근 구절에서 오른쪽 → peek 종료, 현재 구절로 복귀
      setIsPeeking(false);
    } else {
      setPeekIndex(prev => prev + 1);
    }
  }, [isPeeking, sessionCompleted.length, peekIndex]);

  const exitPeek = useCallback(() => {
    setIsPeeking(false);
    setShowAnswer(false);
  }, []);

  const toggleBrowseMode = useCallback(() => {
      setIsPeeking(false);
      setIsBrowsingCompleted(prev => {
          setShowAnswer(false);
          if (!prev) {
              const lastCompleted = sessionCompleted.length > 0 ? sessionCompleted[sessionCompleted.length - 1] : null;
              if (lastCompleted) {
                  const newIndex = browsableCompletedList.findIndex(v => v.id === lastCompleted.id);
                  setBrowseIndex(newIndex !== -1 ? newIndex : 0);
              } else {
                  setBrowseIndex(0);
              }
          }
          return !prev;
      });
  }, [sessionCompleted, browsableCompletedList]);

  // 「다시」(등불판): 완료로 기록하지 않고 지금 구절을 줄 맨 뒤로 보낸다. 연속 재생의 다음 구절 넘김도 이것을 쓴다
  const skipCurrent = useCallback(() => {
    if (isBrowsingCompleted || versesToReview.length === 0) return;
    setShowAnswer(false);
    if (versesToReview.length === 1) return;
    setVersesToReview(prev => {
      const i = Math.min(index, prev.length - 1);
      const next = [...prev];
      const [cur] = next.splice(i, 1);
      next.push(cur);
      return next;
    });
  }, [isBrowsingCompleted, versesToReview.length, index]);

  const handleMarkAsReviewed = useCallback(() => {
    if (!versesToReview[index] || isBrowsingCompleted) return;
    // 미암송 관리: 외움 표시(복습날짜·미암송여부) 없이 다음 구절로만 — 지금 구절은 줄 맨 뒤로(#385)
    if (mode === 'pending') { skipCurrent(); return; }
    const verseToComplete = versesToReview[index];
    const now = new Date();
    const todayStr = `${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}`;
    let updates = { 복습날짜: todayStr, 미암송여부: false };

    switch (mode) {
      case 'category':
        updates.복습여부 = true;
        break;
      case 'new':
        updates.뉴구절복습여부 = true;
        updates.복습여부 = true;
        break;
      case 'wrong':
        updates.오답복습여부 = true;
        updates.복습여부 = true;
        break;
      case 'recent':
        updates.최근구절복습여부 = true;
        updates.복습여부 = true;
        break;
      case 'favorite':
        updates.즐겨찾기복습여부 = true;
        updates.복습여부 = true;
        break;
      case 'turnBasedReview':
        if ((verseToComplete.maxCompletedTurn || 0) < targetTurn) updates.maxCompletedTurn = targetTurn;
        updates.currentReviewTurn = targetTurn + 1;
        break;
      case 'turnBasedNew':
        if ((verseToComplete.maxCompletedTurnForNew || 0) < targetTurnForNew) updates.maxCompletedTurnForNew = targetTurnForNew;
        updates.currentReviewTurnForNew = targetTurnForNew + 1;
        updates.뉴구절복습여부 = true;
        break;
      case 'turnBasedRecent':
        if ((verseToComplete.maxCompletedTurnForRecent || 0) < targetTurnForRecent) updates.maxCompletedTurnForRecent = targetTurnForRecent;
        updates.currentReviewTurnForRecent = targetTurnForRecent + 1;
        updates.최근구절복습여부 = true;
        break;
      default: break;
    }
    // 차수 완료면 그 전 상태를 남긴다 — 「오늘 차수 복습 되돌리기」용
    if (mode === 'turnBasedReview') updates = withTurnUndo(verseToComplete, mode, updates, targetTurn);
    else if (mode === 'turnBasedNew') updates = withTurnUndo(verseToComplete, mode, updates, targetTurnForNew);
    else if (mode === 'turnBasedRecent') updates = withTurnUndo(verseToComplete, mode, updates, targetTurnForRecent);

    // --- 👇 [수정] 스낵바 알림 로직: 모든 알림(50, 75, 100%) 제거 ---
    // (사용자 요청에 따라 모든 진행률 알림을 제거)
    // --- 👆 수정 완료 ---

    setSessionCompleted(prev => [...prev, { ...verseToComplete, ...updates }]);

    ignoreNextFilterRef.current = true;
    updateVerseStatus(verseToComplete.id, updates);

    const logCategoryMap = {
        turnBasedReview: 'general', category: 'general',
        turnBasedNew: 'new', new: 'new',
        turnBasedRecent: 'recent', recent: 'recent',
        favorite: 'favorite', wrong: 'wrong'
    };
    const logCategory = logCategoryMap[mode];

    if (logCategory) {
      const log = loadDataFromLocal(REVIEW_LOG_KEY) || {};
      const kst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
      if (!log[kst] || typeof log[kst] !== 'object') { log[kst] = { total: 0 }; }
      log[kst][logCategory] = (log[kst][logCategory] || 0) + 1;
      const totalCount = Object.keys(log[kst]).reduce((sum, key) => key !== 'total' ? sum + log[kst][key] : sum, 0);
      log[kst].total = totalCount;
      saveDataToLocal(REVIEW_LOG_KEY, log);
    }

    setVersesToReview(prev => prev.filter(v => v.id !== verseToComplete.id));
    setShowAnswer(false);
    // 완료 직후엔 재필터를 건너뛰므로(ignoreNextFilterRef) 마지막 구절이면 표시해 두고 다음 회차에서 완주를 판정한다
    if (versesToReview.length === 1) lastVerseCheckRef.current = true;
  }, [versesToReview, index, mode, isBrowsingCompleted, targetTurn, targetTurnForNew, targetTurnForRecent, updateVerseStatus, showSnackbar, dailyProgress, sessionCompleted, skipCurrent]);

  return {
    verse: isPeeking
      ? sessionCompleted[peekIndex]
      : isBrowsingCompleted
        ? browsableCompletedList[browseIndex]
        : versesToReview[index],
    verses: versesToReview,
    index: isBrowsingCompleted ? browseIndex : index,
    showAnswer,
    sessionStats: { todayCount, reviewedCount, totalTargetCount, sessionCompletedCount: sessionCompleted.length, totalCompletedCount: browsableCompletedList.length },
    isBrowsingCompleted,
    isPeeking,
    isTurnCompleted,
    actions: { toggleAnswer, handleMarkAsReviewed, skipCurrent, updateVerseInPlace, updateCompletedVerse, toggleBrowseMode, browseNext, browsePrev, peekPrev, peekNext, exitPeek },
    resetTurnCompletion,
  };
};