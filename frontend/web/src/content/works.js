import picturebookCover from '../assets/works/picturebook-cover.jpg'
import motionCover from '../assets/works/motion-cover.jpg'
import aiSearchCover from '../assets/works/tech/ai-search-agent.jpg'
import mcpPlatformCover from '../assets/works/tech/mcp-platform.jpg'
import mcpBridgeCover from '../assets/works/tech/mcp-bridge.jpg'
import ecommerceCover from '../assets/works/tech/ecommerce-search.jpg'
import adsCover from '../assets/works/tech/ads-platform.jpg'
import redisCover from '../assets/works/tech/redis-platform.jpg'
import spdbCover from '../assets/works/tech/spdb-platform.jpg'
import codeBlogCover from '../assets/works/tech/code-blog.jpg'
import mechanicsCover from '../assets/works/tech/mechanics-lab.jpg'
import stickerCover from '../assets/works/tech/sticker-studio.jpg'
import bedtimeCover from '../assets/works/tech/bedtime-story.jpg'
import songCover from '../assets/works/tech/song-for-someone.jpg'
import switchCover from '../assets/works/tech/switch-net-fix.jpg'

/**
 * 作品集数据源。
 *
 * 两条赛道分开写，是因为它们证明的东西不一样：
 *   工程 —— 在公司里把系统做到千万级、把 7000 个接口变成 Agent 能用的工具；
 *   创作 —— 一个人从零把想法做成能打印、能播放、能上传的东西。
 *
 * 每个条目都保留「卡在哪 → 怎么处理」这一节。不写形容词，写具体数字和取舍。
 */

