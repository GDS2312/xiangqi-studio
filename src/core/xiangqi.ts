// Complete Xiangqi (Chinese Chess) rules engine, FEN, UCI/ICCS, and Chinese notation converter

export type Side = 'w' | 'b';

export type PieceChar =
  | 'R' | 'N' | 'B' | 'A' | 'K' | 'C' | 'P'
  | 'r' | 'n' | 'b' | 'a' | 'k' | 'c' | 'p';

export type Board = (PieceChar | '')[][]; // 10 rows (0=black top .. 9=red bottom) x 9 cols (0=a .. 8=i)

export interface Square {
  r: number;
  c: number;
}

export interface Move {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  uci: string;
  piece: PieceChar;
  captured?: PieceChar;
}

export const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

export const PIECE_LABELS: Record<PieceChar, string> = {
  K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
  k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒',
};

const RED_NUMS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_NUMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const RED_STEPS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const BLACK_STEPS = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function isRedPiece(p: string): p is PieceChar {
  return p.length === 1 && p >= 'A' && p <= 'Z';
}

export function isBlackPiece(p: string): p is PieceChar {
  return p.length === 1 && p >= 'a' && p <= 'z';
}

export function pieceSide(p: string): Side | null {
  if (!p) return null;
  return isRedPiece(p) ? 'w' : 'b';
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

export function parseFen(fen: string): { board: Board; side: Side; halfmove: number; fullmove: number } {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0].split('/');
  const board: Board = Array.from({ length: 10 }, () => Array(9).fill(''));
  for (let r = 0; r < 10 && r < rows.length; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '9') {
        c += Number(ch);
      } else if (c < 9) {
        board[r][c] = ch as PieceChar;
        c++;
      }
    }
  }
  const side: Side = parts[1] === 'b' ? 'b' : 'w';
  const halfmove = Number(parts[4]) || 0;
  const fullmove = Number(parts[5]) || 1;
  return { board, side, halfmove, fullmove };
}

export function boardToPositionKey(board: Board, side: Side): string {
  const rows: string[] = [];
  for (let r = 0; r < 10; r++) {
    let out = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const ch = board[r][c];
      if (!ch) {
        empty++;
      } else {
        if (empty) {
          out += empty;
          empty = 0;
        }
        out += ch;
      }
    }
    if (empty) out += empty;
    rows.push(out);
  }
  return `${rows.join('/')} ${side}`;
}

export function toFen(board: Board, side: Side, halfmove = 0, fullmove = 1): string {
  return `${boardToPositionKey(board, side)} - - ${halfmove} ${fullmove}`;
}

export function sqToUci(r: number, c: number): string {
  return String.fromCharCode(97 + c) + String(9 - r);
}

export function uciToCoords(uci: string): { fr: number; fc: number; tr: number; tc: number } | null {
  if (!uci || uci.length !== 4) return null;
  const fc = uci.charCodeAt(0) - 97;
  const fr = 9 - (uci.charCodeAt(1) - 48);
  const tc = uci.charCodeAt(2) - 97;
  const tr = 9 - (uci.charCodeAt(3) - 48);
  if (fc < 0 || fc > 8 || tc < 0 || tc > 8 || fr < 0 || fr > 9 || tr < 0 || tr > 9) return null;
  return { fr, fc, tr, tc };
}

export function inBoard(r: number, c: number): boolean {
  return r >= 0 && r <= 9 && c >= 0 && c <= 8;
}

