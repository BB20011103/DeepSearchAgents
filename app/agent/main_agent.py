"""
主智能体组装与异步执行模块

负责把模型、主提示词、文件类工具和三个专家子智能体组装成 DeepAgent。
并提供 run_deep_agent 作为后续 API 层调用的统一入口。运行时还会为每个 session_id 创建独立工作目录，
并把工具调用、子智能体调用和最终结果推送给前端。
"""

import asyncio
import shutil
from pathlib import Path

import aiosqlite
from deepagents import create_deep_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from app.agent.llm import model
from app.agent.prompts import main_agent_content
from app.agent.subagents.database_query_agent import database_query_agent
from app.agent.subagents.knowledge_base_agent import knowledge_base_agent
from app.agent.subagents.network_search_agent import network_search_agent
from app.api.context import (
    reset_session_context,
    set_session_context,
    set_thread_context,
)
from app.api.monitor import monitor

# 文件类工具由主智能体直接掌握，负责读取上传附件和生成最终交付文档
from app.tools.markdown_tools import generate_markdown
from app.tools.pdf_tools import convert_md_to_pdf
from app.tools.upload_file_read_tool import read_file_content

# 当前文件位于 app/agent/main_agent.py, parents[1] 即 app 目录
project_root_path = Path(__file__).parents[1].resolve()

# 持久化检查点数据库路径：把每个 thread_id 的执行状态落到磁盘的 SQLite 文件。
# 好处：进程重启后同一 thread_id 的会话记忆和执行进度不会丢失，可继续追问或恢复；
# 相比之下原来的 InMemorySaver 在进程退出时会丢掉全部状态。
_checkpoint_db_path = project_root_path / "output" / "checkpoints.sqlite"
_checkpoint_db_path.parent.mkdir(parents=True, exist_ok=True)

# 图递归步数上限：即使模型调用预算未触顶，节点跳转步数也不允许无限增长。
# 超过后 LangGraph 会抛 GraphRecursionError，由 run_deep_agent 的 except 捕获并上报前端。
MAIN_AGENT_RECURSION_LIMIT = 100

# 墙钟超时（秒）：即使调用次数和递归步数都没触顶，单次任务也不允许无限期占用。
# 超过后由 asyncio 超时机制取消执行并上报前端。10 分钟对本项目的多子智能体检索够用。
MAIN_AGENT_TIMEOUT_SECONDS = 600

# 同一 thread_id 的执行互斥锁：防止相同会话的多个请求并发写同一 session_dir /
# 同一条 checkpoint 造成状态串台。server 层会 cancel 旧任务，但 cancel 是 best-effort，
# 旧任务卡在同步阻塞调用时不会立即结束；用锁保证新任务必须等旧任务真正退出后才执行。
_thread_locks: dict[str, asyncio.Lock] = {}


def _get_thread_lock(session_id: str) -> asyncio.Lock:
    """
    获取指定会话的执行锁（不存在则创建）

    asyncio.Lock 在创建时不绑定事件循环（Python 3.10+），因此可安全地在此惰性创建。
    :param session_id: 会话/线程标识
    :return: 该会话对应的互斥锁
    """
    lock = _thread_locks.get(session_id)
    if lock is None:
        lock = asyncio.Lock()
        _thread_locks[session_id] = lock
    return lock


def _report_partial_artifacts(session_dir: Path) -> None:
    """
    任务被取消或超时时，列出会话目录中已产出的文件并上报前端

    刻意不删除这些文件：取消/超时时无法可靠区分“完整产物”与“半成品”，
    删除属于破坏性操作，可能误删用户仍需要的中间结果。这里只做非破坏性的告知，
    让用户自行判断是否保留。session_dir 已按会话隔离，下次同会话执行会自然覆盖。
    :param session_dir: 当前会话的输出目录
    """
    try:
        if not session_dir.exists():
            return
        partial_files = [f.name for f in session_dir.iterdir() if f.is_file()]
        if partial_files:
            monitor._emit(
                "warning",
                "任务提前结束，会话目录中已存在部分产物（未自动删除，请自行确认）。",
                {"partial_files": partial_files},
            )
    except Exception as e:
        # 上报本身失败不应影响取消/超时主流程
        print(f"[MainAgent] 部分产物列举失败(可忽略)：{e}")

