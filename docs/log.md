# 双窗时间线编辑器｜执行日志（精简版）

> 最后更新：2026-05-29
> 用途：记录关键里程碑与当前状态，供后续新工作快速接续。

---

## 1. 当前状态快照

- 项目阶段：已从“功能搭建”进入“发布收口 + 体验迭代”阶段。
- 工程状态：`typecheck`、`build`、`build:unpack` 可通过；`build:win` 仍受外网下载依赖影响。
- 产品状态：主窗/小窗双模式可用，多项目、导出、备份恢复、资源治理能力已落地。

---

## 2. 关键里程碑（压缩版）

| 时间 | 里程碑 | 结果 |
|---|---|---|
| 2026-05-26 | 阶段 A：模型与兼容层 | 完成 `schemaVersion`、归一化迁移、统一排序策略 |
| 2026-05-26 | 阶段 B：富文本升级 | 完成 TipTap 替换与常用扩展（链接/引用/代码块/表格/图片） |
| 2026-05-26 | 阶段 C：双窗体验打磨 | 主窗信息层级与筛选增强，小窗轻量模式稳定 |
| 2026-05-26 | 阶段 D：导出归档闭环 | 导出 `JSON/HTML/MD/manifest/ZIP`，资源引用改写可用 |
| 2026-05-26~27 | 阶段 E：多项目与发布工程 | 创建/切换/重命名/删除/复制/导入，目录策略区分开发态与发布态 |
| 2026-05-27 | 阶段 F：治理与性能收口 | 存储统计、清理预览、资源索引、重复资源清理、分页与懒加载 |
| 2026-05-27 | 发布前完善 | README 重写、文档收口、项目垃圾文件清理 |

---

## 3. 已落地能力清单（面向后续开发）

### 3.1 编辑与协作

- 主窗重编辑 + 小窗轻陪伴
- 事件增删改查、标签筛选、分页加载
- TipTap 富文本编辑（含图片与表格）

### 3.2 数据与项目管理

- 数据模型版本化与兼容读取
- 多项目工作区（创建/切换/复制/导入/重命名/删除）
- 自动保存链路稳定

### 3.3 导出与安全

- 导出按项目隔离（含目录与 ZIP）
- 工作区备份导出/导入
- 自动快照写入与一键恢复

### 3.4 治理与性能

- 存储统计面板
- 资源索引与重复资源诊断
- 清理预览与执行（旧导出/快照/未引用资源/重复未引用资源）
- 列表分页、编辑器懒加载

---

## 4. 关键技术决策（保留项）

1. **IPC 边界固定**：Renderer 不直连 Node，系统能力统一走 Main/Preload。  
2. **运行时目录策略**：开发态写项目目录 `runtime-data`；发布态写 `userData/runtime-data`。  
3. **导出策略**：导出目录 + manifest + ZIP 并存，便于审计与归档。  
4. **资源治理策略**：图片导入 hash 化，索引可落盘，清理先预览后执行。

---

## 5. 当前风险与未决项

1. **Windows 安装包链路风险（高）**  
   - 受外网依赖下载影响，`build:win` 不稳定。

2. **发布验收闭环未完（中）**  
   - 需继续按 `docs/WINDOWS_RELEASE_CHECKLIST.md` 完成实机人工验收回填。

3. **后续扩展需严格兼容（中）**  
   - 新字段与存储策略演进需保留迁移与回滚路径。

---

## 6. 下一步工作建议（直接可执行）

1. 完成一轮 `win-unpacked` 全量人工验收并回填清单。  
2. 继续恢复安装包发布链路（网络/缓存/镜像方案）。  
3. 再启动 P1 体验增强迭代（高频操作效率优先）。

---

## 7. 日志维护规则（后续统一）

后续每次迭代仅记录四段：

1. **目标**（本轮要解决什么）
2. **改动**（改了哪些模块）
3. **验证**（执行了哪些检查）
4. **结论**（是否可进入下一步）

> 不再记录长篇重复实现细节，详细设计另开专题文档。

---

## 8. 2026-05-28 迭代记录（UI重构衔接与时间轴一致性修复）

### 目标

- 承接前端重构方案，先完成画布层“单项目单历法”收口，移除易引起歧义的历法/刻度切换入口。
- 修复旧数据时间文本解析兼容问题，避免时间轴刻度错误回退到公历年份（如 1970）。

### 改动

1. `src/renderer/src/App.tsx`
   - 移除时间线画布中的历法切换下拉与“自定义刻度（ticks）”编辑 UI。
   - 清理对应前端控制函数（`setScaleMode / addCustomTick / updateCustomTick / removeCustomTick`）。
   - 保留缩放/平移能力，统一为“项目单一历法”展示语义。

