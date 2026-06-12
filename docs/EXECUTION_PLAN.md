# timEa 分阶段执行方案

> 创建时间：2026-06-12
> 基线版本：v0.1.3（完成度 88%，43/49）
> 范围：仅功能实现，暂不含软件发行
> 目标：推进至 46/49（94%），即 Phase 1~6 全部闭合
> 已完成：Phase 0（结构重构）、Phase 2（事件卡片化）、Phase 4（侧边栏层级导航）、Phase 5（区段增强）、Phase 6（小窗增强）

---

## 0. 前置说明

### 当前代码实况

经逐文件核查，`docs/log.md` 第 28 条记录的「App.tsx 拆分为 3 hooks + 3 组件」**未落地**：

| 预期文件 | 实际状态 |
|---|---|
| `hooks/useTimelineCalculations.ts` | 不存在 |
| `hooks/useAppActions.ts` | 不存在 |
| `hooks/useAppEffects.ts` | 不存在 |
| `components/Sidebar.tsx` | 不存在 |
| `components/WorkspacePanels.tsx` | 不存在 |
| `components/TimelineCanvas.tsx` | 不存在 |
| `App.tsx`（预期 ~420 行） | 实际 **2228 行**，全部逻辑内联 |

因此本方案从**当前真实基线**出发，将结构重构作为第一个阶段。

### 功能完成实况

| 功能项 | 代码现状 | 结论 |
|---|---|---|
| 事件卡片渲染 | App.tsx:2024-2083，已有基础卡片（w-36/w-28，封面+标题+标签） | 需升级为 16:9 封面+概述+胶囊 Tag 设计稿 |
| 丝线渐变 | 当前丝线为纯色 `bg-gray-300`（App.tsx ~line 1975） | 需改为 linear-gradient 渐变 |
| 卡片交错排列 | 已有 `isOdd ? 'top-1' : 'bottom-1'`（App.tsx:2033） | 基础版已实现，需精修间距 |
| 卡片悬停动效 | 已有 `hover:scale-102 + hover:shadow`（App.tsx:2051） | 已基本实现 |
| 侧边栏手风琴 | App.tsx:1188-1251，已有项目折叠+轨道列表 | 需升级为正式手风琴组件+交互增强 |
| 轨道快捷操作 | 已有显隐切换（绿/灰点）和重命名（铅笔图标） | 需优化交互细节 |
| 悬停交互 | 当前悬停有基础高亮 | 需统一为柔和灰色背景圆角 |
| 区段导出 | `src/main/index.ts` 导出逻辑不含区段 | 需新增 |
| 区段跨轨 | store 层 `addRangeSegment` 无跨轨限制 | UI 层有同轨校验需移除 |
| 小窗滚轮浏览 | EventListPanel 无 wheel 监听 | 需新增 |
| 跨窗通信 | main/index.ts 有 `timeline:project-updated` 广播 | 需新增选中事件同步通道 |
| 小窗点击定位 | 无 | 需新增 |

### 版本管理约定

- 本方案所有步骤的 git 提交版本号统一为 `0.1.x`（由用户决定何时递增）
- 每个步骤完成后执行 `npm run typecheck` + `npm run build` 验证
- 仅在用户主动要求时更新版本号并写入 `docs/log.md`

---

## Phase 0：结构重构（前置基础）

> **目标**：将 App.tsx（2228 行）拆分为职责清晰的模块，为后续功能迭代提供可维护的代码基础。
> **原则**：纯结构搬迁，不改变任何运行时行为。

### Task 0.1：创建 hooks/useTimelineCalculations.ts

**搬迁内容**（App.tsx 当前行号）：

| 逻辑 | 行号 | 说明 |
|---|---|---|
| `sortedEvents` | 116-119 | 事件排序 |
| `availableTags` | 121-129 | 标签聚合 |
| `filteredEvents` | 131-134 | 标签过滤 |
| `visibleEvents` | 136-138 | 分页切片 |
| `hasMoreEvents` | 140 | 分页判断 |
| `sortedTracks` | 142-145 | 轨道排序 |
| `trackEventCountMap` | 147-153 | 轨道事件计数 |
| `timelineRange` | 155-161 | 时间范围 |
| `timelineTicks` | 177-189 | 刻度采样 |
| `mapSortValueToAxisRatio` | 163-165 | 坐标映射 |
| `transformTimelineRatio` | 167-170 | 缩放平移变换 |
| `toTimelinePercent` | 172-175 | 百分比转换 |
| `visibleRangeSegments` | 562-580 | 区段坐标计算 |
| `selectedEventInVisible` | 191-194 | 选中可见性 |
| `projectOptions` | 196-213 | 项目列表选项 |
| `projectFilterMatchCount` | 215-222 | 搜索匹配计数 |
| `selectedEvent` | 224-228 | 选中事件解析 |