# 主智能体懒加载：AsyncSqliteSaver 在 __init__ 时会绑定当前 running loop，
# 因此必须在事件循环内构造（不能在模块导入这种无 loop 的时刻构造）。
# 这里用单例 + 锁，保证第一次真正执行任务时才构建，且只构建一次。
_main_agent = None
_main_agent_lock = asyncio.Lock()
# 持有 aiosqlite 连接引用，便于服务关闭时优雅释放（见 close_main_agent）
_checkpoint_conn = None


async def get_main_agent():
    """
    获取（并在首次调用时懒构建）持久化版主智能体

    为什么懒加载：AsyncSqliteSaver 需要在运行中的事件循环里创建，
    而 create_deep_agent 需要在构造时就拿到 checkpointer，所以整体延迟到
    首个异步请求内完成。之后复用同一个 CompiledStateGraph 实例。

    主智能体是调度中心：
    1. tools 只放最终交付相关的文件工具
    2. subagents 放网络、数据库、RAGFlow 三类信息获取助手
    3. checkpointer 用 AsyncSqliteSaver 按 thread_id 把执行状态持久化到磁盘
    4. middleware 里的 ModelCallLimitMiddleware 是主智能体的“硬预算”：主智能体要多轮调度
       三个子智能体并生成文档，run_limit=40 给出充足余量；一旦超限强制优雅结束(exit_behavior="end")，
       避免主智能体在异常情况下无限规划-调度循环。
    :return: 已编译的主智能体 CompiledStateGraph
    """
    global _main_agent, _checkpoint_conn
    if _main_agent is not None:
        return _main_agent

    async with _main_agent_lock:
        # 双重检查：拿到锁后再确认一次，避免并发首次请求重复构建
        if _main_agent is not None:
            return _main_agent

        # aiosqlite.connect(...) 需要 await 才真正建立连接并启动后台线程
        conn = await aiosqlite.connect(str(_checkpoint_db_path))
        checkpointer = AsyncSqliteSaver(conn)
        # 显式建表，首次执行前把 checkpoints/writes 两张表准备好
        await checkpointer.setup()

        _main_agent = create_deep_agent(
            model=model,
            system_prompt=main_agent_content["system_prompt"],
            tools=[generate_markdown, convert_md_to_pdf, read_file_content],
            checkpointer=checkpointer,
            subagents=[
                database_query_agent,
                knowledge_base_agent,
                network_search_agent,
            ],
            middleware=[
                ModelCallLimitMiddleware(run_limit=40, exit_behavior="end"),
            ],
        )
        # 记录连接引用，供服务关闭时释放；WAL 模式下未 close 会残留 -wal/-shm 文件
        _checkpoint_conn = conn
        return _main_agent


async def close_main_agent():
    """
    释放主智能体持有的持久化资源

    在 FastAPI lifespan 收尾阶段调用：关闭 aiosqlite 连接及其后台线程，
    避免进程退出时连接线程残留、以及 SQLite WAL 未 checkpoint 的问题。
    幂等：未构建过主智能体时直接返回。
    """
    global _main_agent, _checkpoint_conn
    async with _main_agent_lock:
        if _checkpoint_conn is not None:
            try:
                await _checkpoint_conn.close()
            finally:
                _checkpoint_conn = None
                _main_agent = None

    async with _main_agent_lock:
        # 双重检查：拿到锁后再确认一次，避免并发首次请求重复构建
        if _main_agent is not None:
            return _main_agent

        # aiosqlite.connect(...) 需要 await 才真正建立连接并启动后台线程
        conn = await aiosqlite.connect(str(_checkpoint_db_path))
        checkpointer = AsyncSqliteSaver(conn)
        # 显式建表，首次执行前把 checkpoints/writes 两张表准备好
        await checkpointer.setup()

        _main_agent = create_deep_agent(
            model=model,
            system_prompt=main_agent_content["system_prompt"],
            tools=[generate_markdown, convert_md_to_pdf, read_file_content],
            checkpointer=checkpointer,
            subagents=[
                database_query_agent,
                knowledge_base_agent,
                network_search_agent,
            ],
            middleware=[
                ModelCallLimitMiddleware(run_limit=40, exit_behavior="end"),
            ],
        )
        return _main_agent


