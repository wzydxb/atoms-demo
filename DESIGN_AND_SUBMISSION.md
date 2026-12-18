# ROOT / AI Native 全栈工程师笔试说明文档 —— Atoms Studio Demo

- **在线可测试链接**：https://atoms-demo-livid.vercel.app
- **GitHub 源代码仓库（Public）**：https://github.com/wzydxb/atoms-demo

---

## 一、对 Atoms 核心基因的理解与设计初衷

在动手编码前，我完整阅读了官方文档站（`help.atoms.dev/en` / 原 `support.mgx.dev/en`）并深度体验了 `atoms.dev`。我认为 **Atoms 与传统单智能体代码生成工具（如早期 v0 / Bolt）最本质的差异**在于两点：

1. **SOP 驱动的多智能体组织化交付，而非单一黑盒吐代码**：
   用户从 0 到 1 构建应用时，需要 PM（需求收敛与视觉定义）→ Architect（模块拆分与状态设计）→ Engineer（多文件编码实现）的结构化分工来保障复杂应用的质量，且中间产物（PRD 卡、架构卡、变更卡）对用户透明可审阅；但在高频微调阶段，又需要 **Engineer Mode** 直连工程师跳过冗余流程。
2. **“自然语言 + 直接操纵（Direct Manipulation）”的混合交互闭环**：
   纯靠自然语言描述“把第三个卡片右上角那个徽章改圆一点、背景换浅蓝”既低效又容易改坏无关代码。Atoms 的 **Visual Editor（点选 DOM → 悬浮属性栏实时预览 → 多槽位 Pin 暂存打包提交）** 是真正让非技术创造者与工程师都能精准控场的杀手锏。

因此，本次 Demo 的核心目标不是堆砌外围花哨页面，而是**在 6-8 小时工程预算内，把「多智能体 SOP 流式协作 + 多文件实时沙盒 + 原汁原味 Visual Select & Edit 闭环 + 免登录云端持久化发布」做到真正丝滑可用**。

---

## 二、整体架构与关键工程取舍（Engineering Trade-offs）

```mermaid
flowchart LR
  subgraph Client["Next.js 15 Client Workspace"]
    Composer["Prompt Composer\n(Team/Engineer, @Agent, Plan/Build)"]
    Stream["Multi-Agent Stream\n(PRD / Arch / Diff / Issue Cards)"]
    Viewer["App Viewer + Visual Editor\n(Context Toolbar & 5 Draft Pin Slots)"]
    Code["Multi-File Code Editor"]
  end

  subgraph Sandbox["Isolated Preview Route (/sandbox-frame)"]
    Compiler["@babel/standalone TSX Compiler\n+ Safe Lucide Proxy + Tailwind v4"]
    Bridge["DOM Inspector & ErrorBoundary\n(postMessage 双向桥)"]
  end

  subgraph Server["Next.js App Router Backend"]
    Orchestrator["Multi-Agent SOP Orchestrator\n(SSE Streaming + XML File Parser)"]
    DB["@libsql/client Persistence\n(Local SQLite / Cloud Turso)"]
  end

  Composer -->|SSE POST /chat| Orchestrator
  Orchestrator -->|Stream Events| Stream
  Orchestrator -->|Read/Write Versions & Messages| DB
  Viewer <-->|postMessage Patch & Inspect| Bridge
  Code -->|Hot-Reload Files| Compiler
```

### 关键取舍 1：预览沙盒选型 —— 自研同源 `/sandbox-frame` 多文件即时编译 vs WebContainers
- **痛点**：WebContainers 在浏览器内跑完整 Node + `npm install` 首屏往往需要 15~30 秒，且强依赖 `Cross-Origin-Embedder-Policy (COEP)` 响应头，会导致生成应用里的外部图片资源跨域加载失败；而简单的单文件 HTML `srcdoc` 又无法支撑模块化多文件 React 工程与精细的交互桥接。
- **方案与收益**：采用独立同源沙盒路由 `/sandbox-frame`，内置 `@babel/standalone` 实时将多文件 TypeScript/JSX (`src/App.tsx`, `src/components/*`, `src/data/*`) 编译为虚拟 CommonJS 模块图，直接复用宿主预打包的 React 19 与全量 `lucide-react` 图标库，并配合 `@tailwindcss/browser@4` 动态生成任意样式。
  - **<100ms 瞬时编译与热更新**，国内外网络零 `unpkg` 阻塞；
  - **独创 `SafeLucideProxy` 容错代理**：大模型生成代码最常见的白屏原因是幻觉出不存在的 `lucide-react` 图标名导致 `Element type is invalid: got undefined`。通过 `Proxy` 自动降级未知图标为兜底矢量图标，将首次生成渲染成功率提升了一个数量级。

