import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';

interface ImportModalProps {
  mode: 'study' | 'masters';
  onClose: () => void;
  onSubmit: (text: string, mode: 'study' | 'masters') => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ mode: initialMode, onClose, onSubmit }) => {
  const [mode, setMode] = useState<'study' | 'masters'>(initialMode);
  const [text, setText] = useState('');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span>{mode === 'study' ? '导入棋谱 / FEN 到个人研究台' : '导入最新大师棋谱包（热扩充大师库）'}</span>
          <button className="btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-content" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn ${mode === 'study' ? 'btn-primary' : ''}`}
              onClick={() => setMode('study')}
            >
              导入为单局研究
            </button>
            <button
              className={`btn ${mode === 'masters' ? 'btn-primary' : ''}`}
              onClick={() => setMode('masters')}
            >
              批量扩充大师棋谱库
            </button>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            {mode === 'study'
              ? '支持粘贴：标准 FEN、PGN（UCI 或中文纵线）、东萍 [DhtmlXQ_movelist]、或纯中文着法（如 1. 炮二平五 马8进7）。'
              : '支持上传或粘贴多局 PGN / 东萍棋谱，导入后自动建立局面索引并与内置 40,041 局大师库实时融合检索（支持最新象甲/全国赛棋谱）。'}
          </div>

          <label
            className="btn"
            style={{ justifyContent: 'center', borderStyle: 'dashed', padding: '10px' }}
          >
            <Upload size={14} /> 选择本地 .pgn / .txt 棋谱文件
            <input type="file" accept=".pgn,.txt" style={{ display: 'none' }} onChange={handleFile} />
          </label>

          <textarea
            className="textarea-input"
            placeholder={
              mode === 'study'
                ? '在此粘贴棋谱文本或 FEN，例如：\n1. 炮二平五 马8进7 2. 马二进三 车9平8 3. 车一平二 马2进3'
                : '在此粘贴多局 PGN 棋谱文本，或点击上方按钮上传 .pgn 文件…'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn" onClick={onClose}>
              取消
            </button>
            <button
              className="btn btn-primary"
              disabled={!text.trim()}
              onClick={() => onSubmit(text, mode)}
            >
              {mode === 'study' ? '载入研究台' : '建索引并合并到大师库'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
