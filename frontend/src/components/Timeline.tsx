import { AlertTriangle, Bot, CheckCircle2, FolderOpen, StopCircle, Wrench } from 'lucide-react';
import type { TimelineItem as TimelineItemType } from '../types';
import './Timeline.css';

const ICONS: Record<TimelineItemType['event'], React.ReactNode> = {
  tool_start: <Wrench size={14} />,
  assistant_call: <Bot size={14} />,
  task_result: <CheckCircle2 size={14} />,
  session_created: <FolderOpen size={14} />,
  task_cancelled: <StopCircle size={14} />,
  error: <AlertTriangle size={14} />,
};

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString('zh-CN', { hour12: false });
}

interface TimelineProps {
  items: TimelineItemType[];
  isRunning: boolean;
}

export function Timeline({ items, isRunning }: TimelineProps) {
  return (
    <div className="timeline">
      {items.map((item) => (
        <div className="timeline__item" key={item.id}>
          <span className={`timeline__icon timeline__icon--${item.event}`}>{ICONS[item.event]}</span>
          <div className="timeline__body">
            <div className="timeline__title">{item.title}</div>
            {item.detail && <div className="timeline__detail" title={item.detail}>{item.detail}</div>}
          </div>
          <span className="timeline__time">{formatTime(item.timestamp)}</span>
        </div>
      ))}
      {isRunning && (
        <div className="timeline__item">
          <span className="timeline__spinner" />
          <div className="timeline__body">
            <div className="timeline__title">Agent 正在思考...</div>
          </div>
        </div>
      )}
    </div>
  );
}