**导出接口**：

```typescript
export function useTimelineCalculations(params: {
  project: TimelineProject | null
  activeTags: string[]
  eventVisibleCount: number
  selectedEventId: string | null
  timelineZoom: number
  timelinePan: number
  collapsedTrackIds: Set<string>
  projectFilterKeyword: string
  workspace: TimelineWorkspaceState | null
}): {
  sortedEvents, filteredEvents, visibleEvents, hasMoreEvents
  sortedTracks, trackEventCountMap
  timelineRange, timelineTicks
  mapSortValueToAxisRatio, transformTimelineRatio, toTimelinePercent
  visibleRangeSegments, selectedEventInVisible
  projectOptions, projectFilterMatchCount, selectedEvent
  availableTags
}
```

### Task 0.2：创建 hooks/useAppActions.ts

**搬迁内容**（App.tsx 329-1134 行，约 800 行）：

全部 async action 函数，包括：
- 项目操作：`switchProject`, `createProject`, `duplicateCurrentProject`, `importProjectFromFile`, `renameCurrentProject`, `deleteCurrentProject`
- 保存与导出：`saveProject`, `exportProjectArtifacts`, `copyText`, `copyAllExportPaths`, `openExportDirectory`
- 轨道操作：`renameTrack`, `toggleTrackVisibility`
- 区段操作：`handleMarkRangeStart`, `handleCreateRangeTo`
- 资源治理：`selectCoverImageForSelectedEvent`, `selectInlineImageForContent`, `cleanupUnusedInlineImages`, `previewStorageCleanup`, `runStorageCleanupFromPreview`, `refreshStorageStats`, `refreshResourceIndex`
- 备份恢复：`exportWorkspaceBackup`, `importWorkspaceBackup`, `restoreFromLatestAutoSnapshot`
- 标签筛选：`toggleTagFilter`, `clearTagFilter`
- 小窗操作：`quickAddFromCompanion`

**导出接口**：返回一个包含所有 action 函数的对象，所有函数通过 `useCallback` 稳定引用。

### Task 0.3：创建 hooks/useAppEffects.ts

**搬迁内容**（App.tsx 230-327 行）：

| Effect | 说明 |
|---|---|
| 分页重置 | project/activeTags 变化时重置 eventVisibleCount |
| 选中展开 | selectedEvent 超出 visibleCount 时自动扩展 |
| 初始化加载 | mount 时 listProjects + getProject |
| 项目更新监听 | onProjectUpdated IPC 事件 |
| Ctrl+K 快捷键 | 全局键盘快捷键聚焦搜索框 |
| 封面缩略图解析 | 解析所有有封面事件的图片路径 |

### Task 0.4：创建 components/Sidebar.tsx

**搬迁内容**（App.tsx 1140-1293 行，约 153 行 JSX）：

- 项目筛选输入框
- 项目手风琴列表（折叠/展开）
- 轨道列表（显隐切换、重命名）
- 项目操作按钮组（新建/复制/导入/删除/重命名）
- 侧边栏折叠态

**Props 接口**：从 `useTimelineCalculations` 和 `useAppActions` 的返回值中解构所需数据和回调。

### Task 0.5：创建 components/TimelineCanvas.tsx

**搬迁内容**（App.tsx 1911-2197 行，约 286 行 JSX）：

- 共享时间尺（sticky ruler + ticks）
- 轨道行（丝线 + 事件节点 + 区段块）
- 缩放/平移交互（wheel、mousedown/move/up）
- 事件拖拽交互
- 区段拖选交互
- 右侧控制台（缩放面板、轨道管理、区段管理）

### Task 0.6：创建 components/WorkspacePanels.tsx

**搬迁内容**（App.tsx 1295-1500 行附近）：

- 数据安全面板（工作区备份/恢复、快照恢复）
- 导出面板（导出按钮、打开目录、打开小窗）
- 治理面板（清理按钮、存储统计、资源索引）
- 导出产物展示面板