export const tracks = [
  {
    id: 'engineering',
    kicker: 'Engineering',
    title: '工程作品',
    lead: '在公司里负责过的系统。每一条都要求能跑在线上、扛住流量、经得起复盘。',
    works: [
      {
        id: 'ai-search-agent',
        title: 'AI 搜索 Agent',
        type: 'AI 应用 · 会话式搜索',
        period: '2025.12 ~ 2026.06',
        status: '已上线',
        featured: true,
        cover: aiSearchCover,
        coverAlt: '深色技术示意图：三层召回节点经管道汇入排序结果框',
        tags: ['LangGraph', 'Milvus', 'Gemma 微调', 'DSPy', 'MCP'],
        summary:
          '电商平台的下一代会话式商品搜索。把自然语言查询实时转成结构化检索指令，多路召回后返回商品，并支持多轮追问。',
        metrics: [
          { value: '+22%', label: '会话式搜索转化率' },
          { value: '3.2 轮', label: '平均交互轮次' },
          { value: '3 路', label: '关键词 / 语义 / 类目召回' }
        ],
        points: [
          { stuck: '用户说的话没法直接丢给检索系统', how: 'Gemma 微调出意图理解层，输出结构化 DSL，多轮上下文一起带上' },
          { stuck: '单一召回打不全，长尾商品出不来', how: 'LangGraph 编排 ReAct 链路，把记忆、召回、后端服务串成一张图' },
          { stuck: 'Agent 一改就不知道哪一步退化了', how: 'DSPy 做意图模块的对账，链路每层单独可测' }
        ]
      },
      {
        id: 'mcp-platform',
        title: 'MCP 平台',
        type: '平台建设 · 内部 AI 基础设施',
        period: '2025.12 ~ 2026.02',
        status: '已交付',
        featured: true,
        cover: mcpPlatformCover,
        coverAlt: '深色技术示意图：密集插槽组成的工具注册面板分发到多个智能体节点',
        tags: ['Spring Boot', 'Redis Cluster', 'PostgreSQL', 'MCP 协议'],
        summary:
          '把公司内部 7000+ REST API 标准化封装成可发现、可调用的 MCP 工具服务，让内外部 Agent 即插即用。',
        metrics: [
          { value: '7000+', label: '已封装 API' },
          { value: '2 周 → 1 天', label: 'Agent 接入周期' }
        ],
        points: [
          { stuck: '工具散在各个团队，Agent 不知道该调谁', how: '工具注册、发布、下线全生命周期治理，配鉴权和灰度发布' },
          { stuck: '调用量上来后单点扛不住', how: '执行引擎多节点负载均衡，QPS、延迟、错误率实时监控' },
          { stuck: '接一个新 Agent 要两周联调', how: '协议层收敛，客户端只认 MCP，业务侧不用各写一套 SDK' }
        ]
      },
      {
        id: 'mcp-bridge',
        title: 'MCP Bridge Platform',
        type: '开源项目 · 协议桥接',
        period: '2026.09 起',
        status: '开源',
        cover: mcpBridgeCover,
        coverAlt: '深色技术示意图：两套异构结构之间的桥接与协议转换',
        tags: ['Java', 'OpenAPI 2.0 / 3.x', 'MCP 2026-07-28', 'RBAC'],
        summary:
          '把企业存量 Swagger / OpenAPI 批量翻译成可治理、可托管、可多集群发布的 MCP Server。注册即解析、配置即发布、调用即透传。',
        metrics: [
          { value: 'Modern-only', label: '只实现 MCP 2026-07-28' },
          { value: '-32022', label: 'legacy 客户端显式拒绝' }
        ],
        points: [
          { stuck: '单文件转换器不少，但没有治理', how: '多租户 RBAC、注册→覆盖精修→发布→回滚，每步带版本与审计' },
          { stuck: '文档一升级，人工精修的配置全丢', how: '原始 Swagger 只读加 sha256 锁住，精修放独立覆盖层；锚点消失进挂起区而不是静默丢弃' },
          { stuck: '双栈兼容要维护两套行为', how: '协议只做 2026-07-28，老客户端直接拒绝并给升级引导，理由写进 ADR-0001' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/MCP-Platform' }]
      },
      {
        id: 'ecommerce-search',
        title: '电商商品搜索平台',
        type: '架构设计 · 五轮演进',
        period: '2016.11 ~ 2026.06',
        status: '日均 1500 万 PV',
        featured: true,
        cover: ecommerceCover,
        coverAlt: '深色技术示意图：五层索引经排序管道输出排行结果',
        tags: ['Solr', 'Redis', 'Spark', 'Kafka', 'HBase', 'Milvus', 'K8S'],
        summary:
          '全站商品搜索引擎，覆盖 PC 与移动端全部搜索场景。十年里走过单体 → 分布式 → 微服务 → 双塔 + 多路召回 → AI Search 五轮架构。',
        metrics: [
          { value: '1500 万', label: '日均 PV' },
          { value: '2.2% → 2.7%', label: 'CTR' },
          { value: '< 30s', label: '增量索引延迟' }
        ],
        points: [
          { stuck: '用户搜索词和商品标题对不上', how: 'Query 理解补齐实体识别、类目预测、拼写纠错、同义词扩展、多意图消歧' },
          { stuck: '召回不全，长尾搜不到', how: '关键词 + 语义 + 新品 + 个性化四路协同，召回覆盖率提升约 35%' },
          { stuck: 'TB 级索引每天重建窗口不够', how: '全量日更压进 24h 内，增量走流式端到端 30s 内可见' }
        ]
      },
      {
        id: 'ads-platform',
        title: '电商广告平台',
        type: '架构设计 · 广告系统',
        period: '2020.05 ~ 2021.12',
        status: '已上线',
        cover: adsCover,
        coverAlt: '深色技术示意图：广告位经竞价闸门落入页面版位',
        tags: ['Spring Boot', 'Solr', 'Redis', 'Spark', 'ClickHouse'],
        summary:
          '商品广告系统，为商家提供投放服务。按关键字和商品相关性召回广告，二次精排后投放到电商页面，含管理、投放和 BI 结算。',
        points: [
          { stuck: '广告主、运营、财务各要一套口径', how: '统一召回 + 精排 + 投放链路，BI 与结算挂在同一份离线报表上' },
          { stuck: '跨部门排期对不齐', how: '负责整体架构设计、多部门协调与项目管理' }
        ]
      },
      {
        id: 'redis-platform',
        title: 'Redis 数据服务平台',
        type: '平台建设 · 中间件',
        period: '2019.03 ~ 2019.09',
        status: '已交付',
        cover: redisCover,
        coverAlt: '深色技术示意图：分片节点环形排布与主从复制',
        tags: ['Redis Cluster', 'Spring Boot', 'Hystrix', 'Eureka'],
        summary:
          '集团统一的 Redis 服务，集运维、管理、监控、报警与 REST 服务于一体。',
        metrics: [
          { value: '10 万', label: '单节点 QPS' },
          { value: '10 亿+', label: '日均流量' }
        ],
        points: [
          { stuck: '各业务自己搭 Redis，出事没人管', how: '集群安装、监控报警、日常运维统一收口' },
          { stuck: '读写分离和故障切换要业务方自己写', how: 'Redis Executor 支持读写分离与 Cluster 熔断，客户端一个 Starter 接入' }
        ]
      },
      {
        id: 'spdb-platform',
        title: '浦发信用卡数据服务平台',
        type: '大数据开发 · 银行',
        period: '2016.01 ~ 2016.11',
        status: '已交付',
        cover: spdbCover,
        coverAlt: '深色技术示意图：分层数据湖经查询网关返回结果',
        tags: ['Hadoop', 'Solr', 'HBase', 'MapReduce', 'Zookeeper'],
        summary:
          '全行级大数据查询平台，支撑风控、运营、客服等多条业务线，日均调用百万级。',
        metrics: [
          { value: 'P99 < 200ms', label: 'REST 接口响应' },
          { value: '99.9%+', label: 'Solr 集群 SLA' }
        ],
        points: [
          { stuck: '千万级索引文档的单点故障', how: '基于 Zookeeper 做主备切换，独立维护大规模 Solr 集群' }
        ]
      },
      {
        id: 'code-blog',
        title: '拾光集 · 本站',
        type: '产品化项目 · 持续迭代',
        period: '持续',
        status: '运行中',
        cover: codeBlogCover,
        coverAlt: '深色技术示意图：站点版式线框与搜索入口',
        tags: ['Vue 3', 'Spring Boot', 'Solr', 'Docker'],
        summary:
          '你正在看的这个站。前后端分离，嵌入式 Solr 全文搜索加 HanLP 中文分词，Markdown 内容管理，还有前面的力学实验室。',
        points: [
          { stuck: '个人站不想变成静态模板', how: 'Vue 3 双前端 + Spring Boot 后端，自己写搜索和内容管线' },
          { stuck: '新页面直接刷新 404', how: '站前 nginx 用 auth_request 做真 404 判定，路径白名单里逐个登记' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/code-blog' }]
      }
    ]
  },
  {
    id: 'creative',
    kicker: 'Personal Studio',
    title: '个人创作',
    lead: '一个人从零做完的东西。共同点是不联网、不排队、没有额度——都跑在自己那张 4080 上。',
    works: [
      {
        id: 'mechanics-lab',
        title: '力学实验室',
        type: '交互式物理 · 在线体验',
        period: '2026.11',
        status: '可在线体验',
        route: '/mechanics',
        featured: true,
        cover: mechanicsCover,
        coverAlt: '深色技术示意图：斜面上的受力矢量与抛物线轨迹',
        tags: ['Vue 3', 'Three.js', 'cannon-es', '高中物理'],
        summary:
          '在浏览器里搭高中力学的经典情景，实时看受力、公式推导和运动过程。自由搭建模式接刚体引擎，器材有质量、会落地、能碰撞。',
        metrics: [
          { value: '17', label: '预设场景' },
          { value: '19', label: '示范组合' },
          { value: '227 项', label: '物理自检断言' }
        ],
        points: [
          { stuck: '3D 画面「看起来对」但物理是错的', how: '物理层写成纯函数，另跑一套 Node 自检脚本对账理论值——截图只能看出穿模，看不出算错' },
          { stuck: '自由搭建里器材一放上去就滑走', how: '加「摆放模式」先把受力置零，摆稳再点开始受力' },
          { stuck: '受力图是画给人看的示意图', how: '改成从引擎的接触方程和约束冲量里还原真实受力，箭头按重力归一' }
        ]
      },
      {
        id: 'picturebook-studio',
        title: '绘本工坊',
        type: '本地 AI 创作工具',
        period: '2026.10',
        status: '已产出成书',
        cover: picturebookCover,
        coverAlt: '水彩风格的绘本封面：一只背着小包的小狐狸站在秋天的森林小路上，落叶纷飞',
        tags: ['Python', 'ComfyUI', 'Qwen-Image', '本地离线'],
        summary:
          '界面上写分镜 → 本机出图 → 排版 → 导出 PDF。把「AI 会出插画」变成「AI 能出一本能打印的书」。',
        metrics: [
          { value: '12 页', label: '一次跑完' },
          { value: '6 分钟', label: '全书出图耗时' },
          { value: '0', label: '云端调用' }
        ],
        points: [
          { stuck: '每一页的主角长得不一样', how: '先出一张角色定妆照，之后每页都拿它当参考图——这是全书一致性的唯一来源' },
          { stuck: '画面里的字总是写错', how: '不让模型写字。插图整幅放上部，正文另排一条文字带，改错别字是秒级的事' },
          { stuck: '排好版要改一句话，得重画图', how: '排版独立成一步，改文字只重排，不重跑出图' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/comfyui-picturebook' }]
      },
      {
        id: 'picturebook-motion',
        title: '让绘本动起来',
        type: '本地 AI 视频流水线',
        period: '2026.10',
        status: '已产出成片',
        cover: motionCover,
        coverAlt: '绘本动画的内页画面：秋天森林里的场景，色调温暖',
        tags: ['Python', 'ComfyUI', 'FFmpeg', 'EBU R128'],
        summary:
          '把做好的绘本变成一集有旁白、有字幕的动画片。页图逐页动起来 → 配旁白 → 排时间轴 → 烧字幕，一条整集播放的片子。',
        metrics: [
          { value: '2 分 17 秒', label: '成片时长' },
          { value: '108 分钟', label: '全片生成耗时' },
          { value: '10 秒/页', label: '一页一段不拼接' }
        ],
        points: [
          { stuck: '每页 5 秒拼十几段，接缝处会跳', how: '一页一段、整段 10 秒。不拼接就没有接缝，画面也不累积漂移' },
          { stuck: '镜头长短和旁白对不上', how: '时间轴算出来：镜头 = 旁白时长 + 前后各 0.5 秒，再量化到整帧' },
          { stuck: '本地好好的，上传后旁白整体提前 6 秒', how: '音轨从 0 秒就有实样本，不靠 mp4 空编辑表达前导静音，`--check` 里能量出来' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/picturebook-motion-studio' }]
      },
      {
        id: 'sticker-studio',
        title: '表情包工坊',
        type: '图像流水线',
        period: '2026.10',
        status: '已产出一整套',
        cover: stickerCover,
        coverAlt: '深色技术示意图：一张原图分叉成八帧表情网格',
        tags: ['Python', 'GIF', '透明底', '微信表情平台'],
        summary:
          '把一张照片里的主角，在本机做成一套能直接上传微信的动态表情包——8 张 240×240 透明底 GIF，加封面、面板图标、详情页横幅和提交清单。',
        metrics: [
          { value: '8 张', label: '动态表情' },
          { value: '240×240', label: '透明底 GIF' },
          { value: '4 类', label: '配套素材' }
        ],
        points: [
          { stuck: '平台对素材有四条硬要求，错一条就打回', how: '生成时按清单逐项核对，输出里附实测值和对照图' },
          { stuck: '透明边在深色底上翻车', how: '出浅色底、深色底两张整批对照图，肉眼一扫就能查' },
          { stuck: '想改一个表情就得重跑全流程', how: '原图和帧图都留在工程目录，只重做后处理' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/cat-sticker-studio' }]
      },
      {
        id: 'bedtime-story',
        title: '睡前故事工作室',
        type: '声音克隆 · 本地推理',
        period: '2026.10',
        status: '已产出音频',
        cover: bedtimeCover,
        coverAlt: '深色技术示意图：文字逐行转成声波再收束成扬声器',
        tags: ['Python', 'CosyVoice3', '零样本克隆', '本地离线'],
        summary:
          '把自己写的故事用你自己的声音念出来，垫上音乐，做成一段能直接放给孩子听的音频。录 15~28 秒，剩下的交给它。',
        metrics: [
          { value: '8 分 21 秒', label: '成片时长' },
          { value: '1285 字', label: '原文拆 22 段' },
          { value: '4.43 GB', label: '峰值显存' }
        ],
        points: [
          { stuck: '整篇丢进去跑到一半断了，前面白跑', how: '按官方规则切段并逐段存盘，断了重跑跳过已完成' },
          { stuck: '语速像赶场，不像哄睡', how: '语速调到 0.85，实测 3.21 字/秒，接近真人 3.09' },
          { stuck: '配乐一垫人声就听不清', how: '旁白归一到 −22 dBFS，音乐再比旁白低 24 dB，两边都量按差值定' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/bedtime-story-studio' }]
      },
      {
        id: 'song-for-someone',
        title: '给某个人的一首歌',
        type: '本地音乐生成',
        period: '2026.09',
        status: '可用',
        cover: songCover,
        coverAlt: '深色技术示意图：和弦网格落入波形与播放头',
        tags: ['Python', 'ACE-Step 1.5', 'RTX 4080', 'MIT'],
        summary:
          '在你自己电脑上出一首完整的歌。给风格和歌词，剩下的交给本地模型，不联网、不限时长、不传数据出去。',
        metrics: [
          { value: '15.1 秒', label: '生成一首 2 分钟的歌' },
          { value: '77 BPM', label: 'D 大调实测输出' }
        ],
        points: [
          { stuck: '模型能生成，但工程化落地缺几块', how: '补任务提交、进度回显、输出命名与元数据，一条命令出成品' },
          { stuck: '云端服务按次收费还限时长', how: '全程本机跑，RTX 4080 一张卡搞定' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/song-for-someone' }]
      },
      {
        id: 'switch-net-fix',
        title: '国行 Switch 联网修复',
        type: '协议逆向 · 小工具',
        period: '2026.11',
        status: '开源 · 2 star',
        cover: switchCover,
        coverAlt: '深色技术示意图：一条链路穿过三个自检节点',
        tags: ['Python', '纯标准库', 'DNS', 'GitHub Actions'],
        summary:
          '腾讯 2026-05 关停国行 Switch 全部网络服务后，主机永远显示「互联网：未连接」。在局域网内伪造连接自检响应，让主机恢复正常判断。',
        metrics: [
          { value: '0', label: '第三方依赖' },
          { value: '3 格', label: '自检全部通过' }
        ],
        points: [
          { stuck: '联网判定写死在已被撤除的域名上', how: '本地伪造那个自检接口的响应，协议细节整篇写进 PROTOCOL.md' },
          { stuck: '读者不知道边界在哪', how: 'README 里明确列能做到和做不到：能消除红叉，不能恢复 eShop、联机和排行榜' }
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/chengjungao/switch-net-fix' }]
      }
    ]
  }
]

/** 扁平化后的全部作品，顺序：工程优先，再创作 */
export const allWorks = tracks.flatMap(track =>
  track.works.map(work => ({ ...work, trackId: track.id, trackTitle: track.title }))
)
