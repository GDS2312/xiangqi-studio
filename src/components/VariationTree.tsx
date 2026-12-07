import React from 'react';
import { ArrowUpCircle, MessageSquare, Trash2 } from 'lucide-react';
import { BADGE_META, StudyNode, StudyRecord } from '../core/studyTree';

interface VariationTreeProps {
  study: StudyRecord;
  activeNodeId: string;
  onSelect: (nodeId: string) => void;
  onPromote: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
}

export const VariationTree: React.FC<VariationTreeProps> = ({
  study,
  activeNodeId,
  onSelect,
  onPromote,
  onDelete,
}) => {
  const activeNode = study.nodes[activeNodeId];
  const canPromote =
    activeNode &&
    activeNode.parentId &&
    study.nodes[activeNode.parentId]?.children.indexOf(activeNodeId) > 0;

  const renderMovePill = (node: StudyNode, forceRoundNum: boolean) => {
    const isActive = node.id === activeNodeId;
    const round = Math.ceil(node.ply / 2);
    const numPrefix =
      node.sideMoved === 'w' ? `${round}.` : forceRoundNum ? `${round}...` : '';
    const badge = BADGE_META[node.badge];

    return (
      <button
        key={node.id}
        className={`move-pill ${isActive ? 'active' : ''}`}
        onClick={() => onSelect(node.id)}
        title={node.comment ? `批注：${node.comment}` : `${node.zh} (${node.uci})`}
      >
        {numPrefix && <span className="move-num">{numPrefix}</span>}
        <span>{node.zh}</span>
        {badge.short && (
          <span className="badge-tag" style={{ background: badge.color }}>
            {badge.short}
          </span>
        )}
        {node.comment && <MessageSquare size={10} opacity={0.75} />}
      </button>
    );
  };

  const renderChain = (startNodeId: string, isSubBranch: boolean): React.ReactNode => {
    const chunks: React.ReactNode[] = [];
    let curId: string | undefined = startNodeId;
    let firstInLine = true;
    let inlineMoves: React.ReactNode[] = [];

    const flushInline = (key: string) => {
      if (inlineMoves.length > 0) {
        chunks.push(
          <div key={key} className="tree-row">
            {inlineMoves}
          </div>
        );
        inlineMoves = [];
      }
    };

    while (curId) {
      const node: StudyNode | undefined = study.nodes[curId];
      if (!node) break;

      if (node.id !== study.rootId) {
        inlineMoves.push(renderMovePill(node, firstInLine));
        firstInLine = false;
      }

      if (node.children.length === 0) break;

      const mainChildId: string = node.children[0];
      const altChildIds: string[] = node.children.slice(1);
      if (altChildIds.length > 0) {
        // Show main move first, then indented sub-variations
        const mainChild: StudyNode | undefined = study.nodes[mainChildId];
        if (mainChild) {
          inlineMoves.push(renderMovePill(mainChild, false));
        }
        flushInline(`row-${node.id}`);

        for (const altId of altChildIds) {
          chunks.push(
            <div key={`var-${altId}`} className="tree-branch">
              {renderChain(altId, true)}
            </div>
          );
        }

        if (mainChild && mainChild.children.length > 1) {
          const rest = renderFromChildren(mainChild);
          if (rest) chunks.push(<React.Fragment key={`rest-${mainChildId}`}>{rest}</React.Fragment>);
          break;
        }
        curId = mainChild?.children[0];
        firstInLine = true;
      } else {
        curId = mainChildId;
      }
    }

    flushInline(`end-${startNodeId}-${isSubBranch}`);
    return chunks;
  };

  const renderFromChildren = (parent: StudyNode): React.ReactNode => {
    if (parent.children.length === 0) return null;
    const [mainId, ...alts] = parent.children;
    return (
      <>
        {alts.map((altId) => (
          <div key={`sub-${altId}`} className="tree-branch">
            {renderChain(altId, true)}
          </div>
        ))}
        {renderChain(mainId, false)}
      </>
    );
  };

  const root = study.nodes[study.rootId];
  const hasMoves = root && root.children.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: 8,
          marginBottom: 8,
          borderBottom: '1px solid var(--border)',
        }}
      >
        <button
          className={`move-pill ${activeNodeId === study.rootId ? 'active' : ''}`}
          onClick={() => onSelect(study.rootId)}
          style={{ fontSize: 12 }}
        >
          初始局面
        </button>
        <div style={{ display: 'flex', gap: 4 }}>
          {canPromote && (
            <button
              className="btn"
              style={{ padding: '3px 7px', fontSize: 11 }}
              onClick={() => onPromote(activeNodeId)}
              title="将当前支变升为主变"
            >
              <ArrowUpCircle size={13} /> 升主变
            </button>
          )}
          {activeNodeId !== study.rootId && (
            <button
              className="btn"
              style={{ padding: '3px 7px', fontSize: 11, color: 'var(--accent)' }}
              onClick={() => onDelete(activeNodeId)}
              title="删除当前着法及后续分支"
            >
              <Trash2 size={13} /> 删支
            </button>
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {!hasMoves ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 12.5, padding: '20px 6px', lineHeight: 1.7 }}>
            在棋盘走子、点击右侧大师招法，或粘贴棋谱即可自动生成交互式变着树。
            <br />
            回到任意历史步走不同招法，将自动分叉为支变，不会覆盖原谱。
          </div>
        ) : (
          renderChain(study.rootId, false)
        )}
      </div>
    </div>
  );
};