### Task 0.7：App.tsx 改为纯组合层

**目标**：App.tsx 缩减至 ~400 行，仅包含：
- 状态声明（useState）
- Hook 调用（useTimelineCalculations, useAppActions, useAppEffects）
- 顶层 JSX 组合（Sidebar + EventListPanel + TimelineCanvas/EventEditorPanel + WorkspacePanels）

**验证**：
- `npm run typecheck` 通过
- `npm run build` 通过
- 运行 `dist/win-unpacked/timea.exe` 行为与拆分前完全一致

---

## Phase 2：事件卡片化（4 项）

> **目标**：事件节点从"圆点+标题"升级为设计稿中的信息丰富卡片
> **改动文件**：`TimelineCanvas.tsx`（拆分后）或 `App.tsx`（拆分前）

### Task 2.1：卡片渲染升级

**现状**：App.tsx:2024-2083 已有基础卡片（w-36/w-28，封面 48px + 标题 + 日期 + 2 个 Tag）

**目标设计**：

```
┌─────────────────────────────┐
│  ┌───────────┐              │
│  │  16:9     │  标题（加粗） │
│  │  封面图    │  概述（2行）  │
│  │           │  [Tag1] [T2] │
│  └───────────┘              │
└─────────────────────────────┘
  有封面图：左侧 16:9 缩略图 + 右侧文本区
  无封面图：纯文本卡片（标题+概述+胶囊 Tag）
```

**实现要点**：

1. 卡片容器：
   - `rounded-2xl`、`bg-white/60 backdrop-blur-md`、`border border-white/50`
   - 自然弥散阴影 `shadow-[0_8px_30px_rgb(0,0,0,0.04)]`
   - 最大宽度限制（`max-w-[200px]`）

2. 有封面图布局：
   - 封面图区域：`aspect-video`（16:9），`object-cover`，顶部圆角
   - 文本区域：标题（`text-xs font-semibold`，单行截断）、概述（`text-[10px]`，2 行截断）、Tag 胶囊（`text-[8px]`）

3. 无封面图布局：
   - 纯文本卡片，标题+概述+Tag 纵向排列
   - 宽度略窄（`max-w-[160px]`）

4. 封面图来源：复用已有 `coverThumbMap` 解析逻辑

### Task 2.2：丝线灵动效果

**现状**：App.tsx ~1975，丝线为纯色 `<div className="absolute inset-x-0 top-1/2 h-px bg-gray-300" />`

**实现要点**：

1. 丝线改为 CSS `linear-gradient` 渐变：
   ```css
   background: linear-gradient(
     90deg,
     transparent 0%,
     rgba(163,188,169,0.3) 10%,
     rgba(163,188,169,0.6) 50%,
     rgba(163,188,169,0.3) 90%,
     transparent 100%
   );
   ```

2. 有事件处高亮：在事件节点位置叠加一个径向渐变高光点
   - 使用 `radial-gradient` 或在事件位置增加一个亮色节点

3. 丝线宽度：`h-[1.5px]`

### Task 2.3：卡片交错排列精修

**现状**：App.tsx:2033 已有 `isOdd ? 'top-1' : 'bottom-1'` 基础交错

**实现要点**：

1. 交错间距增大：上方卡片 `bottom-full mb-2`，下方卡片 `top-full mt-2`
2. 连接线：卡片底部/顶部到丝线之间增加一根极细连接线（`w-px h-3`）
3. 确保相邻卡片不互相遮挡（利用交错天然错开）

### Task 2.4：卡片悬停动效确认

**现状**：App.tsx:2051 已有 `hover:scale-[1.02] hover:shadow-[...]`

**验证项**：
- 悬停放大流畅（`transition-all duration-200`）
- 阴影增强自然
- 不影响其他卡片布局

**验收标准**：
- 有封面图事件显示 16:9 缩略图卡片
- 无封面图事件显示纯文本卡片
- 卡片交错排列不遮挡
- 丝线有渐变效果
- 悬停动效流畅
- `typecheck` + `build` 通过

---

## Phase 4：侧边栏层级导航（3 项）

> **目标**：侧边栏从"平铺列表"升级为"手风琴层级导航"
> **改动文件**：`Sidebar.tsx`（拆分后）或 `App.tsx` 侧边栏区域（拆分前）

### Task 4.1：手风琴折叠菜单