export function inPalace(r: number, c: number, side: Side): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'w' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function findKing(board: Board, side: Side): Square | null {
  const target: PieceChar = side === 'w' ? 'K' : 'k';
  const rStart = side === 'w' ? 7 : 0;
  const rEnd = side === 'w' ? 9 : 2;
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = 3; c <= 5; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  // fallback full scan
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

export function kingsFacing(board: Board): boolean {
  const rk = findKing(board, 'w');
  const bk = findKing(board, 'b');
  if (!rk || !bk || rk.c !== bk.c) return false;
  for (let r = bk.r + 1; r < rk.r; r++) {
    if (board[r][rk.c]) return false;
  }
  return true;
}

function generatePseudoMovesForPiece(board: Board, r: number, c: number): Square[] {
  const p = board[r][c];
  if (!p) return [];
  const side = pieceSide(p)!;
  const targets: Square[] = [];
  const canLand = (nr: number, nc: number) => {
    if (!inBoard(nr, nc)) return false;
    const dst = board[nr][nc];
    return !dst || pieceSide(dst) !== side;
  };

  const lower = p.toLowerCase();

  if (lower === 'k') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(nr, nc, side) && canLand(nr, nc)) targets.push({ r: nr, c: nc });
    }
  } else if (lower === 'a') {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(nr, nc, side) && canLand(nr, nc)) targets.push({ r: nr, c: nc });
    }
  } else if (lower === 'b') {
    for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBoard(nr, nc)) continue;
      if (side === 'w' && nr < 5) continue;
      if (side === 'b' && nr > 4) continue;
      if (board[r + dr / 2][c + dc / 2]) continue; // elephant eye blocked
      if (canLand(nr, nc)) targets.push({ r: nr, c: nc });
    }
  } else if (lower === 'n') {
    const jumps: [number, number, number, number][] = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1], [1, 2, 0, 1],
    ];
    for (const [dr, dc, lr, lc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBoard(nr, nc)) continue;
      if (board[r + lr][c + lc]) continue; // horse leg blocked
      if (canLand(nr, nc)) targets.push({ r: nr, c: nc });
    }
  } else if (lower === 'r') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBoard(nr, nc)) {
        const dst = board[nr][nc];
        if (!dst) {
          targets.push({ r: nr, c: nc });
        } else {
          if (pieceSide(dst) !== side) targets.push({ r: nr, c: nc });
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (lower === 'c') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = r + dr;
      let nc = c + dc;
      let jumped = false;
      while (inBoard(nr, nc)) {
        const dst = board[nr][nc];
        if (!jumped) {
          if (!dst) {
            targets.push({ r: nr, c: nc });
          } else {
            jumped = true;
          }
        } else if (dst) {
          if (pieceSide(dst) !== side) targets.push({ r: nr, c: nc });
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (lower === 'p') {
    const forward = side === 'w' ? -1 : 1;
    if (canLand(r + forward, c)) targets.push({ r: r + forward, c });
    const crossed = side === 'w' ? r <= 4 : r >= 5;
    if (crossed) {
      if (canLand(r, c - 1)) targets.push({ r, c: c - 1 });
      if (canLand(r, c + 1)) targets.push({ r, c: c + 1 });
    }
  }
  return targets;
}

export function isInCheck(board: Board, side: Side): boolean {
  const king = findKing(board, side);
  if (!king) return false;
  if (kingsFacing(board)) return true;
  const opp: Side = side === 'w' ? 'b' : 'w';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || pieceSide(p) !== opp) continue;
      const moves = generatePseudoMovesForPiece(board, r, c);
      if (moves.some((m) => m.r === king.r && m.c === king.c)) return true;
    }
  }
  return false;
}

export function generateLegalMoves(board: Board, side: Side): Move[] {
  const legal: Move[] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || pieceSide(p) !== side) continue;
      const targets = generatePseudoMovesForPiece(board, r, c);
      for (const t of targets) {
        const captured = board[t.r][t.c] || undefined;
        board[t.r][t.c] = p;
        board[r][c] = '';
        const bad = isInCheck(board, side);
        board[r][c] = p;
        board[t.r][t.c] = captured || '';
        if (!bad) {
          legal.push({
            fr: r,
            fc: c,
            tr: t.r,
            tc: t.c,
            uci: sqToUci(r, c) + sqToUci(t.r, t.c),
            piece: p,
            captured,
          });
        }
      }
    }
  }
  return legal;
}

export function applyMove(board: Board, uci: string): { nextBoard: Board; move: Move } | null {
  const coords = uciToCoords(uci);
  if (!coords) return null;
  const piece = board[coords.fr][coords.fc];
  if (!piece) return null;
  const nextBoard = cloneBoard(board);
  const captured = nextBoard[coords.tr][coords.tc] || undefined;
  nextBoard[coords.tr][coords.tc] = piece;
  nextBoard[coords.fr][coords.fc] = '';
  return {
    nextBoard,
    move: { ...coords, uci, piece, captured },
  };
}

