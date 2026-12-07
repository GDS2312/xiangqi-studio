import React, { useMemo, useState } from 'react';
import {
  Board,
  PIECE_LABELS,
  Side,
  Square,
  generateLegalMoves,
  isInCheck,
  pieceSide,
  uciToCoords,
} from '../core/xiangqi';

export interface BoardArrow {
  uci: string;
  color: string;
  opacity?: number;
  width?: number;
}

interface XiangqiBoardProps {
  board: Board;
  side: Side;
  flipped: boolean;
  lastMoveUci?: string;
  arrows?: BoardArrow[];
  onMove: (uci: string) => void;
}

const CELL = 60;
const PAD_X = 42;
const PAD_Y = 50;
const WIDTH = PAD_X * 2 + CELL * 8; // 564
const HEIGHT = PAD_Y * 2 + CELL * 9; // 640

const CROSS_POINTS: [number, number][] = [
  [2, 1], [2, 7], [7, 1], [7, 7],
  [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
  [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
];

export const XiangqiBoard: React.FC<XiangqiBoardProps> = ({
  board,
  side,
  flipped,
  lastMoveUci,
  arrows = [],
  onMove,
}) => {
  const [selected, setSelected] = useState<Square | null>(null);

  const legalMoves = useMemo(() => generateLegalMoves(board, side), [board, side]);
  const inCheckSide = useMemo(() => (isInCheck(board, side) ? side : null), [board, side]);

  const legalTargets = useMemo(() => {
    if (!selected) return new Set<string>();
    const set = new Set<string>();
    for (const m of legalMoves) {
      if (m.fr === selected.r && m.fc === selected.c) {
        set.add(`${m.tr},${m.tc}`);
      }
    }
    return set;
  }, [legalMoves, selected]);

  const lastCoords = useMemo(() => (lastMoveUci ? uciToCoords(lastMoveUci) : null), [lastMoveUci]);

  const toXY = (r: number, c: number) => {
    const dr = flipped ? 9 - r : r;
    const dc = flipped ? 8 - c : c;
    return { x: PAD_X + dc * CELL, y: PAD_Y + dr * CELL };
  };

  const handleSquareClick = (r: number, c: number) => {
    const clickedPiece = board[r][c];
    if (selected) {
      const targetMove = legalMoves.find(
        (m) => m.fr === selected.r && m.fc === selected.c && m.tr === r && m.tc === c
      );
      if (targetMove) {
        setSelected(null);
        onMove(targetMove.uci);
        return;
      }
    }

    if (clickedPiece && pieceSide(clickedPiece) === side) {
      if (selected && selected.r === r && selected.c === c) {
        setSelected(null);
      } else {
        setSelected({ r, c });
      }
    } else {
      setSelected(null);
    }
  };

  const renderCrosshair = (r: number, c: number) => {
    const { x, y } = toXY(r, c);
    const g = 5;
    const l = 11;
    const leftSide = flipped ? c < 8 : c > 0;
    const rightSide = flipped ? c > 0 : c < 8;
    const paths: string[] = [];
    if (leftSide) {
      paths.push(`M${x - g - l},${y - g} H${x - g} V${y - g - l}`);
      paths.push(`M${x - g - l},${y + g} H${x - g} V${y + g + l}`);
    }
    if (rightSide) {
      paths.push(`M${x + g + l},${y - g} H${x + g} V${y - g - l}`);
      paths.push(`M${x + g + l},${y + g} H${x + g} V${y + g + l}`);
    }
    return (
      <path
        key={`ch-${r}-${c}`}
        d={paths.join(' ')}
        fill="none"
        stroke="var(--board-line)"
        strokeWidth="1.25"
        opacity="0.72"
      />
    );
  };

  const topFiles = flipped
    ? ['一', '二', '三', '四', '五', '六', '七', '八', '九']
    : ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const bottomFiles = flipped
    ? ['9', '8', '7', '6', '5', '4', '3', '2', '1']
    : ['九', '八', '七', '六', '五', '四', '三', '二', '一'];

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      style={{
        width: '100%',
        height: '100%',
        userSelect: 'none',
        filter: 'drop-shadow(0 8px 22px rgba(24,18,12,0.16))',
      }}
    >
      <defs>
        <linearGradient id="boardWood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--board-bg)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--board-bg)" stopOpacity="0.92" />
        </linearGradient>
        <filter id="pieceShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Outer Frame */}
      <rect
        x="4"
        y="4"
        width={WIDTH - 8}
        height={HEIGHT - 8}
        rx="14"
        fill="url(#boardWood)"
        stroke="var(--board-frame)"
        strokeWidth="4"
      />
      <rect
        x={PAD_X - 7}
        y={PAD_Y - 7}
        width={CELL * 8 + 14}
        height={CELL * 9 + 14}
        fill="none"
        stroke="var(--board-line)"
        strokeWidth="2.2"
      />

      {/* Horizontal lines */}
      {Array.from({ length: 10 }, (_, i) => (
        <line
          key={`h-${i}`}
          x1={PAD_X}
          y1={PAD_Y + i * CELL}
          x2={PAD_X + CELL * 8}
          y2={PAD_Y + i * CELL}
          stroke="var(--board-line)"
          strokeWidth={i === 0 || i === 9 ? 1.8 : 1.25}
        />
      ))}

      {/* Vertical lines (split at river except edges) */}
      {Array.from({ length: 9 }, (_, i) => {
        const x = PAD_X + i * CELL;
        if (i === 0 || i === 8) {
          return (
            <line
              key={`v-${i}`}
              x1={x}
              y1={PAD_Y}
              x2={x}
              y2={PAD_Y + CELL * 9}
              stroke="var(--board-line)"
              strokeWidth="1.8"
            />
          );
        }
        return (
          <g key={`v-${i}`}>
            <line x1={x} y1={PAD_Y} x2={x} y2={PAD_Y + CELL * 4} stroke="var(--board-line)" strokeWidth="1.25" />
            <line x1={x} y1={PAD_Y + CELL * 5} x2={x} y2={PAD_Y + CELL * 9} stroke="var(--board-line)" strokeWidth="1.25" />
          </g>
        );
      })}

      {/* Palace Diagonals */}
      <line x1={PAD_X + 3 * CELL} y1={PAD_Y} x2={PAD_X + 5 * CELL} y2={PAD_Y + 2 * CELL} stroke="var(--board-line)" strokeWidth="1.25" />
      <line x1={PAD_X + 5 * CELL} y1={PAD_Y} x2={PAD_X + 3 * CELL} y2={PAD_Y + 2 * CELL} stroke="var(--board-line)" strokeWidth="1.25" />
      <line x1={PAD_X + 3 * CELL} y1={PAD_Y + 7 * CELL} x2={PAD_X + 5 * CELL} y2={PAD_Y + 9 * CELL} stroke="var(--board-line)" strokeWidth="1.25" />
      <line x1={PAD_X + 5 * CELL} y1={PAD_Y + 7 * CELL} x2={PAD_X + 3 * CELL} y2={PAD_Y + 9 * CELL} stroke="var(--board-line)" strokeWidth="1.25" />

      {/* Crosshairs */}
      {CROSS_POINTS.map(([r, c]) => renderCrosshair(r, c))}

      {/* River Labels */}
      <text
        x={PAD_X + CELL * 2}
        y={PAD_Y + CELL * 4.5 + 8}
        textAnchor="middle"
        fill="var(--board-river)"
        fontSize="24"
        fontFamily="'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif"
        letterSpacing="6"
        opacity="0.82"
      >
        楚 河
      </text>
      <text
        x={PAD_X + CELL * 6}
        y={PAD_Y + CELL * 4.5 + 8}
        textAnchor="middle"
        fill="var(--board-river)"
        fontSize="24"
        fontFamily="'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif"
        letterSpacing="6"
        opacity="0.82"
      >
        汉 界
      </text>

      {/* File coordinates */}
      {topFiles.map((lbl, idx) => (
        <text
          key={`tf-${idx}`}
          x={PAD_X + idx * CELL}
          y={18}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="600"
          fill="var(--board-river)"
          opacity="0.82"
        >
          {lbl}
        </text>
      ))}
      {bottomFiles.map((lbl, idx) => (
        <text
          key={`bf-${idx}`}
          x={PAD_X + idx * CELL}
          y={HEIGHT - 9}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="600"
          fill="var(--board-river)"
          opacity="0.82"
        >
          {lbl}
        </text>
      ))}

      {/* Last Move Highlight */}
      {lastCoords && (() => {
        const from = toXY(lastCoords.fr, lastCoords.fc);
        const to = toXY(lastCoords.tr, lastCoords.tc);
        return (
          <g pointerEvents="none">
            <rect
              x={from.x - 24}
              y={from.y - 24}
              width="48"
              height="48"
              rx="8"
              fill="rgba(212, 166, 90, 0.24)"
              stroke="#c98d2b"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <rect
              x={to.x - 26}
              y={to.y - 26}
              width="52"
              height="52"
              rx="10"
              fill="rgba(212, 166, 90, 0.30)"
              stroke="#d99a32"
              strokeWidth="2"
            />
          </g>
        );
      })()}

      {/* Heat-mapped Engine & Cloud Arrows */}
      {arrows.map((ar, idx) => {
        const coords = uciToCoords(ar.uci);
        if (!coords) return null;
        const p1 = toXY(coords.fr, coords.fc);
        const p2 = toXY(coords.tr, coords.tc);
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return null;
        const ux = dx / len;
        const uy = dy / len;
        const startX = p1.x + ux * 18;
        const startY = p1.y + uy * 18;
        const endX = p2.x - ux * 20;
        const endY = p2.y - uy * 20;
        const headLen = 13;
        const angle = Math.atan2(dy, dx);
        const h1x = p2.x - ux * 8 - headLen * Math.cos(angle - Math.PI / 6);
        const h1y = p2.y - uy * 8 - headLen * Math.sin(angle - Math.PI / 6);
        const h2x = p2.x - ux * 8 - headLen * Math.cos(angle + Math.PI / 6);
        const h2y = p2.y - uy * 8 - headLen * Math.sin(angle + Math.PI / 6);
        return (
          <g key={`arrow-${idx}-${ar.uci}`} opacity={ar.opacity ?? 0.84} pointerEvents="none">
            <line
              x1={startX}
              y1={startY}
              x2={endX}
              y2={endY}
              stroke={ar.color}
              strokeWidth={ar.width ?? 6}
              strokeLinecap="round"
            />
            <polygon
              points={`${p2.x - ux * 8},${p2.y - uy * 8} ${h1x},${h1y} ${h2x},${h2y}`}
              fill={ar.color}
            />
          </g>
        );
      })}

      {/* Interactive Hitboxes & Pieces */}
      {Array.from({ length: 10 }, (_, r) =>
        Array.from({ length: 9 }, (_, c) => {
          const p = board[r][c];
          const { x, y } = toXY(r, c);
          const isSel = selected?.r === r && selected?.c === c;
          const isLegal = legalTargets.has(`${r},${c}`);
          const isRed = p && pieceSide(p) === 'w';
          const isKingChecked =
            inCheckSide && ((inCheckSide === 'w' && p === 'K') || (inCheckSide === 'b' && p === 'k'));

          return (
            <g
              key={`sq-${r}-${c}`}
              onClick={() => handleSquareClick(r, c)}
              style={{ cursor: p || isLegal ? 'pointer' : 'default' }}
            >
              <rect x={x - 28} y={y - 28} width="56" height="56" fill="transparent" />

              {isKingChecked && (
                <circle
                  cx={x}
                  cy={y}
                  r="27"
                  fill="rgba(220, 38, 38, 0.25)"
                  stroke="#dc2626"
                  strokeWidth="2.5"
                />
              )}

              {p && (
                <g filter="url(#pieceShadow)">
                  <circle
                    cx={x}
                    cy={y}
                    r="24.5"
                    fill={isRed ? 'var(--piece-red-bg)' : 'var(--piece-black-bg)'}
                    stroke={isSel ? '#d99a32' : isRed ? 'var(--piece-red-ring)' : 'var(--piece-black-ring)'}
                    strokeWidth={isSel ? '3.2' : '2.1'}
                  />
                  <circle
                    cx={x}
                    cy={y}
                    r="20.5"
                    fill="none"
                    stroke={isRed ? 'var(--piece-red-ring)' : 'var(--piece-black-ring)'}
                    strokeWidth="0.9"
                    opacity="0.55"
                  />
                  <text
                    x={x}
                    y={y + 8.5}
                    textAnchor="middle"
                    fontSize="24"
                    fontWeight="700"
                    fontFamily="'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif"
                    fill={isRed ? 'var(--piece-red-text)' : 'var(--piece-black-text)'}
                  >
                    {PIECE_LABELS[p]}
                  </text>
                </g>
              )}

              {isLegal && !p && (
                <circle cx={x} cy={y} r="7.5" fill="var(--jade)" opacity="0.72" />
              )}
              {isLegal && p && (
                <circle
                  cx={x}
                  cy={y}
                  r="26"
                  fill="none"
                  stroke="var(--jade)"
                  strokeWidth="3"
                  strokeDasharray="6 3"
                />
              )}
            </g>
          );
        })
      )}
    </svg>
  );
};
