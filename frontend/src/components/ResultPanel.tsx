import { CheckCircle2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTypewriter } from '../hooks/useTypewriter';
import './ResultPanel.css';

interface ResultPanelProps {
  content: string;
}

export function ResultPanel({ content }: ResultPanelProps) {
  const { text, done } = useTypewriter(content);

  return (
    <div className="result-panel">
      <div className="result-panel__header">
        <CheckCircle2 size={16} />
        任务已完成
      </div>
      <div className="result-panel__markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
        {!done && <span className="result-panel__cursor" aria-hidden="true" />}
      </div>
    </div>
  );
}
