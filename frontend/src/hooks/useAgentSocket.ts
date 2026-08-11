import { useCallback, useEffect, useRef, useState } from 'react';
import type { MonitorEvent, ServerMessage, TaskStatus, TimelineItem } from '../types';
import { WS_BASE_URL } from '../api/client';

let itemCounter = 0;
const nextId = () => `item-${Date.now()}-${itemCounter++}`;

function toTimelineItem(evt: MonitorEvent): TimelineItem {
  switch (evt.event) {
    case 'assistant_call':
      return {
        id: nextId(),
        event: evt.event,
        title: `调用助手: ${evt.data.assistant_name as string}`,
        detail: evt.data.description as string | undefined,
        timestamp: evt.timestamp,
      };
    case 'tool_start':
      return {
        id: nextId(),
        event: evt.event,
        title: `执行工具: ${evt.data.tool_name as string}`,
        detail: evt.data.args ? JSON.stringify(evt.data.args) : undefined,
        timestamp: evt.timestamp,
      };
    case 'session_created':
      return {
        id: nextId(),
        event: evt.event,
        title: '工作目录已创建',
        detail: evt.data.path as string | undefined,
        timestamp: evt.timestamp,
      };
    case 'error':
      return {
        id: nextId(),
        event: evt.event,
        title: '执行出现异常',
        detail: evt.message,
        timestamp: evt.timestamp,
      };
    default:
      return {
        id: nextId(),
        event: evt.event,
        title: evt.message,
        timestamp: evt.timestamp,
      };
  }
}

interface UseAgentSocketResult {
  status: TaskStatus;
  timeline: TimelineItem[];
  result: string | null;
  sessionDir: string | null;
  connected: boolean;
  reset: () => void;
}

export function useAgentSocket(threadId: string | null): UseAgentSocketResult {
  const [status, setStatus] = useState<TaskStatus>('idle');
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [sessionDir, setSessionDir] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = useCallback(() => {
    setTimeline([]);
    setResult(null);
    setSessionDir(null);
    setStatus('idle');
    setConnected(false);
  }, []);

  useEffect(() => {
    if (!threadId) return;

    let cancelled = false;

    // 连接建立前先不置为 running，避免用户以为已经开始执行；
    // 真正的 running 状态在拿到第一条 monitor 事件或连接确认后设置
    const socket = new WebSocket(`${WS_BASE_URL}/ws/${threadId}`);
    socketRef.current = socket;

    socket.onopen = () => {
      if (cancelled) {
        // StrictMode 下 effect 会挂载->卸载->再挂载；若 cleanup 已经标记取消，
        // 说明这是被提前丢弃的旧连接，直接关闭，不再触发状态更新
        socket.close();
        return;
      }
      setConnected(true);
      setStatus('running');
      // 心跳保持连接，避免代理/网关空闲断开
      heartbeatRef.current = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send('ping');
      }, 20000);
    };

    socket.onmessage = (event) => {
      const payload: ServerMessage = JSON.parse(event.data);
      if (payload.type !== 'monitor_event') return;

      switch (payload.event) {
        case 'session_created':
          setSessionDir(payload.data.path as string);
          setTimeline((prev) => [...prev, toTimelineItem(payload)]);
          break;
        case 'task_result':
          setResult(payload.data.result as string);
          setStatus('completed');
          setTimeline((prev) => [...prev, toTimelineItem(payload)]);
          break;
        case 'task_cancelled':
          setStatus('cancelled');
          setTimeline((prev) => [...prev, toTimelineItem(payload)]);
          break;
        case 'error':
          setStatus('error');
          setTimeline((prev) => [...prev, toTimelineItem(payload)]);
          break;
        default:
          setTimeline((prev) => [...prev, toTimelineItem(payload)]);
      }
    };

    socket.onclose = () => {
      setConnected(false);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };

    socket.onerror = () => {
      setConnected(false);
    };

    return () => {
      cancelled = true;
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      // StrictMode 下第一次挂载的连接可能还处于 CONNECTING，
      // 此时直接 close 会打印 "closed before connection is established" 的噪音日志；
      // onopen 里已经用 cancelled 兜底关闭，这里改为等待 open 后再关，或状态已关闭时忽略
      if (socket.readyState === WebSocket.OPEN) {
        socket.close();
      } else if (socket.readyState === WebSocket.CONNECTING) {
        socket.addEventListener('open', () => socket.close(), { once: true });
      }
      socketRef.current = null;
    };
  }, [threadId]);

  return { status, timeline, result, sessionDir, connected, reset };
}
