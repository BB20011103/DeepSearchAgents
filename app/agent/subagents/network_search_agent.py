"""
网络搜索子智能体模块

将 app/prompt/prompts.yml 中的 tavily 配置与 internet_search 工具组装成
DeepAgents 可识别的字典式子智能体。主智能体后续会根据 description
决定是否把公开网络信息查询任务分派给它
"""

from langchain.agents.middleware import ModelCallLimitMiddleware

from app.agent.prompts import sub_agents_content
from app.tools.tavily_tool import internet_search

# 字典式子智能体的核心字段来自 YAML，便于后续只改配置就能调整路由描述和行为约束
# tools 列表声明该子智能体可以调用的真实外部能力
# middleware 里的 ModelCallLimitMiddleware 是“硬预算”：无论提示词如何约束，
# 单次调用内模型调用次数超过 run_limit 就会被强制终止，避免子智能体无限检索死循环。
# 提示词允许最多 5 次检索，加上规划与汇总，run_limit=12 留出合理余量；
# exit_behavior="end" 表示超限时优雅结束并注入一条说明消息，把已检索到的内容交还主智能体，
# 而不是抛异常中断整个图执行。
network_search_agent = {
    "name": sub_agents_content["tavily"]["name"],
    "description": sub_agents_content["tavily"]["description"],
    "system_prompt": sub_agents_content["tavily"]["system_prompt"],
    "tools": [internet_search],
    "middleware": [
        ModelCallLimitMiddleware(run_limit=12, exit_behavior="end"),
    ],
}