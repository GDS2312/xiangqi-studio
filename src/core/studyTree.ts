// Interactive Variation Tree (变着树) & Personal Study data model

import {
  INITIAL_FEN,
  Side,
  applyMove,
  boardToPositionKey,
  parseFen,
  toFen,
  uciToChinese,
} from './xiangqi';

export type MoveBadge = '' | '!!' | '!' | '?!' | '?' | '??' | 'knife' | 'trap';

export const BADGE_META: Record<MoveBadge, { label: string; short: string; color: string }> = {
  '': { label: '无标记', short: '', color: '' },
  '!!': { label: '妙手', short: '!!', color: '#0d9488' },
  '!': { label: '好手', short: '!', color: '#2563eb' },
  '?!': { label: '疑手', short: '?!', color: '#d97706' },
  '?': { label: '失误', short: '?', color: '#ea580c' },
  '??': { label: '恶手', short: '??', color: '#dc2626' },
  knife: { label: '飞刀', short: '飞刀', color: '#9333ea' },
  trap: { label: '陷阱', short: '陷阱', color: '#be123c' },
};

export interface StudyNode {
  id: string;
  parentId: string | null;
  uci: string; // empty for root
  zh: string; // Chinese vertical notation, empty for root
  fen: string;
  posKey: string; // board + side (for fast reverse lookup)
  ply: number;
  sideMoved: Side | null;
  children: string[]; // ordered; children[0] is main line
  comment: string;
  badge: MoveBadge;
  evalCp?: number; // Red perspective cp
  evalMate?: number | null;
  bestUci?: string;
}

export interface StudyRecord {
  id: string;
  title: string;
  red: string;
  black: string;
  event: string;
  opening: string;
  tags: string[];
  updatedAt: number;
  rootId: string;
  nodes: Record<string, StudyNode>;
}

let idCounter = 1;
export function genNodeId(): string {
  return `n_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

export function createEmptyStudy(
  meta?: Partial<Pick<StudyRecord, 'title' | 'red' | 'black' | 'event' | 'opening' | 'tags'>>,
  startFen = INITIAL_FEN
): StudyRecord {
  const { board, side } = parseFen(startFen);
  const rootId = 'root';
  const root: StudyNode = {
    id: rootId,
    parentId: null,
    uci: '',
    zh: '',
    fen: startFen,
    posKey: boardToPositionKey(board, side),
    ply: 0,
    sideMoved: null,
    children: [],
    comment: '',
    badge: '',
  };
  return {
    id: `study_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: meta?.title || '未命名打谱研究',
    red: meta?.red || '红方',
    black: meta?.black || '黑方',
    event: meta?.event || '个人打谱',
    opening: meta?.opening || '自由研究',
    tags: meta?.tags || [],
    updatedAt: Date.now(),
    rootId,
    nodes: { [rootId]: root },
  };
}

export function addOrFocusMove(
  study: StudyRecord,
  parentId: string,
  uci: string
): { study: StudyRecord; nodeId: string } | null {
  const parent = study.nodes[parentId];
  if (!parent) return null;

  // Check if this move already exists as a child
  for (const cid of parent.children) {
    if (study.nodes[cid]?.uci === uci) {
      return { study, nodeId: cid };
    }
  }

  const { board, side, halfmove, fullmove } = parseFen(parent.fen);
  const applied = applyMove(board, uci);
  if (!applied) return null;

  const zh = uciToChinese(board, uci);
  const nextSide: Side = side === 'w' ? 'b' : 'w';
  const nextFull = side === 'b' ? fullmove + 1 : fullmove;
  const nextHalf = applied.move.captured || applied.move.piece.toLowerCase() === 'p' ? 0 : halfmove + 1;
  const nextFen = toFen(applied.nextBoard, nextSide, nextHalf, nextFull);
  const nextPosKey = boardToPositionKey(applied.nextBoard, nextSide);

  const newId = genNodeId();
  const newNode: StudyNode = {
    id: newId,
    parentId,
    uci,
    zh,
    fen: nextFen,
    posKey: nextPosKey,
    ply: parent.ply + 1,
    sideMoved: side,
    children: [],
    comment: '',
    badge: '',
  };

  const nextNodes: Record<string, StudyNode> = {
    ...study.nodes,
    [parentId]: {
      ...parent,
      children: [...parent.children, newId],
    },
    [newId]: newNode,
  };

  return {
    study: { ...study, nodes: nextNodes, updatedAt: Date.now() },
    nodeId: newId,
  };
}

