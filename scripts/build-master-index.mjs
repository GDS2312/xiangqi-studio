import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const OUT_DIR = path.join(ROOT, 'public', 'masters');
const SHARD_DIR = path.join(OUT_DIR, 'shards');
const GAME_DIR = path.join(OUT_DIR, 'games');
const DB_CACHE_PATH = path.join(ROOT, 'data', 'masters-store.json');

const SHARD_COUNT = 64;
const MAX_INDEX_PLY = 24;
const MAX_GAMES_PER_POS = 100;
const GAME_CHUNK_SIZE = 1000;

// Top Chinese Xiangqi Grandmasters & National Champions
const TOP_GM_SET = new Set([
  '王天一', '郑惟桐', '许银川', '吕钦', '胡荣华', '赵国荣', '柳大华', '赵鑫鑫',
  '蒋川', '洪智', '汪洋', '谢靖', '孙勇征', '徐超', '孟辰', '曹岩磊', '申鹏',
  '王跃飞', '陶汉明', '于幼华', '徐天红', '李来群', '王斌', '张强', '万春林',
  '卜凤波', '刘殿中', '唐丹', '王琳娜', '郝继超', '陆伟韬', '程鸣', '黄竹风',
  '王嘉良', '吴贵临', '胡明', '金海英', '伍霞', '陈丽淳', '赵冠芳', '尤颖钦',
  '李锦欢', '赵汝权',
]);

const PINYIN_ENTRIES = {
  'wang tianyi': '王天一',
  'zheng weitong': '郑惟桐',
  'xu yinchuan': '许银川',
  'lv qin': '吕钦',
  'lu qin': '吕钦',
  'hu ronghua': '胡荣华',
  'zhao guorong': '赵国荣',
  'liu dahua': '柳大华',
  'xu tianhong': '徐天红',
  'tao hanming': '陶汉明',
  'yu youhua': '于幼华',
  'hong zhi': '洪智',
  'jiang chuan': '蒋川',
  'sun yongzheng': '孙勇征',
  'wang bin': '王斌',
  'li laiqun': '李来群',
  'bu fengbo': '卜凤波',
  'liu dianzhong': '刘殿中',
  'zhang qiang': '张强',
  'wan chunlin': '万春林',
  'zhao xinxin': '赵鑫鑫',
  'jin bo': '金波',
  'wang yang': '汪洋',
  'zhuang yuting': '庄玉庭',
  'nei tiewen': '聂铁文',
  'nie tiewen': '聂铁文',
  'ke yongqing': '柯永青',
  'xie jing': '谢靖',
  'yan wenqing': '阎文清',
  'huang hailin': '黄海林',
  'zhang shenhong': '张申宏',
  'zheng yihong': '郑一泓',
  'li hongjia': '李鸿嘉',
  'xu chao': '徐超',
  'wang linna': '王琳娜',
  'chiu yu kuen': '赵汝权',
  'zhang xiaoping': '张晓平',
  'li xuesong': '李雪松',
  'li dezhi': '黎德志',
  'xie kui': '谢岿',
  'chen fujie': '陈富杰',
  'lin hongmin': '林宏敏',
  'shen peng': '申鹏',
  'wang yuefei': '王跃飞',
  'li zhiping': '李智屏',
  'zhang guofeng': '张国凤',
  'shang wei': '尚威',
  'huang shiqing': '黄仕清',
  'zhang jiang': '张江',
  'yang deqi': '杨德琪',
  'song guoqiang': '宋国强',
  'jin yuyan': '金玉燕',
  'ge weipu': '葛维蒲',
  'li aidong': '李艾东',
  'chen hanfeng': '陈寒峰',
  'pan zhenbo': '潘振波',
  'miao liming': '苗利明',
  'fu guangming': '傅光明',
  'jing xueyi': '景学义',
  'wu kuilin': '吴贵临',
  'chen xiaokun': '陈孝堃',
  'liao erping': '廖二平',
  'meng chen': '孟辰',
  'cao yanlei': '曹岩磊',
  'tang dan': '唐丹',
  'chen xinglin': '陈幸琳',
  'dang fei': '党斐',
  'hao jichao': '郝继超',
  'lu weitao': '陆伟韬',
  'cui ge': '崔革',
  'zhong shaohong': '钟少鸿',
  'zhao jincheng': '赵金成',
  'huang zhufeng': '黄竹风',
  'cheng ming': '程鸣',
  'wu junqiang': '武俊强',
  'zhang xuechao': '张学潮',
  'wei qiang': '蔚强',
  'su shaofeng': '宿少峰',
  'sun haoyu': '孙浩宇',
  'li shaogeng': '李少庚',
  'liu zongze': '刘宗泽',
  'zhao wei': '赵玮',
  'xie zhuoran': '谢卓燃',
  'chen liuchun': '陈柳刚',
  'wang yubo': '王禹博',
  'meng fanrui': '孟繁睿',
  'wang jialiang': '王嘉良',
  'hu ming': '胡明',
  'chen lichun': '陈丽淳',
  'lei kam fun': '李锦欢',
  'cai yi': '才溢',
  'xie yejian': '谢业枧',
  'zong yongsheng': '宗永生',
  'jin haiying': '金海英',
  'wu xia': '伍霞',
  'zhao guanfang': '赵冠芳',
  'you yingqin': '尤颖钦',
  'dong xubin': '董旭彬',
  'jiang zhiliang': '蒋志梁',
  'cui yan': '崔岩',
  'jiang quansheng': '蒋全胜',
  'li qun': '李群',
  'xu wenxue': '徐文学',
  'li jiahua': '李家华',
  'wang xiaohua': '王晓华',
};

