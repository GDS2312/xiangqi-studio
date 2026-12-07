import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  FlipVertical2,
  FolderOpen,
  GitBranch,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  INITIAL_FEN,
  parseFen,
  pvUciToChinese,
  uciToChinese,
} from './core/xiangqi';
import {
  BADGE_META,
  MoveBadge,
  StudyRecord,
  addOrFocusMove,
  createEmptyStudy,
  deleteBranch,
  exportStudyToPgn,
  getMainLineNodes,
  promoteVariation,
  updateNodeFields,
} from './core/studyTree';
import { buildStudyFromParsedGame, parseMultiPgn } from './core/parsers';
import { EngineSnapshot, pikafishClient } from './engine/pikafishClient';
import { CloudQueryResult, queryChessDb } from './engine/chessdbClient';
import {
  MasterGameSummary,
  MasterManifest,
  MasterPositionResult,
  getCustomMasterCount,
  getGmGamesByPlayer,
  getMasterManifest,
  loadMasterGameById,
  queryMasterPosition,
  refreshCustomMasterCache,
} from './services/masterExplorer';
import {
  PersonalMatch,
  addCustomMasterGames,
  findPersonalPositionMatches,
  listStudies,
  removeStudy,
  saveStudy,
} from './storage/libraryStore';
import { BoardArrow, XiangqiBoard } from './components/XiangqiBoard';
import { VariationTree } from './components/VariationTree';
import { EvalChart } from './components/EvalChart';
import { ImportModal } from './components/ImportModal';

function formatScore(cp: number, mate?: number | null): string {
  if (mate !== undefined && mate !== null) {
    return mate > 0 ? `红杀${mate}` : `黑杀${Math.abs(mate)}`;
  }
  const v = (cp / 100).toFixed(2);
  return cp > 0 ? `+${v}` : v;
}

