import { useEffect } from 'react';
import { useAgentSocket } from '../hooks/useAgentSocket';
import type { Task } from '../types';

interface TaskRunnerProps {
  threadId: string;
  onUpdate: (patch: Partial<Omit<Task, 'id' | 'threadId' | 'query'>>) => void;
}

/**
 * 不渲染任何 UI 的“任务执行器”。
 *
 * 每条历史任务在 App 里都会挂载一个 TaskRunner，各自持有独立的 useAgentSocket
 * （也就是独立的 WebSocket 连接），并把内部状态变化通过 onUpdate 同步回父级的
 * 任务列表，从而让多个任务的时间线、结果互不覆盖。
 */
export function TaskRunner({ threadId, onUpdate }: TaskRunnerProps) {
  const { status, timeline, result, sessionDir, connected } = useAgentSocket(threadId);

  useEffect(() => {
    onUpdate({ status, timeline, result, sessionDir, connected });
    // onUpdate 由父组件用 useCallback 稳定引用，此处只关心状态本身变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, timeline, result, sessionDir, connected]);

  return null;
}