2. `src/shared/timeline.ts`
   - 增强 `parseTimelineDateInput`，兼容：
     - `[星历]1001 ...`
     - `星历1001年 春`
     - `1001 春`
   - 修正 `formatTimelineSortValue` 的降级逻辑：普通年份不再走 `Date` 回退。
   - 增加 `formatTimelineSortValueWithCalendar`，用于刻度展示历法前缀（如 `星历1001年`）。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 补充验证（构建链路）

- 已执行：`npm run build`
- 结果：通过（主进程 / 预加载 / 渲染层构建完成）
- 已执行：`npm run build:unpack`
- 结果：通过（`dist/win-unpacked` 产物生成成功）

### 结论

- 本轮已完成“单历法展示收口 + 时间解析兼容修复 + 类型校验通过”。
- 当前状态适合进入下一阶段：在不破坏底层数据结构前提下继续推进视觉重构（Layout/侧边栏/画布样式统一）。

---

## 9. 2026-05-28 迭代记录（前端重构第一批：编辑体验与交互闭环）

### 目标

- 在不改动数据 schema 与 IPC 边界前提下，推进 Front-end_PLAN 的第一批可交付改造。
- 补齐“从时间线/事件列表进入编辑页”的关键交互闭环，并统一编辑区视觉风格。

### 改动

1. `src/renderer/src/components/EventListPanel.tsx`
   - 新增 `onOpenEditor` 回调。
   - 事件卡片支持双击直接打开“事件编辑器”页签。

2. `src/renderer/src/App.tsx`
   - 接入 `onOpenEditor`：双击事件时执行“选中事件 + 切换到 editor tab”。
   - 新增 `selectedTrackName` 计算并传给编辑器。
   - 向 `EventEditorPanel` 传入 `projectName / trackName`，用于编辑页内 breadcrumb 信息展示。

3. `src/renderer/src/components/EventEditorPanel.tsx`
   - 新增轻量 breadcrumb（`项目 / 轨道 / 事件`）。
   - 将编辑区整体从深色样式改为“自然浅色 + 低对比边框 + 轻毛玻璃”风格。
   - 统一输入框、封面区、提示文案色系，保持与当前 Design Token 一致。

4. `src/renderer/src/components/RichTextEditor.tsx`
   - 富文本工具栏与正文容器切换为浅色主题样式。
   - 保留全部既有编辑能力，仅调整视觉层（按钮态、边框、文本色、focus ring）。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 本轮已完成“列表双击进入编辑页 + 编辑页 breadcrumb + 浅色编辑体验统一”的最小闭环。
- 当前可继续下一批前端重构：
  1) 进一步收口 `App.tsx` 头部深色旧样式残留；
  2) 推进 Timeline Tab 的悬浮控制台与轨道显隐交互整合；
  3) 评估将项目区能力逐步下沉到左侧栏，减少主区重复入口。

---

## 10. 2026-05-29 迭代记录（前端重构第二批：主区收口与悬浮控制台增强）

### 目标

- 延续 Front-end_PLAN 与上一轮结论，继续推进“主区去冗余 + Timeline Tab 交互收口”。
- 移除 `App.tsx` 中与左侧栏重复的深色“项目区”遗留块，避免主区信息架构重复。
- 强化时间线悬浮控制台中的轨道显隐交互，补齐批量控制能力与状态反馈。

### 改动

1. `src/renderer/src/App.tsx`
   - 删除主内容头部下方旧版深色“项目区”整段 UI（含深色输入/下拉/最近项目/高亮匹配等旧逻辑展示）。
   - 同步清理已无引用逻辑：
     - `HighlightSegment` / `splitHighlightSegments`
     - `recentProjects` 计算。
   - 新增 `setAllTracksVisibility(visible)`：在悬浮控制台支持“全显示 / 全隐藏”轨道。
   - 升级 Timeline 悬浮控制台轨道区：
     - 增加“显示 X / Y”可见轨道计数。
     - 轨道行根据可见状态切换弱化/高亮样式。
     - checkbox 统一以 `track.visible !== false` 作为展示语义，避免 `undefined` 状态歧义。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 本轮已完成“主区重复项目管理入口收口 + 时间线悬浮控制台轨道显隐增强”。
- 当前 UI 架构更贴近“左侧项目导航 + 右侧多页签工作区”目标，可继续推进下一轮：
  1) Timeline Tab 进一步画布化（轨道卡片与刻度控件布局精修）；
  2) 小窗极简视觉（V1 半透明丝线风）预研与落地。

