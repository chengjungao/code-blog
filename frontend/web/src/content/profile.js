import { allWorks } from './works'

export const profile = {
  name: '程军高',
  title: '搜索架构师 / AI 应用架构师',
  summary:
    '11 年后端开发与架构经验，近一年深耕 Agent 与 MCP 平台。在某电商公司主导搜索架构五轮迭代（单体 → 分布式 → 微服务 → 双塔 + 多路召回 → AI Search），日均 1500 万+ PV，并主导 Search Agent 与 MCP 平台建设。最近聚焦 Agent 编排、RAG 与 MCP 协议落地。',
  focus: ['AI 搜索系统', 'Agent 与 MCP 平台', '搜索引擎架构', '大模型微调与 RAG'],
  location: '上海',
  email: 'chengjungao@foxmail.com',
  links: [
    { label: 'GitHub', href: 'https://github.com/chengjungao' },
    { label: '拾光集', href: 'http://www.chengjungao.cn/' },
    { label: '技术笔记', href: '/notes' },
    { label: '作品集', href: '/portfolio' }
  ],
  stats: [
    { label: '后端开发经验', value: '11 年' },
    { label: '架构设计经验', value: '6 年' },
    { label: '团队管理经验', value: '6 年' },
    { label: '搜索平台日均 PV', value: '1500 万' }
  ],
  capabilities: [
    {
      group: '搜索引擎架构',
      level: '核心能力',
      items: ['Solr / Elasticsearch / Lucene', '倒排索引与多路召回', 'LTR 粗排 + GBDT / 深度学习精排', 'Query 理解（实体识别、类目预测、拼写纠错、同义词）', '全量 + 增量索引系统（ETL / MapReduce / 流式）'],
      description: '某电商公司搜索平台的架构主线。索引、召回、排序、Query 理解——日均 1500 万 PV 背后的每一层都摸过。'
    },
    {
      group: 'AI 搜索',
      level: '近期主线',
      items: ['双塔模型与语义召回', '向量检索与 RAG', '大模型微调（Gemma）', 'Milvus / Embedding / Sentence Transformer'],
      description: '从语义召回到会话式搜索，主攻让搜索从关键词匹配走向真正理解意图。'
    },
    {
      group: 'Agent 与 MCP 平台',
      level: '平台实践',
      items: ['LangGraph / ReAct 推理链路', 'MCP 协议落地与工具封装', 'Agent 编排与多轮上下文', 'DSPy / 意图理解 DSL'],
      description: '琢磨怎么让大模型安全、高效地调用企业系统——工具协议、权限边界、执行追踪，一个都不能少。'
    },
    {
      group: '后端与大数据架构',
      level: '工程底盘',
      items: ['Java / Scala / Python', 'Spring Cloud / Spring Boot 微服务', 'Hadoop / Spark / Flink / Kafka', 'Redis / HBase / ClickHouse', 'Docker / K8S / CI/CD'],
      description: '搜索和广告业务背后的工程底盘。微服务、大数据、缓存和容器化，撑起了上面所有业务逻辑。'
    }
  ]
}

// 首页「精选作品」用的扁平列表。数据源统一在 content/works.js，
// 这里只挑带 featured 标记的条目并映射成首页需要的字段，避免两份数据各写一遍。
// 顺序按下面的数组走：首页固定只展示前三张卡，改顺序就等于改首页。
const featuredOrder = ['mechanics-lab', 'ai-search-agent', 'mcp-platform', 'ecommerce-search']

export const portfolioItems = featuredOrder
  .map(id => allWorks.find(work => work.id === id))
  .filter(work => work?.featured)
  .map(work => ({
    title: work.title,
    type: work.type,
    status: work.status,
    tags: work.tags,
    description: work.summary,
    highlights: work.points.map(point => point.how),
    route: work.route,
    link: work.links?.[0]?.href
  }))

export const experience = [
  {
    company: '某电商公司',
    role: '技术经理 / 架构师',
    period: '2016.11 ~ 2026.06',
    summary:
      '负责电商搜索平台整体架构设计、技术选型与团队管理。主导搜索架构五轮演进（单体 → 分布式 → 微服务 → 双塔 + 多路召回 → AI Search），团队规模最高 11 人。',
    achievements: [
      '主导搜索服务微服务重构，落地 CI/CD 全流程，交付周期缩短 60%',
      '设计 Redis + Solr 高性能数据服务平台，P99 响应 < 80ms，支撑千万级日请求',
      '主导 PC Builder（自助装机）独立业务线从 0 到 1，成长为最挣钱支线业务',
      '近一年主导 Search Agent 与 MCP 平台建设'
    ]
  },
  {
    company: '上海天玑科技有限公司',
    role: 'Hadoop 大数据开发工程师',
    period: '2016.01 ~ 2016.11',
    summary: '为浦发银行信用卡中心构建并维护全行级大数据查询平台，支撑风控、运营、客服等多条业务线。',
    achievements: ['开发高性能 REST 接口，P99 响应 < 200ms', '独立维护大规模 Solr 集群，SLA > 99.9%']
  },
  {
    company: '上海奔耀信息科技有限公司',
    role: 'Java 开发工程师',
    period: '2015.07 ~ 2016.02',
    summary: '为甲方客户提供文本分析数据处理与可视化报表一站式解决方案。',
    achievements: ['对接文本分析系统，构建 Solr 检索数据管道，日处理文本数十万条']
  }
]

export const education = [
  {
    school: '长江大学',
    major: '计算机科学与技术',
    degree: '本科',
    period: '2011.9 ~ 2015.7'
  }
]

export const certifications = ['PMP 证书', 'Scrum Master', '2017 年度优秀员工']

export const techStack = {
  languages: ['Java', 'Scala', 'Python'],
  microservices: ['Spring Cloud', 'Spring Boot', 'Spring Data', 'Eureka', 'Hystrix', 'Ribbon'],
  bigData: ['Hadoop', 'HBase', 'Hive', 'MapReduce', 'Spark', 'Flink', 'Kafka', 'Zookeeper', 'HDFS'],
  search: ['Solr', 'Elasticsearch', 'Lucene', 'Milvus'],
  dataAnalysis: ['Hive', 'ClickHouse'],
  ai: ['Langchain', 'LangGraph', 'GPT', 'Gemma 微调', 'Embedding', '双塔模型', 'RAG', 'DSPy', 'MCP'],
  devops: ['Docker', 'K8S', 'Grafana', 'ELK']
}
