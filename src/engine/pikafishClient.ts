// Pikafish WebAssembly SIMD UCI client running in a Web Worker (zero-install, universal browser support)

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth: number;
  scoreCp: number; // Always normalized from Red's perspective (+ = Red advantage, - = Black advantage)
  mate: number | null; // +N = Red mates in N, -N = Black mates in N
  nodes: number;
  nps: number;
  pv: string[];
}

export type EngineStatus =
  | 'idle'
  | 'downloading'
  | 'initializing'
  | 'ready'
  | 'thinking'
  | 'error'
  | 'unsupported';

export interface EngineSnapshot {
  status: EngineStatus;
  progress: number; // 0..100
  statusText: string;
  lines: EngineLine[];
  depth: number;
  nps: number;
  nodes: number;
  nnueInfo: string;
  threads: number;
}

type Listener = (snapshot: EngineSnapshot) => void;

export class PikafishClient {
  private worker: Worker | null = null;
  private listeners = new Set<Listener>();
  private currentFen = '';
  private currentSide: 'w' | 'b' = 'w';
  private lineMap = new Map<number, EngineLine>();
  private pendingBatchResolve: ((line: EngineLine | null) => void) | null = null;
  private batchMode = false;
  private isReady = false;
  private initStarted = false;
  private isSearching = false;
  private queuedFen: string | null = null;
  private multiPv = 3;