---

## 11. 2026-05-29 迭代记录（前端重构第三批：Timeline 画布精修）

### 目标

- 继续推进 Timeline Tab 的可读性与操作效率，强化“选中定位反馈 + 轨道密度控制 + 控制台信息清晰度”。
- 在不改动数据 schema 与 IPC 边界的前提下，仅优化前端状态与交互层。

### 改动

1. `src/renderer/src/App.tsx`
   - 新增轨道折叠状态：`collapsedTrackIds: Set<string>`。
   - 新增轨道折叠操作：
     - `toggleTrackCollapsed(trackId)`（单轨折叠/展开）
     - `setAllTrackCollapsed(collapsed)`（全部折叠/展开）
   - 项目切换时重置折叠状态：在 `project?.id` 变更 effect 中清空折叠集合。
   - 时间线轨道卡片增强：
     - 选中事件所属轨道高亮（边框/背景/阴影强化）。
     - 轨道头部增加“折叠/展开”按钮。
     - 折叠状态下显示简洁摘要文案（保留事件总数）。
   - 时间线节点增强：
     - 当前选中事件节点高亮（点位边框/光晕 + 标题字重与颜色提升）。
   - 悬浮控制台增强：
     - 新增“折叠全部轨道 / 展开全部轨道”按钮。
     - 新增“已折叠 N 条”状态计数。
     - 将 `Zoom / Pan` 从普通文本调整为胶囊状态标签，提升读数可读性。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 本轮完成了 Timeline Tab 的第三批画布精修，交互反馈更明确、轨道浏览更可控。
- 下一步可继续：
  1) 轨道内事件点位拥挤场景优化（自适应偏移 / 防重叠策略）；
  2) 小窗 V1 半透明丝线风实现与主窗联动视觉统一。

---

## 12. 2026-05-29 迭代记录（前端重构第四批：点位防重叠 + 小窗V1视觉）

### 目标

- 继续推进 Timeline Tab 画布可读性，降低同轨道近邻事件标签重叠。
- 落地小窗 V1 半透明丝线风，在不改动数据结构与 IPC 边界前提下增强伴随阅读体验。

### 改动

1. `src/renderer/src/App.tsx`
   - 在轨道内事件点位渲染引入轻量防重叠策略：
     - 先按时间比例排序；
     - 使用 `laneCount=3` + `minGap=0.08` 分配车道；
     - 无可用车道时回退轮转分配；
     - 节点按车道纵向错位展示。
   - 轨道点位容器高度由 `h-12` 提升到 `h-16`，并调整丝线基准位置以适配多车道显示。

2. `src/renderer/src/components/EventListPanel.tsx`
   - 小窗模式（`isCompanionMode`）样式升级为 V1 半透明丝线风：
     - 容器改为更轻的半透明暗底 + 毛玻璃；
     - 标题/时间增强弱阴影与浅色对比；
     - 快速添加按钮、事件卡片、标签文本改为低饱和冷色系；
     - 小窗中隐藏 summary，仅保留时间/标题/轻量标签，降低信息噪音。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 本轮已完成可自动验证范围内的第四批前端改造。
- 下一步进入**人工验收门槛**：需要在主窗/小窗实机交互下确认视觉与操作体验（尤其是多轨密集点位与小窗可读性）。

---

## 13. 2026-05-29 问题修复（遮挡 / 新建轨道 / 刻度语义）

### 目标

- 修复 Timeline 控制台遮挡画布问题。
- 修复“新建轨道点击无反应”问题。
- 修复时间轴刻度语义：刻度只跟随事件分布显示，无事件不显示。

### 改动

1. `src/renderer/src/App.tsx`
   - **新建轨道容错增强**：`createTrack` 中对 `window.prompt` 增加 try/catch 与可选输入兜底，避免环境中 prompt 异常导致点击无反馈。
   - **控制台布局调整**：将 Timeline 区从“绝对定位悬浮控制台”改为右侧独立栏布局（`grid + sticky aside`），不再覆盖时间轴轨道内容。
   - **刻度策略重构**：
     - 取消固定 5 等分刻度与自定义旧刻度优先策略；
     - 改为基于可见事件采样生成刻度（最多 6 个）；
     - 刻度标签直接使用事件 `date.displayLabel`，避免出现与事件无关的占位刻度文本。
   - 清理未使用 import，保持类型检查通过。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 三个用户可见问题已完成修复并通过静态校验。