const PINYIN_TO_ZH = new Map(
  Object.entries(PINYIN_ENTRIES).map(([k, v]) => [k.replace(/[^a-z\u4e00-\u9fff]/g, ''), v])
);
const KNOWN_MASTERS_ZH = new Set(PINYIN_TO_ZH.values());

function localizePlayer(rawName) {
  if (!rawName) return '未知棋手';
  const trimmed = rawName.trim();
  const compact = trimmed.toLowerCase().replace(/[^a-z\u4e00-\u9fff]/g, '');
  return PINYIN_TO_ZH.get(compact) || trimmed;
}

const NOISE_EVENT_RE = /openning study|opening study|playok|tiantian|天天象棋|qq\s*game|online|internet|club\s*match|engine|pikafish|stockfish|cyclone|test\b|\bna$/i;
const PREMIER_EVENT_RE = /全国象棋个人锦标赛|全国象棋团体锦标赛|全国象棋甲级联赛|五羊杯|碧桂园杯|杨官璘杯|世界象棋锦标赛|亚洲象棋锦标赛|银荔杯|韩信杯|嘉峰杯|中立杯|全国象棋大师赛/;

function isVerifiedMasterGame(g) {
  if (!g.r || !g.b || g.r === 'NA' || g.b === 'NA' || g.r === '未知红方' || g.b === '未知黑方') return false;
  if (NOISE_EVENT_RE.test(g.e) || NOISE_EVENT_RE.test(g.r) || NOISE_EVENT_RE.test(g.b)) return false;
  if (g.m.length < 16) return false;
  const rKnown = KNOWN_MASTERS_ZH.has(g.r);
  const bKnown = KNOWN_MASTERS_ZH.has(g.b);
  // 严格只收录：至少一方为中国象棋特级大师/知名大师的正式对局（或双方均为大师）
  if (rKnown && bKnown) return true;
  if ((rKnown || bKnown) && PREMIER_EVENT_RE.test(g.e)) return true;
  if (TOP_GM_SET.has(g.r) || TOP_GM_SET.has(g.b)) return true;
  return false;
}

