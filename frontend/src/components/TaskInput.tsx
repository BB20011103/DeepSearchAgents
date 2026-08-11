import { useEffect, useRef, useState } from 'react';
import { Paperclip, Send, Square, X } from 'lucide-react';
import './TaskInput.css';

interface TaskInputProps {
  submitDisabled: boolean;
  isRunning: boolean;
  prefill?: { text: string; token: number };
  onSubmit: (query: string, files: File[]) => void;
  onCancel: () => void;
}

export function TaskInput({ submitDisabled, isRunning, prefill, onSubmit, onCancel }: TaskInputProps) {
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [focused, setFocused] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 选中能力卡片后把引导语填入输入框，并聚焦、光标移到末尾方便直接续写
  useEffect(() => {
    if (!prefill) return;
    setQuery(prefill.text);
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      requestAnimationFrame(() => {
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      });
    }
  }, [prefill]);

  const handleSubmit = () => {
    if (!query.trim() || submitDisabled) return;
    onSubmit(query.trim(), files);
    setQuery('');
    setFiles([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
    }
    e.target.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className={`task-input glow-border${focused ? ' glow-border--active' : ''}`}>
      {files.length > 0 && (
        <div className="task-input__files">
          {files.map((file, i) => (
            <span key={`${file.name}-${i}`} className="task-input__chip">
              {file.name}
              <button type="button" onClick={() => removeFile(i)} aria-label={`移除 ${file.name}`}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="task-input__row">
        <button
          type="button"
          className="task-input__icon-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={submitDisabled}
          aria-label="上传文件"
          title="上传文件"
        >
          <Paperclip size={18} />
        </button>
        <input ref={fileInputRef} type="file" multiple hidden onChange={handleFileChange} />
        <textarea
          ref={textareaRef}
          className="task-input__textarea"
          placeholder="描述你想让 Agent 完成的任务... (Enter 发送，Shift+Enter 换行)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          rows={1}
        />
        {isRunning ? (
          <button type="button" className="task-input__send task-input__send--stop" onClick={onCancel} aria-label="取消任务">
            <Square size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="task-input__send"
            onClick={handleSubmit}
            disabled={submitDisabled || !query.trim()}
            aria-label="发送任务"
          >
            <Send size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