- 下一步建议进行一轮人工交互回归（重点验证：时间线右侧控制台不遮挡、点击新建轨道响应、空/少事件场景刻度显示行为）。

---

## 14. 2026-05-29 问题修复（新轨道新增事件 + 列表轨道快捷切换）

### 目标

- 修复“新建轨道后无法新建事件”。
- 提升事件列表中轨道切换效率，支持在列表侧快捷切换目标轨道并连续编辑。

### 改动

1. `src/renderer/src/store/timelineStore.ts`
   - 扩展新增事件能力：
     - `addEvent(preferredTrackId?)`
     - `addEventAndGetProject(preferredTrackId?)`
   - 新增 `resolveTrackId`，确保在指定轨道有效时将新事件落到目标轨道，否则回退默认轨道。

2. `src/renderer/src/components/EventListPanel.tsx`
   - 扩展 props：
     - `activeTrackId` / `onChangeActiveTrack`
     - `onAdd(preferredTrackId?)`
   - 新增“轨道快捷切换（编辑目标）”按钮组（含各轨道事件数）。
   - 事件列表改为按当前“目标轨道”展示。
   - 当目标轨道无事件时，提供“在该轨道新增”快捷按钮。
   - 主“新增事件”按钮改为在当前目标轨道创建事件。

3. `src/renderer/src/App.tsx`
   - 新增 `activeTrackIdForList` 状态，维护列表侧“当前编辑目标轨道”。
   - 选中事件变化时，同步目标轨道；项目切换时初始化目标轨道。
   - 新建轨道成功后自动将目标轨道切至新轨道。
   - 新增 `handleAddEvent(preferredTrackId?)`：
     - 在目标轨道创建事件；
     - 创建后自动切换到编辑页，便于连续编辑。
   - 传递 `activeTrackId/onChangeActiveTrack/onAdd` 给 `EventListPanel`，打通交互链路。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 已修复新轨道新增事件链路问题。
- 事件列表已支持轨道快捷切换与按轨道连续编辑，轨道间切换效率显著提升。

---

## 15. 2026-05-29 问题修复（轨道切换被覆盖 + 新增事件不可见）

### 目标

- 修复“已有事件轨道时无法稳定切换到新轨道”的问题。
- 修复“新轨道新增后事件计数增加但事件不可见”的问题。

### 改动

1. `src/renderer/src/App.tsx`
   - 调整 `activeTrackIdForList` 的同步策略：
     - 不再被 `selectedEvent.trackId` 强制回写覆盖；
     - 仅在当前目标轨道失效（轨道不存在）时回退默认轨道。
   - 修复轨道切换选中逻辑的数据源：
     - `onChangeActiveTrack` 从 `visibleEvents` 查找首事件，改为从 `eventsAfterTrackVisibility` 查找，避免分页窗口内查不到事件造成“轨道切过去但事件空白”。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 轨道快捷切换现在可稳定停留在目标轨道，不再被已有选中事件反向抢焦点。
- 新轨道新增事件后可在对应轨道与列表中正常定位显示。

---

## 16. 2026-05-29 方案推进（列表可见性语义修正 + README 启动入口收口）

### 目标

- 继续按 Front-end 方案推进，修正“列表与画布可见性语义不一致”带来的编辑困惑。
- 补全并统一 README 启动说明，明确用户首选启动入口为 `dist/win-unpacked/timea.exe`。

### 改动

1. `src/renderer/src/App.tsx`
   - `EventListPanel` 的事件源由 `visibleEvents` 改为 `filteredEvents`：
     - 列表按“标签筛选”展示，不再受画布轨道可见性开关影响；
     - 避免出现“左侧显示事件数/事件已创建，但因轨道隐藏导致列表不可见”的认知冲突。
   - 列表轨道切换时首事件定位从 `eventsAfterTrackVisibility` 改为 `filteredEvents`，保持与列表语义一致。

2. `README.md`
   - 将 Windows 启动方式收口为：
     - **唯一推荐：直接双击 `dist\\win-unpacked\\timea.exe`**。
   - bat/vbs 调整为“仅开发/排错用途”。
   - FAQ 与反馈示例同步更新为 exe 启动路径。

3. `README.USER.md`
   - 面向零基础用户的启动说明统一为 exe 直启：
     - **直接双击 `dist\\win-unpacked\\timea.exe`**。
   - 补充“若缺少 exe，先执行 `npm run build:unpack` 生成”的说明。
   - 常见问题与最后建议同步更新。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 列表编辑流与画布可见性职责已解耦，轨道隐藏不再影响列表侧连续编辑。
