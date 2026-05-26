# 双窗时间线编辑器｜项目进度与实现日志

> 最后更新：2026-05-26 11:36（Asia/Shanghai）
> 记录人：Cline（AI 协作开发）
> 用途：项目管理、阶段复盘、后续迭代基线

---

## 1. 项目目标与当前定位

本项目目标为：基于 **Electron + React + TypeScript** 构建“主窗编辑 + 悬浮小窗查阅”的高扩展时间线桌面客户端，支持本地化存储、图文编辑、双窗同步与后续导出能力。

当前状态：
- 已完成可用的阶段性 MVP，并在“封面图稳定性”与“导出骨架”上完成关键修复。
- 已形成可持续迭代的目录结构与 IPC 架构。
- 2026-05-26 已重新评估项目计划：当前不再按“从零开发阶段”推进，而进入 **MVP 后产品化 / 工程化 / 可扩展架构完善阶段**。

---

## 2. 技术栈与架构落地情况

### 2.1 技术栈（已落地）
- 桌面端：Electron（多窗口 + IPC）
- 构建：electron-vite
- 前端：React 18 + TypeScript
- 样式：Tailwind CSS
- 状态管理：Zustand
- 本地持久化：electron-store（JSON）

### 2.2 运行时数据目录（当前约束）
- 封面图副本目录：`runtime-data/cover-images/`
- 导出目录：`runtime-data/exports/`

> 说明：根据最新约束，**不将封面副本写入 C 盘用户目录**，统一写入项目目录下 `runtime-data`。

---

## 3. 阶段完成度评估（对照 PROJECT_PLAN）

| 阶段 | 名称 | 完成度 | 状态说明 |
|---|---|---:|---|
| 阶段一 | 基建与 IPC | 100% | 主/渲染/预加载链路可用，本地读写与广播机制可运行 |
| 阶段二 | 主窗数据流与基础编辑 | 95% | 事件增删改、排序、保存完成；UI 仍可继续优化 |
| 阶段三 | 双窗与实时同步 | 100% | 小窗置顶、主窗改动同步小窗、快速添加节点已实现 |
| 阶段四 | 富文本与媒体 | 75% | 已有基础富文本编辑与封面导入/预览；未接入 TipTap |
| 阶段五 | 打磨与拓展 | 40% | 已有 JSON/HTML/MD 导出与打开导出目录；多项目管理/打包流程未完备 |

**综合完成度（工程可用度）**：约 **78%**

---

## 4. 本轮关键功能与修复结果

### 4.1 封面图链路（已修复并通过用户验收）

1) 预览显示机制
- 不再直接依赖 `file:///` 渲染本地路径。
- 改为 Main 进程读取图片并返回 data URL 供 Renderer 预览。

2) 导入与持久化机制
- 选择图片后先复制副本到 `runtime-data/cover-images`。
- 再更新 `coverImagePath` 并立即自动保存，避免路径更新未持久化。

3) 失效路径兜底
- 增加文件存在性检查 IPC。
- 路径失效时给出明确提示，并提供“重新选择图片”修复入口。

### 4.2 富文本编辑（基础版）
- 已从纯文本 textarea 升级为基础富文本编辑区（contentEditable）。
- 支持：加粗、斜体、无序列表、有序列表、二级标题、正文。
- `content` 仍存 HTML，兼容现有存储结构与同步链路。

### 4.3 导出能力（最小骨架）
- 支持导出：`JSON + HTML + Markdown`。
- 导出目录：`runtime-data/exports/`。
- 新增“打开导出目录”能力，便于快速验收导出产物。

---

## 5. 核心代码变更范围（按模块）

### 5.1 Main（`src/main/index.ts`）
- 新增/完善 IPC：
  - `timeline:resolve-cover-image`
  - `timeline:import-cover-image`
  - `timeline:check-file-exists`
  - `timeline:export-project`
  - `timeline:open-export-directory`
- 新增导出构建逻辑：HTML、Markdown 生成。

### 5.2 Preload（`src/preload/index.ts`）
- 暴露 API：
  - `resolveCoverImage`
  - `importCoverImage`
  - `checkFileExists`
  - `exportProject`
  - `openExportDirectory`

### 5.3 Shared 类型（`src/shared/timeline.ts`）
- `TimelineApi` 扩展并与 Main/Preload 对齐。

### 5.4 Renderer（`src/renderer/src/App.tsx`）
- 封面图选择流程改造：导入副本 + 自动保存。
- 新增导出按钮与导出状态提示。
- 新增“打开导出目录”按钮。

### 5.5 Renderer 组件（`src/renderer/src/components/EventEditorPanel.tsx`）
- 封面图预览改为 data URL 方案。
- 增加路径失效提示与“重新选择图片”入口。

### 5.6 Renderer 组件（`src/renderer/src/components/RichTextEditor.tsx`）
- 新增基础富文本编辑组件（当前为轻量实现）。

---

## 6. 当前功能验收结论

### 已通过
- 双窗可运行，小窗可同步主窗数据。
- 事件增删改查与本地保存可用。
- 封面图导入副本后可预览、可持久化、不依赖原始文件名。
- 导出三格式（JSON/HTML/MD）可落地到项目目录。

### 已知限制（非阻断）
- 富文本尚未接入 TipTap，仅为基础编辑器。
- Markdown 导出为基础规则（HTML 到纯文本转换仍可细化）。
- 目前仍是单项目模型（多项目管理未展开）。

---

## 7. 风险与技术债清单

