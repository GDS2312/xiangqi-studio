// Multi-format Xiangqi importer: FEN, PGN (UCI / Chinese), Dongping DhtmlXQ, plain Chinese move lists

import {
  INITIAL_FEN,
  applyMove,
  chineseToUci,
  parseFen,
  sqToUci,
} from './xiangqi';
import { StudyRecord, addOrFocusMove, createEmptyStudy } from './studyTree';

export interface ParsedGameMeta {
  title: string;
  event: string;
  red: string;
  black: string;
  year: string;
  result: 'r' | 'b' | 'd' | 'u';
  startFen: string;
  uciMoves: string[];
}

// Convert Dongping DhtmlXQ 4-digit move string (e.g. "7747") to UCI ("h2e2")
function dhtmlMoveToUci(digits: string): string | null {
  if (digits.length !== 4) return null;
  const fc = Number(digits[0]);
  const fr = Number(digits[1]);
  const tc = Number(digits[2]);
  const tr = Number(digits[3]);
  if ([fc, fr, tc, tr].some((n) => Number.isNaN(n) || n < 0)) return null;
  if (fc > 8 || tc > 8 || fr > 9 || tr > 9) return null;
  return sqToUci(fr, fc) + sqToUci(tr, tc);
}

// Parse a single Dongping DhtmlXQ text block
export function parseDhtmlXQ(raw: string): ParsedGameMeta | null {
  const getTag = (name: string) => {
    const m = raw.match(new RegExp(`\\[DhtmlXQ_${name}\\]([\\s\\S]*?)\\[/DhtmlXQ_${name}\\]`, 'i'));
    return m ? m[1].trim() : '';
  };
  const movelist = getTag('movelist');
  if (!movelist) return null;

  const uciMoves: string[] = [];
  for (let i = 0; i + 3 < movelist.length; i += 4) {
    const uci = dhtmlMoveToUci(movelist.slice(i, i + 4));
    if (uci) uciMoves.push(uci);
  }
  const title = getTag('title') || '东萍导入棋谱';
  const event = getTag('event') || title;
  const red = getTag('red') || '红方';
  const black = getTag('black') || '黑方';
  const dateStr = getTag('date') || event;
  const yearMatch = dateStr.match(/(19|20)\d{2}/);
  const resText = getTag('result');
  let result: 'r' | 'b' | 'd' | 'u' = 'u';
  if (/红胜|1-0/.test(resText)) result = 'r';
  else if (/黑胜|0-1/.test(resText)) result = 'b';
  else if (/和|1\/2/.test(resText)) result = 'd';

  return {
    title,
    event,
    red,
    black,
    year: yearMatch ? yearMatch[0] : '',
    result,
    startFen: INITIAL_FEN,
    uciMoves,
  };
}