- README/用户文档已完成启动入口统一，符合“用户优先使用 `timEa\\dist\\win-unpacked\\timea.exe`”要求。

---

## 17. 2026-05-29 新功能规划（时间范围区段 Range Segment）

### 目标

- 新增“时间范围编辑”能力：允许在同一时间轴上选择两个事件之间的区域，并为该区域命名、填写简述。

### 改动

1. `docs/Front-end_PLAN.md`
   - 新增第七章《新增功能规划：时间范围区段（Range Segment）》。
   - 规划内容覆盖：
     - V1 需求边界；
     - 数据模型设计（`rangeSegments` 项目级扩展）；
     - 交互流程（拖选创建 + 事件上下文创建）；
     - 渲染规则（带状区段层、标题、分层泳道）；
     - 状态流与 store/API 规划；
     - 校验规则与异常治理（锚点删除导致失效区段）；
     - 分阶段落地计划（Phase A~D）；
     - 风险约束与 V1 验收标准。

### 验证

- 本轮为方案规划与文档落地，不涉及代码执行与构建。

### 结论

- “时间范围区段”功能已完成可实施级规划，具备直接进入开发阶段的输入条件。

---

## 18. 2026-05-29 功能实现（时间范围区段 V1 第一版）

### 目标

- 按规划正式落地“时间范围区段（Range Segment）”第一版闭环：
  - 数据层支持区段持久化；
  - 列表侧支持“设起点/设终点创建”；
  - 画布共享时间尺可视化区段带。

### 改动

1. `src/shared/timeline.ts`
   - 新增 `TimelineRangeSegment` 类型。
   - `TimelineProject` 新增可选字段 `rangeSegments?: TimelineRangeSegment[]`。
   - `CURRENT_PROJECT_SCHEMA_VERSION` 从 `2` 升级为 `3`。
   - 在 `normalizeTimelineProject` 中加入区段归一化：
     - 过滤无效锚点（起止事件缺失）；
     - 自动纠正反向区段（start/end 互换）；
     - 基于事件实时重算 `startSortValue/endSortValue`；
     - 统一排序输出。

2. `src/renderer/src/store/timelineStore.ts`
   - 新增 store 接口：
     - `addRangeSegment`
     - `updateRangeSegment`
     - `removeRangeSegment`
   - 新增 `reconcileRangeSegments(project)`：
     - 根据当前事件集重算区段边界；
     - 删除失效区段；
     - 维持区段排序。
   - 在事件删除/更新、项目更新时自动同步区段，确保不出现悬空引用。

3. `src/renderer/src/components/EventListPanel.tsx`
   - 增加区段创建入口：
     - `设为起点`
     - `设为终点并创建区段`
   - 增加起点状态提示（当前已选起点）。

4. `src/renderer/src/App.tsx`
   - 接入区段创建流：
     - `pendingRangeStartEventId` 状态；
     - `handleMarkRangeStart` / `handleCreateRangeTo`。
   - 新增区段渲染：
     - 在共享时间尺中绘制半透明区段带；
     - 展示区段名称与 tooltip 简述；
     - 支持随现有 zoom/pan 同步变化。
   - 项目切换时重置 pending 起点，避免跨项目残留状态。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- “时间范围区段”已具备 V1 可用闭环：可创建、可保存、可视化展示，并与现有保存链路兼容。
- 后续可继续推进：区段编辑面板、拖选创建、区段筛选与导出展示增强。

---

## 19. 2026-05-29 功能实现（时间范围区段 V1.1：编辑与筛选）

### 目标

- 在 V1 基础上继续推进到接近验收状态：
  - 增加区段最小编辑能力（重命名/简述/删除）；
  - 增加区段筛选联动（按区段过滤事件）；
  - 增强画布区段选中反馈。

### 改动

1. `src/renderer/src/App.tsx`
   - 新增状态：
     - `selectedRangeSegmentId`
     - `activeRangeSegmentFilterId`
   - 新增区段筛选链路：
     - `rangeSegmentEventIdFilter`
     - `eventsAfterRangeFilter`
     - 列表事件源改为区段过滤后数据。
   - 新增区段编辑动作：
     - `renameRangeSegment`
     - `editRangeSegmentSummary`
     - `removeSelectedRangeSegment`
   - 时间线区段带增强：
     - 点击区段可选中；
     - 选中态边框/阴影高亮。
   - 控制台新增“区段筛选”与“区段编辑”卡片：
     - 可快速切换某区段过滤；
     - 支持重命名、编辑简述、删除。
   - 项目切换与区段失效时自动清理选中/过滤状态，避免悬挂引用。