// Convert a legal UCI move on the given board into standard Chinese vertical notation (e.g. 炮二平五, 马8进7, 前车平四)
export function uciToChinese(board: Board, uci: string): string {
  const coords = uciToCoords(uci);
  if (!coords) return uci;
  const { fr, fc, tr, tc } = coords;
  const p = board[fr][fc];
  if (!p) return uci;
  const side = pieceSide(p)!;
  const isRed = side === 'w';
  const nums = isRed ? RED_NUMS : BLACK_NUMS;
  const steps = isRed ? RED_STEPS : BLACK_STEPS;
  const label = PIECE_LABELS[p];

  // Check for same-file duplicate pieces (excluding advisors & elephants where convention is simpler)
  const sameFileRows: number[] = [];
  if (p.toLowerCase() !== 'a' && p.toLowerCase() !== 'b') {
    for (let r = 0; r < 10; r++) {
      if (board[r][fc] === p) sameFileRows.push(r);
    }
  }

  let prefix = `${label}${nums[fc]}`;
  if (sameFileRows.length >= 2) {
    // Sort from front (closest to opponent) to back
    const ordered = isRed
      ? sameFileRows.slice().sort((a, b) => a - b)
      : sameFileRows.slice().sort((a, b) => b - a);
    const idx = ordered.indexOf(fr);
    if (ordered.length === 2) {
      prefix = `${idx === 0 ? '前' : '后'}${label}`;
    } else if (ordered.length === 3) {
      prefix = `${idx === 0 ? '前' : idx === 1 ? '中' : '后'}${label}`;
    } else {
      prefix = `${isRed ? RED_STEPS[idx + 1] : BLACK_STEPS[idx + 1]}${label}`;
    }
  }

  let action = '平';
  let targetStr = nums[tc];
  const lower = p.toLowerCase();
  const isLinear = lower === 'r' || lower === 'c' || lower === 'p' || lower === 'k';

  if (fr === tr) {
    action = '平';
    targetStr = nums[tc];
  } else {
    const advancing = isRed ? tr < fr : tr > fr;
    action = advancing ? '进' : '退';
    if (isLinear) {
      targetStr = steps[Math.abs(tr - fr)];
    } else {
      targetStr = nums[tc];
    }
  }

  return `${prefix}${action}${targetStr}`;
}

// Normalize full-width digits / variant Chinese characters and match against all legal moves
function normalizeZhMove(text: string): string {
  return text
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/馬/g, '马')
    .replace(/車/g, '车')
    .replace(/砲/g, '炮')
    .replace(/包/g, '炮')
    .replace(/帥/g, '帅')
    .replace(/將/g, '将')
    .replace(/進/g, '进')
    .replace(/後/g, '后');
}

export function chineseToUci(board: Board, side: Side, zhMove: string): string | null {
  const norm = normalizeZhMove(zhMove);
  const legal = generateLegalMoves(board, side);
  for (const mv of legal) {
    if (normalizeZhMove(uciToChinese(board, mv.uci)) === norm) {
      return mv.uci;
    }
  }
  // Relaxed match for 红仕/黑士 or 红相/黑象 or 1-9 vs 一-九
  const numMap: Record<string, string> = {
    '1': '一', '2': '二', '3': '三', '4': '四', '5': '五',
    '6': '六', '7': '七', '8': '八', '9': '九',
  };
  const toCnNum = (s: string) => s.replace(/[1-9]/g, (d) => numMap[d] || d).replace(/士/g, '仕').replace(/象/g, '相').replace(/卒/g, '兵').replace(/将/g, '帅');
  const normRelaxed = toCnNum(norm);
  for (const mv of legal) {
    if (toCnNum(normalizeZhMove(uciToChinese(board, mv.uci))) === normRelaxed) {
      return mv.uci;
    }
  }
  return null;
}

export function pvUciToChinese(startFen: string, pvUci: string[], maxLen = 8): string[] {
  let { board } = parseFen(startFen);
  const result: string[] = [];
  for (let i = 0; i < Math.min(pvUci.length, maxLen); i++) {
    const uci = pvUci[i];
    const zh = uciToChinese(board, uci);
    result.push(zh);
    const applied = applyMove(board, uci);
    if (!applied) break;
    board = applied.nextBoard;
  }
  return result;
}
