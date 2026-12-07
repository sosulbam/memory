// src/components/ResetDialog.js
import React, { useState, useContext, useMemo } from 'react';
import { IS_LAMP } from '../edition';
import { DataContext } from '../contexts/DataContext';
import { countTodayTurnUndo } from '../utils/reviewActions';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
} from '@mui/material';

/**
 * 복습 기록을 초기화하는 다이얼로그 UI 및 로직을 담당하는 컴포넌트입니다.
 */
// 등불판: 고를 것 셋 + 무엇이 지워지는지 한 줄 + 확인 단계(N10)
const LAMP_CHOICES = [
  { key: 'turns', title: '차수를 1차부터 다시', desc: '차수별 복습·새 구절·최근 구절의 차수 기록을 지우고 1차로 돌아갑니다. 구절과 오답·즐겨찾기 표시, 날마다의 통계는 남습니다.', types: ['all_turns_every'] },
  { key: 'all', title: '모든 복습 기록 지우기', desc: '차수와 완료 표시를 모두 지웁니다. 구절과 태그, 날마다의 통계는 남습니다.', types: ['all'] },
  { key: 'log', title: '날마다의 통계만 지우기', desc: '통계 화면의 날짜별 복습 수를 지웁니다. 구절과 차수 기록은 남습니다.', types: ['reviewLog'] },
];

// 「오늘 차수 복습 되돌리기」(2026-12-08) — 두 판 공통 첫 항목. 오늘(KST) 차수로 넘긴 구절 수를 함께 보인다
const useUndoChoice = (open, lamp) => {
  const { originalVerses } = useContext(DataContext);
  const n = useMemo(() => (open ? countTodayTurnUndo(originalVerses).total : 0), [open, originalVerses]);
  return {
    key: 'undo', title: lamp ? `오늘 복습한 것 되돌리기 (${n}구절)` : `오늘 차수 복습 되돌리기 (${n}구절)`,
    desc: n > 0
      ? `오늘 차수별 복습으로 넘긴 ${n}구절을 복습하기 전 상태로 되돌려 다시 복습할 수 있게 합니다. 오늘 통계에서도 그만큼 뺍니다. 어제까지의 기록은 그대로입니다.`
      : '오늘 차수별 복습으로 넘긴 구절이 없습니다. (이 기능이 생긴 2026년 12월 8일 이후 복습한 것부터 되돌릴 수 있습니다.)',
    types: ['undo_today'], disabled: n === 0, safe: true,
  };
};