  public snapshot: EngineSnapshot = {
    status: 'idle',
    progress: 0,
    statusText: '引擎待命',
    lines: [],
    depth: 0,
    nps: 0,
    nodes: 0,
    nnueInfo: '',
    threads: 1,
  };

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.snapshot);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<EngineSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.listeners) fn(this.snapshot);
  }

  init() {
    if (this.initStarted) return;
    this.initStarted = true;

    this.emit({
      status: 'downloading',
      progress: 15,
      statusText: '正在加载 NNUE 引擎权重（约 4MB，首次加载后缓存）…',
    });

    const baseHref = new URL(import.meta.env.BASE_URL || './', window.location.href).href;
    const engineBase = new URL('engine/pikafish/', baseHref).href;
    const worker = new Worker(new URL('worker.js', engineBase).href);
    this.worker = worker;

    worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data) return;

      if (data.type === 'net-progress') {
        const pct = data.total ? Math.min(99, Math.round((data.loaded / data.total) * 100)) : 50;
        this.emit({
          status: 'downloading',
          progress: pct,
          statusText: `正在初始化 NNUE 引擎 (${pct}%)…`,
        });
      } else if (data.type === 'ready') {
        this.send('uci');
        this.send('setoption name Hash value 32');
        this.send(`setoption name MultiPV value ${this.multiPv}`);
        this.send('isready');
      } else if (data.type === 'line') {
        this.handleUciLine(String(data.line));
      } else if (data.type === 'error') {
        this.isSearching = false;
        this.emit({
          status: 'error',
          statusText: `引擎异常：${data.error}`,
        });
      }
    };

    worker.onerror = (err) => {
      this.isSearching = false;
      this.emit({
        status: 'error',
        statusText: `引擎 Worker 异常：${err.message || '未知错误'}`,
      });
    };

    worker.postMessage({
      type: 'init',
      jsUrl: new URL('pikafish-single-simd.js', engineBase).href,
      wasmUrl: new URL('pikafish-single-simd.wasm', engineBase).href,
    });
  }

  private send(cmd: string) {
    this.worker?.postMessage({ type: 'command', command: cmd });
  }

  private handleUciLine(line: string) {
    if (line === 'readyok') {
      this.isReady = true;
      this.emit({
        status: 'ready',
        progress: 100,
        statusText: 'Pikafish NNUE 就绪（SIMD）',
      });
      if (this.currentFen && !this.batchMode) {
        this.analyze(this.currentFen);
      }
      return;
    }

    if (line.startsWith('info string ')) {
      if (line.includes('NNUE')) {
        this.emit({ nnueInfo: line.replace('info string ', '') });
      }
      return;
    }

    if (line.startsWith('info ') && line.includes(' pv ')) {
      const parsed = this.parseInfoLine(line);
      if (parsed) {
        this.lineMap.set(parsed.multipv, parsed);
        const sorted = Array.from(this.lineMap.values()).sort((a, b) => a.multipv - b.multipv);
        if (!this.batchMode) {
          this.emit({
            status: 'thinking',
            lines: sorted,
            depth: parsed.depth,
            nps: parsed.nps,
            nodes: parsed.nodes,
          });
        }
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      this.isSearching = false;
      if (this.batchMode && this.pendingBatchResolve) {
        const top = this.lineMap.get(1) || null;
        const resolve = this.pendingBatchResolve;
        this.pendingBatchResolve = null;
        resolve(top);
        return;
      }

      if (this.queuedFen && this.queuedFen !== this.currentFen) {
        const nextFen = this.queuedFen;
        this.queuedFen = null;
        this.analyze(nextFen);
        return;
      }

      if (this.isReady) {
        this.emit({ status: 'ready' });
      }
    }
  }

  private parseInfoLine(line: string): EngineLine | null {
    const tokens = line.split(/\s+/);
    let multipv = 1;
    let depth = 0;
    let seldepth = 0;
    let scoreCp = 0;
    let mate: number | null = null;
    let nodes = 0;
    let nps = 0;
    let pv: string[] = [];

    for (let i = 1; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === 'depth') depth = Number(tokens[++i]) || 0;
      else if (t === 'seldepth') seldepth = Number(tokens[++i]) || 0;
      else if (t === 'multipv') multipv = Number(tokens[++i]) || 1;
      else if (t === 'nodes') nodes = Number(tokens[++i]) || 0;
      else if (t === 'nps') nps = Number(tokens[++i]) || 0;
      else if (t === 'score') {
        const kind = tokens[++i];
        const val = Number(tokens[++i]) || 0;
        const sign = this.currentSide === 'w' ? 1 : -1;
        if (kind === 'cp') {
          scoreCp = val * sign;
          mate = null;
        } else if (kind === 'mate') {
          mate = val * sign;
          scoreCp = mate > 0 ? 10000 - Math.abs(mate) * 10 : -10000 + Math.abs(mate) * 10;
        }
      } else if (t === 'pv') {
        pv = tokens.slice(i + 1);
        break;
      }
    }
    if (pv.length === 0) return null;
    return { multipv, depth, seldepth, scoreCp, mate, nodes, nps, pv };
  }

  setMultiPv(count: number) {
    this.multiPv = count;
    if (!this.isReady || this.isSearching) return;
    this.send(`setoption name MultiPV value ${count}`);
    if (this.currentFen && !this.batchMode) {
      this.analyze(this.currentFen);
    }
  }

  analyze(fen: string, movetimeMs = 1400) {
    if (!this.isReady || this.batchMode) {
      this.currentFen = fen;
      this.currentSide = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      return;
    }
    if (this.isSearching) {
      this.queuedFen = fen;
      return;
    }

    this.currentFen = fen;
    this.currentSide = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    this.queuedFen = null;
    this.isSearching = true;
    this.lineMap.clear();
    this.emit({ status: 'thinking', lines: [], depth: 0 });
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send(`position fen ${fen}`);
    this.send(`go movetime ${movetimeMs}`);
  }

  stop() {
    this.queuedFen = null;
    if (!this.isReady) return;
    if (!this.isSearching) {
      this.emit({ status: 'ready' });
    }
  }

  async evaluateOnce(fen: string, movetimeMs = 280): Promise<EngineLine | null> {
    if (!this.isReady) return null;
    this.batchMode = true;
    this.currentFen = fen;
    this.currentSide = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    this.isSearching = true;
    this.lineMap.clear();
    this.send('setoption name MultiPV value 1');
    this.send(`position fen ${fen}`);

    const result = await new Promise<EngineLine | null>((resolve) => {
      this.pendingBatchResolve = resolve;
      this.send(`go movetime ${movetimeMs}`);
    });

    return result;
  }

  endBatch(multiPv = 3) {
    this.batchMode = false;
    this.multiPv = multiPv;
    if (this.isReady && !this.isSearching) {
      this.send(`setoption name MultiPV value ${multiPv}`);
    }
  }
}

export const pikafishClient = new PikafishClient();