function localizeEvent(rawEvent) {
  if (!rawEvent) return '大师对局';
  let s = rawEvent.trim();
  const replacements = [
    [/Chinese National Individual Xiangqi Championship/gi, '全国象棋个人锦标赛'],
    [/Chinese National Champion(ship)?/gi, '全国象棋个人锦标赛'],
    [/China Team Championship/gi, '全国象棋团体锦标赛'],
    [/Chinese Xiangqi League|China Xiangqi League/gi, '全国象棋甲级联赛'],
    [/National Xiangqi League/gi, '全国象棋甲级联赛'],
    [/5 Ram Cup Xiangqi Championship/gi, '五羊杯全国象棋冠军赛'],
    [/5 Ram Cup/gi, '五羊杯全国冠军赛'],
    [/Five Rams Cup/gi, '五羊杯全国冠军赛'],
    [/BGY Cup|Country Garden Cup/gi, '碧桂园杯全国象棋冠军邀请赛'],
    [/World Xiangqi Championships?/gi, '世界象棋锦标赛'],
    [/Asian Xiangqi Championships?/gi, '亚洲象棋锦标赛'],
    [/Yinli Cup/gi, '银荔杯全国争霸赛'],
    [/Jiafun Cup/gi, '嘉峰杯全国冠军赛'],
    [/Zhongli Cup TV fast game Champion/gi, '中立杯电视快棋赛'],
    [/Yang Guanlin Cup/gi, '杨官璘杯全国公开赛'],
    [/Han Xin Cup/gi, '韩信杯象棋国际名人赛'],
    [/Huaiyin|Huai'an/gi, '淮安'],
    [/National Master/gi, '全国象棋大师赛'],
  ];
  for (const [re, zh] of replacements) {
    s = s.replace(re, zh);
  }
  return s;
}

function gameQualityScore(g) {
  let score = 0;
  const rGm = TOP_GM_SET.has(g.r);
  const bGm = TOP_GM_SET.has(g.b);
  if (rGm && bGm) score += 1000;
  else if (rGm || bGm) score += 450;

  // Extra boost for flagship superstars
  const stars = ['王天一', '郑惟桐', '许银川', '吕钦', '胡荣华', '赵鑫鑫', '蒋川', '洪智', '孟辰', '汪洋'];
  if (stars.includes(g.r)) score += 180;
  if (stars.includes(g.b)) score += 180;

  // Classic premier tournament boost
  if (/全国象棋个人锦标赛|甲级联赛|五羊杯|碧桂园杯|杨官璘杯|世界象棋锦标赛|银荔杯|韩信杯/.test(g.e)) {
    score += 220;
  }

  // Typicality / completeness: favor rich 50-150 ply games over 18-ply quick draws
  const plies = g.m.length;
  if (plies >= 50 && plies <= 150) score += 140;
  else if (plies >= 30) score += 60;
  else score -= 120;

  // Prefer newer years
  const yr = Number(g.y) || 1980;
  score += Math.max(0, yr - 1980) * 12;

  if (g.r === 'NA' || g.b === 'NA') score -= 800;
  if (!/[\u4e00-\u9fa5]/.test(g.r) && !/[\u4e00-\u9fa5]/.test(g.b)) score -= 350;
  return score;
}

function gmTier(g) {
  const rGm = TOP_GM_SET.has(g.r);
  const bGm = TOP_GM_SET.has(g.b);
  if (rGm && bGm) return 2; // 双特大
  if (rGm || bGm) return 1; // 单特大
  return 0;
}

const START_BOARD = [
  ['r', 'n', 'b', 'a', 'k', 'a', 'b', 'n', 'r'],
  ['', '', '', '', '', '', '', '', ''],
  ['', 'c', '', '', '', '', '', 'c', ''],
  ['p', '', 'p', '', 'p', '', 'p', '', 'p'],
  ['', '', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', '', ''],
  ['P', '', 'P', '', 'P', '', 'P', '', 'P'],
  ['', 'C', '', '', '', '', '', 'C', ''],
  ['', '', '', '', '', '', '', '', ''],
  ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'],
];

function cloneStartBoard() {
  return START_BOARD.map((row) => row.slice());
}

function boardToKey(board, side) {
  let out = '';
  for (let r = 0; r < 10; r++) {
    let empty = 0;
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const ch = row[c];
      if (!ch) empty++;
      else {
        if (empty) {
          out += empty;
          empty = 0;
        }
        out += ch;
      }
    }
    if (empty) out += empty;
    if (r < 9) out += '/';
  }
  return `${out} ${side}`;
}

function shardHex(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % SHARD_COUNT).toString(16).padStart(2, '0');
}

function parseUciMove(uci) {
  if (!uci || uci.length !== 4) return null;
  const fc = uci.charCodeAt(0) - 97;
  const fr = 9 - (uci.charCodeAt(1) - 48);
  const tc = uci.charCodeAt(2) - 97;
  const tr = 9 - (uci.charCodeAt(3) - 48);
  if (fc < 0 || fc > 8 || tc < 0 || tc > 8 || fr < 0 || fr > 9 || tr < 0 || tr > 9) return null;
  return { fr, fc, tr, tc };
}

