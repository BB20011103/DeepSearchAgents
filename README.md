# DeepSearchAgents · 多智能体研究工作台

给出一个研究问题，主智能体按需调用网络搜索、数据库查询和知识库问答助手。用户可以在浏览器中查看每一步调用、取消任务，并下载生成的 Markdown 或 PDF 报告。

**Python 3.12 · Deep Agents · LangGraph · FastAPI · WebSocket · React · TypeScript**

[快速启动](#快速启动) · [任务流转](#任务流转) · [接口与源码](#接口与源码) · [15 个独立示例](examples/)

![在工作台选择网络搜索并填写论文调研任务](docs/screenshots/workspace.png)

## 论文调研示例 · 生成答案时，什么时候值得检索？

> 请联网查找 RAG 和 Self-RAG 的原始论文，对比检索时机与证据使用方式，生成带原文链接的中文调研报告。

点击工作台的「网络搜索」即可填入上面的问题。网络助手通过 Tavily 查找公开论文，主智能体汇总研究方法与出处。可以先用下表核对结果，年份按 arXiv 首次提交时间计算。

| 论文 | 何时检索 | 如何使用证据 |
| --- | --- | --- |
| [Lewis 等，RAG（2020）](https://arxiv.org/abs/2005.11401) | 根据输入从维基百科向量索引取回候选段落 | RAG-Sequence 和 RAG-Token 分别在序列和词元层面整合候选文档的贡献 |
| [Asai 等，Self-RAG（2023）](https://arxiv.org/abs/2310.11511) | 模型在生成过程中按需决定是否检索 | 利用反思标记评估段落相关性、回答的证据支持程度和实用性 |

**可继续追问**　RAG-Token 在不同词元上使用不同文档，是否意味着每生成一个词元都要重新搜索？请定位原论文中描述候选文档集合的公式，并解释它与 Self-RAG 按需检索的区别。

下图在运行中的 React 前端回放模拟 WebSocket 事件，报告内容依据上方两篇论文整理。实际运行时的工具调用顺序与输出取决于模型和检索结果。

### 调用时间线

![网络搜索助手分别检索 RAG 和 Self-RAG 论文](docs/screenshots/timeline.png)

### 报告预览

![中文调研报告对比两篇论文的检索时机和证据使用方式，并附原文链接](docs/screenshots/result.png)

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

首次体验论文调研时，点击「网络搜索」并发送预填问题。也可以改为“查找 Stanford HAI 连续两年的 AI Index 年度报告，对比同一指标的统计口径、数据年份和趋势，附官方报告链接与页码。无法核实的页码请标记为待核实。” 若希望对照全文，可上传相应 PDF 并在问题中指定文件名。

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
