import { useCallback, useReducer, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { TaskInput } from './components/TaskInput';
import { Timeline } from './components/Timeline';
import { ResultPanel } from './components/ResultPanel';
import { FilePanel } from './components/FilePanel';
import { CapabilityCards, type CapabilityId } from './components/CapabilityCards';
import { TaskRunner } from './components/TaskRunner';
import { cancelTask, startTask, uploadFiles } from './api/client';
import type { Task } from './types';
import './App.css';

type TaskAction =
  | { type: 'ADD_TASK'; task: Task }
  | { type: 'UPDATE_TASK'; threadId: string; patch: Partial<Task> };

function tasksReducer(tasks: Task[], action: TaskAction): Task[] {
  switch (action.type) {
    case 'ADD_TASK':
      return [...tasks, action.task];
    case 'UPDATE_TASK':
      return tasks.map((t) => (t.threadId === action.threadId ? { ...t, ...action.patch } : t));
    default:
      return tasks;
  }
}

function App() {
  const [tasks, dispatch] = useReducer(tasksReducer, [] as Task[]);
  const [starting, setStarting] = useState(false);
  const [activeCapability, setActiveCapability] = useState<CapabilityId | null>(null);
  const [prefill, setPrefill] = useState<{ text: string; token: number } | undefined>(undefined);

  const latestTask = tasks[tasks.length - 1] as Task | undefined;
  const isRunning = latestTask?.status === 'running';

  const handleCapabilitySelect = useCallback((hint: string, id: CapabilityId) => {
    setActiveCapability((prev) => (prev === id ? null : id));
    // token 保证即使连续点击同一张卡片（hint 文本相同），TaskInput 也能重新聚焦
    setPrefill((prev) => ({ text: hint, token: (prev?.token ?? 0) + 1 }));
  }, []);

  const handleTaskUpdate = useCallback((threadId: string, patch: Partial<Task>) => {
    dispatch({ type: 'UPDATE_TASK', threadId, patch });
  }, []);

  const handleSubmit = useCallback(async (query: string, files: File[]) => {
    setStarting(true);
    setActiveCapability(null);
    try {
      const newThreadId = crypto.randomUUID();
      if (files.length > 0) {
        await uploadFiles(files, newThreadId);
      }
      // 新任务追加到历史列表末尾，不影响之前任务已经渲染的时间线和结果
      dispatch({
        type: 'ADD_TASK',
        task: {
          id: newThreadId,
          threadId: newThreadId,
          query,
          status: 'idle',
          timeline: [],
          result: null,
          sessionDir: null,
          connected: false,
        },
      });
      await startTask(query, newThreadId);
    } catch (e) {
      console.error('启动任务失败', e);
    } finally {
      setStarting(false);
    }
  }, []);

  const handleCancel = useCallback(async () => {
    if (!latestTask) return;
    try {
      await cancelTask(latestTask.threadId);
    } catch (e) {
      console.error('取消任务失败', e);
    }
  }, [latestTask]);

  const hasActivity = tasks.length > 0;

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__brand">
          <Sparkles size={18} />
          <span>DeepAgents</span>
        </div>
        <div className="app__status">
          {latestTask && (
            <span className={`app__status-dot app__status-dot--${latestTask.connected ? 'on' : 'off'}`} />
          )}
          {latestTask && (
            <span className="app__status-text">{latestTask.connected ? '已连接' : '未连接'}</span>
          )}
        </div>
      </header>

      <main className="app__main">
        <section className="app__conversation">
          {!hasActivity && !starting && (
            <div className="app__empty">
              <Sparkles size={32} />
              <h1>DeepAgents 深度智能体</h1>
              <p>描述你的任务，Agent 会自动检索网络、查询数据库、调用知识库并生成交付文档</p>
              <CapabilityCards activeId={activeCapability} onSelect={handleCapabilitySelect} />
            </div>
          )}

          {tasks.map((task) => {
            const taskIsRunning = task.status === 'running';
            return (
              <div className="app__task-block" key={task.id}>
                <div className="app__query-bubble">{task.query}</div>

                <div className={`app__timeline-card glow-border${taskIsRunning ? ' glow-border--active' : ''}`}>
                  {task.timeline.length === 0 && taskIsRunning && !task.connected && (
                    <div className="app__connecting">
                      <span className="timeline__spinner" />
                      正在连接 Agent...
                    </div>
                  )}
                  <Timeline items={task.timeline} isRunning={taskIsRunning} />
                </div>

                {task.result && <ResultPanel content={task.result} />}
              </div>
            );
          })}

          {/* 每条历史任务各自挂载一个不渲染 UI 的 TaskRunner，独立维护自己的 WebSocket 连接 */}
          {tasks.map((task) => (
            <TaskRunner
              key={task.threadId}
              threadId={task.threadId}
              onUpdate={(patch) => handleTaskUpdate(task.threadId, patch)}
            />
          ))}
        </section>

        <aside className="app__sidebar">
          <FilePanel sessionDir={latestTask?.sessionDir ?? null} refreshToken={latestTask?.status ?? 'idle'} />
        </aside>
      </main>

      <footer className="app__footer">
        <TaskInput
          submitDisabled={starting || isRunning}
          isRunning={isRunning}
          prefill={prefill}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      </footer>
    </div>
  );
}

export default App;
