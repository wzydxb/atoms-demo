# Atoms Studio Demo — AI 原生多智能体全栈应用构建平台

- **🌐 在线可测试地址（免注册开箱即用，部署于 Vercel，需挂 VPN 访问）**：[https://atoms-demo-livid.vercel.app](https://atoms-demo-livid.vercel.app)
- **📄 架构设计与工程取舍说明文档**：[DESIGN_AND_SUBMISSION.md](./DESIGN_AND_SUBMISSION.md)

本项目参考 **Atoms (`atoms.dev`)** 的核心产品体验与多智能体 SOP 协作理念，基于 **Next.js 15 (App Router)**、**TypeScript**、**Tailwind CSS**、**LibSQL（本地 SQLite / 云端 Turso 双模驱动）** 以及**自研同源浏览器多文件 React 实时编译 + Visual Editor 可视化点选编辑沙盒**构建。

---

## ✨ 核心功能与亮点能力

### 1. 多智能体 SOP 流式协作（`团队模式` & `工程师快车道`）
- **Mike（团队负责人）**：解析用户自然语言需求，统筹拆解多阶段交付任务流。
- **Iris（深度调研员）**：可选开启 **深度调研（Deep Research）**，输出行业竞品交互基准与差异化功能洞察卡片。
- **Emma（产品经理）**：生成结构化 **PRD 规格卡片**（产品定位、目标人群、核心功能点、视觉设计规范）。
- **Bob（系统架构师）**：设计高内聚 React 组件树、状态持久化策略与模块化文件结构卡片。
- **Alex（全栈工程师）**：流式编写完整可交互的 React + TypeScript + Tailwind 代码，实时展示文件编码进度与代码里程碑 Diff 卡片。
- **Sarah（SEO 增长专家）**：通过 `@sarah` 一键生成高转化搜索标题、Meta 描述与社交分享预览卡片，并自动同步至**发布概览（Overview）**面板。
- **双车道切换与语种自适应**：
  - 支持 **团队模式（Team Mode）**、**工程师快改模式（Engineer Mode）**、**构建 / 仅规划（Build / Plan）** 切换及 **`@角色` 点名对话**；
  - 自动识别用户输入的自然语言语种（输入中文则全流程输出中文回复与中文应用界面，输入英文则全流程输出英文）。

### 2. 赛马模式（Race Mode：多模型并行生成方案再择优）
- 在首页或工作台输入框一键点亮 **`🏆 赛马模式`**：
  - 后端通过 `Promise.all` **真正并发调度多套异构模型与视觉方向**（例如在智谱环境下并发启动 `GLM-4-Air` 极简现代风 vs `GLM-4-FlashX` 高对比 Bento 驾驶舱；在 OpenRouter 下并发调度 `Claude` vs `DeepSeek`）；
  - 右侧画布自动切换为 **左右双沙盒同屏实时竞速竞技场（`RaceArena`）**，实时显示双赛道流式生成进度、耗时与代码行数，支持 `同屏并排 (1×2)` 与 `单方案放大` 自由切换，两边生成的应用均可**同时真实点击交互试玩**；
  - 点击任意赛道的 **`🏆 采纳此方案`** 即可将其晋升为正式持久化版本，后续还可随时从左侧对话记录卡片中重新打开双方案对比视图。

### 3. Visual Select & Edit 可视化点选编辑 + 5 槽位多点暂存（核心延展亮点）
- 在预览画布下方开启 **`点选元素`** 或 **`直接改字`** 模式：
  - 鼠标悬停实时高亮预览应用内的任意 DOM 节点与尺寸标签（`<tag> · W×H`）；
  - 点击任意元素弹出**悬浮属性上下文工具栏（Context Toolbar）**，支持调整**字号、文字颜色、背景填充、圆角、对齐方式及行内文案**，并在画面内 **60fps 实时预览**；
  - 支持点击 **`暂存 (Pin)`** 将局部修改存入底部 **1~5 号编号草稿槽**，一次性打包多处视觉微调与自然语言指令交给 `Alex` 写回源码。

### 4. 高容错实时沙盒与运行时异常一键自愈（Self-Healing）
- **<100ms 瞬时热更新**：基于同源 `/sandbox-frame` + `@babel/standalone` 实时编译多文件 TypeScript/JSX，支持桌面 / 平板 / 手机三端响应式视口切换与独立控制台日志抽屉；
- **多重编译器容错保护**：内置 `SafeLucideProxy`（彻底杜绝大模型幻觉出不存在的图标名导致白屏）、TS 类型与组件同名冲突自动净化、跨文件默认/具名导出双向自动桥接，以及服务端落盘前预编译自愈校验；
- **一键 AI 修复（Resolve）**：当预览捕获到编译或运行时异常时，左侧对话流自动浮现异常诊断卡片，点击 **`一键修复`** 即可把堆栈喂给 `Alex` 自动修复。

### 5. 免登录云端持久化、多版本回滚、一键复刻与无锁定导出
- **精选探索广场（Discover）**：预置 3 套完整可交互双语种子应用（**PulseBoard 冲刺与 MRR 驾驶舱**、**FocusFlow 番茄专注工作台**、**MemoryMatrix 赛博记忆矩阵游戏**），打开即玩、支持一键 **复刻（Remix）** 与自定义项目删除；
- **版本时间轴回滚（Version Snapshots）**：每次生成或手动改码自动沉淀历史版本（`v1, v2...`），支持随时一键 **`回滚 (Revert)`**；
- **独立应用发布路由（`/app/[slug]`）**：点击右上角 **`发布上线`** 即刻生成带动态 SEO 元信息的独立公开访问链接；
- **全站中英双语切换**：支持 **跟随系统 / 简体中文 / English** 三态无缝切换；
- **开发者逃生舱（Export ZIP）**：一键下载标准 `Vite + React + TypeScript + Tailwind` 完整工程压缩包，解压后执行 `pnpm install && pnpm dev` 即可独立运行，零平台锁定。

---

## 🛠️ 技术栈

| 模块 | 技术选型 |
| :--- | :--- |
| **全栈框架** | Next.js 15 (App Router, Turbopack) + React 19 + TypeScript |
| **样式系统** | Tailwind CSS v4 + Lucide Icons |
| **数据持久化** | `@libsql/client`（本地自动落盘 SQLite `./data/atoms.db`，线上无缝连接 Turso 云端 SQLite） |
| **实时预览与编译** | `@babel/standalone` 虚拟 CommonJS 模块加载器 + 双向 `postMessage` DOM 检视桥 |
| **大模型驱动** | 标准 OpenAI 兼容流式接口（支持智谱 GLM / DeepSeek / OpenRouter / OpenAI / SiliconFlow，服务端默认密钥 + 前端自定义覆盖） |

---

## 🚀 本地快速启动

```bash
# 1. 安装依赖
pnpm install

# 2. 复制环境变量模板
cp .env.example .env.local
```

编辑 `.env.local`，填入任意 OpenAI 兼容接口密钥（例如智谱免费模型、DeepSeek、OpenRouter 等；也可启动后直接在页面右上角点击 `🔑` 弹窗配置）：

```env
OPENAI_API_KEY="你的_API_KEY"
OPENAI_BASE_URL="https://open.bigmodel.cn/api/paas/v4"
OPENAI_MODEL="glm-4-air-250414"

# 本地开发默认使用本地 SQLite 文件，零外部数据库依赖：
DATABASE_URL="file:./data/atoms.db"
```

启动开发服务器：

```bash
pnpm dev
```

浏览器打开 `http://localhost:3000` 即可体验。

---

## ☁️ 生产环境部署（Vercel + Turso 云端 SQLite）

1. 在 [Turso](https://app.turso.tech) 免费创建数据库（推荐选择东亚低延迟节点 `Tokyo`），获取 `libsql://...` 连接串与读写 Token；
2. 将仓库导入 [Vercel](https://vercel.com/new)（项目已内置 `vercel.json` 自动锁定东京 `hnd1` 计算节点，实现与东京数据库的同机房毫秒级通信），配置以下环境变量后点击 **Deploy**：
   - `OPENAI_API_KEY`
   - `OPENAI_BASE_URL`
   - `OPENAI_MODEL`
   - `DATABASE_URL`
   - `DATABASE_AUTH_TOKEN`

---

## 📂 目录结构速览

```text
src/
├── app/
│   ├── page.tsx                     # 首页 Hero 输入框 & Discover 精选应用广场
│   ├── project/[id]/page.tsx        # 多智能体双栏工作台（对话流 + 预览 / 源码 / 发布概览）
│   ├── app/[slug]/page.tsx          # 独立公开应用访问页（动态 SEO + 悬浮复刻徽章）
│   ├── sandbox-frame/page.tsx       # 同源隔离沙盒宿主（实时编译 + Visual Editor DOM 检视器）
│   └── api/                         # SSE 多智能体流式对话、项目 CRUD、复刻、回滚与发布接口
├── components/
│   ├── AppViewer.tsx                # 多端预览器 + Visual Editor 悬浮工具栏 + 5 槽位修改暂存栏
│   ├── CodeWorkspace.tsx            # 多文件代码树与在线实时代码编辑器
│   ├── PromptComposer.tsx           # 支持 Team/Engineer 模式、@点名、Plan/Build 与主题选择的输入框
│   ├── ArtifactCards.tsx            # PRD / 系统架构 / 调研 / SEO / 代码里程碑 / 异常自愈卡片
│   └── ApiSettingsModal.tsx         # 多厂商大模型引擎可视化热切换弹窗
└── lib/
    ├── agent-orchestrator.ts        # 多智能体 SOP 编排器、语种自动识别与服务端预编译自愈闭环
    ├── runtime-compiler.tsx         # 浏览器虚拟模块编译器、SafeLucideProxy 与错误边界
    ├── code-validator.ts            # TS 类型同名冲突净化、跨级相对路径解析与静态预检
    ├── db.ts                        # SQLite / Turso 双模数据库持久化与种子自动迁移
    ├── i18n.tsx                     # 跟随系统 / 中文 / English 国际化引擎
    └── seed-projects.ts             # 3 套预置多文件双语可交互精选案例
```
