import React from 'react';
import { StudyNode } from '../core/studyTree';

interface EvalChartProps {
  nodes: StudyNode[];
  activeNodeId: string;
  onSelect: (nodeId: string) => void;
}

export const EvalChart: React.FC<EvalChartProps> = ({ nodes, activeNodeId, onSelect }) => {
  const scored = nodes.filter((n) => typeof n.evalCp === 'number');
  if (scored.length < 2) return null;

  const W = 380;
  const H = 86;
  const clamp = (cp: number) => Math.max(-800, Math.min(800, cp));

  const points = nodes.map((n, idx) => {
    const x = nodes.length <= 1 ? 0 : (idx / (nodes.length - 1)) * W;
    const cp = typeof n.evalCp === 'number' ? clamp(n.evalCp) : 0;
    const y = H / 2 - (cp / 800) * (H / 2 - 8);
    return { x, y, node: n, hasEval: typeof n.evalCp === 'number' };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${W},${H / 2} L0,${H / 2} Z`;
  const activePt = points.find((p) => p.node.id === activeNodeId);

  return (
    <div className="section-card" style={{ marginBottom: 0, padding: '8px 10px' }}>
      <div className="section-header" style={{ marginBottom: 4 }}>
        <span>胜率走势图（点击节点跳转）</span>
        <span style={{ fontWeight: 500, fontSize: 11 }}>红优向上 · 黑优向下</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 78, display: 'block', cursor: 'pointer' }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const idx = Math.round(ratio * (nodes.length - 1));
          if (nodes[idx]) onSelect(nodes[idx].id);
        }}
      >
        <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="var(--border-strong)" strokeDasharray="3 3" />
        <path d={areaPath} fill="var(--accent-soft)" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {activePt && (
          <>
            <line x1={activePt.x} y1="0" x2={activePt.x} y2={H} stroke="var(--jade)" strokeWidth="1.2" />
            <circle cx={activePt.x} cy={activePt.y} r="4" fill="var(--jade)" stroke="#fff" strokeWidth="1.5" />
          </>
        )}
      </svg>
    </div>
  );
};