**现状**：App.tsx:1188-1251 已有项目折叠+轨道列表，但不是正式手风琴组件

**实现要点**：

1. 项目节点（一级）：
   - 左侧图标（圆环或文件夹 SVG）
   - 项目名称（truncated）
   - 右侧展开/折叠箭头（旋转动画）
   - 当前项目默认展开

2. 轨道节点（二级）：
   - 缩进展示（`pl-8`）
   - 轨道颜色圆点 + 轨道名称
   - 点击轨道可切换列表编辑目标

3. 展开/折叠动画：
   - 使用 `max-height` + `overflow-hidden` + `transition-all`
   - 或使用 `grid-template-rows: 0fr / 1fr` 技巧

### Task 4.2：轨道快捷操作

**现状**：已有显隐切换（绿/灰点）和重命名（铅笔图标），但交互不够直观

**实现要点**：

1. 轨道行右侧操作区（默认隐藏，hover 显示）：
   - 显隐开关：绿色眼睛图标（可见）/ 灰色闭眼图标（隐藏）
   - 重命名按钮：铅笔图标，点击后 inline 编辑（不再用 `window.prompt`）

2. 当前活跃轨道高亮：
   - 左侧蓝色竖线标识
   - 背景色微调

### Task 4.3：悬停交互统一

**实现要点**：

1. 项目行/轨道行悬停：`hover:bg-gray-200/50 rounded-lg transition-colors`
2. 操作按钮 hover：`hover:bg-gray-300/50 rounded`
3. 过渡动画统一为 `transition-colors duration-150`

**验收标准**：
- 项目列表为手风琴折叠式，展开/折叠有动画
- 展开项目可见轨道列表
- 轨道有显隐/重命名操作，hover 时显示
- 悬停有柔和高亮效果
- `typecheck` + `build` 通过

---

## Phase 5：区段增强（2 项）

> **目标**：补齐区段导出和跨轨能力
> **改动文件**：`src/main/index.ts`（导出逻辑）、`App.tsx` / `TimelineCanvas.tsx`（UI）

### Task 5.1：区段导出展示

**现状**：`src/main/index.ts` 的 `exportProjectArtifacts` 函数生成 HTML/MD 时不包含区段信息

**实现要点**：

1. HTML 导出（`src/main/index.ts` 中的 HTML 生成逻辑）：
   - 在事件列表前插入区段信息区块
   - 区段以带背景色的 `<div>` 展示：
     ```html
     <div style="background: ${segment.color}20; border-left: 3px solid ${segment.color}; padding: 12px; margin: 8px 0; border-radius: 8px;">
       <strong>${segment.name}</strong>
       <p>${segment.summary || ''}</p>
     </div>
     ```
   - 区段按 `startSortValue` 排序，插入到对应事件区间位置

2. Markdown 导出（`src/main/index.ts` 中的 MD 生成逻辑）：
   - 区段以分隔线 + 标题展示：
     ```markdown
     ---
     ### 🔹 ${segment.name}
     > ${segment.summary || ''}
     ---
     ```
   - 插入到对应事件区间位置

3. 导出模板中区段位于事件列表之前（概览区），或穿插在对应事件之间

### Task 5.2：区段跨轨支持

**现状**：
- `timelineStore.ts` 的 `addRangeSegment` 无跨轨限制
- `App.tsx` 的 `handleCreateRangeTo` 有同轨校验（阻止跨轨创建）

**实现要点**：

1. 移除 `handleCreateRangeTo` 中的同轨校验：
   - 删除 `if (startEvent.trackId !== endEvent.trackId) { showNotice('error', '...'); return; }` 分支

2. 区段详情中标注起止轨道：
   - 区段编辑面板显示"起点轨道: XXX → 终点轨道: XXX"
   - 跨轨区段的 `trackId` 以起点事件轨道为准（用于渲染归属）

3. 跨轨区段在画布中的渲染策略：
   - 仅在起点事件所在轨道中渲染区段块
   - 区段块增加一个视觉标记（如虚线边框）表示跨轨

**验收标准**：
- 导出 HTML 中包含区段信息（带背景色区块）
- 导出 MD 中包含区段信息（分隔线+标题）
- 可跨轨道创建区段
- 跨轨区段有视觉标识
- `typecheck` + `build` 通过

---

## Phase 6：小窗增强（3 项）