const LampResetDialog = ({ open, onClose, onReset }) => {
  const [picked, setPicked] = useState(null);
  const close = () => { setPicked(null); onClose(); };
  const undoChoice = useUndoChoice(open, true);
  const choices = [undoChoice, ...LAMP_CHOICES];
  const choice = choices.find(c => c.key === picked);
  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="xs">
      <DialogTitle>{choice ? choice.title : '복습 기록 초기화'}</DialogTitle>
      <DialogContent>
        {!choice ? (
          <Box display="flex" flexDirection="column" gap={1.5}>
            {choices.map(c => (
              <Box key={c.key} component="button" type="button" onClick={() => setPicked(c.key)} disabled={c.disabled}
                sx={{ textAlign: 'left', font: 'inherit', cursor: c.disabled ? 'default' : 'pointer', opacity: c.disabled ? 0.55 : 1, color: 'text.primary', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1.5, '&:hover': { borderColor: 'text.primary' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'text.primary' } }}>
                <Typography sx={{ fontWeight: 700 }}>{c.title}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{c.desc}</Typography>
              </Box>
            ))}
          </Box>
        ) : (
          <Typography>{choice.safe ? `${choice.desc} 되돌릴까요?` : `${choice.desc} 되돌릴 수 없습니다. 지울까요?`}</Typography>
        )}
      </DialogContent>
      <DialogActions>
        {choice ? (
          <>
            <Button onClick={() => setPicked(null)}>뒤로</Button>
            <Button color={choice.safe ? 'primary' : 'error'} variant="contained" onClick={() => { choice.types.forEach(t => onReset(t, { skipConfirm: true, skipLog: t !== 'reviewLog' })); close(); }}>{choice.safe ? '되돌리기' : '지우기'}</Button>
          </>
        ) : (
          <Button onClick={close}>닫기</Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

// 기본판: 고르면 무엇이 지워지는지 보이고 한 번 더 확인한다(2026-12-08 — 「차수 복습 초기화」를 오늘 것만 지우는 줄 알고 누르면 전체 차수가 확인 없이 지워졌다)
// options 는 종전 그대로(통계는 각 초기화가 하던 대로) — 통계만 지우기는 이 창이 확인하므로 skipConfirm
const BASE_CHOICES = [
  { key: 'all', title: '전체 복습 상태 초기화', color: 'error', types: ['all'], desc: '모든 차수 기록과 완료 표시(뉴구절·오답·최근구절·즐겨찾기·카테고리별)를 지우고 1차로 돌아갑니다. 날마다의 통계는 남습니다.' },
  { key: 'all_turns', title: '차수 복습 전체 지움 · 1차로', color: 'warning', types: ['all_turns'], desc: '복습구절의 차수 기록을 오늘 것만이 아니라 처음부터 전부 지우고 1차로 돌아갑니다. 오늘 복습한 것만 되돌리려면 「오늘 차수 복습 되돌리기」를 고르세요.' },
  { key: 'all_turns_new', title: '뉴구절 차수 전체 지움 · 1차로', color: 'warning', types: ['all_turns_new'], desc: '뉴구절의 차수 기록을 전부 지우고 1차로 돌아갑니다.' },
  { key: 'all_turns_recent', title: '최근구절 차수 전체 지움 · 1차로', color: 'warning', types: ['all_turns_recent'], desc: '최근구절의 차수 기록을 전부 지우고 1차로 돌아갑니다.' },
  { key: 'new', title: '뉴구절복습 완료 표시 지우기', types: ['new'], desc: '뉴구절 복습의 완료 표시를 지웁니다.' },
  { key: 'wrong', title: '오답복습 완료 표시 지우기', types: ['wrong'], desc: '오답 복습의 완료 표시를 지웁니다. 오답 표시는 남습니다.' },
  { key: 'recent', title: '최근구절복습 완료 표시 지우기', types: ['recent'], desc: '최근구절 복습의 완료 표시를 지웁니다.' },
  { key: 'favorite', title: '즐겨찾기 복습 완료 표시 지우기', types: ['favorite'], desc: '즐겨찾기 복습의 완료 표시를 지웁니다. 즐겨찾기 표시는 남습니다.' },
  { key: 'category', title: '카테고리별 복습 완료 표시 지우기', types: ['category'], desc: '카테고리별 복습의 완료 표시를 모든 카테고리에서 지웁니다.' },
  { key: 'reviewLog', title: '📅 복습 통계 기록만 지우기', color: 'secondary', types: ['reviewLog'], desc: '통계 화면의 날짜별 복습 수를 모두 지웁니다. 구절과 차수 기록은 남습니다.' },
];

const BaseResetDialog = ({ open, onClose, onReset }) => {
  const [picked, setPicked] = useState(null);
  const close = () => { setPicked(null); onClose(); };
  const undoChoice = useUndoChoice(open, false);
  const choices = [{ ...undoChoice, color: 'primary' }, ...BASE_CHOICES];
  const choice = choices.find(c => c.key === picked);
  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="xs">
      <DialogTitle>{choice ? choice.title : '복습 기록 초기화'}</DialogTitle>
      <DialogContent>
        {!choice ? (
          <>
            <Typography gutterBottom>어떤 복습 데이터를 초기화하시겠습니까?</Typography>
            <Box display="flex" flexDirection="column" gap={1} mt={2}>
              {choices.map((c, i) => (
                <Button key={c.key} onClick={() => setPicked(c.key)} color={c.color || 'primary'} disabled={c.disabled}
                  variant={i === 0 ? 'outlined' : 'text'} sx={{ justifyContent: 'flex-start', textAlign: 'left', wordBreak: 'keep-all' }}>
                  {c.title}
                </Button>
              ))}
            </Box>
          </>
        ) : (
          <Typography>{choice.safe ? `${choice.desc} 되돌릴까요?` : `${choice.desc} 되돌릴 수 없습니다. 지울까요?`}</Typography>
        )}
      </DialogContent>
      <DialogActions>
        {choice ? (
          <>
            <Button onClick={() => setPicked(null)}>뒤로</Button>
            <Button color={choice.safe ? 'primary' : 'error'} variant="contained"
              onClick={() => { choice.types.forEach(t => onReset(t, t === 'reviewLog' ? { skipConfirm: true } : undefined)); close(); }}>
              {choice.safe ? '되돌리기' : '지우기'}
            </Button>
          </>
        ) : (
          <Button onClick={close}>취소</Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

const ResetDialog = IS_LAMP ? LampResetDialog : BaseResetDialog;

export default ResetDialog;
