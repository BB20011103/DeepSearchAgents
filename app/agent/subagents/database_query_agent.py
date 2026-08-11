"""
数据库查询子智能体配置模块

将 app/prompt/prompts.yml 中的 db 配置与 MySQL 查询工具组装成
DeepAgents 可识别的字典式子智能体。主智能体后续会根据 description
决定是否把企业内部结构化数据查询任务分派给它。
"""

from langchain.agents.middleware import ModelCallLimitMiddleware

from app.agent.prompts import sub_agents_content
from app.tools.db_tools import execute_sql_query, get_table_data, list_sql_tables

# 数据库助手必须按“列出表 -> 预览表数据 -> 执行 SQL”的顺序获取真实上下文
# tools 列表中的三个工具共同约束了这个查询链路
# middleware 中的 ModelCallLimitMiddleware 是“硬预算”：正常链路只需要几轮模型调用，
# run_limit=10 足够覆盖“列表 -> 预览 -> 多次 SQL”的迭代；一旦超限强制终止，
# 避免模型在写错 SQL 后反复重试导致无限循环。exit_behavior="end" 会优雅返回已有结果。
database_query_agent = {
    "name": sub_agents_content["db"]["name"],
    "description": sub_agents_content["db"]["description"],
    "system_prompt": sub_agents_content["db"]["system_prompt"],
    "tools": [list_sql_tables, get_table_data, execute_sql_query],
    "middleware": [
        ModelCallLimitMiddleware(run_limit=10, exit_behavior="end"),
    ],
}
