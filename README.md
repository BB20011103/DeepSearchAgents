# DeepSearchAgents · 多智能体研究工作台

给出一个研究问题，主智能体按需调用网络搜索、数据库查询和知识库问答助手。用户可以在浏览器中查看每一步调用、取消任务，并下载生成的 Markdown 或 PDF 报告。

**Python 3.12 · Deep Agents · LangGraph · FastAPI · WebSocket · React · TypeScript**

[快速启动](#快速启动) · [任务流转](#任务流转) · [接口与源码](#接口与源码) · [15 个独立示例](examples/)

![工作台中输入库存分析问题，右侧展示任务文件区](docs/screenshots/workspace.png)

## 一次研究任务

> 请对照近 30 天销量和当前库存，找出优先补货的品类，并结合内部补货规则说明理由。

这个问题需要两类证据。数据库助手查看表结构并查询销量和库存，RAGFlow 助手查找企业的补货规则。主智能体汇总两边的结果。如果还要核对公开行业信息，可以让网络助手补充来源。

下面两张截图来自实际运行的 React 前端，使用模拟 WebSocket 事件演示任务过程。库存数字和 7 天阈值均为虚构示例。实际结果取决于连接的数据源、知识库和模型。

### 调用时间线

![数据库助手执行查询，知识库助手查找补货规则，用户可取消任务](docs/screenshots/timeline.png)

### 报告预览

![Markdown 表格展示模拟库存、日均销量和可售天数](docs/screenshots/result.png)

## 快速启动

### 只看工作台

在仓库根目录执行以下命令。推荐 Node.js 24 和 npm。打开终端显示的 Vite 地址，通常是 http://localhost:5173 。提交研究任务需要后端服务。

```bash
cd frontend
npm ci
npm run dev
```

### 连接研究服务

另开终端，从仓库根目录运行。准备 Python 3.12、uv 和支持工具调用的 OpenAI 兼容模型。使用内置样例库还需要 Docker Compose。

```bash
uv sync --frozen --python 3.12
cp .env.example .env
```

Windows PowerShell 可用 `Copy-Item .env.example .env`。在本地填写以下配置。工具模块会在导入时创建客户端，启动前请准备好相关服务的配置。

| 配置 | 用途 |
| --- | --- |
| `OPENAI_BASE_URL`、`OPENAI_API_KEY`、`LLM` | 模型服务地址、密钥和模型名 |
| `TAVILY_API_KEY` | Tavily 网络检索 |
| `RAGFLOW_API_URL`、`RAGFLOW_API_KEY` | 指向已有的 RAGFlow 服务，先创建关联知识库的聊天助手 |
| `MYSQL_*` | 本地示例使用 127.0.0.1:3307 和 deepsearch_db，先设置新的 MYSQL_PASSWORD |

下列 Compose 命令仅启动 MySQL。首次使用空数据卷时，[初始化脚本](docker/mysql/mysql.sql) 创建 drugs、inventory 和 sales_records 三张表。已有数据库可直接填写连接配置并跳过 Compose。

```bash
docker compose --env-file .env -f docker/docker-compose.yaml up -d
uv run uvicorn app.api.server:app --host 127.0.0.1 --port 8000
```

打开 [FastAPI 接口文档](http://127.0.0.1:8000/docs) 检查服务。前端默认请求 http://localhost:8000 ，若端口不同，在 `frontend/.env.local` 中设置 `VITE_API_BASE_URL` 并重启 Vite。模型与数据源凭据仅放在后端。

第一次可提交“列出样例数据库中的表，概括每张表的用途，生成 Markdown 报告”。若要体验截图中的跨源任务，需先向 RAGFlow 导入自己的规则文档。仓库内的 SQL 脚本只提供数据库示例。

## 任务流转

```mermaid
flowchart TD
    UI[React 工作台] -->|HTTP 提交、上传、取消| API[FastAPI]
    API -->|后台任务| Main[Deep Agents 主智能体]
    Main <--> DB[MySQL 查询助手]
    Main <--> Web[Tavily 网络助手]
    Main <--> KB[RAGFlow 问答助手]
    Main <--> State[(SQLite 检查点)]
    Main --> Files[读取附件与生成 Markdown / PDF]
    Main --> Monitor[事件监控]
    Monitor -->|WebSocket| UI
    UI -->|HTTP 查看和下载| Files
```

- **任务隔离**。前端为每次提交生成新的 `thread_id`，每条任务独立监听事件。API 复用同一 ID 时会请求取消旧任务，同线程执行锁串行保护工作目录。LangGraph 将检查点写入 `app/output/checkpoints.sqlite`。
- **执行限制**。主智能体每次运行最多调用模型 40 次，数据库助手上限 10 次，网络和知识库助手各 12 次。图递归上限为 100 步，单次任务超时为 600 秒。各限制独立生效。
- **文件交付**。附件工具可读取 Markdown、DOCX、文本型 PDF 和 XLSX。主智能体可写入 Markdown，使用 ReportLab 转为 PDF。取消或超时时，服务会检查已生成的文件。

## 接口与源码

| 操作 | 接口 | 实现 |
| --- | --- | --- |
| 提交与取消 | `POST /api/task`、`POST /api/task/{thread_id}/cancel` | [任务调度](app/api/server.py) |
| 监听执行轨迹 | `WS /ws/{thread_id}` | [事件发布](app/api/monitor.py) · [前端监听](frontend/src/hooks/useAgentSocket.ts) |
| 附件和产物 | `POST /api/upload`、`GET /api/files`、`GET /api/download` | [文件工具](app/tools/) · [前端请求](frontend/src/api/client.ts) |
| 分派研究任务 | 主智能体按问题选择助手 | [主智能体](app/agent/main_agent.py) · [子智能体](app/agent/subagents/) · [提示词](app/prompt/prompts.yml) |

## 开发检查

```bash
uv run python -m compileall -q app
npm --prefix frontend run build
npm --prefix frontend run lint
```

这些命令检查 Python 语法、前端类型、构建和代码规范。完整联调还需要验证模型调用、数据源响应和文件下载。建议在本地或可信网络运行，使用独立测试库和仅具查询权限的数据库账号。
