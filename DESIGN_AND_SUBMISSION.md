# Atoms Studio Demo —— 项目架构、实现思路与产品对标说明文档

- **在线可测试地址（免注册直接体验，部署于 Vercel，需挂 VPN 访问）**：https://atoms-demo-livid.vercel.app
- **GitHub 源代码仓库（Public）**：https://github.com/wzydxb/atoms-demo
- **新增创新亮点**：[方案融合台：A/B 取长补短，生成独立方案 C](#十创新亮点方案融合台)

## 目录

- [一、项目说明](#一项目说明)
- [二、技术架构](#二技术架构)
- [三、数据库表设计](#三数据库表设计)
- [四、核心业务流程](#四核心业务流程)
- [五、核心实现思路与工程攻坚细节](#五核心实现思路与工程攻坚细节)
- [六、与Atoms (`atoms.dev`) 产品的对比与区别](#六与-atoms-atomsdev-产品的对比与区别)
- [七、关键工程取舍（Trade-offs）](#七关键工程取舍trade-offs)
- [八、功能完成度总览](#八功能完成度总览)
- [九、后续扩展规划与优先级判断](#九后续扩展规划与优先级判断)
- [十、创新亮点：方案融合台](#十创新亮点方案融合台)

---

## 一、项目说明

**Atoms Studio Demo** 是深度调研并参考 **Atoms (`https://atoms.dev/` 及官方文档 `help.atoms.dev/en`)** 打造的一个可在线运行、可真实生成并可视化编辑 Web 应用的多智能体全栈原型。

项目围绕四个核心目标构建：
1. **还原 Atoms 的多智能体 SOP 协作基因**：区别于单轮对话黑盒吐代码的传统工具，通过 `Mike`（团队负责人）、`Iris`（深度调研员）、`Emma`（产品经理）、`Bob`（系统架构师）、`Alex`（全栈工程师）、`Sarah`（SEO 增长专家）的分工配合与结构化产物卡片，把“需求理解 → 架构拆解 → 多文件编码 → 预览校验 → 上线发布”完整可视化。
2. **打通“多模型赛马择优（Race Mode）+ 可视化直接操纵（Visual Select & Edit）”的完整闭环**：不仅支持开启 **赛马模式** 并行调度不同模型同屏生成两套可交互方案择优采纳，还能直接在右侧运行画面点选任意 DOM 元素实时调字号、颜色、背景、圆角、改文案，并支持最多 **5 个槽位（Pin）** 暂存批量提交写回源码。
3. **从赛马择优延伸到方案融合**：通过“布局来自 A、视觉来自 B、交互来自 A”等结构化配方及组件 / 区域规则，将 A/B 的优势语义重构为独立方案 C；保留来源和配方，先保存草稿与试玩，再由用户决定是否采纳，避免覆盖原始方案。
4. **零门槛可验收与真实云端持久化**：无需注册登录，打开公网链接即可体验 3 套双语预置应用、一键复刻（Remix）、真实调用大模型从 0 生成新应用、多版本快照回滚及独立链接发布（`/app/[slug]`），所有项目状态均持久化存储在云端数据库中。

---

## 二、技术架构

### 1. 系统分层架构图

```mermaid
flowchart TB
  subgraph Browser["浏览器客户端 (Next.js 15 React 19)"]
    Home["首页 & Discover 探索广场 (src/app/page.tsx)"]
    Composer["多模式输入框 (Team / Engineer / Plan / Build / @点名)"]
    ChatStream["多智能体协作流 & 结构化产物卡片 (ArtifactCards)"]
    Viewer["App Viewer + Visual Editor 悬浮属性栏 & 5槽位暂存"]
    Editor["多文件代码树 & 在线实时编辑器 (CodeWorkspace)"]
    I18n["三态国际化引擎 (跟随系统 / 简体中文 / English)"]
  end

  subgraph Sandbox["同源隔离预览沙盒 (/sandbox-frame)"]
    Validator["TSX 代码净化与路径解析器 (code-validator)"]
    Compiler["@babel/standalone 虚拟 CommonJS 模块编译器"]
    Runtime["React 19 + SafeLucideProxy + Tailwind Browser v4"]
    Inspector["DOM 悬停点选检视器 & ErrorBoundary 异常捕获器"]
  end

  subgraph Backend["服务端 (Vercel Tokyo hnd1 Serverless)"]
    API["REST & SSE 流式路由 (/api/projects/*)"]
    Orchestrator["多智能体 SOP 编排引擎 & 语种识别器 (agent-orchestrator)"]
    Preflight["服务端落盘前预编译校验 & 自动自愈闭环"]
    LLM["OpenAI 兼容多厂商模型客户端 (智谱 GLM / DeepSeek / OpenRouter)"]
  end

  subgraph Storage["持久化存储层 (@libsql/client)"]
    Turso["生产环境: Turso Cloud SQLite (Tokyo 节点)"]
    SQLite["本地开发: 本地文件 SQLite (./data/atoms.db)"]
  end

  Home --> API
  Composer -->|"POST /chat (SSE 流)"| API
  API --> Orchestrator
  Orchestrator --> LLM
  Orchestrator --> Preflight
  Orchestrator -->|"读写项目 / 消息 / 版本快照"| Storage
  Storage --- Turso
  Storage --- SQLite
  Orchestrator -->|"实时推送步骤 / 文件进度 / 新版本"| ChatStream
  Viewer <-->|"postMessage 双向桥 (渲染 / 样式实时补丁 / 错误上报)"| Inspector
  Editor -->|"即时热更新 / 保存新版本"| Compiler
  Validator --> Compiler --> Runtime --> Inspector
```

### 2. 技术选型明细

| 层级 | 技术方案 | 选型理由 |
| :--- | :--- | :--- |
| **前后端框架** | Next.js 15 (App Router) + TypeScript | 前后端同仓同构，Route Handler 原生支持 `ReadableStream` SSE 流式推送多智能体阶段状态，零跨域配置成本。 |
| **UI 与视觉体系** | Tailwind CSS v4 + Lucide Icons | 精确还原 `atoms.dev` 浅色清爽画布（`#FFFFFF` / `#F8FAFC`）与电光蓝主色（`#3B66F5`）设计语言。 |
| **数据库持久化** | `@libsql/client` (SQLite / Turso) | 一套标准 SQLite 表结构（`projects`、`project_versions`、`chat_messages`、`meta_kv`）同时兼容本地零配置落盘与云端 Serverless 持久化。 |
| **应用编译沙盒** | `/sandbox-frame` + `@babel/standalone` | 浏览器端内存级实时转译 TypeScript + JSX 多文件模块图，<100ms 瞬时热更新，无第三方 CDN React/图标加载阻塞。 |
| **大模型接入层** | 标准 OpenAI 兼容 HTTP/SSE 协议 | 服务端预置开箱即用模型密钥（智谱 `glm-4-air-250414` + 免费 `glm-4-flash-250414` 自动降级兜底），同时前端支持一键切换 DeepSeek / OpenRouter / OpenAI / SiliconFlow。 |
| **源码导出** | `JSZip` | 纯前端一键打包生成包含 `package.json`、`vite.config.ts`、`index.html` 与 `src/*` 的标准独立 Vite 工程包。 |
| **部署拓扑** | Vercel (`hnd1` 东京计算节点) + Turso (`Tokyo`) | 计算节点与云数据库同处东京机房，内部数据库读写延迟降至毫秒级，同时兼顾国内直连访问速度。 |

---

## 三、数据库表设计

系统基于 `@libsql/client` 采用标准 SQLite 关系模型（兼容本地 `./data/atoms.db` 文件与生产环境 Turso Cloud SQLite，初始化逻辑位于 `src/lib/db.ts`），共设计 **4 张核心数据表**与 **3 个高频查询索引**。

### 1. 实体关系图（ER Diagram）

```mermaid
erDiagram
  projects ||--o{ project_versions : "1:N 拥有多个版本快照"
  projects ||--o{ chat_messages : "1:N 记录多智能体对话流"
  projects ||--o| project_versions : "current_version_id 指向当前编辑版"
  projects ||--o| project_versions : "published_version_id 指向线上发布版"
  projects ||--o| projects : "remixed_from_id 溯源父项目"
  project_versions ||--o{ chat_messages : "version_id 关联产出该版本的消息"

  projects {
    TEXT id PK
    TEXT title
    TEXT category
    TEXT mode
    TEXT theme
    INTEGER is_public
    INTEGER is_featured
    TEXT published_slug
    TEXT published_version_id
    TEXT current_version_id
    TEXT remixed_from_id
    INTEGER view_count
    INTEGER remix_count
    TEXT updated_at
  }

  project_versions {
    TEXT id PK
    TEXT project_id FK
    INTEGER version_number
    TEXT title
    TEXT files_json
    TEXT entry_file
    TEXT created_at
  }

  chat_messages {
    TEXT id PK
    TEXT project_id FK
    TEXT role
    TEXT agent_id
    TEXT content
    TEXT steps_json
    TEXT artifact_json
    TEXT visual_pins_json
    TEXT version_id FK
    INTEGER seq
  }

  meta_kv {
    TEXT k PK
    TEXT v
  }
```

### 2. 数据表字段明细

#### （1）`projects` —— 项目主表
存储应用的基础元数据、工作台配置、草稿/线上双版本指针、复刻血缘以及 SEO 增长信息。

| 字段名 | 类型 | 约束 / 默认值 | 字段说明 |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | 项目全局唯一 ID（新建项目如 `proj-oks4ErVM`，官方预置项目如 `showcase-pulseboard`）。 |
| `title` | `TEXT` | `NOT NULL` | 项目名称（初始截取用户首句需求，`Emma` 产出 PRD 后自动更新为正式产品名）。 |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | 项目一句话定位简介，用于首页 Discover 广场卡片展示。 |
| `category` | `TEXT` | `NOT NULL DEFAULT 'Website'` | 应用分类标签（如 `SaaS & Dashboard`、`Productivity`、`Creative & Audio`、`Website`），用于广场分类筛选。 |
| `mode` | `TEXT` | `NOT NULL DEFAULT 'team'` | 工作台默认协作模式：`team`（多智能体 SOP 协同）或 `engineer`（直连 `Alex` 快车道）。 |
| `theme` | `TEXT` | `NOT NULL DEFAULT 'atoms-blue'` | 视觉主题色预设 ID（`atoms-blue` / `emerald-mint` / `sunset-coral` / `violet-cyber`）。 |
| `is_public` | `INTEGER` | `NOT NULL DEFAULT 1` | 是否在首页公开广场展示（`1` 公开，`0` 隐藏）。 |
| `is_featured` | `INTEGER` | `NOT NULL DEFAULT 0` | 是否为官方预置精选种子项目（`1` 为受保护种子项目，后端删除接口拒绝物理删除；`0` 为用户创建项目）。 |
| `published_slug` | `TEXT` | `NULL`（索引 `idx_projects_slug`） | 独立发布后的短路由标识，对应公开访问路径 `/app/[slug]`；未发布时为 `NULL`。 |
| `published_version_id` | `TEXT` | `NULL` | 当前线上独立站点（`/app/[slug]`）锁定的版本快照 ID，与工作台草稿指针隔离。 |
| `current_version_id` | `TEXT` | `NULL` | 工作台当前激活预览与编辑的版本快照 ID（生成新代码、赛马择优或执行 `Revert` 回滚时切换该指针）。 |
| `remixed_from_id` | `TEXT` | `NULL` | 一键复刻（Remix）来源的源项目 `projects.id`；原创项目为 `NULL`。 |
| `view_count` | `INTEGER` | `NOT NULL DEFAULT 0` | 项目累计浏览次数。 |
| `remix_count` | `INTEGER` | `NOT NULL DEFAULT 0` | 项目被复刻（Remix）的累计次数。 |
| `seo_title` | `TEXT` | `NOT NULL DEFAULT ''` | 独立发布页的 HTML `<title>` 与 OpenGraph 标题（支持 `@sarah` 生成写入）。 |
| `seo_description` | `TEXT` | `NOT NULL DEFAULT ''` | 独立发布页的搜索引擎摘要描述（Meta Description）。 |
| `author_name` | `TEXT` | `NOT NULL DEFAULT 'Builder'` | 作者署名（预置项目为 `Atoms Team`，用户项目默认为 `Builder`）。 |
| `created_at` | `TEXT` | `NOT NULL` | 创建时间（ISO-8601 UTC 字符串）。 |
| `updated_at` | `TEXT` | `NOT NULL` | 最后活跃更新时间（ISO-8601 UTC 字符串，广场按 `is_featured DESC, updated_at DESC` 排序）。 |

#### （2）`project_versions` —— 应用代码不可变版本快照表
每次 `Alex` 生成/修复代码、用户在源码编辑器保存、或赛马模式点击“采纳此方案”时，均追加一条完整虚拟文件树快照记录，实现 `O(1)` 任意历史版本回滚。

| 字段名 | 类型 | 约束 / 默认值 | 字段说明 |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | 版本快照唯一 ID（如 `ver-xxxxxxxx`）。 |
| `project_id` | `TEXT` | `NOT NULL` | 所属项目 ID（关联 `projects.id`，建有联合索引 `idx_versions_project(project_id, version_number)`）。 |
| `version_number` | `INTEGER` | `NOT NULL` | 项目内单调递增的版本序号（`1, 2, 3...`，对应工作台顶部的 `v1`、`v2`）。 |
| `title` | `TEXT` | `NOT NULL` | 版本里程碑标题（如 `Version 1: 初始全栈实现`、`Race Mode Winner (GLM-4-Air)`）。 |
| `summary` | `TEXT` | `NOT NULL DEFAULT ''` | 本次版本的变更说明摘要。 |
| `files_json` | `TEXT` | `NOT NULL` | 完整虚拟文件树的 JSON 字典（`Record<filePath, code>`，如 `{"src/App.tsx": "...", "src/components/Board.tsx": "..."}`）。 |
| `entry_file` | `TEXT` | `NOT NULL DEFAULT 'src/App.tsx'` | 沙盒编译挂载的根入口组件路径。 |
| `created_at` | `TEXT` | `NOT NULL` | 版本快照生成时间（ISO-8601 UTC 字符串）。 |

#### （3）`chat_messages` —— 多智能体协作消息与结构化产物表
持久化用户指令、6 位智能体的回复文本、阶段执行流水线（Steps）、7 类多态产物卡片（Artifacts）以及 Visual Editor 暂存点选记录。

| 字段名 | 类型 | 约束 / 默认值 | 字段说明 |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | 消息唯一 ID（如 `msg-xxxxxxxx`）。 |
| `project_id` | `TEXT` | `NOT NULL` | 所属项目 ID（关联 `projects.id`，建有联合索引 `idx_messages_project(project_id, seq)`）。 |
| `role` | `TEXT` | `NOT NULL` | 消息角色类型：`user`（用户提问/点选修改指令）或 `agent`（智能体发言）。 |
| `agent_id` | `TEXT` | `NULL` | 智能体身份标识（`mike` / `iris` / `emma` / `bob` / `alex` / `sarah`；当 `role = 'user'` 时为 `NULL`）。 |
| `content` | `TEXT` | `NOT NULL` | 消息自然语言正文（支持内联 Markdown 渲染）。 |
| `steps_json` | `TEXT` | `NULL` | 智能体执行步骤数组的 JSON（`AgentStep[]`，记录步骤标题、运行状态 `running/done/error` 及目标文件路径）。 |
| `artifact_json` | `TEXT` | `NULL` | 多态结构化产物卡片 JSON，按 `type` 区分 8 种卡片：`prd`（需求规格）、`architecture`（架构文件树）、`research`（深度调研）、`code_diff`（代码变更统计）、`race_result`（赛马双路候选代码与耗时）、`fusion_result`（融合来源、配方、方案 C 源码与采纳记录）、`seo`（SEO 方案）、`issue_report`（运行报错诊断）。 |
| `visual_pins_json` | `TEXT` | `NULL` | 用户通过 Visual Editor 提交的 `1~5` 个元素修改槽位 JSON 数组（`VisualEditPin[]`，含选择器、原/新文案、样式键值变更与附加自然语言指令）。 |
| `version_id` | `TEXT` | `NULL` | 本条消息产出的对应代码版本 ID（关联 `project_versions.id`，赛马模式采纳胜出方案后也会回填该字段）。 |
| `version_number` | `INTEGER` | `NULL` | 关联产出的版本号（用于在对话流代码里程碑卡片上直接展示 `vN` 标记与一键回滚按钮）。 |
| `created_at` | `TEXT` | `NOT NULL` | 消息写入时间（ISO-8601 UTC 字符串）。 |
| `seq` | `INTEGER` | `NULL` | 项目内严格递增的消息序列号（保证同一毫秒内多智能体连续写入消息时的确定性时序）。 |

#### （4）`meta_kv` —— 系统元数据与种子迁移键值表
用于无外部迁移脚本依赖的零配置 Schema / 种子数据平滑升级。

| 字段名 | 类型 | 约束 / 默认值 | 字段说明 |
| :--- | :--- | :--- | :--- |
| `k` | `TEXT` | `PRIMARY KEY` | 元数据配置键名（如 `seed_version`）。 |
| `v` | `TEXT` | `NOT NULL` | 元数据配置值（如 `v2_bilingual`，启动时自动比对该版本号以幂等升级双语预置项目，不影响用户已创建的自定义数据）。 |

### 3. 索引与核心存储设计亮点
- **3 个高频查询索引**：
  - `idx_projects_slug ON projects(published_slug)`：支撑独立发布页 `/app/[slug]` 的毫秒级路由反查；
  - `idx_versions_project ON project_versions(project_id, version_number)`：加速项目版本历史列表与最新版本号计算；
  - `idx_messages_project ON chat_messages(project_id, seq)`：保障长对话流按 `seq ASC` 顺序高速加载。
- **草稿态与线上态双指针解耦**：`projects` 表同时维护 `current_version_id` 与 `published_version_id`，用户在工作台继续迭代或试错（`v2`、`v3`）不会破坏已对外发布的线上链接（仍稳定指向 `v1`），直到用户主动点击“更新发布”。
- **赛马候选态与正式版本解耦**：赛马模式并行的两套候选源码先写入 `chat_messages.artifact_json`（`type: "race_result"`），不会污染正式版本历史树；仅当用户点击 `Pick Winner` 采纳某一路后，才将其晋升写入 `project_versions`。

---

## 四、核心业务流程

### 1. 多智能体协同生成与自愈主流程

```mermaid
sequenceDiagram
  actor User as 用户
  participant UI as 工作台前端
  participant Orch as 多智能体编排器
  participant LLM as 大模型服务
  participant Val as 服务端预编译校验器
  participant DB as SQLite / Turso
  participant Frame as /sandbox-frame 沙盒

  User->>UI: 输入自然语言需求 (支持选 Team/Engineer, Plan/Build, @角色)
  UI->>Orch: POST /api/projects/[id]/chat (开启 SSE 流)
  Orch->>Orch: 自动检测用户输入语种 (中文 / 英文) 切换对应原生 Prompt
  Orch->>DB: 持久化用户消息

  alt Team Mode (从 0 到 1 或完整特性开发)
    Orch-->>UI: Mike 输出 SOP 阶段拆解计划
    opt 开启 Deep Research 或 @iris
      Orch->>LLM: Iris 生成行业与交互基准洞察 (JSON)
      Orch-->>UI: 渲染深度调研卡片
    end
    Orch->>LLM: Emma 生成结构化 PRD 与设计规范 (JSON)
    Orch-->>UI: 渲染 PRD 卡片并自动更新项目标题/分类
    Orch->>LLM: Bob 设计高内聚组件架构与文件清单 (JSON)
    Orch-->>UI: 渲染系统架构卡片
  end

  alt Build 构建模式 (或 Engineer 快车道 / Visual Edit)
    Orch->>LLM: Alex 流式输出 XML <file path="..."> 代码块
    Orch-->>UI: 实时推送正在编写的文件状态
    Orch->>Val: 对合并后文件树执行 Babel 预编译与引用完整性校验
    opt 发现语法或引用缺失且在时间预算内
      Orch->>LLM: 自动触发服务端自愈修复轮次
    end
    Orch->>DB: 创建新版本快照 (Version N) 并更新 current_version_id
    Orch-->>UI: 推送 version_created 与代码里程碑 Diff 卡片
    UI->>Frame: postMessage 下发最新虚拟文件树
    Frame-->>UI: <100ms 编译挂载完成 (若运行期抛错则上报触发一键修复卡片)
  end
```

### 2. Visual Select & Edit 可视化多点编辑流程
1. 用户点击预览下方的 **`点选元素`**（或 **`直接改字`**），主工作台通过 `postMessage` 通知 `/sandbox-frame` 进入检视态；
2. 沙盒拦截鼠标移动与点击事件，绘制 `#3B66F5` 虚线高亮框与 `<标签> · 宽×高` 浮标，提取目标节点的唯一选择器路径、计算样式（通过离屏 Canvas 统一将 Tailwind v4 的 `oklch()` 颜色归一化为 Hex 色值）与文本内容回传主界面；
3. 主界面弹出 **Context Toolbar 悬浮属性栏**，用户调整字号、文字色、背景填充、圆角、对齐或文案时，通过 `ATOMS_PREVIEW_PATCH` 消息在沙盒 DOM 上 **60fps 实时预览**；
4. 用户可点击 **`暂存 (Pin)`** 将当前元素修改存入底部 **1~5 号草稿槽**，继续点选其他元素；最后点击 **`打包应用`**，所有暂存槽的元素定位、样式变更与附加指令将打包一次性发给 `Alex` 走工程师快车道写回 TSX 源码，生成新的持久化版本快照。

### 3. 赛马模式（Race Mode）多模型并行竞速与择优流程
1. 用户在首页或工作台输入框点亮 **`🏆 赛马模式`** 并提交需求，前端请求 `POST /api/projects/[id]/race` 开启并发 SSE 流；
2. 服务端 `race-orchestrator` 根据当前厂商自动解析两路异构模型与差异化设计方向（如已配置主模型 vs `glm-4-flash-250414`；第二模型可通过 `OPENAI_RACE_MODEL` 指定），通过 `Promise.all` 并行发起两路流式生成；模型降级或修复切换后按实际模型记录，不保证两路始终异构；
3. 右侧实时切换为 **`RaceArena` 左右双沙盒同屏竞技场**，实时展示两路耗时秒表与字节进度；任一赛道率先完成即刻独立编译挂载至其专属 `/sandbox-frame`（通过校验 `MessageEvent.source` 实现多沙盒通信严格隔离），用户可**同屏直接点击操作两套候选应用**（也支持一键放大 A 或 B）；
4. 双路候选结果持久化写入对话流 `RaceArtifact`（刷新不丢失，随时可点击“同屏对比候选方案”重开竞技场）；点击心仪方案右上角的 **`🏆 采纳此方案`**，即刻晋升为正式 `ProjectVersion` 并无缝衔接到主预览器继续使用 Visual Editor 精修。

### 4. 复刻（Remix）、回滚（Revert）与独立发布（Publish）流程
- **复刻（Remix）**：在首页精选广场、工作台顶部或已发布应用右下角点击 `复刻`，服务端深拷贝目标项目当前版本的完整虚拟文件树创建新项目，累加源项目复刻计数并自动跳转至新工作台。
- **版本回滚（Revert）**：每次生成自动递增 `ProjectVersion`，在顶部 `历史版本` 抽屉或对话流里程碑卡片点击 `回滚`，即可无损切换 `current_version_id` 并同步刷新沙盒。
- **独立发布（Publish）**：点击右上角 `发布上线`，绑定当前版本快照生成可读路由 `/app/[slug]`，动态注入 SEO 标题与描述（可由 `@sarah` 生成），任何人均可通过该独立 URL 直接访问纯净的应用画面。

### 5. 方案融合台（Solution Fusion Studio）流程
1. 用户从赛马预览、源码对比或历史赛马卡片打开融合台，选择布局 / 视觉 / 交互的 A/B 来源及组件区域规则。
2. `POST /api/projects/[id]/fusion` 验证同项目来源消息与配方，读取 A/B 保存的源码，用当前配置模型进行语义重构，并通过 SSE 回传实际生成字符数。
3. 服务端复用代码校验与一次自动修复，成功后只追加独立 `fusion_result` 草稿；失败不生成可采纳草稿，不切换当前版本。
4. 用户预览、试玩或查看 C 的只读源码。预览未就绪或已捕获运行异常时，采纳按钮禁用。
5. 用户点击“采纳 C 为新版本”，`POST /api/projects/[id]/fusion/select` 从服务器读取已保存草稿创建版本，记录采纳关系；A/B 不被修改，历史版本仍可回滚。

---

## 五、核心实现思路与工程攻坚细节

1. **输入语种自适应与双套原生强约束 Prompt**：
   早期接入免费轻量模型时，发现若底层 System Prompt 和 JSON 字段示例为英文，模型即使收到中文需求也容易输出英文应用名和英文描述。为此实现了 `detectPromptLanguage()`，直接根据用户本轮输入字符集自动判定目标语种，并为 6 位智能体分别编写了**原生中文版**与**原生英文版**两套 System Prompt，确保用户说中文时从项目命名、PRD、聊天回复到生成网页里的每一处按钮与示例数据均为地道中文，说英文时全链路切换为英文。
2. **四重沙盒编译器容错加固（大幅提升大模型一次渲染成功率）**：
   针对大模型写 React + TypeScript 最常见的四类翻车点，在 `code-validator.ts` 与 `runtime-compiler.tsx` 中做了专门的工程兜底：
   - **幻觉图标防崩（`SafeLucideProxy`）**：使用 ES6 `Proxy` 包装全量 `lucide-react` 图标库，当模型编造了不存在的图标组件名时自动返回优雅的矢量兜底图标，彻底消灭 `Element type is invalid: got undefined` 白屏；
   - **TS 类型与组件同名冲突自动净化（`sanitizeTypeScriptSource`）**：模型极易写出 `import { Tile } from '../data'` 同时在当前文件声明 `const Tile = ...` 导致 Babel 报 `Duplicate declaration "Tile"`。编译前自动扫描本地顶层声明并将冲突的导入重写为语句级 `import type { Tile }`，编译期干净擦除且不残留运行时 `require()`；
   - **越级相对路径自动纠偏（`resolveVirtualFile`）**：当模型在 `src/App.tsx` 中误写 `../data/mockData` 跳出 `src/` 目录时，模块解析器自动回退匹配 `src/data/mockData.ts`；
   - **默认导出与具名导出双向自动桥接**：模块求值后自动对齐单组件文件的 `exports.default` 与同名具名导出，无论上游写 `import Board` 还是 `import { Board }` 均能正常挂载。
3. **XML `<file>` 流式协议与增量文件树合并**：
   摒弃容易发生引号转义断裂的 JSON 包裹代码方案，采用 `<file path="...">` 标签传输裸 TSX 代码。在多轮迭代与局部微调时，`Alex` 只需输出发生变更的文件块，服务端自动与上一版本未改动的文件合并，并自动清理不再被引用的孤立旧文件。
4. **兼顾 Vercel 60 秒 Serverless 窗口的服务端预检自愈**：
   落盘前在 Node 端直接调用 `@babel/standalone` 预编译校验全部虚拟文件并检测空注释占位符（如 `// TODO`、`// 实现移动逻辑`）；若检测到编译或缺失引用问题且剩余时间充裕，自动在服务端完成一轮静默修复再向前端交付新版本；若前端运行期触发交互异常，则由 `SandboxErrorBoundary` 捕获并在左栏弹出 **`一键修复`** 卡片形成双重兜底。

5. **结构化融合配方与独立草稿持久化**：
   `fusion.ts` 将布局、视觉、交互来源及最多 4 条组件 / 页面区域规则归一化为 `FusionRecipe`。融合接口只读取当前项目内的赛马消息，连同两套完整源文件交给已配置主模型进行语义重构；生成结果通过现有 TSX 编译与导入校验后，以 `fusion_result` 卡片独立保存。C 的预览、源码与来源配方可以从历史中恢复；只有用户主动采纳才写入新版本并切换当前版本，A/B 原始源码始终保留。运行错误会阻止采纳，重新融合时可带回前一次 C 的错误与代码定位问题。

---

## 六、与Atoms (`atoms.dev`) 产品的对比与区别

在研读 `atoms.dev` 线上产品与官方文档的基础上，本 Demo 与Atoms 生产级平台的核心异同对照如下：

| 对比维度 | Atoms 生产平台 (`atoms.dev`) | 本项目 (`Atoms Studio Demo`) |
| :--- | :--- | :--- |
| **多智能体团队与模式** | 完整 8 角色虚拟团队（Mike / Emma / Bob / Alex / Iris / David / Sarah / Adrian），支持 Team / Engineer 模式、`@` 点名、`#` 引用文件、语音输入与消息排队。 | 实现了核心 **6 角色**（Mike / Iris / Emma / Bob / Alex / Sarah）、**Team / Engineer 双模式**、**Build / Plan 切换**、**Deep Research 开关**与 **`@` 角色点名**；暂未做 `David`（独立数据分析沙盒）、`Adrian`（Google Ads 投放）与语音输入。 |
| **应用运行与构建环境** | 云端独立容器沙盒（完整 Linux 文件系统、终端命令行 `Terminal`、真实 `npm` 包安装、独立二级子域名 `*.app.atoms.dev`）。 | **浏览器同源虚拟模块实时编译沙盒（`/sandbox-frame`）**，预置 React 19 + Tailwind v4 + 全量 Lucide 图标，优势是 **<100ms 瞬时编译、零容器冷启动**，但受限于无法在沙盒内动态 `npm install` 任意第三方库。 |
| **后端能力 (Atoms Cloud)** | 内置托管后端基础设施（一键分配真实云数据库、用户注册登录鉴权 Auth、云存储、密钥管理与 Stripe 支付集成）。 | 平台自身拥有完整云端数据库（Turso SQLite）持久化项目与版本；但**被生成的子应用**当前使用浏览器 `localStorage` 做本地状态持久化，未动态分配独立云端业务数据库。 |
| **Visual Editor 可视化编辑** | 支持点选 DOM、直接改字、悬浮上下文工具栏（含图片上传替换/重绘、SVG 图标库检索、布局流向调整）、5 个草稿槽 Pin 批量发送及完整主题管理器。 | 完整还原了 **点选高亮、直接改字、悬浮属性栏（字号/文字色/填充色/圆角/对齐/文案 60fps 实时预览）、底部 1~5 号草稿槽 Pin 批量提交** 与 4 套主题预设切换；暂未做图片重绘与 SVG 图标库面板。 |
| **多模型竞速 (Race Mode)** | 支持同一句 Prompt 在 2×2 分屏网格中同时驱动 DeepSeek / Claude / Qwen / ChatGPT 四路并行生成并择优采纳。 | **已实现 1×2 双模型并行赛马模式（`RaceArena`）**：并发驱动两路候选（如已配置主模型 vs `glm-4-flash-250414`，修复时可切回主模型）流式生成差异化方案，支持左右双沙盒同屏真实交互对比、单路放大、历史回看与一键择优晋升正式版本（为控制 Serverless 耗时与免费额度消耗，收敛为 2 路并发而非 4 路）。 |
| **账户体系与分享广场** | 完整注册登录、额度计费、公开/私有权限控制、Discover 社区分类筛选、Remix 复刻（可选同步数据库）与自定义域名绑定。 | 按笔试要求采用**免注册开放架构**，完整实现了 Discover 分类广场、浏览/复刻计数、一键 **Remix 复刻**、**Publish 独立路由 (`/app/[slug]`)**、**Overview SEO 预览**与 **完整 Vite 源码 ZIP 导出**。 |

---

## 七、关键工程取舍（Trade-offs）

1. **取舍一：同源内存级 TSX 编译沙盒 vs WebContainers / 云端 Docker 容器**
   - **决策**：放弃 WebContainers 与重型云端容器，采用同源 `/sandbox-frame` + `@babel/standalone` 虚拟模块加载器。
   - **原因**：WebContainers 首屏 `npm install` 耗时长达 20 秒以上，且强制要求 `COEP/COOP` 隔离响应头，极易导致生成页面中的外部图片跨域挂掉；而自研同源虚拟模块沙盒在保证多文件 React + Tailwind + 全量图标支持的前提下，实现了 **<100ms 瞬时热更新**，且同源环境让 Visual Editor 的 DOM 坐标计算、样式注入与语言状态同步变得极其干净可靠。
2. **取舍二：双车道编排（Team SOP vs Engineer Fast-Lane）与时间窗预算控制**
   - **决策**：首次构建走完整 `Mike → Emma → Bob → Alex` SOP（其中 `Mike` 采用零延迟编排启动以节省串行耗时），而后续视觉微调、报错修复与 `Engineer Mode` 直连 `Alex` 仅增量更新变更文件。
   - **原因**：在 Serverless（Vercel 免费版 60s 执行上限）与免费模型限速约束下，若每次改一个按钮颜色都重跑 4 个 Agent 既浪费 Token 又容易超时断流；双车道设计兼顾了从 0 到 1 的工程规范感与高频迭代的秒级反馈。
3. **取舍三：LibSQL (`@libsql/client`) 双模持久化 vs 传统 Postgres 容器 / 纯本地存储**
   - **决策**：采用 `@libsql/client` 统一驱动本地文件 SQLite 与云端 Turso SQLite。
   - **原因**：如果只用浏览器 `localStorage` 存项目，分享链接给考官时别人看不到数据；如果强依赖外部 Postgres，本地 `pnpm dev` 启动门槛又变高。双模 LibSQL 实现了**本地零配置落盘 + 线上跨实例永久共享**。
4. **取舍四：免注册全局体验 + 预置种子保护 vs 用户登录隔离**
   - **决策**：遵照笔试“无需注册功能”的要求，免去鉴权拦截墙，预置 3 套受防误删保护的双语精选项目，同时开放新建项目的删除按钮。
   - **原因**：点开链接的第一秒就能直观看到完整的多智能体产物卡片、体验 Visual Editor 点选微调与一键 Remix，把体验摩擦降到零。

---

## 八、功能完成度总览

### ✅ 基于Atoms 已完成的功能
- [x] **首页与探索广场（Discover）**：还原 `atoms.dev` 视觉风格、角色团队展示条、快捷灵感入口、分类筛选、预置 3 套双语可交互应用、浏览/复刻统计与自定义项目删除。
- [x] **多智能体 SOP 协作流**：`Mike`、`Iris`（深度调研）、`Emma`（PRD 卡片）、`Bob`（架构文件树卡片）、`Alex`（流式多文件生成与里程碑 Diff 卡片）、`Sarah`（SEO 卡片）6 角色协同。
- [x] **丰富的输入控制器（Composer）**：`Team Mode / Engineer Mode` 切换、`Build / Plan` 模式切换、`Deep Research` 开关、主题色预设选择与 `@角色` 弹窗点名。
- [x] **赛马模式（Race Mode 多模型并行竞速择优）**：一键开启双模型并发流式生成、左右双沙盒同屏实时交互试玩、耗时/代码量指标对比、历史候选方案回看及一键 `Pick Winner` 采纳晋升。
- [x] **Visual Select & Edit（含 5 槽位多点 Pin）**：`点选元素`、`直接改字`、60fps 实时样式/文案预览（字号/文字色/背景色/圆角/对齐）、底部 `1~5` 号暂存槽批量打包提交修改。
- [x] **多端实时预览器与代码工作区**：桌面/平板/手机响应式视口切换、应用控制台（Console）日志抽屉、多文件代码树浏览、在线手动改码实时热更新与保存新版本。
- [x] **编译容错与运行时异常一键自愈**：四重编译期容错净化 + 服务端预检自愈 + 前端 `ErrorBoundary` 捕获报错一键 `Resolve` 修复。
- [x] **版本历史、复刻、独立发布与源码导出**：多版本快照一键 `Revert` 回滚、一键 `Remix` 复刻、独立公开路由 `/app/[slug]` 发布、`Overview` 生产概览面板、一键导出可独立运行的 Vite + React 工程 `.zip`。
- [x] **全链路双语与模型热切换**：支持 `跟随系统 / 简体中文 / English` 实时切换（含预置应用内部界面联动）+ 输入语种自动识别 + 右上角多厂商 API 引擎可视化配置。

### 🧬 本项目新增亮点
- [x] **方案融合台（Solution Fusion Studio）**：A/B 的布局、视觉、交互独立选择，最多 4 条组件 / 区域规则；生成独立 C 草稿，保留来源配方，预览与源码查看、历史恢复、手动采纳及版本回滚。

### ⏳ 未实现的Atoms 功能
- [ ] **Atoms Cloud 子应用托管后端**（为生成的应用自动开通独立云数据库表、用户登录鉴权与 Stripe 支付）
- [ ] **云端真实 Linux 容器与 Web Terminal 命令行**（支持任意第三方 npm 依赖动态安装）
- [ ] **Visual Editor 中的 AI 图片重绘、本地图片上传替换与内置 SVG 图标检索库**
- [ ] **另外两个垂直专员角色**：`David`（真实数据集上传与图表洞察分析）与 `Adrian`（Google 搜索广告投放管理）
- [ ] **GitHub 仓库双向推送同步与自定义独立域名绑定**

---

## 九、后续扩展规划与优先级判断

如果继续投入研发资源将该原型推向生产级产品，我将按以下 **P0 → P1 → P2** 优先级推进：

### P0（体验质变与响应速度突破）：基于 Babel AST 源码定位的 Visual Editor 零延迟直写
- **现状痛点**：目前在 Visual Editor 中改一个标题文字或背景色，实时预览虽然是 60fps，但持久化落盘仍需把修改指令发给 `Alex` 重新生成组件代码（耗时数秒且消耗 Token）。
- **扩展方案**：在 `/sandbox-frame` 的 Babel 转译阶段编写轻量插件，自动为每个 JSX 元素注入源码行列号属性（如 `data-atoms-loc="src/App.tsx:42:6"`）。当用户仅做纯样式（字号/颜色/圆角）或纯静态文案修改时，直接通过 AST 精确改写对应位置的 Tailwind `className` 或文本节点并毫秒级保存新版本；仅当用户输入了自然语言逻辑指令时才唤醒 `Alex`。

### P0（突破纯前端应用边界）：轻量级 Atoms Cloud（子应用多租户托管数据与存储 SDK）
- **现状痛点**：生成的应用目前依赖 `localStorage`，无法跨设备共享数据（例如无法做出真正可多人提交的问卷、留言板或协作看板）。
- **扩展方案**：复用现有的 Turso 云数据库，提供按 `project_id + collection` 隔离的通用托管数据接口 `/api/atoms-cloud/[projectId]/[collection]`，并在沙盒全局注入类型安全的 `window.atomsDb` SDK（支持 `list / insert / update / remove`）。让 `Bob` 与 `Alex` 默认调用该 SDK，无需用户配置任何外部 BaaS 即可一句话生成真正带云端持久化的全栈微应用。

### P1（大幅压缩大文件迭代延迟）：Unified Diff / Search-Replace 增量补丁与 4 路自选模型赛马
- **4 路自选模型 Race Mode 扩展**：在现有双路并行赛马基础上，开放用户自由勾选 2~4 个跨厂商模型（如 Claude + Gemini + DeepSeek + GLM）进入 2×2 竞技网格，并支持融合两套方案优点的“AI 混合重组（Merge Best of Both）”。
- **Unified Diff / Search-Replace 增量补丁**：随着单文件代码增长到 500+ 行，整文件重写的延迟会明显上升。将 `Alex` 的修改协议升级为精准的 `<search>...</search><replace>...</replace>` 块替换，把迭代耗时压缩到 2~3 秒以内，彻底消除 Serverless 超时风险。

### P2（工程生态与增长闭环）：动态 ESM CDN 外部包加载与 GitHub 一键双向同步
- **任意 npm 包按需加载**：在虚拟模块加载器中对非内置第三方包（如 `canvas-confetti`、`dayjs`、`zustand`）自动回退解析至 `https://esm.sh/<pkg>?external=react,react-dom`，在不引入重型容器的前提下解锁海量前端生态库。
- **GitHub OAuth 同步**：接入 GitHub API，将用户点击 `Export ZIP` 升级为一键创建/推送至用户个人 GitHub 仓库并自动关联 Vercel / Cloudflare Pages 部署流水线。


---

## 十、创新亮点：方案融合台

### 1. 设计视角：由“二选一”变为“取长补短”

多模型赛马能够给出不同风格的方案，但用户可能同时喜欢 A 的清晰布局和交互、B 的配色与卡片。方案融合台把这些偏好转换成可追溯的融合配方：

**A 的布局 + B 的视觉 + A 的交互 + 指定组件 / 区域规则 → 独立方案 C。**

创新重点不在增加一次模型调用，而在于把**多方案探索、人的选择与独立结果验证**连成一个完整产品流程。

### 2. 可直接演示的使用流程

1. 开启赛马，获得两套 A/B 方案，并在预览或源码中比较。
2. 点击“方案融合台”，选择三个维度的来源。例如布局 A、视觉 B、交互 A。
3. 如有需要，添加“采用 B 的统计卡片”“保留 A 的导航栏”等具名区域规则，并补充要求。
4. 生成 C：服务端执行语义重构与静态校验，保存独立草稿，不覆盖 A/B 或当前版本。
5. 在融合台试玩 C、查看源码与已保存配方；遇到问题可调整规则重新融合。
6. 确认后采纳 C 为新版本。原始 A/B 仍可对比，已有版本可通过历史回滚。

### 3. 工程与扩展价值

- **结构化、可追溯**：来源赛马消息、实际模型、来源选择、组件规则、C 源码与采纳版本一并保存，而不是把过程留在一段不可追踪的聊天指令中。
- **独立草稿与显式采纳**：探索新组合不破坏现有可用版本；保留失败后继续调整及回退的空间。
- **复用已有能力**：使用现有 React 沙盒、代码校验、历史消息与版本存储，无需引入新的数据库表或第三方付费平台。
- **扩展接口清晰**：配方可进一步扩展为更多候选来源、可视化组件选择、团队协作与跨项目组件复用；这些属于未来方向，本次不宣称已经实现。

### 4. 当前实现边界

第一阶段支持布局、视觉、交互三类整体来源，以及通过文字明确指定的组件 / 页面区域；模型根据上下文重新实现一套完整应用，不保证逐像素或逐行搬运。静态校验和预览错误捕获用于拦截已识别的代码问题，不替代所有业务交互的人工验收。此次只实现方案融合台，未新增验收契约卡、同场实测评分或模型能力档案。
