// 与后端 app/api 目录的数据结构保持一致

export type MonitorEventType =
  | 'tool_start'
  | 'assistant_call'
  | 'task_result'
  | 'task_cancelled'
  | 'session_created'
  | 'error';

export interface MonitorEvent {
  type: 'monitor_event';
  event: MonitorEventType;
  message: string;
  data: Record<string, unknown>;
  timestamp: string;
}

export interface PongMessage {
  type: 'pong';
  message: string;
}

export type ServerMessage = MonitorEvent | PongMessage;

// 时间线上展示的一条轨迹项，由 MonitorEvent 转换而来
export interface TimelineItem {
  id: string;
  event: MonitorEventType;
  title: string;
  detail?: string;
  timestamp: string;
}

export interface FileEntry {
  name: string;
  type: 'file';
  path: string;
  size: number;
  mtime: number;
}

export type TaskStatus = 'idle' | 'running' | 'completed' | 'cancelled' | 'error';

// 对话历史中的一条任务记录，App 用数组保存，支持多轮任务堆叠展示而不互相覆盖
export interface Task {
  id: string; // 等于 threadId，用作稳定的列表 key
  threadId: string;
  query: string;
  status: TaskStatus;
  timeline: TimelineItem[];
  result: string | null;
  sessionDir: string | null;
  connected: boolean;
}
