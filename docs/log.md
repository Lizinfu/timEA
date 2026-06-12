# timEa 执行日志

> 最后更新：2026-06-12
> 版本：v0.1.3
> 用途：每次版本号更新后，记录当前项目进度、存在的问题。
> 日志格式：每次迭代记录「目标 → 改动 → 验证 → 结论」四段摘要。

---

## v0.1.2 — 2026-06-12

### 目标

- 完成项目文档整合（PROJECT_BACKGROUND.md + EXECUTION_PLAN.md）
- 完成 App.tsx 结构重构（Phase 0），将 2228 行单文件拆分为 7 个职责清晰的模块
- 完成事件卡片化渲染升级（Phase 2），实现设计稿中的卡片样式
- 修复重构引入的性能回归

### 改动

1. **文档整合**
   - 新建 `docs/PROJECT_BACKGROUND.md`：项目总纲，含目标、需求、UI 规范、工作流规则
   - 新建 `docs/EXECUTION_PLAN.md`：分阶段执行方案，含 Phase 0~6 共 19 个 Task
   - 删除过时文档：`PROJECT_PLAN.MD`、`Front-end_PLAN.md`、`TRACK_ENTITY_REFACTOR_PLAN.md`、`WINDOWS_RELEASE_CHECKLIST.md`
   - 清空 `docs/log.md` 历史内容

2. **Phase 0：结构重构**
   - 新建 `hooks/useTimelineCalculations.ts`（241 行）：事件排序、标签聚合、轨道过滤、时间轴映射、区段坐标计算
   - 新建 `hooks/useAppActions.ts`（738 行）：项目 CRUD、导出、备份恢复、治理清理、轨道/区段管理
   - 新建 `hooks/useAppEffects.ts`（153 行）：初始化加载、项目更新监听、键盘快捷键、封面缩略图解析
   - 新建 `components/Sidebar.tsx`（208 行）：项目筛选、手风琴列表、轨道管理
   - 新建 `components/TimelineCanvas.tsx`（405 行）：时间线画布（刻度、轨道、事件卡片、区段）+ 控制台
   - 新建 `components/WorkspacePanels.tsx`（365 行）：数据安全、导出、治理、诊断面板
   - `App.tsx` 从 2228 行缩减为 ~580 行纯组合层

3. **Phase 2：事件卡片化**
   - 卡片渲染升级：封面图改为 `aspect-[2/1]`，新增概述行（`line-clamp-2`），Tag 胶囊最多 3 个
   - 丝线灵动效果：改为 `linear-gradient` 渐变 + 事件位置径向高光点
   - 卡片交错排列：从丝线上下各 10px 扩展到各 6px，新增卡片到丝线的连接线
   - 悬停动效：过渡动画 `duration-200`，阴影增强

4. **性能修复**
   - `useTimelineCalculations`：3 个坐标函数改 `useCallback`，返回对象 `useMemo` 包裹
   - `useAppEffects`：封面图 effect 依赖从 `projectEvents`（不稳定引用）改为 `coverPathsKey`（稳定字符串）
   - `App.tsx`：`showNotice` 改 `useCallback`，避免 action callbacks 每帧重建

5. **布局修复**
   - 轨道容器高度从 `h-44`（176px）增加到 `h-56`（224px）
   - 有封面卡片宽度从 `w-44` 收窄到 `w-36`，封面比例从 16:9 改为 2:1
   - 区段块位置从 `top: 40px` 调整到 `top: 52px`

### 验证

- `npm run typecheck`：通过（Node + Web 均无报错）
- `npm run build`：通过（main/preload/renderer 构建成功）
- 人工验收：功能基本符合预期，卡片不再被遮挡

### 结论

- v0.1.2 完成了文档整合、结构重构、卡片化渲染三项主要工作
- 当前完成度约 35/49（71%），较 v0.1.1 的 31/49 新增 4 项功能
- 已知问题：`build:win` 仍受外网依赖下载影响（NSIS 超时），需后续解决

---

## v0.1.3 — 2026-06-12

### 目标

- 完成侧边栏层级导航增强（Phase 4）
- 完成区段导出与跨轨支持（Phase 5）
- 完成伴侣小窗增强（Phase 6）

### 改动

1. **Phase 4：侧边栏层级导航**
   - `Sidebar.tsx`：新增 `AccordionContent` 组件，实现手风琴折叠/展开动画（`height` transition，200ms ease-in-out）
   - 项目折叠箭头增加旋转动画（`rotate-90` → `rotate-0`）
   - 轨道行重命名按钮改为 hover 显示（`group-hover/track:text-[#8B8D98]`）
   - 轨道可见性图标从 ●/○ 改为 ◉/○，新增左侧蓝色竖线活跃轨道指示器
   - 统一悬停交互：项目行和轨道行均使用 `hover:bg-[#EBE9E3]` 柔和灰色背景

2. **Phase 5：区段增强**
   - `src/main/index.ts`：`buildExportHtml` 新增区段渲染（带背景色区块，含区段名称、轨道名、简述）
   - `src/main/index.ts`：`buildExportMarkdown` 新增区段渲染（🔹 标题 + 轨道名 + 引用块简述）
   - `useAppActions.ts`：`handleCreateRangeTo` 移除同轨限制，跨轨区段以起点轨道为准

3. **Phase 6：小窗增强**
   - `src/shared/timeline.ts`：TimelineApi 新增 4 个 IPC 方法（`notifyEventSelected`、`notifyEventClickedInCompanion`、`onEventSelected`、`onEventClickedInCompanion`）
   - `src/preload/index.ts`：新增 4 个 preload 绑定
   - `src/main/index.ts`：新增 2 个 IPC handler（主窗广播选中、伴侣窗点击通知）
   - `EventListPanel.tsx`：新增 `onCompanionEventClick` prop + `scroll-smooth` + wheel 事件处理
   - `App.tsx`：新增 2 个 `useEffect`（广播选中事件到伴侣窗、接收伴侣窗点击并定位）

### 验证

- `npm run typecheck`：通过（Node + Web 均无报错）
- `npm run build`：通过（main/preload/renderer 构建成功）

### 结论

- v0.1.3 完成了 Phase 4/5/6 共 8 项功能
- 当前完成度约 43/49（88%），较 v0.1.2 的 35/49 新增 8 项功能
- 剩余 Phase 7（发布收口）3 项未完成
- 已知问题：`build:win` 仍受外网依赖下载影响