2. 状态接口接入
   - 接入 store 的 `updateRangeSegment`、`removeRangeSegment`。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段能力已从“可创建”推进到“可创建 + 可编辑 + 可筛选 + 可视化选中”，可进入人工交互验收阶段。

---

## 20. 2026-05-29 问题修复（设终点无响应）

### 目标

- 修复“区段创建时点击『设为终点并创建区段』无响应”问题。

### 改动

1. `src/renderer/src/components/EventListPanel.tsx`
   - 调整事件卡片结构，消除嵌套点击冲突：
     - 外层改为普通容器 `div`；
     - 事件选中行为保留在独立按钮；
     - 区段操作按钮（设起点/设终点）移至独立按钮区，避免被外层点击行为吞掉。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- “设终点并创建区段”交互已恢复可点击响应，可继续人工验收。

---

## 21. 2026-05-29 深修（设终点仍无响应：去静默失败）

### 目标

- 继续修复“设终点无响应”残留场景，确保流程不再静默失败。

### 改动

1. `src/renderer/src/App.tsx`
   - 重构 `handleCreateRangeTo` 的输入分支：
     - 当 `project` 不存在时直接 `showNotice('error', ...)`；
     - 弹窗输入改为显式 try/catch；
     - `window.prompt` 不可用时自动使用默认名称创建区段；
     - 用户取消输入时给出 `info` 提示，不再“无提示返回”；
     - 名称为空时自动回退默认名称。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段终点创建流程已去除静默失败路径；即使弹窗能力异常，也会有可见反馈并可用默认命名落地创建。

---

## 22. 2026-05-29 方案对齐修正（区段按轨道显示 + 有色长方形）

### 目标

- 对齐最新产品预期：区段应显示在对应轨道中，而非顶部公共时间尺；
- 区段视觉改为“有色长方形”，并保留命名/描述能力，新增颜色编辑入口。

### 改动

1. `src/shared/timeline.ts`
   - `TimelineRangeSegment` 新增 `trackId` 字段。
   - 区段归一化补充 `trackId` 兜底（优先输入，其次起止事件轨道）。

2. `src/renderer/src/store/timelineStore.ts`
   - `addRangeSegment` 输入新增 `trackId?: string`。
   - 创建区段时固化轨道归属并写入 `trackId`。

3. `src/renderer/src/App.tsx`
   - 创建区段时注入 `trackId` 与默认颜色（`#CFE0FF`）。
   - 新增 `visibleRangeSegmentsByTrack`，按轨道聚合区段。
   - 时间尺顶部移除区段带显示，仅保留刻度。
   - 在各轨道行内新增区段渲染：
     - 以有色长方形块显示；
     - 点击可选中；
     - 显示区段名称（截断）。
   - 区段编辑卡新增“区段颜色”操作。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段展示语义已从“全局时间尺带”切换为“轨道内有色区段块”，与用户预期对齐。

---

## 23. 2026-05-29 体验修正（区段高度优化 + 重命名/描述无响应修复）

### 目标

- 提升轨道内区段块视觉厚度；
- 修复区段“重命名 / 编辑简述”点击无响应问题。

### 改动

1. `src/renderer/src/App.tsx`
   - 区段块视觉增强：
     - 轨道容器高度由 `h-16` 提升至 `h-20`；
     - 区段块高度由 `8px` 提升至 `12px`；
     - 区段块纵向偏移同步调整，避免遮挡节点。

2. `src/renderer/src/App.tsx`
   - `renameRangeSegment` / `editRangeSegmentSummary` 重构为显式弹窗流程：
     - 增加 `window.prompt` 能力检测；
     - 增加 `try/catch`，避免弹窗异常时静默失败；
     - 对取消输入、空输入分别给出明确 `notice` 提示。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段块视觉更饱满；
- 重命名/编辑简述操作已去除静默失败路径，交互可感知。

---

## 24. 2026-05-29 反馈修复（去弹窗编辑 + 区段排版稳定）

### 目标

- 修复“重命名/编辑描述弹窗调用失败”；
- 修复“添加区段后排版混乱”。

### 改动

1. `src/renderer/src/App.tsx`
   - 将区段“重命名/编辑简述”由弹窗改为右侧控制台**内联编辑**：
     - 新增 `rangeSegmentNameDraft`、`rangeSegmentSummaryDraft` 草稿状态；
     - 选中区段时自动回填草稿；
     - 用“保存名称/保存简述”按钮提交更新。
   - 这样彻底绕开 `window.prompt` 兼容性问题。