> **目标**：提升伴侣小窗的伴随阅读体验
> **改动文件**：`EventListPanel.tsx`（小窗模式）、`src/main/index.ts`（IPC）、`App.tsx`（主窗响应）

### Task 6.1：小窗滚轮浏览

**现状**：EventListPanel 无 wheel 事件监听，小窗事件列表只能拖拽滚动条

**实现要点**：

1. 在小窗模式的事件列表容器上添加 `wheel` 事件监听：
   ```typescript
   const handleWheel = (e: React.WheelEvent) => {
     e.preventDefault()
     listRef.current?.scrollBy({ top: e.deltaY, behavior: 'smooth' })
   }
   ```

2. 确保 `overflow-y-auto` 已设置，列表可滚动

3. 滚动到边界时的视觉反馈（弹性回弹或边界指示）

### Task 6.2：跨窗口通信（主窗选中 → 小窗滚动）

**现状**：`src/main/index.ts` 已有 `timeline:project-updated` 广播通道

**实现要点**：

1. 新增 IPC 通道（`src/main/index.ts` + `src/preload/index.ts` + `src/shared/timeline.ts`）：
   - `timeline:event-selected`：主窗 → Main → 小窗，携带 `{ projectId, eventId }`
   - Main 进程转发给除发送者外的所有窗口

2. 主窗侧（App.tsx）：
   - `selectEvent` 变化时，通过 `window.api.notifyEventSelected(projectId, eventId)` 广播

3. 小窗侧（EventListPanel）：
   - 监听 `window.api.onEventSelected`，收到后滚动到对应事件 DOM 位置
   - 使用 `document.getElementById(eventId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })`

### Task 6.3：小窗点击通知主窗定位

**实现要点**：

1. 新增 IPC 通道：
   - `timeline:event-clicked-in-companion`：小窗 → Main → 主窗，携带 `{ projectId, eventId }`

2. 小窗侧（EventListPanel）：
   - 事件点击时，除了本地 `onSelect`，还调用 `window.api.notifyEventClickedInCompanion(projectId, eventId)`

3. 主窗侧（App.tsx）：
   - 监听 `window.api.onEventClickedInCompanion`，收到后：
     - 如果是同一项目：`selectEvent(eventId)` + 切换到 timeline tab + 滚动到事件位置
     - 如果是不同项目：先 `switchProject(projectId)`，再选中事件

**验收标准**：
- 小窗可滚轮浏览时间线事件列表
- 主窗选中事件时，小窗自动滚动到对应位置
- 小窗点击事件可在主窗定位（同项目直接定位，跨项目先切换）
- `typecheck` + `build` 通过

---

## 执行顺序与依赖

```
Phase 0（结构重构）
    │
    ├──→ Phase 2（卡片化）──→ Phase 4（侧边栏层级）
    │                              │
    │                              ▼
    │                        Phase 5（区段增强）
    │                              │
    │                              ▼
    │                        Phase 6（小窗增强）
```

- **Phase 0 是前置基础**，必须先完成，后续各 Phase 才有清晰的改动边界
- Phase 2 / Phase 4 可并行推进（改动文件不同）
- Phase 5 依赖 Phase 2（卡片渲染稳定后做导出展示更可控）
- Phase 6 独立性最高，可在任意时间点推进

---

## 预估工作量

| 阶段 | 功能项数 | 预估改动行数 | 主要挑战 |
|---|---|---|---|
| Phase 0 | 7 tasks | 搬迁 ~1500 行，不新增 | 零行为变更，类型安全搬迁 |
| Phase 2 | 4 项 | ~200 行改动 | 卡片 CSS 精调、丝线渐变效果 |
| Phase 4 | 3 项 | ~150 行改动 | 手风琴动画、inline 编辑 |
| Phase 5 | 2 项 | ~100 行改动 | HTML/MD 模板插入、跨轨渲染 |
| Phase 6 | 3 项 | ~150 行新增 | IPC 通道扩展、跨窗同步 |

---

## 每步验证清单

每个 Task 完成后必须执行：

1. `npm run typecheck` — 零报错
2. `npm run build` — 构建成功
3. 运行 `dist/win-unpacked/timea.exe` — 功能行为正确
4. 回归检查 — 已有能力不退化

---

## 不在本方案范围内

以下属于 Phase 7（发布收口），暂不纳入：

- `build:win` 修复（NSIS 下载超时）
- 人工验收清单回填
- 文档收口（README 一致性）