1. 富文本实现技术债
- 现用 `contentEditable + execCommand`，可用但不利于复杂文档能力扩展。
- 建议后续替换为 TipTap（与计划书一致）。

2. 导出质量技术债
- Markdown 转换规则较基础，列表/引用/表格等语义保真不足。

3. 工程规范债
- 项目存在较多 Prettier/换行风格历史警告（非功能错误）。

---

## 8. 建议的下一阶段执行顺序

> 2026-05-26 已同步重写 `docs/PROJECT_PLAN.MD`，后续开发以新计划中的“阶段 A-E”为准。

### P0（最高优先级）
1) 数据模型版本化：增加 `schemaVersion`、默认值补齐与迁移函数。
2) 稳定排序策略：处理相同 `sortValue` 下的事件顺序问题。
3) 运行时资源目录策略：继续遵守当前 `runtime-data/` 约束，同时为发布版数据目录预留配置边界。

### P1（优先）
1) 富文本引擎切换至 TipTap（保留现有 HTML 数据兼容）。
2) 时间线卡片增加封面缩略显示（仅主窗）。
3) 标签视觉统一与基础筛选。
4) 导出 HTML 增加“封面图嵌入/链接”可选项。

### P2（次优先）
1) 导出清单（manifest）+ 资源归档策略。
2) 多项目管理（项目列表、创建/切换、最近项目）。
3) 构建发布流程（Win 打包验证）。

---

## 9. 管理结论

项目已从“架构搭建阶段”进入“功能增强、产品化与工程化完善阶段”。

目前可作为内部可用版本进行持续迭代；但在继续添加大功能前，建议先完成 **数据模型版本化与兼容层**，再推进 TipTap、导出归档、多项目管理等能力，降低后续迁移成本。

---

## 10. 2026-05-26 项目方案重评估记录

### 10.1 本次只修改文档

本次任务按用户要求，仅重新评估并调整项目方案，修改范围限定在 `docs/` 内，未执行源码开发步骤。

### 10.2 计划调整摘要

- `docs/PROJECT_PLAN.MD` 已从“从零开发总纲”调整为“2026-05-26 重评估版后续方案”。
- 明确当前项目已是内部可用 MVP，不应重复推进已完成的阶段一至阶段三。
- 将后续路线调整为：
  1. 阶段 A：模型稳固与兼容层。
  2. 阶段 B：TipTap 富文本升级。
  3. 阶段 C：主窗卡片与小窗体验打磨。
  4. 阶段 D：导出与资源归档。
  5. 阶段 E：多项目管理与发布工程。

### 10.3 概念设计图处理说明

`docs/` 中两张概念设计图均已纳入计划文档索引，作为后续 UI 打磨参考：

- `docs/ChatGPT Image 2026年5月25日 23_05_03.png`
- `docs/ChatGPT Image 2026年5月25日 23_05_08.png`

当前已从产品层面沉淀出以下约束：主窗是创作工作台，小窗是悬浮索引卡，双窗视觉同源但信息密度不同，时间线应保持第一视觉对象。具体视觉细节仍需后续人工对照图片验收。

### 10.4 下一步建议

下一次进入代码实现前，建议优先执行：**阶段 A：模型稳固与兼容层**。该阶段是 TipTap、多项目管理、资源归档和发布工程的共同基础。

---

## 11. 2026-05-26 阶段 A 落地记录（已执行）

### 11.1 本轮目标

执行“数据模型版本化与兼容层”最小闭环：

1) 引入 `schemaVersion`；
2) 实现旧数据兼容归一化；
3) 统一稳定排序策略（含同 `sortValue` 场景）。

### 11.2 已完成改造

#### A. Shared 模型层（`src/shared/timeline.ts`）
- `TimelineProject` 新增 `schemaVersion`。
- `TimelineEvent` 新增 `orderInSameTime?`。
- 新增 `CURRENT_PROJECT_SCHEMA_VERSION = 1`。
- 新增 `normalizeTimelineProject(...)`：读取旧数据时补齐默认字段并升级到当前 schema。
- 新增 `sortTimelineEvents(...)`：排序规则统一为：
  - 主排序：`date.sortValue`
  - 次排序：`orderInSameTime ?? createdAt`
  - 兜底：`createdAt`、`id`

#### B. Main 进程（`src/main/index.ts`）
- Store 默认值改为归一化后的项目数据。
- 读取项目时执行归一化并回写（实现“读取即迁移”）。
- 保存项目时统一走归一化（实现“保存即标准化”）。
- 导出 HTML/Markdown 和持久化排序全部切换到 `sortTimelineEvents(...)`，避免各处排序分叉。

#### C. Renderer（`src/renderer/src/App.tsx`）
- 主界面事件排序改用 `sortTimelineEvents(...)`。
- 读取数据和默认回退时都经过 `normalizeTimelineProject(...)`，确保 UI 侧拿到稳定结构。

#### D. Store（`src/renderer/src/store/timelineStore.ts`）
- 新建事件时补充 `orderInSameTime`，保证同 `sortValue` 场景可稳定排序。

### 11.3 验证结果

- 类型检查通过：`npm run typecheck` 无 TypeScript 错误。
- 代码检索确认：已不存在旧的直接 `sortValue` 单键排序实现（统一收敛到共享排序函数）。
- 阶段 A 最小闭环达成：
  - 旧数据可归一化读取；
  - 新数据写入带 schema 版本；
  - 主窗/导出排序规则一致。

### 11.4 对后续阶段的影响

阶段 A 已完成后，阶段 B（TipTap）和阶段 D（导出归档）可在统一数据基线上推进，后续迁移成本显著降低。