export function updateNodeFields(
  study: StudyRecord,
  nodeId: string,
  patch: Partial<Pick<StudyNode, 'comment' | 'badge' | 'evalCp' | 'evalMate' | 'bestUci'>>
): StudyRecord {
  const node = study.nodes[nodeId];
  if (!node) return study;
  return {
    ...study,
    updatedAt: Date.now(),
    nodes: {
      ...study.nodes,
      [nodeId]: { ...node, ...patch },
    },
  };
}

export function promoteVariation(study: StudyRecord, nodeId: string): StudyRecord {
  const node = study.nodes[nodeId];
  if (!node || !node.parentId) return study;
  const parent = study.nodes[node.parentId];
  if (!parent) return study;
  const idx = parent.children.indexOf(nodeId);
  if (idx <= 0) return study;
  const nextChildren = [nodeId, ...parent.children.filter((id) => id !== nodeId)];
  return {
    ...study,
    updatedAt: Date.now(),
    nodes: {
      ...study.nodes,
      [parent.id]: { ...parent, children: nextChildren },
    },
  };
}

export function deleteBranch(study: StudyRecord, nodeId: string): { study: StudyRecord; fallbackId: string } {
  const node = study.nodes[nodeId];
  if (!node || !node.parentId) return { study, fallbackId: study.rootId };
  const parent = study.nodes[node.parentId];
  const nextNodes = { ...study.nodes };

  const removeRec = (id: string) => {
    const cur = nextNodes[id];
    if (!cur) return;
    for (const cid of cur.children) removeRec(cid);
    delete nextNodes[id];
  };
  removeRec(nodeId);

  nextNodes[parent.id] = {
    ...parent,
    children: parent.children.filter((id) => id !== nodeId),
  };

  return {
    study: { ...study, nodes: nextNodes, updatedAt: Date.now() },
    fallbackId: parent.id,
  };
}

export function getMainLineNodes(study: StudyRecord): StudyNode[] {
  const line: StudyNode[] = [];
  let cur: StudyNode | undefined = study.nodes[study.rootId];
  while (cur) {
    line.push(cur);
    cur = cur.children.length > 0 ? study.nodes[cur.children[0]] : undefined;
  }
  return line;
}

export function getPathToNode(study: StudyRecord, nodeId: string): StudyNode[] {
  const path: StudyNode[] = [];
  let cur: StudyNode | undefined = study.nodes[nodeId];
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId ? study.nodes[cur.parentId] : undefined;
  }
  return path;
}

export function exportStudyToPgn(study: StudyRecord, format: 'zh' | 'uci' = 'zh'): string {
  const root = study.nodes[study.rootId];
  const lines: string[] = [
    `[Game "Chinese Chess"]`,
    `[Event "${study.event || '个人打谱'}"]`,
    `[Red "${study.red || '红方'}"]`,
    `[Black "${study.black || '黑方'}"]`,
    `[Opening "${study.opening || ''}"]`,
  ];
  if (root.fen !== INITIAL_FEN) {
    lines.push(`[FEN "${root.fen}"]`);
  }
  lines.push('');

  const serialize = (nodeId: string): string => {
    const node = study.nodes[nodeId];
    if (!node || node.children.length === 0) return '';
    const [mainId, ...alts] = node.children;
    const main = study.nodes[mainId];
    if (!main) return '';

    const fmtMove = (n: StudyNode, forceNum = false) => {
      const round = Math.ceil(n.ply / 2);
      const prefix = n.sideMoved === 'w' ? `${round}. ` : forceNum ? `${round}... ` : '';
      const mv = format === 'zh' ? n.zh : n.uci;
      const cmt = n.comment ? ` {${n.comment}}` : '';
      return `${prefix}${mv}${cmt}`;
    };

    const parts: string[] = [fmtMove(main, node.id === study.rootId)];
    for (const altId of alts) {
      const alt = study.nodes[altId];
      if (!alt) continue;
      const altTail = serialize(altId);
      parts.push(`(${fmtMove(alt, true)}${altTail ? ' ' + altTail : ''})`);
    }
    const tail = serialize(mainId);
    if (tail) parts.push(tail);
    return parts.join(' ');
  };

  lines.push(serialize(study.rootId) + ' *');
  return lines.join('\n');
}