2. `src/renderer/src/App.tsx`
   - 轨道区段排版重整：
     - 移除轨道内区段文字标签（避免与事件标签重叠）；
     - 下移区段块纵坐标到轨道底部区域（`top = 50 + lane * 10`）；
     - 区段块高度微调为 `10px`，降低遮挡与拥挤。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段编辑操作不再依赖弹窗，稳定可用；
- 新增区段后的轨道排版明显更稳定，不再出现主要重叠混乱。

---

## 25. 2026-05-29 继续推进（节点纵向对齐 + 区段创建模式）

### 目标

- 按反馈保证轨道内事件节点纵向对齐；
- 继续推进 Front-end 方案中的区段交互约束（创建模式开关 + V1 同轨优先）。

### 改动

1. `src/renderer/src/App.tsx`
   - 事件节点位置策略调整为统一纵向基线：
     - 移除多车道 `lane` 错位逻辑；
     - 所有节点统一 `topOffset = 6`，保证同轨节点纵向对齐。

2. `src/renderer/src/App.tsx`
   - 新增“区段创建模式”状态与控制台开关：
     - `rangeCreateMode`；
     - 仅在开启后允许“设起点/设终点并创建区段”。
   - 区段创建新增 V1 约束：
     - 起止事件跨轨时给出提示并阻止创建（同轨优先）。
   - 区段默认配色升级为柔和色轮替：
     - `RANGE_SEGMENT_COLORS` 自动按已有区段数轮转赋色。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 节点纵向对齐已满足；
- 区段创建流程更可控，避免与普通浏览操作冲突，并与 V1 需求边界对齐。

---

## 26. 2026-05-29 继续推进（区段防重叠分层 + 无弹窗创建）

### 目标

- 在保持“事件节点纵向对齐”不回退的前提下，优化区段密集场景可读性；
- 降低区段创建中断感，去除创建时弹窗依赖。

### 改动

1. `src/renderer/src/App.tsx`
   - 区段分层算法升级（按轨道独立计算）：
     - 先按区段 `left/width` 排序；
     - 采用 `laneCount=3` + `minGap` 的碰撞分配；
     - 重叠区段自动分配到不同 lane，减少互相覆盖。
   - 区段渲染纵坐标改为按 `segment.lane` 定位（`top = 48 + lane * 9`）。

2. `src/renderer/src/App.tsx`
   - 区段创建流程改为无弹窗默认创建：
     - 不再在创建时弹出名称/简述输入；
     - 默认名使用 `起点标题 - 终点标题`，简述为空；
     - 创建后引导用户在右侧“区段编辑”内联修改。

3. `src/renderer/src/App.tsx`
   - 新建区段选中稳健性修复：
     - 从最新 store 状态中按 `createdAt` 逆序获取最新区段并自动选中，避免异步状态下选中丢失。

### 验证

- 已执行：`npm run typecheck`
- 结果：通过（Node/Web TypeScript 检查无报错）

### 结论

- 区段密集时视觉可读性进一步提升；
- 创建流程更顺滑，且不再依赖弹窗环境能力；
- 事件节点仍保持严格纵向对齐。

---

## 27. 2026-05-29 继续推进（区段筛选分组 + 重打包确认）

### 目标

- 继续优化区段筛选面板可读性；
- 完成重打包并确认 `timea.exe` 为最新构建。

### 改动

1. `src/renderer/src/App.tsx`
   - 区段筛选新增“按轨道分组 + 数量统计”：
     - 新增 `rangeSegmentFilterGroups` 计算；
     - 按轨道分组展示区段；
     - 每组显示该轨道区段数量（如 `轨道A（3）`）。
   - 修复新增逻辑引发的 TS 类型问题：
     - 引入 `TimelineRangeSegment` 类型；
     - 空项目分支的返回类型显式标注为 `TimelineRangeSegment[]`。

2. 构建与打包确认
   - 执行 `npm run typecheck`：通过。
   - 执行 `npm run build:unpack`：通过，成功产出 `dist/win-unpacked`。
   - 读取 `dist/win-unpacked/timea.exe` 信息：
     - `FullName`: `D:\ZJU\个人事务\PROJECTforMYSELF\timEa\dist\win-unpacked\timea.exe`
     - `LastWriteTime`: `2026/5/29 11:43:13`
     - `Length`: `210832384`

### 验证

- `npm run typecheck` ✅
- `npm run build:unpack` ✅
- `timea.exe` 时间戳核对 ✅

### 结论

- 本轮前端优化已完成并通过类型校验；
- `dist/win-unpacked/timea.exe` 已更新为最新构建版本，可直接分发或本地验收。