async def run_deep_agent(task_query, session_id):
    """
    对外统一入口：串行化同一 thread_id 的执行，再进入真正的会话处理

    通过 _get_thread_lock 拿到会话级互斥锁，保证相同 session_id 的任务不会并发执行，
    从根本上避免并发写同一会话目录 / 同一条 checkpoint 造成的状态串台。
    server 层的“cancel 旧任务”只是尽力而为，这里的锁提供确定性兜底。
    :param task_query: 前端提交的原始任务问题
    :param session_id: 当前任务 ID，同时用于 thread_id、输出目录和 WebSocket 定向推送
    """
    lock = _get_thread_lock(session_id)
    async with lock:
        await _run_agent_session(task_query, session_id)


async def _run_agent_session(task_query, session_id):
    """
    异步流式执行主智能体

    API 层会为每次任务传入用户问题和 session_id。本函数负责准备会话目录、
    复制上传文件、写入 ContextVar，并在流式执行过程中把关键事件上报给前端。
    :param task_query: 前端提交的原始任务问题
    :param session_id: 当前任务 ID，同时用于 thread_id、输出目录和 WebSocket 定向推送
    """
    print(f"[MainAgent] 开始执行会话，session_id={session_id}")

    # 每个会话独立使用 output/session_{session_id},避免不同用户的产物互相覆盖
    session_dir = project_root_path / "output" / f"session_{session_id}"
    session_dir.mkdir(parents=True, exist_ok=True)

    # 前端和工具使用绝对路径；提示词里只给模型相对路径，降低模型误用系统绝对路径的概率
    session_dir_str = str(session_dir).replace("\\", "/")
    relative_session_dir_str = str(session_dir.relative_to(project_root_path)).replace(
        "\\", "/"
    )

    # 上传文件先落在 updated/session_{session_id}, 执行前复制到本次 output 工作目录
    # 这样读文件工具和生成文件工具都只需要围绕同一个 session_dir 工作
    updated_dir_path = project_root_path / "updated" / f"session_{session_id}"
    updated_info_prompt = ""
    if updated_dir_path.exists():
        files = [f.name for f in updated_dir_path.iterdir() if f.is_file()]
        if files:
            for filename in files:
                # copy2 会保留上传文件的修改时间、权限等元数据，便于后续排查文件来源
                shutil.copy2(updated_dir_path / filename, session_dir / filename)

            # 把上传文件列表注入用户消息，提醒模型先调用 read_file_content 获取附件内容
            updated_info_prompt = (
                "\n      [已上传文件] 已加载到工作目录:\n"
                + "\n".join([f"        - {f}" for f in files])
                + "\n      请优先使用工具（read_file_content）读取并参考这些文件。"
            )
    
    # ContextVar 让深层工具无需显式穿参，也能拿到当前会话目录和 WebSocket thread_id
    session_dir_token = set_session_context(session_dir_str)
    session_id_token = set_thread_context(session_id)

    # 前端拿到工作目录后，可以展示本次任务生成的 Markdown/PDF 等产物
    monitor.report_session_dir(session_dir_str)

    # checkpointer 依赖 thread_id 区分会话记忆；同一 session_id 会复用同一条执行上下文
    # recursion_limit 是图层面的硬停止条件，配合子智能体/主智能体的 ModelCallLimitMiddleware，
    # 双重兜底防止无限循环
    config = {
        "configurable": {"thread_id": session_id},
        "recursion_limit": MAIN_AGENT_RECURSION_LIMIT,
    }

    # 工作环境指令是运行时动态补充的，约束模型只在当前会话目录读写文件
    path_instruction = f"""
    【工作环境指令】
    工作目录: {relative_session_dir_str}
    {updated_info_prompt}

    规则：
    1. 新生成文件必须保存到工作目录：'{relative_session_dir_str}/filename'
    2. 读取已上传的文件时，请直接将文件名（例如：'开篇.txt'）作为 filename 参数传入（read_file_content）读取工具，不要带上任何目录前缀。
    3. 使用相对路径，禁止使用绝对路径
    4. 若存在上传文件，请先分析内容
    """

    try:
        # 懒加载主智能体：首次调用时在事件循环内构建持久化 checkpointer 与图
        agent = await get_main_agent()

        # 墙钟超时兜底：超过 MAIN_AGENT_TIMEOUT_SECONDS 后 asyncio.timeout 会取消内部执行
        # 并在退出 async with 时抛 TimeoutError，避免单个任务无限期占用资源。
        async with asyncio.timeout(MAIN_AGENT_TIMEOUT_SECONDS):
            # astream 会持续产出模型节点、工具节点和子智能体节点的状态片段
            async for chunk in agent.astream(
                {
                    "messages": [
                        {"role": "user", "content": task_query + path_instruction}
                    ]
                },
                config=config,
            ):
                # chunk 形如 {"model": {"messages": [...]}}, 主要关心模型最新消息
                for node_name, state in chunk.items():
                    if not state or "messages" not in state:
                        continue
                    messages = state["messages"]
                    if messages and isinstance(messages, list):
                        last_msg = messages[-1]
                        if node_name == "model":
                            if last_msg.tool_calls:
                                # DeepAgents 调用子智能体时，本质上会产生名为 task 的工具调用
                                for tool_call in last_msg.tool_calls:
                                    if tool_call["name"] == "task":
                                        # 子智能体调用单独上报，前端可以展示“正在调用哪个专家助手”
                                        monitor.report_assistant(
                                            tool_call["args"]["subagent_type"],
                                            {
                                                "description": tool_call["args"][
                                                    "description"
                                                ]
                                            },
                                        )
                            elif last_msg.content:
                                # 模型没有继续调用工具时，最新文本内容就是本轮可反馈给前端的结果
                                print(
                                    f"主智能体执行结果，最终结果：{last_msg.content[:100]}"
                                )
                                monitor.report_task_result(last_msg.content)

    except (asyncio.TimeoutError, TimeoutError):
        # 超时属于预期内的硬停止，向前端上报并列出已产出的部分文件（不删除，避免破坏有用产物）
        _report_partial_artifacts(session_dir)
        monitor._emit(
            "error",
            f"任务执行超过 {MAIN_AGENT_TIMEOUT_SECONDS} 秒上限，已自动终止。",
        )
    except asyncio.CancelledError:
        # 任务被取消：上报取消事件，并列出会话目录中已产出的部分文件供用户判断
        _report_partial_artifacts(session_dir)
        monitor.report_task_cancelled()
        raise
    except Exception as e:
        # 异步执行异常也走 monitor，保证前端能收到明确错误事件
        monitor._emit("error", f"执行主智能体发生异常信息：{str(e)}")
    finally:
        # 任务结束后恢复 ContextVar，避免后续请求复用到本次会话目录或 thread_id
        reset_session_context(session_dir_token, session_id_token)


if __name__ == "__main__":
    import asyncio

    asyncio.run(
        run_deep_agent("从网络查询机器人信息，并生成Markdown文件", "test_session_001")
    )
    