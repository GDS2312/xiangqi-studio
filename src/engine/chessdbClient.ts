// ChessDB (象棋云库) public cloud book API client with fast timeout & graceful fallback

export interface CloudMove {
  uci: string;
  score: number; // Normalized to Red perspective (+ = Red better)
  rank: number;
  winrate?: number;
  note?: string;
}

export interface CloudQueryResult {
  status: 'ok' | 'empty' | 'offline';
  moves: CloudMove[];
}

const cache = new Map<string, CloudQueryResult>();

export async function queryChessDb(fen: string): Promise<CloudQueryResult> {
  if (cache.has(fen)) return cache.get(fen)!;

  const side = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
  const sign = side === 'w' ? 1 : -1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://www.chessdb.cn/chessdb.php?action=queryall&board=${encodeURIComponent(fen)}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return { status: 'offline', moves: [] };
    }
    const text = (await res.text()).trim();
    if (!text || text.startsWith('unknown') || text.startsWith('nobestmove') || text.startsWith('invalid')) {
      const empty: CloudQueryResult = { status: 'empty', moves: [] };
      cache.set(fen, empty);
      return empty;
    }

    const moves: CloudMove[] = [];
    for (const part of text.split('|')) {
      const kv: Record<string, string> = {};
      for (const seg of part.split(',')) {
        const [k, v] = seg.split(':');
        if (k && v !== undefined) kv[k.trim()] = v.trim();
      }
      if (kv.move && /^[a-i][0-9][a-i][0-9]$/.test(kv.move)) {
        const rawScore = Number(kv.score);
        moves.push({
          uci: kv.move,
          score: Number.isFinite(rawScore) ? rawScore * sign : 0,
          rank: Number(kv.rank) || 0,
          winrate: kv.winrate ? Number(kv.winrate) : undefined,
          note: kv.note,
        });
      }
    }

    const result: CloudQueryResult = {
      status: moves.length > 0 ? 'ok' : 'empty',
      moves: moves.slice(0, 8),
    };
    cache.set(fen, result);
    return result;
  } catch {
    clearTimeout(timer);
    return { status: 'offline', moves: [] };
  }
}
