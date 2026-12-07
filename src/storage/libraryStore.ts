// Browser IndexedDB storage for Personal Studies + Live-Imported Custom Master Games

import { StudyRecord } from '../core/studyTree';
import { ParsedGameMeta } from '../core/parsers';
import { INITIAL_FEN, applyMove, boardToPositionKey, parseFen } from '../core/xiangqi';

const DB_NAME = 'xiangqi_studio_db';
const DB_VERSION = 1;
const STORE_STUDIES = 'studies';
const STORE_CUSTOM_MASTERS = 'custom_masters';

export interface CustomMasterGame {
  id: string;
  e: string;
  r: string;
  b: string;
  y: string;
  res: 'r' | 'b' | 'd' | 'u';
  m: string[]; // UCI moves
  addedAt: number;
  positions: Record<string, string>; // posKey -> next uci move (first 24 plies)
}

export interface PersonalMatch {
  studyId: string;
  studyTitle: string;
  nodeId: string;
  ply: number;
  nextMoves: { uci: string; zh: string; badge: string }[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STUDIES)) {
        db.createObjectStore(STORE_STUDIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_MASTERS)) {
        db.createObjectStore(STORE_CUSTOM_MASTERS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listStudies(): Promise<StudyRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDIES, 'readonly');
    const req = tx.objectStore(STORE_STUDIES).getAll();
    req.onsuccess = () => {
      const items = (req.result as StudyRecord[]).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveStudy(study: StudyRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDIES, 'readwrite');
    tx.objectStore(STORE_STUDIES).put(study);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeStudy(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDIES, 'readwrite');
    tx.objectStore(STORE_STUDIES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function findPersonalPositionMatches(
  studies: StudyRecord[],
  posKey: string,
  excludeStudyId?: string
): PersonalMatch[] {
  const matches: PersonalMatch[] = [];
  for (const s of studies) {
    if (s.id === excludeStudyId) continue;
    for (const node of Object.values(s.nodes)) {
      if (node.posKey === posKey) {
        matches.push({
          studyId: s.id,
          studyTitle: s.title,
          nodeId: node.id,
          ply: node.ply,
          nextMoves: node.children
            .map((cid) => s.nodes[cid])
            .filter(Boolean)
            .map((c) => ({ uci: c.uci, zh: c.zh, badge: c.badge })),
        });
        break;
      }
    }
  }
  return matches;
}

// Custom Master Games (user can drag-drop latest tournament PGNs directly in the browser!)
export async function listCustomMasterGames(): Promise<CustomMasterGame[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CUSTOM_MASTERS, 'readonly');
    const req = tx.objectStore(STORE_CUSTOM_MASTERS).getAll();
    req.onsuccess = () => resolve(req.result as CustomMasterGame[]);
    req.onerror = () => reject(req.error);
  });
}

export async function addCustomMasterGames(games: ParsedGameMeta[]): Promise<number> {
  const db = await openDb();
  let count = 0;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CUSTOM_MASTERS, 'readwrite');
    const store = tx.objectStore(STORE_CUSTOM_MASTERS);

    for (const g of games) {
      if (g.uciMoves.length < 4 || g.startFen !== INITIAL_FEN) continue;
      let { board, side } = parseFen(INITIAL_FEN);
      const positions: Record<string, string> = {};
      const limit = Math.min(g.uciMoves.length, 24);
      for (let i = 0; i < limit; i++) {
        const uci = g.uciMoves[i];
        positions[boardToPositionKey(board, side)] = uci;
        const applied = applyMove(board, uci);
        if (!applied) break;
        board = applied.nextBoard;
        side = side === 'w' ? 'b' : 'w';
      }
      const id = `cm_${g.red}_${g.black}_${g.uciMoves.slice(0, 12).join('')}`.slice(0, 80);
      const record: CustomMasterGame = {
        id,
        e: g.event,
        r: g.red,
        b: g.black,
        y: g.year || String(new Date().getFullYear()),
        res: g.result,
        m: g.uciMoves,
        addedAt: Date.now(),
        positions,
      };
      store.put(record);
      count++;
    }
    tx.oncomplete = () => resolve(count);
    tx.onerror = () => reject(tx.error);
  });
}
