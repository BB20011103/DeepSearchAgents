import { Bot, Database, Globe } from 'lucide-react';
import './CapabilityCards.css';

// 与后端三个子智能体一一对应，让首屏空状态直观展示 Agent 能覆盖的信息来源
// hint 是选中卡片后自动填入输入框的引导语，用户仍可自由编辑或删除
const CAPABILITIES = [
  {
    id: 'network',
    icon: Globe,
    title: '网络搜索',
    desc: '检索论文、研究报告与公开资料',
    color: '#7c5cff',
    hint: '请联网查找 RAG 和 Self-RAG 的原始论文，对比检索时机与证据使用方式，生成带原文链接的中文调研报告。',
  },
  {
    id: 'database',
    icon: Database,
    title: '数据库查询',
    desc: '读取企业 MySQL 结构化数据',
    color: '#3ecf8e',
    hint: '请查询数据库中的信息：',
  },
  {
    id: 'knowledge',
    icon: Bot,
    title: '知识库助手',
    desc: '检索 RAGFlow 内部文档资料',
    color: '#f5a623',
    hint: '请从知识库中查找：',
  },
] as const;

export type CapabilityId = (typeof CAPABILITIES)[number]['id'];

interface CapabilityCardsProps {
  activeId?: CapabilityId | null;
  onSelect: (hint: string, id: CapabilityId) => void;
}

export function CapabilityCards({ activeId, onSelect }: CapabilityCardsProps) {
  return (
    <div className="capabilities">
      {CAPABILITIES.map(({ id, icon: Icon, title, desc, color, hint }) => (
        <button
          key={id}
          type="button"
          className={`capability-card${activeId === id ? ' capability-card--active' : ''}`}
          style={
            {
              '--capability-color': color,
              '--capability-color-soft': `${color}26`,
            } as React.CSSProperties
          }
          onClick={() => onSelect(hint, id)}
        >
          <span className="capability-card__icon">
            <Icon size={20} />
          </span>
          <span className="capability-card__title">{title}</span>
          <span className="capability-card__desc">{desc}</span>
        </button>
      ))}
    </div>
  );
}