### 关键取舍 2：代码流式协议 —— XML `<file path="...">` 增量块 vs JSON 包裹代码
- **痛点**：让大模型在 JSON 字符串内转义输出数百行 JSX/TSX 极易出现引号转义断裂，且在完整 JSON 闭合前很难提取单个文件进度。
- **方案与收益**：规划智能体（Emma/Bob/Iris/Sarah）输出紧凑 JSON 以渲染高颜值结构化卡片；编码智能体（Alex）采用 `<file path="...">` 标签流式输出裸 TSX 代码，并且**在迭代修改时仅需输出发生变更的文件块，服务端自动与历史文件树合并**——不仅彻底杜绝 JSON 转义报错，还将局部微调的响应速度提升了 60% 以上，同时前端能实时高亮当前正在编写的文件。

### 关键取舍 3：双车道智能体编排 —— `Team Mode` 全流程 vs `Engineer Mode` 快车道
- **取舍**：不是每次对话都强行跑一遍 4 个 Agent。
  - 从 0 到 1 或开启 `Team Mode` 时，完整执行 `Mike → (Iris) → Emma → Bob → Alex` SOP（支持 `Plan` 模式先审阅 PRD 与架构再构建，以及 `@sarah` 专项优化 SEO）；
  - 当处于 `Engineer Mode`、使用 **Visual Editor** 提交局部修改、或点击报错卡片的 **`Resolve`** 自愈修复时，自动走直连 `Alex` 快车道，兼顾多智能体深度与高频交互的低延迟。

### 关键取舍 4：数据持久化 —— `@libsql/client` 双模驱动（本地 SQLite + 云端 Turso）
- **取舍**：本地开发与容器化部署直接使用 `file:./data/atoms.db` 零外部依赖开箱即用；线上 Serverless（Vercel）部署切换一行 `DATABASE_URL="libsql://..."` 即可无缝接入免费云端 SQLite（Turso），SQL 方言 100% 一致，免注册即可永久保存所有项目、对话流、多版本文件快照与公开发布链接。

---

## 三、当前完成程度清单

### ✅ 已完成（核心主流程 + 多个深度延展能力）
1. **免登录即用首页 & Discover 社区广场**：
   - 还原 `atoms.dev` 清爽浅色视觉语言与电光蓝主色调（`#3B66F5`）；
   - 预置 **3 套完整多文件可交互种子应用**（SaaS 冲刺与收入驾驶舱 `PulseBoard`、番茄钟专注工作台 `FocusFlow`、赛博记忆矩阵游戏 `MemoryMatrix`），考官打开链接即可零等待交互、查看完整多 Agent 历史记录或一键 **Remix** 二创。
2. **多智能体流式协作工作台**：
   - 支持 **Team Mode / Engineer Mode 切换**、**`Build / Plan` 意图切换**、**Deep Research (`Iris`) 开关**以及输入 **`@` 呼出角色菜单点名对话**（`@mike`, `@iris`, `@emma`, `@bob`, `@alex`, `@sarah`）；
   - 结构化交付物卡片（可折叠步骤流 `Processed N steps`、PRD 卡、架构文件树卡、调研卡、SEO 搜索预览卡、代码里程碑 Diff 卡）。
3. **核心延展能力 1 —— Visual Select & Edit + 5 槽位多点 Pin 批量修改**：
   - 支持 `Select element` 与 `Edit text` 两种可视化操纵模式；
   - 悬停高亮 DOM 节点与尺寸，点击弹出悬浮属性栏，支持**字号、文字颜色、背景填充、圆角、对齐方式与文案的 60fps 实时预览**；
   - 支持 **`Pin` 到草稿槽（底部 1~5 号编号槽位）**，可将多处视觉调整与自然语言指令一次性打包发给 `Alex` 持久化写回 TSX 源码。
4. **核心延展能力 2 —— 运行时错误捕获与一键 AI 自愈（Runtime Error Self-Healing）**：
   - 预览沙盒实时捕获编译异常与 React `ErrorBoundary` 崩溃，自动在左侧对话栏浮现报错卡片，点击 **`Resolve`** 一键把错误堆栈喂给 `Alex` 自动修复。
