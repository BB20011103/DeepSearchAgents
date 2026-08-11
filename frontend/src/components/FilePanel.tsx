import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Download, File, FolderOpen, RefreshCw } from 'lucide-react';
import type { FileEntry, TaskStatus } from '../types';
import { downloadFileUrl, listFiles } from '../api/client';
import './FilePanel.css';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(mtime: number): string {
  return new Date(mtime * 1000).toLocaleString('zh-CN', { hour12: false });
}

interface FilePanelProps {
  sessionDir: string | null;
  refreshToken: TaskStatus;
}

export function FilePanel({ sessionDir, refreshToken }: FilePanelProps) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!sessionDir) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listFiles(sessionDir);
      if (res.error) {
        setError(res.error);
        setFiles([]);
      } else {
        setFiles(res.files);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载文件列表失败');
    } finally {
      setLoading(false);
    }
  }, [sessionDir]);

  useEffect(() => {
    refresh();
    // refreshToken 随任务状态变化（running -> completed 等），确保任务结束后能拉到最新产出文件
  }, [refresh, refreshToken]);

  if (!sessionDir) {
    return (
      <div className="file-panel file-panel--empty">
        <FolderOpen size={28} />
        <p>任务开始后会在此展示工作目录文件</p>
      </div>
    );
  }

  return (
    <div className={`file-panel${files.length > 0 ? ' file-panel--has-files' : ''}`}>
      <div className="file-panel__header">
        <span className="file-panel__title">
          <FolderOpen size={14} />
          输出文件
        </span>
        <button type="button" className="file-panel__refresh" onClick={refresh} disabled={loading} aria-label="刷新文件列表">
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
        </button>
      </div>

      {error && <div className="file-panel__error">{error}</div>}

      {!error && files.length === 0 && !loading && (
        <div className="file-panel__hint">暂无生成文件</div>
      )}

      <ul className="file-panel__list">
        {files.map((file) => (
          <li key={file.path} className="file-panel__item">
            <File size={14} className="file-panel__file-icon" />
            <div className="file-panel__meta">
              <span className="file-panel__name" title={file.name}>{file.name}</span>
              <span className="file-panel__sub">{formatSize(file.size)} · {formatTime(file.mtime)}</span>
            </div>
            <a
              className="file-panel__download"
              href={downloadFileUrl(file.path)}
              download={file.name}
              aria-label={`下载 ${file.name}`}
            >
              <Download size={14} />
            </a>
          </li>
        ))}
      </ul>

      <div className="file-panel__path" title={sessionDir}>
        <ChevronRight size={12} />
        {sessionDir}
      </div>
    </div>
  );
}