function parsePgnFile(filePath, sourceLabel) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const games = [];
  let headers = {};
  let moveLines = [];

  const flush = () => {
    const moveText = moveLines.join(' ').trim();
    if (!moveText) {
      headers = {};
      moveLines = [];
      return;
    }
    const clean = moveText
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\d+\.+/g, ' ');
    const tokens = clean.split(/\s+/).filter(Boolean);
    const moves = [];
    let detectedResult = headers.Result || '';
    for (const tok of tokens) {
      if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
        if (!detectedResult) detectedResult = tok;
        continue;
      }
      if (/^[a-i][0-9][a-i][0-9]$/.test(tok)) moves.push(tok);
    }
    if (moves.length >= 6) {
      const event = localizeEvent(headers.Event || '大师对局');
      const red = localizePlayer(headers.Red || headers.White || '未知红方');
      const black = localizePlayer(headers.Black || '未知黑方');
      const dateMatch = (headers.Date || headers.Event || '').match(/(19|20)\d{2}/);
      const year = dateMatch ? dateMatch[0] : '';
      const result = detectedResult === '1-0' ? 'r' : detectedResult === '0-1' ? 'b' : detectedResult === '1/2-1/2' ? 'd' : 'u';
      const sig = crypto
        .createHash('md5')
        .update(`${red}|${black}|${moves.slice(0, 20).join('')}`)
        .digest('hex')
        .slice(0, 12);
      games.push({ sig, e: event, r: red, b: black, y: year, res: result, s: sourceLabel, m: moves });
    }
    headers = {};
    moveLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (moveLines.length > 0) flush();
      continue;
    }
    const headerMatch = trimmed.match(/^\[([A-Za-z0-9_]+)\s+"(.*)"\]$/);
    if (headerMatch) {
      if (moveLines.length > 0) flush();
      headers[headerMatch[1]] = headerMatch[2];
    } else {
      moveLines.push(trimmed);
    }
  }
  if (moveLines.length > 0) flush();
  return games;
}

function collectInputFiles(args) {
  const targets = args.filter((a) => !a.startsWith('--'));
  const files = [];
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p)) {
        if (name.endsWith('.pgn')) walk(path.join(p, name));
      }
    } else if (p.endsWith('.pgn')) {
      files.push(p);
    }
  };
  if (targets.length === 0) walk(RAW_DIR);
  else for (const t of targets) walk(path.resolve(t));
  return files;
}