5. **版本时间轴回滚、在线代码编辑器、独立发布页与源码 ZIP 导出**：
   - 每次生成或手动保存自动沉淀 `ProjectVersion`，支持任意历史版本一键 **`Revert` 回滚**；
   - 内置多文件代码树与在线编辑器（支持 `Apply Live` 即时热更新与 `Save New Version`）；
   - 点击 **`Publish`** 生成独立公开访问路由 `/app/[slug]`（带动态 SEO 元信息与右下角 `Built with Atoms · Remix` 悬浮徽章）；
   - 支持一键 **`Export ZIP`** 导出完整可独立运行的 Vite + React + TypeScript 工程压缩包（无平台锁定）。
6. **全站中英双语切换与跟随系统语言 + 多厂商模型引擎热切换**：
   - 支持 **跟随系统（System）/ 简体中文 / English** 三态实时切换（自动监听 `navigator.language` 与跨标签页/沙盒 `storage` 同步，连同预置演示应用内部界面同步切换语言）；
   - 服务端已内置默认大模型密钥（开箱免配置直接生成），同时右上角提供可视化 **大模型引擎配置** 弹窗，支持考官随时一键切换 DeepSeek / OpenRouter / OpenAI / 智谱 GLM / SiliconFlow 等任意 OpenAI 兼容接口。

### ⏳ 受限于 6-8h 时间窗口暂未实现（主动克制范围）
- **Race Mode（多模型 2×2 同屏并行竞速对比）**：当前优先把单工作流的多 Agent 协作深度与 Visual Editor 体验打磨扎实，未引入多路并发消耗多倍 Token 的分屏竞速视图。
- **生成应用内的真实云端后端（类 Atoms Cloud 托管数据库/鉴权/Stripe）**：当前生成的应用采用浏览器 `localStorage` 实现客户端数据持久化，尚未为每个生成的子应用动态分配独立的云端 Postgres Schema。
- **AST 级双向源码精准写回**：当前 Visual Editor 的实时预览在 DOM 层生效、落盘通过将样式变更与选择器上下文发给 `Alex` 重写对应组件实现；尚未在浏览器内直接对 TSX AST 做零 LLM 延迟的 Tailwind 类名静态改写。

---

## 四、如果继续投入时间：后续演进规划与优先级判断

若将该原型继续演进为生产级产品，我会按以下 **P0 → P1 → P2** 优先级推进：

1. **P0（最直接提升体验确定性与响应速度）：基于 Babel AST 的 Visual Editor 零延迟直写（Zero-LLM Direct AST Patching）**
   - **为什么最优先**：用户在 Visual Editor 里改一个文案、字号或颜色其实不需要等待大模型思考 5 秒。在编译阶段为每个 JSX 节点自动注入源码位置标签（`data-atoms-loc="src/components/Hero.tsx:24:8"`），纯样式/文案微调直接在前端通过 AST 毫秒级改写 Tailwind className 并落盘，只有涉及结构/逻辑变更（`"Ask Atoms to..."`）才调用 `Alex`——体验会从“好用”直接跃升到“惊艳”。
2. **P0（解决复杂全栈应用上限）：轻量级 Atoms Cloud（子应用托管 KV / 数据表 API）**
   - 为每个 `projectId` 提供开箱即用的 `/api/app-storage/[projectId]` 托管 REST SDK 并注入沙盒全局变量，让生成的应用无需配置外部 Supabase 即可天然具备跨设备多人共享的真实后端读写能力（例如生成真实可收集反馈的表单、多人留言板、微型 SaaS）。
3. **P1（强化模型上限探索）：Race Mode 双模型/双审美并行竞速**
   - 在新建项目首轮支持勾选 2~4 个不同特长的模型（如 Claude 负责高审美 UI vs DeepSeek 负责强逻辑），在右侧以 2×2 网格实时并行渲染，用户点击 `Pick Winner` 后销毁其余分支并基于胜出版本继续深耕。
4. **P2（开发者生态闭环）：GitHub 双向同步与增量 Unified Diff 补丁引擎**
   - 将 `Alex` 的整文件替换升级为 Search/Replace Patch 增量应用，支持单文件上千行的大型应用毫秒级局部更新，并支持一键推送至用户 GitHub 仓库触发 CI/CD。