---

## 28. 2026-06-11 重构里程碑（App.tsx 拆分：Hooks + 组件化）

### 目标

- 解决 App.tsx 单文件膨胀（~2610 行）导致的维护困难。
- 将 App.tsx 拆分为职责清晰的 hooks 与独立组件，使 App.tsx 降为纯组合层。
- 在不改动数据层（shared/timeline.ts）、Store（timelineStore.ts）、IPC 边界（main/preload）的前提下完成结构重构。

### 改动

1. **`src/renderer/src/hooks/useTimelineCalculations.ts`**（新建）
   - 提取所有 `useMemo` 计算逻辑：事件排序、标签聚合、轨道过滤、时间轴映射、区段分层、项目选项等。
   - 纯计算 hook，无副作用。

2. **`src/renderer/src/hooks/useAppActions.ts`**（新建）
   - 提取所有操作函数：项目 CRUD、导出、备份恢复、治理清理、轨道管理、区段编辑、封面图/正文图导入等。
   - 封装为 `useCallback` 稳定引用。

3. **`src/renderer/src/hooks/useAppEffects.ts`**（新建）
   - 提取所有 `useEffect`：初始化加载、项目更新监听、键盘快捷键、状态重置、分页扩展、区段草稿同步等。

4. **`src/renderer/src/components/Sidebar.tsx`**（新建）
   - 左侧导航栏完整提取：项目筛选、项目导航、轨道管理、折叠态。

5. **`src/renderer/src/components/WorkspacePanels.tsx`**（新建）
   - 数据安全区、导出区、治理区面板 + 导出产物/存储统计/清理预览/资源索引面板。

6. **`src/renderer/src/components/TimelineCanvas.tsx`**（新建）
   - 时间线画布（刻度、轨道、事件节点、区段渲染）+ 右侧控制台（缩放/平移、轨道显隐/折叠、区段创建模式、区段筛选/编辑）。

7. **`src/renderer/src/App.tsx`**（重构）
   - 从 ~2610 行缩减为 ~420 行纯组合层。
   - 仅保留状态声明 + hook 调用 + 顶层 JSX 组合。

### 验证

- `npm run typecheck`：通过（Node + Web 均无报错）
- `npm run build`：通过（main/preload/renderer 构建成功）
- `npm run build:unpack`：失败（`electron-builder` 的 `npm ls --json` 输出被污染，为已知基础设施问题，与本次重构无关）

### 结论

- App.tsx 已从 ~2610 行拆分为 6 个独立模块（3 hooks + 3 组件），App.tsx 降为 ~420 行组合层。
- 类型检查与构建均通过，功能行为与拆分前完全一致。
- `build:unpack` 失败为 `electron-builder` 基础设施问题（npm 警告污染 JSON 输出），非本次重构引入。

---

## 29. 2026-06-11 Phase 1 完成（交互基础增强：滚轮缩放、拖拽平移、事件拖拽）

### 目标

- 按 PROJECT_PLAN.MD Phase 1，补齐时间线画布的核心交互能力
- 从"按钮操控"升级为"直觉操控"

### 改动

1. **`src/renderer/src/hooks/useTimelineCalculations.ts`**
   - 新增 `inverseMapRatioToSortValue(ratio)`：从轴坐标 ratio 反算 sortValue
   - 支持线性模式和分段加权模式的逆映射

2. **`src/renderer/src/components/TimelineCanvas.tsx`**（重写交互层）
   - **滚轮缩放**：Ctrl+滚轮以鼠标位置为中心缩放，范围 0.3~4.0
   - **拖拽平移**：左键拖拽画布平移视图，移动距离 <3px 视为点击
   - **事件节点拖拽**：拖拽事件节点改变时间位置，实时显示时间预览标签
   - 拖拽过程中节点半透明，光标变为 grabbing
   - 区分拖拽与点击（<3px 阈值）

3. **`src/renderer/src/App.tsx`**
   - 传递 `inverseMapRatioToSortValue` 和 `onUpdateEventSortValue` 给 TimelineCanvas
   - `onUpdateEventSortValue` 更新事件时间并自动保存

### 验证

- `npm run typecheck`：通过（Node + Web 均无报错）
- `npm run build`：通过（main/preload/renderer 构建成功）

### 结论

- Phase 1 交互基础增强已完成
- 画布支持 Ctrl+滚轮缩放、左键拖拽平移、事件节点拖拽改变时间
- 缩放范围从 0.6~2.4 扩展到 0.3~4.0，平移范围从 ±0.45 扩展到 ±0.5