function main() {
  const args = process.argv.slice(2);
  const isAppend = args.includes('--append');
  const inputFiles = collectInputFiles(args);

  if (inputFiles.length === 0) {
    console.error('未找到 .pgn 棋谱文件。');
    process.exit(1);
  }

  let existingGames = [];
  const seenSigs = new Set();
  if (isAppend && fs.existsSync(DB_CACHE_PATH)) {
    existingGames = JSON.parse(fs.readFileSync(DB_CACHE_PATH, 'utf8'));
    for (const g of existingGames) {
      g.r = localizePlayer(g.r);
      g.b = localizePlayer(g.b);
      g.e = localizeEvent(g.e);
      seenSigs.add(g.sig);
    }
  }

  let added = 0;
  const sources = new Set(existingGames.map((g) => g.s));
  for (const file of inputFiles) {
    const label = path.basename(file, '.pgn');
    sources.add(label);
    const parsed = parsePgnFile(file, label);
    for (const g of parsed) {
      if (!isVerifiedMasterGame(g)) continue;
      if (!seenSigs.has(g.sig)) {
        seenSigs.add(g.sig);
        existingGames.push(g);
        added++;
      }
    }
    console.log(`解析 ${path.basename(file)}：${parsed.length} 局（严格过滤非大师/网络杂局并去重后保留 ${added} 局真实大师对局）`);
  }

  // Filter any legacy cached entries too
  existingGames = existingGames.filter(isVerifiedMasterGame);

  // Clean old chunk files so stale chunks never linger
  if (fs.existsSync(GAME_DIR)) {
    for (const f of fs.readdirSync(GAME_DIR)) {
      if (f.startsWith('chunk-') && f.endsWith('.json')) fs.unlinkSync(path.join(GAME_DIR, f));
    }
  }

  // Sort ALL games by Grandmaster tier + latest year DESC so top GMs always appear first!
  existingGames.sort((a, b) => gameQualityScore(b) - gameQualityScore(a));

  fs.mkdirSync(SHARD_DIR, { recursive: true });
  fs.mkdirSync(GAME_DIR, { recursive: true });
  fs.writeFileSync(DB_CACHE_PATH, JSON.stringify(existingGames));

  const shards = Array.from({ length: SHARD_COUNT }, () => new Map());
  const gameChunks = [];

  // Build dedicated Top Grandmaster Quick-Index (王天一、郑惟桐、许银川、吕钦、胡荣华、赵鑫鑫、蒋川、洪智、汪洋、孟辰)
  const GM_TABS = ['王天一', '郑惟桐', '许银川', '吕钦', '胡荣华', '赵鑫鑫', '蒋川', '洪智', '汪洋', '孟辰'];
  const gmGamesMap = Object.fromEntries(GM_TABS.map((name) => [name, []]));

  for (let id = 0; id < existingGames.length; id++) {
    const g = existingGames[id];
    const chunkIdx = Math.floor(id / GAME_CHUNK_SIZE);
    if (!gameChunks[chunkIdx]) gameChunks[chunkIdx] = [];
    gameChunks[chunkIdx].push({
      id,
      e: g.e,
      r: g.r,
      b: g.b,
      y: g.y,
      res: g.res,
      m: g.m.join(' '),
    });

    const tier = gmTier(g);
    const plies = g.m.length;
    for (const gm of GM_TABS) {
      if ((g.r === gm || g.b === gm) && gmGamesMap[gm].length < 300) {
        gmGamesMap[gm].push([id, g.r, g.b, g.y || '', g.e.slice(0, 32), g.res, plies, tier]);
      }
    }

    const board = cloneStartBoard();
    let side = 'w';
    const limit = Math.min(g.m.length, MAX_INDEX_PLY);

    for (let ply = 0; ply < limit; ply++) {
      const uci = g.m[ply];
      const mv = parseUciMove(uci);
      if (!mv) break;
      const piece = board[mv.fr][mv.fc];
      if (!piece) break;

      const key = boardToKey(board, side);
      const sIdx = parseInt(shardHex(key), 16);
      const map = shards[sIdx];
      let entry = map.get(key);
      if (!entry) {
        entry = { t: 0, m: {}, g: [] };
        map.set(key, entry);
      }
      entry.t++;
      if (!entry.m[uci]) entry.m[uci] = [0, 0, 0, 0];
      entry.m[uci][0]++;
      if (g.res === 'r') entry.m[uci][1]++;
      else if (g.res === 'd') entry.m[uci][2]++;
      else if (g.res === 'b') entry.m[uci][3]++;

      if (entry.g.length < MAX_GAMES_PER_POS) {
        entry.g.push([id, g.r, g.b, g.y || '', g.e.slice(0, 34), g.res, plies, tier]);
      }

      board[mv.tr][mv.tc] = piece;
      board[mv.fr][mv.fc] = '';
      side = side === 'w' ? 'b' : 'w';
    }
  }

  let totalPositions = 0;
  for (let i = 0; i < SHARD_COUNT; i++) {
    const obj = {};
    for (const [key, entry] of shards[i].entries()) {
      if (entry.t < 2 && key !== boardToKey(START_BOARD, 'w')) continue;
      const movesArr = Object.entries(entry.m)
        .sort((a, b) => b[1][0] - a[1][0])
        .slice(0, 12)
        .map(([u, stats]) => [u, stats[0], stats[1], stats[2], stats[3]]);
      obj[key] = { t: entry.t, m: movesArr, g: entry.g };
      totalPositions++;
    }
    const hex = i.toString(16).padStart(2, '0');
    fs.writeFileSync(path.join(SHARD_DIR, `${hex}.json`), JSON.stringify(obj));
  }

  for (let c = 0; c < gameChunks.length; c++) {
    fs.writeFileSync(path.join(GAME_DIR, `chunk-${c}.json`), JSON.stringify(gameChunks[c]));
  }

  fs.writeFileSync(path.join(OUT_DIR, 'gm-index.json'), JSON.stringify(gmGamesMap));

  const manifest = {
    version: 2,
    updatedAt: new Date().toISOString(),
    totalGames: existingGames.length,
    indexedPositions: totalPositions,
    shardCount: SHARD_COUNT,
    gameChunkSize: GAME_CHUNK_SIZE,
    maxIndexPly: MAX_INDEX_PLY,
    sources: Array.from(sources),
    gmCounts: Object.fromEntries(
      GM_TABS.map((name) => [name, existingGames.filter((g) => g.r === name || g.b === name).length])
    ),
    featured: existingGames.slice(0, 20).map((g, idx) => ({
      id: idx,
      e: g.e,
      r: g.r,
      b: g.b,
      y: g.y,
      res: g.res,
      plies: g.m.length,
    })),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('✅ 中文特级大师棋谱库重建完成！');
  console.log('   特大对局统计：', manifest.gmCounts);
  console.log('   前 5 局精选：', manifest.featured.slice(0, 5).map((x) => `${x.y} ${x.r} vs ${x.b} (${x.e})`));
}

main();