function scoreToRedPct(cp: number, mate?: number | null): number {
  if (mate !== undefined && mate !== null) return mate > 0 ? 98 : 2;
  const clamped = Math.max(-1200, Math.min(1200, cp));
  return Math.round(50 + (50 * Math.tanh(clamped / 450)));
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('xq_theme') as 'light' | 'dark') || 'light';
  });
  const [flipped, setFlipped] = useState(false);
  const [leftTab, setLeftTab] = useState<'tree' | 'library' | 'gm'>('tree');
  const [rightTab, setRightTab] = useState<'engine' | 'masters' | 'review'>('masters');
  const [mobilePane, setMobilePane] = useState<'right' | 'left'>('right');

  // Studies state
  const [studies, setStudies] = useState<StudyRecord[]>([]);
  const [study, setStudy] = useState<StudyRecord>(() =>
    createEmptyStudy({ title: '中炮对屏风马 · 个人研究', opening: '中炮对屏风马' })
  );
  const [activeNodeId, setActiveNodeId] = useState<string>('root');
  const [libSearch, setLibSearch] = useState('');

  // Engine & Cloud state
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [multiPv, setMultiPv] = useState(3);
  const [engineSnap, setEngineSnap] = useState<EngineSnapshot>(pikafishClient.snapshot);
  const [cloudResult, setCloudResult] = useState<CloudQueryResult>({ status: 'empty', moves: [] });

  // Master Explorer state
  const [manifest, setManifest] = useState<MasterManifest | null>(null);
  const [customMasterCount, setCustomMasterCount] = useState(0);
  const [selectedGm, setSelectedGm] = useState<string>('王天一');
  const [gmGames, setGmGames] = useState<MasterGameSummary[]>([]);
  const [gmPage, setGmPage] = useState(1);
  const [masterSort, setMasterSort] = useState<'classic' | 'newest' | 'oldest' | 'longest'>('classic');
  const [masterYearFilter, setMasterYearFilter] = useState<'all' | '2010+' | '2000s' | 'pre2000'>('all');
  const [masterResultFilter, setMasterResultFilter] = useState<'all' | 'r' | 'b' | 'd'>('all');
  const [onlyDualGm, setOnlyDualGm] = useState(false);
  const [masterKeyword, setMasterKeyword] = useState('');
  const [masterPage, setMasterPage] = useState(1);
  const PAGE_SIZE = 10;
  const [masterPos, setMasterPos] = useState<MasterPositionResult>({
    totalGames: 0,
    moves: [],
    games: [],
  });

  // Batch Review state
  const [reviewing, setReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const cancelReviewRef = useRef(false);

  // Modal & Toast
  const [importModal, setImportModal] = useState<'study' | 'masters' | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? '' : cur)), 2800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('xq_theme', theme);
  }, [theme]);

  // Load saved studies & master manifest on startup
  useEffect(() => {
    (async () => {
      const [saved, mf, customCount] = await Promise.all([
        listStudies(),
        getMasterManifest(),
        getCustomMasterCount(),
      ]);
      if (mf) setManifest(mf);
      setCustomMasterCount(customCount);
      if (saved.length > 0) {
        setStudies(saved);
        setStudy(saved[0]);
        setActiveNodeId(saved[0].rootId);
      } else {
        // Seed a clean initial study
        const seed = createEmptyStudy({
          title: '中炮对屏风马 · 起手研究',
          opening: '中炮对屏风马',
          event: '个人布局库',
        });
        await saveStudy(seed);
        setStudies([seed]);
        setStudy(seed);
        setActiveNodeId(seed.rootId);
      }
    })();
  }, []);

  // Subscribe to Pikafish WASM
  useEffect(() => {
    const unsub = pikafishClient.subscribe(setEngineSnap);
    pikafishClient.init();
    return unsub;
  }, []);

  const activeNode = study.nodes[activeNodeId] || study.nodes[study.rootId];
  const { board, side } = useMemo(() => parseFen(activeNode.fen), [activeNode.fen]);
  const mainLineNodes = useMemo(() => getMainLineNodes(study), [study]);

  // Persist active study changes
  const persistStudy = useCallback(async (next: StudyRecord) => {
    setStudy(next);
    await saveStudy(next);
    setStudies((prev) => {
      const rest = prev.filter((s) => s.id !== next.id);
      return [next, ...rest];
    });
  }, []);

  // Trigger Pikafish + ChessDB + Master Explorer whenever active position changes
  useEffect(() => {
    let cancelled = false;

    if (engineEnabled && !reviewing) {
      pikafishClient.analyze(activeNode.fen, 1400);
    } else if (!engineEnabled) {
      pikafishClient.stop();
    }

    queryMasterPosition(activeNode.posKey).then((res) => {
      if (!cancelled) setMasterPos(res);
    });

    queryChessDb(activeNode.fen).then((res) => {
      if (!cancelled) setCloudResult(res);
    });

    return () => {
      cancelled = true;
    };
  }, [activeNode.fen, activeNode.posKey, engineEnabled, reviewing]);

  // Same-position reverse lookup across personal library
  const personalMatches: PersonalMatch[] = useMemo(
    () => findPersonalPositionMatches(studies, activeNode.posKey, study.id),
    [studies, activeNode.posKey, study.id]
  );

  const handlePlayMove = useCallback(
    (uci: string) => {
      const res = addOrFocusMove(study, activeNode.id, uci);
      if (!res) return;
      persistStudy(res.study);
      setActiveNodeId(res.nodeId);
    },
    [study, activeNode.id, persistStudy]
  );

  // Navigation helpers
  const goPrev = useCallback(() => {
    if (activeNode.parentId) setActiveNodeId(activeNode.parentId);
  }, [activeNode]);

  const goNext = useCallback(() => {
    if (activeNode.children.length > 0) setActiveNodeId(activeNode.children[0]);
  }, [activeNode]);

  const goStart = useCallback(() => setActiveNodeId(study.rootId), [study.rootId]);

  const goEnd = useCallback(() => {
    let cur = activeNode;
    while (cur.children.length > 0) {
      const next = study.nodes[cur.children[0]];
      if (!next) break;
      cur = next;
    }
    setActiveNodeId(cur.id);
  }, [activeNode, study.nodes]);

  const switchSibling = useCallback(
    (delta: number) => {
      if (!activeNode.parentId) return;
      const parent = study.nodes[activeNode.parentId];
      if (!parent || parent.children.length <= 1) return;
      const idx = parent.children.indexOf(activeNode.id);
      const nextIdx = (idx + delta + parent.children.length) % parent.children.length;
      setActiveNodeId(parent.children[nextIdx]);
    },
    [activeNode, study.nodes]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        switchSibling(-1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        switchSibling(1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        goEnd();
      } else if (e.key === 'f' || e.key === 'F') {
        setFlipped((v) => !v);
      } else if (e.key === ' ') {
        e.preventDefault();
        setEngineEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, goStart, goEnd, switchSibling]);

  // Heat-mapped arrows from Pikafish PV or Master book
  const boardArrows: BoardArrow[] = useMemo(() => {
    const arr: BoardArrow[] = [];
    if (engineEnabled && engineSnap.lines.length > 0) {
      const colors = ['#159a8c', '#d98a26', '#6b7280'];
      const widths = [7, 5, 4];
      engineSnap.lines.slice(0, 3).forEach((ln, idx) => {
        if (ln.pv[0]) {
          arr.push({
            uci: ln.pv[0],
            color: colors[idx] || '#6b7280',
            width: widths[idx] || 4,
            opacity: idx === 0 ? 0.88 : 0.62,
          });
        }
      });
    } else if (masterPos.moves.length > 0) {
      arr.push({ uci: masterPos.moves[0].uci, color: '#157a6e', width: 6.5, opacity: 0.78 });
    }
    return arr;
  }, [engineEnabled, engineSnap.lines, masterPos.moves]);

  // Current eval for vertical gauge
  const topLine = engineSnap.lines[0];
  const displayCp = topLine ? topLine.scoreCp : activeNode.evalCp ?? 0;
  const displayMate = topLine ? topLine.mate : activeNode.evalMate ?? null;
  const redPct = scoreToRedPct(displayCp, displayMate);

  // Full-game batch review using Pikafish WASM
  const runFullReview = async () => {
    if (reviewing) {
      cancelReviewRef.current = true;
      return;
    }
    if (engineSnap.status !== 'ready' && engineSnap.status !== 'thinking') {
      showToast('AI 引擎尚未就绪，请等待权重加载完成');
      return;
    }
    if (mainLineNodes.length < 2) {
      showToast('当前主线着法太少，请先走几步或导入一局棋谱');
      return;
    }

    cancelReviewRef.current = false;
    setReviewing(true);
    setRightTab('review');
    setReviewProgress({ done: 0, total: mainLineNodes.length });

    let working = study;
    let prevCp = 0;

    for (let i = 0; i < mainLineNodes.length; i++) {
      if (cancelReviewRef.current) break;
      const node = mainLineNodes[i];
      const res = await pikafishClient.evaluateOnce(node.fen, 260);
      if (res) {
        let badge: MoveBadge = node.badge;
        if (i > 0) {
          const swingForMover = node.sideMoved === 'w' ? res.scoreCp - prevCp : prevCp - res.scoreCp;
          if (swingForMover <= -220) badge = '??';
          else if (swingForMover <= -110) badge = '?';
          else if (swingForMover <= -55) badge = '?!';
          else if (swingForMover >= 90 && Math.abs(prevCp) < 350) badge = '!';
        }
        prevCp = res.scoreCp;
        working = updateNodeFields(working, node.id, {
          evalCp: res.scoreCp,
          evalMate: res.mate,
          bestUci: res.pv[0],
          badge,
        });
        setStudy(working);
      }
      setReviewProgress({ done: i + 1, total: mainLineNodes.length });
    }

    pikafishClient.endBatch(multiPv);
    await persistStudy(working);
    setReviewing(false);
    showToast(cancelReviewRef.current ? '已停止复盘' : '整盘 AI 复盘完成！');
  };

  // Compute Red / Black Accuracy from reviewed main line
  const reviewStats = useMemo(() => {
    let redLoss = 0, redCount = 0, blackLoss = 0, blackCount = 0;
    let blunders = 0, mistakes = 0, brilliants = 0;
    for (let i = 1; i < mainLineNodes.length; i++) {
      const prev = mainLineNodes[i - 1];
      const cur = mainLineNodes[i];
      if (cur.badge === '??') blunders++;
      else if (cur.badge === '?') mistakes++;
      else if (cur.badge === '!!' || cur.badge === '!') brilliants++;
      if (typeof prev.evalCp === 'number' && typeof cur.evalCp === 'number') {
        const loss =
          cur.sideMoved === 'w'
            ? Math.max(0, prev.evalCp - cur.evalCp)
            : Math.max(0, cur.evalCp - prev.evalCp);
        if (cur.sideMoved === 'w') {
          redLoss += Math.min(400, loss);
          redCount++;
        } else {
          blackLoss += Math.min(400, loss);
          blackCount++;
        }
      }
    }
    const toAcc = (avgLoss: number) => Math.max(20, Math.min(99, Math.round(100 - avgLoss * 0.28)));
    return {
      hasData: redCount + blackCount >= 2,
      redAcc: redCount ? toAcc(redLoss / redCount) : 0,
      blackAcc: blackCount ? toAcc(blackLoss / blackCount) : 0,
      blunders,
      mistakes,
      brilliants,
    };
  }, [mainLineNodes]);

  const handleImportSubmit = async (text: string, mode: 'study' | 'masters') => {
    const games = parseMultiPgn(text);
    if (games.length === 0) {
      showToast('未识别到有效棋谱或 FEN，请检查格式');
      return;
    }

    if (mode === 'study') {
      const { study: newStudy } = buildStudyFromParsedGame(games[0]);
      await persistStudy(newStudy);
      setActiveNodeId(newStudy.rootId);
      setLeftTab('tree');
      setImportModal(null);
      showToast(`已载入棋谱：${newStudy.title}（${games[0].uciMoves.length} 步）`);
    } else {
      const added = await addCustomMasterGames(games);
      await refreshCustomMasterCache();
      setCustomMasterCount(await getCustomMasterCount());
      const fresh = await queryMasterPosition(activeNode.posKey);
      setMasterPos(fresh);
      setImportModal(null);
      setRightTab('masters');
      showToast(`成功增量导入 ${added} 局最新大师棋谱并建立局面索引！`);
    }
  };

  const handleLoadMasterGame = async (id: number | string, isCustom?: boolean) => {
    const game = await loadMasterGameById(id, isCustom);
    if (!game) {
      showToast('载入大师对局失败');
      return;
    }
    const { study: loaded } = buildStudyFromParsedGame({
      title: `${game.red} vs ${game.black}`,
      event: game.event,
      red: game.red,
      black: game.black,
      year: game.year,
      result: 'u',
      startFen: INITIAL_FEN,
      uciMoves: game.uciMoves,
    });
    await persistStudy(loaded);
    setActiveNodeId(loaded.rootId);
    setLeftTab('tree');
    showToast(`已载入大师名局：${game.red} vs ${game.black}`);
  };

  const handleNewStudy = async () => {
    const fresh = createEmptyStudy({
      title: `个人研究 ${new Date().toLocaleDateString('zh-CN')}`,
      opening: '自由研究',
    });
    await persistStudy(fresh);
    setActiveNodeId(fresh.rootId);
    setLeftTab('tree');
    showToast('已新建空白打谱研究');
  };

  const handleExportPgn = () => {
    const pgn = exportStudyToPgn(study, 'zh');
    const blob = new Blob([pgn], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${study.title.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出带变着与批注的中文 PGN 棋谱');
  };

  const GM_CHIPS = ['王天一', '郑惟桐', '许银川', '吕钦', '胡荣华', '赵鑫鑫', '蒋川', '洪智', '汪洋', '孟辰'];

  const handleSelectGm = useCallback(async (name: string) => {
    setSelectedGm(name);
    setGmPage(1);
    const list = await getGmGamesByPlayer(name);
    setGmGames(list);
  }, []);

  useEffect(() => {
    if (leftTab === 'gm' && gmGames.length === 0) {
      handleSelectGm(selectedGm || '王天一');
    }
  }, [leftTab, gmGames.length, selectedGm, handleSelectGm]);

  // Reset pagination whenever position or filter criteria change
  useEffect(() => {
    setMasterPage(1);
  }, [activeNode.posKey, masterSort, masterYearFilter, masterResultFilter, onlyDualGm, masterKeyword]);

  // Filtered, sorted, paginated matched games for the CURRENT board position (Right Panel)
  const displayedMasterGames = useMemo(() => {
    const rawList = masterPos.games;
    const kw = masterKeyword.trim().toLowerCase();
    const filtered = rawList.filter((g) => {
      if (onlyDualGm && (g.gmTier ?? 0) < 2) return false;
      if (masterResultFilter !== 'all' && g.res !== masterResultFilter) return false;
      const yr = Number(g.year) || 0;
      if (masterYearFilter === '2010+' && yr < 2010) return false;
      if (masterYearFilter === '2000s' && (yr < 2000 || yr > 2009)) return false;
      if (masterYearFilter === 'pre2000' && (yr === 0 || yr >= 2000)) return false;
      if (kw && !`${g.red} ${g.black} ${g.event} ${g.year}`.toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    });

    if (masterSort === 'classic') return filtered;
    const sorted = filtered.slice();
    if (masterSort === 'newest') {
      sorted.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    } else if (masterSort === 'oldest') {
      sorted.sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999));
    } else if (masterSort === 'longest') {
      sorted.sort((a, b) => (b.plies || 0) - (a.plies || 0));
    }
    return sorted;
  }, [masterPos.games, masterSort, masterYearFilter, masterResultFilter, onlyDualGm, masterKeyword]);

  const totalMasterPages = Math.max(1, Math.ceil(displayedMasterGames.length / PAGE_SIZE));
  const pagedMasterGames = displayedMasterGames.slice(
    (masterPage - 1) * PAGE_SIZE,
    masterPage * PAGE_SIZE
  );

  const totalGmPages = Math.max(1, Math.ceil(gmGames.length / PAGE_SIZE));
  const pagedGmGames = gmGames.slice((gmPage - 1) * PAGE_SIZE, gmPage * PAGE_SIZE);

  const renderResultBadge = (res: string) => {
    if (res === 'r') {
      return (
        <span
          style={{
            fontSize: 10,
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            fontWeight: 700,
          }}
        >
          红胜
        </span>
      );
    }
    if (res === 'b') {
      return (
        <span
          style={{
            fontSize: 10,
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--bg-active)',
            color: 'var(--text-primary)',
            fontWeight: 700,
          }}
        >
          黑胜
        </span>
      );
    }
    if (res === 'd') {
      return (
        <span
          style={{
            fontSize: 10,
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--jade-soft)',
            color: 'var(--jade)',
            fontWeight: 700,
          }}
        >
          和棋
        </span>
      );
    }
    return null;
  };

  const totalMasterCount = (manifest?.totalGames || 0) + customMasterCount;
  const filteredStudies = studies.filter((s) =>
    `${s.title} ${s.opening} ${s.red} ${s.black}`.toLowerCase().includes(libSearch.toLowerCase())
  );

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-seal">弈</div>
          <div>
            <div className="brand-title">
              <span className="desktop-only">弈境 · 象棋打谱研究台</span>
              <span className="mobile-only">弈境</span>
            </div>
          </div>
          <div className="study-meta-pill" title={`${study.title} · ${study.event}`}>
            <BookOpen size={12} />
            <span>{study.title}</span>
          </div>
        </div>

        <div className="topbar-actions">
          <div className="engine-status-pill" title={engineSnap.nnueInfo || engineSnap.statusText}>
            <span
              className={`status-dot ${
                engineSnap.status === 'thinking'
                  ? 'thinking'
                  : engineSnap.status === 'ready'
                  ? 'ready'
                  : engineSnap.status === 'error' || engineSnap.status === 'unsupported'
                  ? 'error'
                  : ''
              }`}
            />
            <span>
              <span className="desktop-only">
                {engineSnap.status === 'downloading'
                  ? `引擎加载 ${engineSnap.progress}%`
                  : engineSnap.depth > 0
                  ? `NNUE D${engineSnap.depth} · ${Math.round(engineSnap.nps / 1000)}k n/s`
                  : engineSnap.status === 'ready'
                  ? `NNUE 引擎就绪`
                  : engineSnap.statusText.slice(0, 18)}
              </span>
              <span className="mobile-only">
                {engineSnap.status === 'downloading'
                  ? `${engineSnap.progress}%`
                  : engineSnap.depth > 0
                  ? `D${engineSnap.depth}`
                  : engineSnap.status === 'ready'
                  ? `就绪`
                  : `…`}
              </span>
            </span>
          </div>

          <button className="btn desktop-only" onClick={handleNewStudy}>
            <Plus size={14} /> 新建
          </button>
          <button className="btn" onClick={() => setImportModal('study')}>
            <Upload size={14} /> <span className="desktop-only">导入棋谱</span><span className="mobile-only">导入</span>
          </button>
          <button className="btn desktop-only" onClick={handleExportPgn}>
            <Download size={14} /> 导出PGN
          </button>
          <button
            className={`btn ${reviewing ? 'btn-primary' : 'btn-jade'}`}
            onClick={runFullReview}
          >
            <Sparkles size={14} />
            <span className="desktop-only">
              {reviewing ? `停止复盘 (${reviewProgress.done}/${reviewProgress.total})` : '整盘复盘'}
            </span>
            <span className="mobile-only">
              {reviewing ? `${reviewProgress.done}/${reviewProgress.total}` : '复盘'}
            </span>
          </button>
          <button
            className="btn btn-icon"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title="切换宣纸浅色 / 墨玉暗色"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>
      </header>

      {/* Main 3-Column Workspace (Desktop) / Stacked App Layout (Mobile) */}
      <main className="workspace">
        {/* Mobile Panel Switcher */}
        <div className="mobile-only mobile-panel-switch">
          <button
            className={`btn ${mobilePane === 'right' ? 'active' : ''}`}
            onClick={() => setMobilePane('right')}
          >
            大师库 · AI引擎 · 复盘
          </button>
          <button
            className={`btn ${mobilePane === 'left' ? 'active' : ''}`}
            onClick={() => setMobilePane('left')}
          >
            变着树 · 谱库 · 特大专集
          </button>
        </div>

        {/* LEFT COLUMN: Variation Tree & Personal Library */}
        <section className={`panel panel-left ${mobilePane !== 'left' ? 'panel-hidden-mobile' : ''}`}>
          <div className="panel-tabs">
            <button
              className={`tab-btn ${leftTab === 'tree' ? 'active' : ''}`}
              onClick={() => setLeftTab('tree')}
            >
              <GitBranch size={14} /> 变着树
            </button>
            <button
              className={`tab-btn ${leftTab === 'library' ? 'active' : ''}`}
              onClick={() => setLeftTab('library')}
            >
              <FolderOpen size={14} /> 个人谱库 ({studies.length})
            </button>
            <button
              className={`tab-btn ${leftTab === 'gm' ? 'active' : ''}`}
              onClick={() => setLeftTab('gm')}
            >
              <BookOpen size={14} /> 特大专集
            </button>
          </div>

          <div className="panel-body">
            {leftTab === 'tree' ? (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                {/* Same-position reverse lookup alert */}
                {personalMatches.length > 0 && (
                  <div
                    className="section-card"
                    style={{
                      background: 'var(--jade-soft)',
                      borderColor: 'rgba(21,122,110,0.3)',
                      padding: '7px 9px',
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--jade)', marginBottom: 4 }}>
                      个人谱库同型反查：命中 {personalMatches.length} 份研究
                    </div>
                    {personalMatches.slice(0, 2).map((pm) => (
                      <div
                        key={pm.studyId}
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                          marginTop: 2,
                        }}
                        onClick={() => {
                          const target = studies.find((s) => s.id === pm.studyId);
                          if (target) {
                            setStudy(target);
                            setActiveNodeId(pm.nodeId);
                          }
                        }}
                      >
                        • {pm.studyTitle}（{pm.nextMoves.map((m) => m.zh).join(' / ') || '终局'}）
                      </div>
                    ))}
                  </div>
                )}

                <VariationTree
                  study={study}
                  activeNodeId={activeNode.id}
                  onSelect={setActiveNodeId}
                  onPromote={(id) => persistStudy(promoteVariation(study, id))}
                  onDelete={(id) => {
                    const { study: next, fallbackId } = deleteBranch(study, id);
                    persistStudy(next);
                    setActiveNodeId(fallbackId);
                  }}
                />
              </div>
            ) : leftTab === 'library' ? (
              <div>
                <div style={{ position: 'relative', marginBottom: 10 }}>
                  <Search
                    size={13}
                    style={{
                      position: 'absolute',
                      left: 9,
                      top: 9,
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    className="text-input"
                    style={{ paddingLeft: 28 }}
                    placeholder="搜索标题、布局或棋手…"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                  />
                </div>
                {filteredStudies.map((s) => (
                  <div
                    key={s.id}
                    className="game-card"
                    style={{
                      borderColor: s.id === study.id ? 'var(--accent)' : undefined,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                    onClick={() => {
                      setStudy(s);
                      setActiveNodeId(s.rootId);
                      setLeftTab('tree');
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.title}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {s.opening} · {Object.keys(s.nodes).length - 1} 节点
                      </div>
                    </div>
                    {studies.length > 1 && (
                      <button
                        className="btn-icon"
                        style={{ color: 'var(--text-muted)' }}
                        onClick={async (e) => {
                          e.stopPropagation();
                          await removeStudy(s.id);
                          const rest = studies.filter((x) => x.id !== s.id);
                          setStudies(rest);
                          if (s.id === study.id && rest[0]) {
                            setStudy(rest[0]);
                            setActiveNodeId(rest[0].rootId);
                          }
                        }}
                        title="删除研究"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                  {GM_CHIPS.map((gm) => (
                    <button
                      key={gm}
                      className={`btn ${selectedGm === gm ? 'btn-primary' : ''}`}
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={() => handleSelectGm(gm)}
                    >
                      {gm}
                      {manifest?.gmCounts?.[gm] ? ` (${manifest.gmCounts[gm]})` : ''}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 8 }}>
                  {selectedGm} 实战精选（共 {gmGames.length} 局 · 点击载入打谱）
                </div>
                {pagedGmGames.map((g) => (
                  <div
                    key={`gm-${g.id}`}
                    className="game-card"
                    onClick={() => handleLoadMasterGame(g.id, false)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 600, gap: 4 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ color: 'var(--accent)' }}>红</span> {g.red} vs {g.black}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        {renderResultBadge(g.res)}
                        {g.year && <span style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>{g.year}</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.event}
                    </div>
                  </div>
                ))}
                {totalGmPages > 1 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: 8,
                      fontSize: 11.5,
                    }}
                  >
                    <button
                      className="btn"
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      disabled={gmPage <= 1}
                      onClick={() => setGmPage((p) => Math.max(1, p - 1))}
                    >
                      上一页
                    </button>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {gmPage} / {totalGmPages}
                    </span>
                    <button
                      className="btn"
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      disabled={gmPage >= totalGmPages}
                      onClick={() => setGmPage((p) => Math.min(totalGmPages, p + 1))}
                    >
                      下一页
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* CENTER STAGE: Eval Gauge + Board + Transport */}
        <section className="center-stage">
          {/* Mobile horizontal eval bar */}
          <div className="mobile-eval-bar" title={`局面评分：${formatScore(displayCp, displayMate)}`}>
            <div className="mobile-eval-red" style={{ width: `${redPct}%` }} />
            <div className="mobile-eval-text">
              {formatScore(displayCp, displayMate)} · {redPct >= 50 ? '红方占优' : '黑方占优'}
            </div>
          </div>

          <div className="board-row">
            <div className="eval-gauge" title={`局面评分：${formatScore(displayCp, displayMate)}`}>
              <div className="eval-gauge-black" style={{ height: `${100 - redPct}%` }} />
              <div className="eval-gauge-red" />
              <div
                className="eval-gauge-label"
                style={{ top: redPct >= 50 ? undefined : 4, bottom: redPct >= 50 ? 4 : undefined }}
              >
                {displayMate !== null
                  ? `M${Math.abs(displayMate)}`
                  : `${displayCp > 0 ? '+' : ''}${(displayCp / 100).toFixed(1)}`}
              </div>
            </div>

            <div className="board-wrap">
              <XiangqiBoard
                board={board}
                side={side}
                flipped={flipped}
                lastMoveUci={activeNode.uci}
                arrows={boardArrows}
                onMove={handlePlayMove}
              />
            </div>
          </div>

          <div className="transport-bar">
            <div className="transport-group">
              <button className="btn btn-icon" onClick={goStart} title="开局 (Home)">
                <ChevronFirst size={16} />
              </button>
              <button className="btn btn-icon" onClick={goPrev} title="上一步 (←)">
                <ChevronLeft size={16} />
              </button>
              <button className="btn btn-icon" onClick={goNext} title="下一步 (→)">
                <ChevronRight size={16} />
              </button>
              <button className="btn btn-icon" onClick={goEnd} title="终局 (End)">
                <ChevronLast size={16} />
              </button>
            </div>

            <div className="kbd-hint">
              {side === 'w' ? '轮到红方' : '轮到黑方'} · 第 {Math.floor(activeNode.ply / 2) + 1} 回合
              {activeNode.zh ? ` · 上步 ${activeNode.zh}` : ''}
            </div>

            <div className="transport-group">
              <button
                className="btn"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={() => setFlipped((v) => !v)}
                title="翻转棋盘 (F)"
              >
                <FlipVertical2 size={13} /> 翻转
              </button>
              <button
                className="btn"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={() => {
                  navigator.clipboard?.writeText(activeNode.fen);
                  showToast('已复制当前局面 FEN');
                }}
              >
                <Copy size={13} /> FEN
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Pikafish Engine + Cloud + 41,516+ Master Explorer + Review/Notes */}
        <section className={`panel panel-right ${mobilePane !== 'right' ? 'panel-hidden-mobile' : ''}`}>
          <div className="panel-tabs">
            <button
              className={`tab-btn ${rightTab === 'masters' ? 'active' : ''}`}
              onClick={() => setRightTab('masters')}
            >
              <BookOpen size={14} /> 大师棋谱库
            </button>
            <button
              className={`tab-btn ${rightTab === 'engine' ? 'active' : ''}`}
              onClick={() => setRightTab('engine')}
            >
              <Cpu size={14} /> AI 引擎+云库
            </button>
            <button
              className={`tab-btn ${rightTab === 'review' ? 'active' : ''}`}
              onClick={() => setRightTab('review')}
            >
              <Activity size={14} /> 复盘与批注
            </button>
          </div>

          <div className="panel-body">
            {rightTab === 'masters' && (
              <div>
                <div className="section-card">
                  <div className="section-header" style={{ marginBottom: 6 }}>
                    <span>
                      内置 {totalMasterCount.toLocaleString()} 局大师库
                      {customMasterCount > 0 ? `（含 +${customMasterCount} 局最新导入）` : ''}
                    </span>
                    <button
                      className="btn btn-jade"
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={() => setImportModal('masters')}
                    >
                      <Upload size={12} /> 更新/导入新谱
                    </button>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    当前局面命中 <strong style={{ color: 'var(--text-primary)' }}>{masterPos.totalGames.toLocaleString()}</strong> 局职业大师实战 · 点击招法直接走子
                  </div>
                </div>

                {masterPos.moves.length > 0 ? (
                  <div className="section-card">
                    <div className="section-header">
                      <span>大师常见应着分布</span>
                      <span>对局数 / 流行度</span>
                    </div>
                    {masterPos.moves.map((m) => {
                      const zh = uciToChinese(board, m.uci);
                      const popPct = masterPos.totalGames
                        ? Math.max(1, Math.round((m.total / masterPos.totalGames) * 100))
                        : 0;
                      const knownRes = m.redWin + m.draw + m.blackWin;
                      const rPct = knownRes ? Math.round((m.redWin / knownRes) * 100) : 0;
                      const dPct = knownRes ? Math.round((m.draw / knownRes) * 100) : 0;
                      const bPct = knownRes ? Math.max(0, 100 - rPct - dPct) : 0;

                      return (
                        <div
                          key={m.uci}
                          className="master-move-row"
                          onClick={() => handlePlayMove(m.uci)}
                        >
                          <strong style={{ color: 'var(--text-primary)' }}>{zh}</strong>
                          <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                            {m.total.toLocaleString()} ({popPct}%)
                          </span>
                          {knownRes > 0 ? (
                            <div className="wdl-bar">
                              {rPct > 0 && <div className="wdl-red" style={{ width: `${rPct}%` }}>{rPct > 18 ? `${rPct}%` : ''}</div>}
                              {dPct > 0 && <div className="wdl-draw" style={{ width: `${dPct}%` }}>{dPct > 18 ? `${dPct}%` : ''}</div>}
                              {bPct > 0 && <div className="wdl-black" style={{ width: `${bPct}%` }}>{bPct > 18 ? `${bPct}%` : ''}</div>}
                            </div>
                          ) : (
                            <div className="wdl-bar" style={{ background: 'var(--bg-panel)' }}>
                              <div
                                style={{
                                  width: `${popPct}%`,
                                  background: 'var(--jade)',
                                  borderRadius: 4,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="section-card" style={{ color: 'var(--text-muted)', fontSize: 12.5, lineHeight: 1.6 }}>
                    当前局面已超出大师库高频定式（前 12 回合），已自动由浏览器内 <strong>NNUE 引擎</strong>深度推演接管。你也可以点击上方「更新/导入新谱」导入最新比赛 PGN。
                  </div>
                )}

                <div className="section-card">
                  <div className="section-header" style={{ marginBottom: 6 }}>
                    <span>
                      当前局面匹配对局（展示 {displayedMasterGames.length} / {masterPos.totalGames.toLocaleString()} 局）
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 7 }}>
                    {masterSort === 'classic'
                      ? '默认排序：双特大 + 顶级赛事 + 完整回合 + 较新年份（含特大、大师及业余高手实战）'
                      : masterSort === 'newest'
                      ? '当前排序：按年份从新到旧'
                      : masterSort === 'oldest'
                      ? '当前排序：按年份从旧到新'
                      : '当前排序：按对局回合数降序'}
                  </div>

                  {/* Sort & Filter Controls */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <select
                        className="btn"
                        style={{ padding: '3px 6px', fontSize: 11.5 }}
                        value={masterSort}
                        onChange={(e) => setMasterSort(e.target.value as 'classic' | 'newest' | 'oldest' | 'longest')}
                        title="排序方式"
                      >
                        <option value="classic">综合经典（默认）</option>
                        <option value="newest">年份最新</option>
                        <option value="oldest">年份最早</option>
                        <option value="longest">回合最多</option>
                      </select>

                      <select
                        className="btn"
                        style={{ padding: '3px 6px', fontSize: 11.5 }}
                        value={masterResultFilter}
                        onChange={(e) => setMasterResultFilter(e.target.value as 'all' | 'r' | 'b' | 'd')}
                        title="按胜负结果筛选"
                      >
                        <option value="all">全部结果</option>
                        <option value="r">红胜</option>
                        <option value="b">黑胜（红负）</option>
                        <option value="d">和棋</option>
                      </select>

                      <select
                        className="btn"
                        style={{ padding: '3px 6px', fontSize: 11.5 }}
                        value={masterYearFilter}
                        onChange={(e) => setMasterYearFilter(e.target.value as 'all' | '2010+' | '2000s' | 'pre2000')}
                        title="年份区间"
                      >
                        <option value="all">全部年份</option>
                        <option value="2010+">2010+</option>
                        <option value="2000s">2000–09</option>
                        <option value="pre2000">2000前</option>
                      </select>

                      <button
                        className={`btn ${onlyDualGm ? 'btn-primary' : ''}`}
                        style={{ padding: '3px 7px', fontSize: 11.5 }}
                        onClick={() => setOnlyDualGm((v) => !v)}
                        title="仅展示红黑双方均为中国象棋特级大师的对局"
                      >
                        仅双特大
                      </button>
                    </div>

                    <input
                      className="text-input"
                      style={{ padding: '5px 8px', fontSize: 12 }}
                      placeholder="筛选棋手或赛事（如 王天一、五羊杯、甲级联赛）…"
                      value={masterKeyword}
                      onChange={(e) => setMasterKeyword(e.target.value)}
                    />
                  </div>

                  {pagedMasterGames.length > 0 ? (
                    <>
                      {pagedMasterGames.map((g) => (
                        <div
                          key={`${g.isCustom ? 'c' : 'b'}-${g.id}`}
                          className="game-card"
                          onClick={() => handleLoadMasterGame(g.id, g.isCustom)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, fontWeight: 600, gap: 6 }}>
                            <span>
                              <span style={{ color: 'var(--accent)' }}>红</span> {g.red} vs{' '}
                              <span style={{ color: 'var(--text-secondary)' }}>黑</span> {g.black}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                              {renderResultBadge(g.res)}
                              {(g.gmTier ?? 0) >= 2 && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    padding: '1px 5px',
                                    borderRadius: 4,
                                    background: 'var(--amber-soft)',
                                    color: 'var(--amber)',
                                    fontWeight: 700,
                                  }}
                                >
                                  双特大
                                </span>
                              )}
                              {g.plies ? (
                                <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                  {Math.ceil(g.plies / 2)}回合
                                </span>
                              ) : null}
                              {g.year && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{g.year}</span>}
                            </div>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {g.event}
                          </div>
                        </div>
                      ))}

                      {/* Pagination Bar */}
                      {totalMasterPages > 1 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingTop: 6,
                            marginTop: 4,
                            borderTop: '1px solid var(--border)',
                            fontSize: 12,
                          }}
                        >
                          <button
                            className="btn"
                            style={{ padding: '3px 9px', fontSize: 11.5 }}
                            disabled={masterPage <= 1}
                            onClick={() => setMasterPage((p) => Math.max(1, p - 1))}
                          >
                            上一页
                          </button>
                          <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                            第 {masterPage} / {totalMasterPages} 页
                          </span>
                          <button
                            className="btn"
                            style={{ padding: '3px 9px', fontSize: 11.5 }}
                            disabled={masterPage >= totalMasterPages}
                            onClick={() => setMasterPage((p) => Math.min(totalMasterPages, p + 1))}
                          >
                            下一页
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '12px 4px', textAlign: 'center' }}>
                      当前筛选条件下暂无匹配对局，可放宽结果、年份或关键词条件。
                    </div>
                  )}
                </div>
              </div>
            )}

            {rightTab === 'engine' && (
              <div>
                <div className="section-card">
                  <div className="section-header">
                    <span>AI 引擎实时推演（Pikafish NNUE）</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <select
                        className="btn"
                        style={{ padding: '2px 6px', fontSize: 11.5 }}
                        value={multiPv}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setMultiPv(v);
                          pikafishClient.setMultiPv(v);
                        }}
                      >
                        <option value={1}>1 路变着</option>
                        <option value={3}>3 路变着</option>
                        <option value={5}>5 路变着</option>
                      </select>
                      <button
                        className={`btn ${engineEnabled ? 'btn-primary' : ''}`}
                        style={{ padding: '3px 8px', fontSize: 11.5 }}
                        onClick={() => setEngineEnabled((v) => !v)}
                      >
                        {engineEnabled ? <Pause size={12} /> : <Play size={12} />}
                        {engineEnabled ? '暂停' : '开启'}
                      </button>
                    </div>
                  </div>

                  {engineSnap.status === 'downloading' && (
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                      <div>{engineSnap.statusText}</div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 99,
                          background: 'var(--bg-hover)',
                          marginTop: 6,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${engineSnap.progress}%`,
                            height: '100%',
                            background: 'var(--jade)',
                            transition: 'width 0.2s',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {engineSnap.lines.length > 0 ? (
                    engineSnap.lines.map((ln) => {
                      const zhPv = pvUciToChinese(activeNode.fen, ln.pv, 8);
                      const scoreClass =
                        ln.scoreCp > 35 ? 'score-red' : ln.scoreCp < -35 ? 'score-black' : 'score-even';
                      return (
                        <div
                          key={ln.multipv}
                          className="pv-row"
                          onClick={() => ln.pv[0] && handlePlayMove(ln.pv[0])}
                          title="点击立即走这步"
                        >
                          <span className={`score-pill ${scoreClass}`}>
                            {formatScore(ln.scoreCp, ln.mate)}
                          </span>
                          <div className="pv-moves">
                            <span style={{ color: 'var(--text-muted)', fontSize: 11, marginRight: 5 }}>
                              D{ln.depth}
                            </span>
                            {zhPv.join(' ')}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
                      {engineEnabled ? engineSnap.statusText : '引擎已暂停（按 Space 恢复）'}
                    </div>
                  )}
                </div>

                {/* ChessDB Cloud Book */}
                <div className="section-card">
                  <div className="section-header">
                    <span>ChessDB 象棋云库参考</span>
                    <span style={{ fontSize: 11, fontWeight: 500 }}>
                      {cloudResult.status === 'ok'
                        ? `命中 ${cloudResult.moves.length} 招`
                        : cloudResult.status === 'offline'
                        ? '云库暂不可达（本地引擎已兜底）'
                        : '当前局面云库未收录'}
                    </span>
                  </div>
                  {cloudResult.moves.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {cloudResult.moves.map((cm) => (
                        <button
                          key={cm.uci}
                          className="btn"
                          style={{ padding: '4px 8px', fontSize: 12 }}
                          onClick={() => handlePlayMove(cm.uci)}
                        >
                          <strong>{uciToChinese(board, cm.uci)}</strong>
                          <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                            {formatScore(cm.score)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {rightTab === 'review' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reviewStats.hasData && (
                  <div className="section-card">
                    <div className="section-header">
                      <span>AI 整盘复盘报告</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                      <div style={{ background: 'var(--bg-panel)', padding: 8, borderRadius: 7, border: '1px solid var(--border)' }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>红方精准度</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)' }}>{reviewStats.redAcc}%</div>
                      </div>
                      <div style={{ background: 'var(--bg-panel)', padding: 8, borderRadius: 7, border: '1px solid var(--border)' }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>黑方精准度</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>{reviewStats.blackAcc}%</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--text-secondary)' }}>
                      <span>好手/妙手：{reviewStats.brilliants}</span>
                      <span>失误：{reviewStats.mistakes}</span>
                      <span style={{ color: 'var(--accent)' }}>恶手：{reviewStats.blunders}</span>
                    </div>
                  </div>
                )}

                <EvalChart
                  nodes={mainLineNodes}
                  activeNodeId={activeNode.id}
                  onSelect={setActiveNodeId}
                />

                {/* Current Move Badge & Annotation Editor */}
                <div className="section-card">
                  <div className="section-header">
                    <span>
                      当前着法标记与心得{activeNode.zh ? `（${activeNode.zh}）` : '（初始局面）'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                    {(Object.keys(BADGE_META) as MoveBadge[]).map((bKey) => {
                      const meta = BADGE_META[bKey];
                      const selected = activeNode.badge === bKey;
                      return (
                        <button
                          key={bKey || 'none'}
                          className={`btn ${selected ? 'btn-primary' : ''}`}
                          style={{
                            padding: '3px 8px',
                            fontSize: 11.5,
                            background: selected && meta.color ? meta.color : undefined,
                            borderColor: selected && meta.color ? meta.color : undefined,
                          }}
                          onClick={() =>
                            persistStudy(updateNodeFields(study, activeNode.id, { badge: bKey }))
                          }
                        >
                          {meta.short ? `${meta.short} ${meta.label}` : meta.label}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    className="textarea-input"
                    style={{ minHeight: 96 }}
                    placeholder="记录这一步的棋理心得、飞刀思路或陷阱变化，自动保存到个人谱库…"
                    value={activeNode.comment}
                    onChange={(e) =>
                      persistStudy(updateNodeFields(study, activeNode.id, { comment: e.target.value }))
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {importModal && (
        <ImportModal
          mode={importModal}
          onClose={() => setImportModal(null)}
          onSubmit={handleImportSubmit}
        />
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}
export default App;
