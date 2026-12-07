// Unified Master Games Explorer: queries 64-sharded 40,711+ WXF Master Index + live-imported browser games

import { CustomMasterGame, listCustomMasterGames } from '../storage/libraryStore';

export interface MasterManifest {
  version: number;
  updatedAt: string;
  totalGames: number;
  indexedPositions: number;
  shardCount: number;
  gameChunkSize: number;
  maxIndexPly: number;
  sources: string[];
  gmCounts?: Record<string, number>;
  featured: {
    id: number;
    e: string;
    r: string;
    b: string;
    y: string;
    res: string;
    plies: number;
  }[];
}

export interface MasterMoveStat {
  uci: string;
  total: number;
  redWin: number;
  draw: number;
  blackWin: number;
}

export interface MasterGameSummary {
  id: number | string;
  red: string;
  black: string;
  year: string;
  event: string;
  res: string;
  plies?: number;
  gmTier?: number; // 2=双特大, 1=单特大, 0=大师/其他
  isCustom?: boolean;
}

export interface MasterPositionResult {
  totalGames: number;
  moves: MasterMoveStat[];
  games: MasterGameSummary[];
}

interface RawShardEntry {
  t: number;
  m: [string, number, number, number, number][];
  g: [number, string, string, string, string, string, number?, number?][];
}

interface RawGameChunkItem {
  id: number;
  e: string;
  r: string;
  b: string;
  y: string;
  res: string;
  m: string;
}

let manifestCache: MasterManifest | null = null;
let gmIndexCache: Record<string, MasterGameSummary[]> | null = null;
const shardCache = new Map<string, Record<string, RawShardEntry>>();
const gameChunkCache = new Map<number, RawGameChunkItem[]>();
let customGamesCache: CustomMasterGame[] | null = null;

function masterAssetUrl(relPath: string): string {
  const baseHref = new URL(import.meta.env.BASE_URL || './', window.location.href).href;
  return new URL(`masters/${relPath}`, baseHref).href;
}

export async function getGmGamesByPlayer(player: string): Promise<MasterGameSummary[]> {
  if (!gmIndexCache) {
    try {
      const res = await fetch(masterAssetUrl('gm-index.json'));
      if (res.ok) {
        const raw = (await res.json()) as Record<
          string,
          [number, string, string, string, string, string, number?, number?][]
        >;
        gmIndexCache = {};
        for (const [name, list] of Object.entries(raw)) {
          gmIndexCache[name] = list.map(([id, red, black, year, event, res, plies, gmTier]) => ({
            id,
            red,
            black,
            year,
            event,
            res,
            plies: plies || 0,
            gmTier: gmTier || 0,
          }));
        }
      } else {
        gmIndexCache = {};
      }
    } catch {
      gmIndexCache = {};
    }
  }
  return gmIndexCache[player] || [];
}

function shardHex(key: string, shardCount = 64): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % shardCount).toString(16).padStart(2, '0');
}

export async function getMasterManifest(): Promise<MasterManifest | null> {
  if (manifestCache) return manifestCache;
  try {
    const res = await fetch(masterAssetUrl('manifest.json'));
    if (!res.ok) return null;
    manifestCache = (await res.json()) as MasterManifest;
    return manifestCache;
  } catch {
    return null;
  }
}

export async function refreshCustomMasterCache(): Promise<CustomMasterGame[]> {
  customGamesCache = await listCustomMasterGames();
  return customGamesCache;
}

export async function getCustomMasterCount(): Promise<number> {
  if (!customGamesCache) await refreshCustomMasterCache();
  return customGamesCache?.length || 0;
}

export async function queryMasterPosition(posKey: string): Promise<MasterPositionResult> {
  const manifest = await getMasterManifest();
  const shardCount = manifest?.shardCount || 64;
  const hex = shardHex(posKey, shardCount);

  let shard = shardCache.get(hex);
  if (!shard) {
    try {
      const res = await fetch(masterAssetUrl(`shards/${hex}.json`));
      shard = res.ok ? ((await res.json()) as Record<string, RawShardEntry>) : {};
    } catch {
      shard = {};
    }
    shardCache.set(hex, shard);
  }

  const raw = shard[posKey];
  const moveMap = new Map<string, MasterMoveStat>();
  const games: MasterGameSummary[] = [];
  let totalGames = 0;

  if (raw) {
    totalGames += raw.t;
    for (const [uci, t, rw, d, bw] of raw.m) {
      moveMap.set(uci, { uci, total: t, redWin: rw, draw: d, blackWin: bw });
    }
    for (const [id, red, black, year, event, res, plies, gmTier] of raw.g) {
      games.push({ id, red, black, year, event, res, plies: plies || 0, gmTier: gmTier || 0 });
    }
  }

  // Merge live-imported custom master games
  if (!customGamesCache) await refreshCustomMasterCache();
  if (customGamesCache && customGamesCache.length > 0) {
    for (const cg of customGamesCache) {
      const nextUci = cg.positions[posKey];
      if (!nextUci) continue;
      totalGames++;
      const cur = moveMap.get(nextUci) || { uci: nextUci, total: 0, redWin: 0, draw: 0, blackWin: 0 };
      cur.total++;
      if (cg.res === 'r') cur.redWin++;
      else if (cg.res === 'd') cur.draw++;
      else if (cg.res === 'b') cur.blackWin++;
      moveMap.set(nextUci, cur);

      if (games.length < 80) {
        games.unshift({
          id: cg.id,
          red: cg.r,
          black: cg.b,
          year: cg.y,
          event: `[最新导入] ${cg.e}`,
          res: cg.res,
          plies: cg.m.length,
          gmTier: 2,
          isCustom: true,
        });
      }
    }
  }

  const moves = Array.from(moveMap.values()).sort((a, b) => b.total - a.total).slice(0, 10);
  return { totalGames, moves, games };
}

export async function loadMasterGameById(
  id: number | string,
  isCustom?: boolean
): Promise<{ red: string; black: string; event: string; year: string; uciMoves: string[] } | null> {
  if (isCustom || typeof id === 'string') {
    if (!customGamesCache) await refreshCustomMasterCache();
    const found = customGamesCache?.find((g) => g.id === id);
    if (!found) return null;
    return { red: found.r, black: found.b, event: found.e, year: found.y, uciMoves: found.m };
  }

  const manifest = await getMasterManifest();
  const chunkSize = manifest?.gameChunkSize || 1000;
  const chunkIdx = Math.floor(id / chunkSize);

  let chunk = gameChunkCache.get(chunkIdx);
  if (!chunk) {
    try {
      const res = await fetch(masterAssetUrl(`games/chunk-${chunkIdx}.json`));
      chunk = res.ok ? ((await res.json()) as RawGameChunkItem[]) : [];
    } catch {
      chunk = [];
    }
    gameChunkCache.set(chunkIdx, chunk);
  }

  const item = chunk.find((g) => g.id === id);
  if (!item) return null;
  return {
    red: item.r,
    black: item.b,
    event: item.e,
    year: item.y,
    uciMoves: item.m.split(' ').filter(Boolean),
  };
}
