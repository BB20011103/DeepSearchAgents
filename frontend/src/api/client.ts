import type { FileEntry } from '../types';

// 后端地址通过 VITE_API_BASE_URL 注入，本地默认联调 8000 端口
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, 'ws');

interface StartTaskResponse {
  status: string;
  thread_id: string;
}

export async function startTask(query: string, threadId?: string): Promise<StartTaskResponse> {
  const res = await fetch(`${API_BASE_URL}/api/task`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, thread_id: threadId }),
  });
  if (!res.ok) {
    throw new Error(`启动任务失败: ${res.status}`);
  }
  return res.json();
}

export async function cancelTask(threadId: string): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE_URL}/api/task/${threadId}/cancel`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(`取消任务失败: ${res.status}`);
  }
  return res.json();
}

export async function uploadFiles(files: File[], threadId: string): Promise<{ status: string; files: string[] }> {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  form.append('thread_id', threadId);

  const res = await fetch(`${API_BASE_URL}/api/upload`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    throw new Error(`上传文件失败: ${res.status}`);
  }
  return res.json();
}

export async function listFiles(path: string): Promise<{ files: FileEntry[]; error?: string }> {
  const res = await fetch(`${API_BASE_URL}/api/files?${new URLSearchParams({ path })}`);
  return res.json();
}

export function downloadFileUrl(path: string): string {
  return `${API_BASE_URL}/api/download?${new URLSearchParams({ path })}`;
}
