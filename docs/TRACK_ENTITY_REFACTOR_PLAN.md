# Track 实体化改造方案（执行前确认稿）

> 创建时间：2026-05-27  
> 目标：在继续 `Front-end_PLAN` 前，先完成“UI 回滚 + Track 新实体建模”方案确认。  
> 状态：**待确认，未执行代码改动**。

---

## 1. 背景与目标

当前模型为 `Project -> Event`，缺失独立 `Track`。  
后续要落地多轨时间线画布（Front-end_PLAN 第三部分），若继续“动态生成轨道”，会限制轨道级排序、样式、可见性、治理与扩展。

因此本轮选择：**引入 Track 新实体（Project -> Track -> Event）**。

---

## 2. 执行总原则（红线）

1. 不破坏既有 IPC 边界（Renderer 不直连 Node）。
2. 保持数据可读、可迁移、可恢复（必须有迁移和回滚路径）。
3. 导出/备份/恢复链路保持兼容（老数据可读，新数据可回退）。
4. 分阶段推进：**先回滚 UI 到稳定基线，再做数据层实体化，再恢复新 UI 迭代**。

---

## 3. 先回滚范围（为了降低耦合风险）

> 说明：仅回滚本轮“实验性 Layout 视觉重构”，不回滚历史稳定功能。

### 3.1 回滚对象

- `src/renderer/src/App.tsx`
- `src/renderer/src/components/EventListPanel.tsx`
- `src/renderer/src/components/EventEditorPanel.tsx`
- `src/renderer/src/assets/main.css`

### 3.2 回滚方式

- 使用已生成的 `.bak` 文件原地恢复。
- 回滚后执行：`npm run typecheck`。
- 通过后再进入 Track 实体化开发。

---

## 4. Track 实体化设计（目标模型）

## 4.1 数据模型（目标）

```ts
type TimelineProject = {
  id: string
  name: string
  // ...existing fields
  tracks: TimelineTrack[]
  events: TimelineEvent[] // 过渡期保留，最终可降级为兼容字段
}

type TimelineTrack = {
  id: string
  name: string
  order: number
  color?: string
  visible: boolean
  createdAt: number
  updatedAt: number
}

type TimelineEvent = {
  id: string
  trackId: string
  // ...existing fields
}
```

## 4.2 schema 版本策略

- 升级到 `schemaVersion = 2`。
- 迁移规则：
  - 旧 `Project -> Event` 自动生成默认轨道（如 `主轨道`）。
  - 所有历史事件写入 `trackId = defaultTrack.id`。
  - 若可从标签推断轨道（可选策略），仅作为可配置增强，不做强制迁移逻辑。

---

## 5. 迁移与回滚策略

## 5.1 正向迁移

1. 读取 v1 项目。
2. 生成默认 track。
3. 给所有 event 注入 `trackId`。
4. 写入 `schemaVersion=2`。
5. 保留最小兼容字段以支持旧导出格式读取。

## 5.2 回滚策略

1. 保留迁移前自动快照。
2. 提供 v2 -> v1 的降级导出（将多 track 事件扁平化为 event 列表）。
3. 当发现阻断问题时可“一键恢复最新自动快照”。

---

## 6. 模块级实施顺序（建议）

1. **Shared 类型层**：新增 `TimelineTrack`、扩展 `TimelineEvent.trackId`、升级 schema 类型。
2. **Main 数据层**：
   - 迁移器（v1 -> v2）
   - 读写与默认值修复
   - 导出/导入/备份兼容
3. **Preload / IPC 契约**：新增 Track CRUD 接口（创建/重命名/排序/显隐）。
4. **Renderer Store**：状态结构由“单 event 列表”升级为“按 track 组织 + 兼容扁平查询”。
5. **UI 恢复推进**：在 Track 真实实体基础上继续 Front-end_PLAN（多轨画布、共享时间尺、轨道显隐）。

---

## 7. 与 Front-end_PLAN 的衔接点

有了 Track 实体后，可直接支撑：

- 左侧“项目 -> 轨道”层级导航（非伪分组）
- 右侧多轨画布（按 `track.order` 排列）
- 轨道级显示/隐藏、颜色、排序
- 后续过滤器与视图状态持久化

---

## 8. 验收标准

1. 老项目可无损打开（自动迁移到 v2）。
2. 新建项目默认包含至少一个 Track。
3. 事件必须归属 Track（`trackId` 非空）。
4. 导出/导入/备份/恢复链路通过。
5. `npm run typecheck` 与关键流程手工验收通过。

---

## 9. 本文档后的执行门槛

你确认后，我将按以下顺序执行：

1. 先回滚本轮 UI 改动到稳定基线；
2. 开始 Track 实体化（schema v2 + 迁移 + IPC + Store）；
3. 通过最小验证后，再回到 Front-end_PLAN 的多轨界面重构。