// Parse one or multiple PGN games (supports both UCI and Chinese vertical notation)
export function parseMultiPgn(raw: string): ParsedGameMeta[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Check DhtmlXQ first
  if (trimmed.includes('[DhtmlXQ_movelist]')) {
    const single = parseDhtmlXQ(trimmed);
    return single ? [single] : [];
  }

  // Check pure FEN
  if (/^[rnbakcpRNBAKCP1-9/]+\s+[wb]/.test(trimmed) && !trimmed.includes('\n')) {
    return [
      {
        title: '自定义 FEN 局面',
        event: '局面研究',
        red: '红方',
        black: '黑方',
        year: String(new Date().getFullYear()),
        result: 'u',
        startFen: trimmed,
        uciMoves: [],
      },
    ];
  }

  const lines = trimmed.split(/\r?\n/);
  const blocks: { headers: Record<string, string>; body: string }[] = [];
  let headers: Record<string, string> = {};
  let bodyLines: string[] = [];

  const flush = () => {
    const body = bodyLines.join(' ').trim();
    if (body || Object.keys(headers).length > 0) {
      blocks.push({ headers, body });
    }
    headers = {};
    bodyLines = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (bodyLines.length > 0) flush();
      continue;
    }
    const hm = t.match(/^\[([A-Za-z0-9_]+)\s+"(.*)"\]$/);
    if (hm) {
      if (bodyLines.length > 0) flush();
      headers[hm[1]] = hm[2];
    } else {
      bodyLines.push(t);
    }
  }
  if (bodyLines.length > 0 || Object.keys(headers).length > 0) flush();

  const games: ParsedGameMeta[] = [];
  for (const blk of blocks) {
    const startFen = blk.headers.FEN || INITIAL_FEN;
    const cleaned = blk.body
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\d+\.+/g, ' ');
    const tokens = cleaned.split(/\s+/).filter(Boolean);

    let { board, side } = parseFen(startFen);
    const uciMoves: string[] = [];
    let detectedRes = blk.headers.Result || '';

    for (const tok of tokens) {
      if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
        if (!detectedRes) detectedRes = tok;
        continue;
      }
      let uci: string | null = null;
      if (/^[a-i][0-9][a-i][0-9]$/.test(tok)) {
        uci = tok;
      } else if (/^[\u4e00-\u9fa5０-９0-9]{4}$/.test(tok)) {
        uci = chineseToUci(board, side, tok);
      }
      if (!uci) continue;
      const applied = applyMove(board, uci);
      if (!applied) break;
      uciMoves.push(uci);
      board = applied.nextBoard;
      side = side === 'w' ? 'b' : 'w';
    }

    if (uciMoves.length > 0 || startFen !== INITIAL_FEN) {
      const event = blk.headers.Event || '导入对局';
      const red = blk.headers.Red || blk.headers.White || '红方';
      const black = blk.headers.Black || '黑方';
      const dateMatch = (blk.headers.Date || event).match(/(19|20)\d{2}/);
      let result: 'r' | 'b' | 'd' | 'u' = 'u';
      if (detectedRes === '1-0' || /红胜/.test(detectedRes)) result = 'r';
      else if (detectedRes === '0-1' || /黑胜/.test(detectedRes)) result = 'b';
      else if (detectedRes === '1/2-1/2' || /和/.test(detectedRes)) result = 'd';

      games.push({
        title: `${red} vs ${black}`,
        event,
        red,
        black,
        year: dateMatch ? dateMatch[0] : '',
        result,
        startFen,
        uciMoves,
      });
    }
  }

  return games;
}

export function buildStudyFromParsedGame(game: ParsedGameMeta): { study: StudyRecord; lastNodeId: string } {
  let study = createEmptyStudy(
    {
      title: game.title,
      red: game.red,
      black: game.black,
      event: game.event,
      opening: detectOpeningName(game.uciMoves),
      tags: game.year ? [game.year] : [],
    },
    game.startFen
  );
  let curId = study.rootId;
  for (const uci of game.uciMoves) {
    const res = addOrFocusMove(study, curId, uci);
    if (!res) break;
    study = res.study;
    curId = res.nodeId;
  }
  return { study, lastNodeId: curId };
}

export function detectOpeningName(uciMoves: string[]): string {
  const m1 = uciMoves[0];
  const m2 = uciMoves[1];
  const m3 = uciMoves[2];
  if (!m1) return '初始局面';
  if (m1 === 'h2e2' || m1 === 'b2e2') {
    if (m2 === 'h9g7' || m2 === 'b9c7') {
      if (m3 === 'h0g2' || m3 === 'b0c2') return '中炮对屏风马';
      return '中炮对马局';
    }
    if (m2 === 'h7e7' || m2 === 'b7e7') return '顺手炮 / 列手炮';
    if (m2 === 'b7d7' || m2 === 'h7f7') return '中炮对反宫马/士角炮';
    return '中炮局';
  }
  if (m1 === 'c3c4' || m1 === 'g3g4') return '仙人指路';
  if (m1 === 'c0e2' || m1 === 'g0e2') return '飞相局';
  if (m1 === 'b0c2' || m1 === 'h0g2') return '起马局';
  if (m1 === 'b2d2' || m1 === 'h2f2') return '士角炮';
  if (m1 === 'h2f2' || m1 === 'b2c2') return '过宫炮';
  return '特色布局';
}
