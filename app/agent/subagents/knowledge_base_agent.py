"""
RAGFlow 知识库子智能体配置模块

将 app/prompt/prompts.yml 中的 ragflow 配置与 RAGFlow 工具组装成
DeepAgents 可识别的字典式子智能体。主智能体后续会根据 description 决定是否把企业内部非结构化文档查询任务分派给它
"""


from langchain.agents.middleware import ModelCallLimitMiddleware

from app.agent.prompts import sub_agents_content
from app.tools.ragflow_tools import create_ask_delete, get_assistant_list

# RAGFlow 子智能体处理内部非结构化文档，与网络搜索助手、数据库查询助手形成互补
# 遵循”先查助手列表 -> 再向指定助手提问“的工作顺序
# tools 列表声明该子智能体可以发现知识库助手，并发起一次性临时会话查询
# middleware 中的 ModelCallLimitMiddleware 是“硬预算”：提示词允许对复杂问题多角度提问，
# run_limit=12 覆盖“查助手列表 + 多轮提问 + 汇总”；超限强制终止，避免子智能体无限追问循环。
# exit_behavior="end" 保证超限时把已获取的问答内容优雅交还主智能体。
knowledge_base_agent = {
    "name": sub_agents_content["ragflow"]["name"],
    "description": sub_agents_content["ragflow"]["description"],
    "system_prompt": sub_agents_content["ragflow"]["system_prompt"],
    "tools": [get_assistant_list, create_ask_delete],
    "middleware": [
        ModelCallLimitMiddleware(run_limit=12, exit_behavior="end"),
    ],
}