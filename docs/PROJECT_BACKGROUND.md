# timEa 项目背景与需求文档

> 最后更新：2026-06-12
> 版本：v0.1.2
> 文档性质：项目总纲，所有开发工作以此为准

---

## 1. 项目概述

**timEa**（双窗时间线编辑器）是一款基于 Electron 的桌面端应用程序，面向写作者、世界观构建者和项目管理者，用于创建、可视化和编辑叙事性时间线。

### 1.1 核心定位

- **双窗协同**：主窗口用于全功能编辑，伴侣小窗（always-on-top）用于伴随式阅读/写作
- **多项目工作区**：支持独立的多项目管理，数据隔离
- **多轨时间线**：每个项目可包含多个轨道（故事线/角色弧），每个轨道有独立的事件序列
- **自定义时间刻度**：支持公历、虚构历法、自定义加权分段
- **时间范围区段**：支持在两个事件之间定义时间段，表达"时代/章节/战争时期"等叙事结构

### 1.2 设计哲学

**"自然人文极简风 (Natural Humanist Minimalism)"**

- 暖米色/羊皮纸背景 `bg-[#F9F8F5]`
- 毛玻璃效果卡片 `bg-white/60 backdrop-blur-md`
- 自然弥散阴影 `shadow-[0_8px_30px_rgb(0,0,0,0.04)]`
- 低饱和自然色点缀（鼠尾草绿 `#A3BCA9`、雾霾蓝 `#A5B4CD`、淡陶红 `#DFA89B`）
- 大圆角卡片 `rounded-2xl`
- 极细丝线（1-2px）连接事件节点

---

## 2. 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 桌面壳 | Electron 39 | 双窗口支持，IPC 通信 |
| 构建 | electron-vite 5 + Vite 7 | 开发热更新，生产打包 |
| 前端 | React 18 + TypeScript 5.9 | 类型安全的组件化 UI |
| 样式 | Tailwind CSS 3 | 工具类优先，毛玻璃/阴影效果 |
| 状态管理 | Zustand | 轻量级 React 状态管理 |
| 富文本 | TipTap | 链接、引用、代码块、表格、图片 |
| 持久化 | electron-store | JSON 文件本地存储 |
| 打包 | electron-builder | NSIS (Win) / DMG (Mac) / AppImage (Linux) |

---

## 3. 架构设计

### 3.1 四层架构

```
┌─────────────────────────────────────────────────────┐
│  Main Process  (src/main/index.ts)                   │
│  - 窗口管理（主窗 + 伴侣窗）                          │
│  - 文件 I/O、导出（JSON/HTML/MD/ZIP）                 │
│  - ~30 个 IPC Handler（timeline:* 前缀）              │
│  - 资源治理（SHA-256 去重、清理、统计）                 │
│  - 自动快照（每次保存，最多保留 20 份）                 │
├─────────────────────────────────────────────────────┤
│  Preload  (src/preload/index.ts)                     │
│  - contextBridge 暴露 window.api（TimelineApi）       │
│  - Renderer 永不直接访问 Node API                     │
├─────────────────────────────────────────────────────┤
│  Shared  (src/shared/timeline.ts)                    │
│  - 全部类型定义（Project/Event/Track/Segment/...）     │
│  - 归一化函数 normalizeTimelineProject()              │
│  - 日期解析/格式化工具                                 │
│  - Schema 版本管理（当前 v3）                          │
├─────────────────────────────────────────────────────┤
│  Renderer  (src/renderer/src/)                       │
│  - App.tsx ~420行（组合层）                            │
│  - 3 个 Hooks: Calculations / Actions / Effects       │
│  - 5+ 个 Components: Sidebar / Canvas / Editor...     │
│  - Zustand Store（project / selectedEventId）          │
└─────────────────────────────────────────────────────┘
```

### 3.2 关键架构约束（红线）

1. **IPC 边界固定**：Renderer 不直连 Node，系统能力统一走 Main/Preload
2. **运行时目录策略**：开发态写项目目录 `runtime-data`；发布态写 `userData/runtime-data`
3. **导出策略**：导出目录 + manifest + ZIP 并存，便于审计与归档
4. **资源治理策略**：图片导入 hash 化，索引可落盘，清理先预览后执行
5. **Schema 兼容**：每次数据结构变更必须保留迁移和回滚路径

---

## 4. 数据模型

### 4.1 核心类型

```typescript
// 项目（顶层实体）
interface TimelineProject {
  id: string
  name: string
  schemaVersion: number          // 当前 v3
  isFictional: boolean
  timeScaleConfig?: TimelineTimeScaleConfig
  tracks: TimelineTrack[]
  events: TimelineEvent[]
  rangeSegments?: TimelineRangeSegment[]
}

// 轨道
interface TimelineTrack {
  id: string
  name: string
  order: number
  color?: string
  visible: boolean
  createdAt: number
  updatedAt: number
}

// 事件
interface TimelineEvent {
  id: string
  trackId: string
  sortValue: number              // 数值化时间戳，用于排序和轴映射
  date: {
    displayLabel: string         // 显示用时间文本
    // ...其他日期字段
  }
  title: string
  summary?: string
  content?: string               // HTML 格式富文本
  tags?: string[]
  coverImagePath?: string
  createdAt: number
  updatedAt: number
}

// 时间范围区段
interface TimelineRangeSegment {
  id: string
  name: string
  summary?: string
  startEventId: string
  endEventId: string
  startSortValue: number         // 派生字段，保存时写入
  endSortValue: number
  trackId: string
  color?: string
  createdAt: number
  updatedAt: number
}

// 时间刻度配置
interface TimelineTimeScaleConfig {
  mode: 'gregorian' | 'fictional' | 'custom'
  ticks?: TimelineCustomTick[]
  segments?: Array<{ start: number; end: number; weight: number }>
}
```

### 4.2 Schema 版本演进

| 版本 | 变更 | 迁移策略 |
|---|---|---|
| v1 | 初始版本 | - |
| v2 | 引入 TimelineTrack 实体 | 自动生成默认轨道，所有事件写入默认轨道 |
| v3 | 引入 TimelineRangeSegment | rangeSegments 默认 `[]`，归一化函数补齐 |

---

## 5. 功能需求清单

### 5.1 基础架构（已完成 4/4）

- [x] Schema 版本化与兼容读取
- [x] 归一化迁移函数
- [x] IPC 边界（Renderer ↔ Main 通信）
- [x] 运行时目录策略（开发态/发布态）

### 5.2 多项目管理（已完成）

- [x] 创建新项目
- [x] 切换项目
- [x] 重命名项目
- [x] 删除项目（最后一个项目不可删除）
- [x] 复制项目
- [x] 导入项目
- [x] 项目切换后导出目录联动清理

### 5.3 轨道管理（已完成）

- [x] 创建轨道
- [x] 重命名轨道
- [x] 删除轨道
- [x] 轨道显隐控制
- [x] 轨道排序
- [x] 轨道折叠/展开
- [x] 轨道颜色自定义

### 5.4 事件管理（已完成）

- [x] 事件增删改查
- [x] 事件归属轨道（trackId）
- [x] 事件标签筛选
- [x] 事件分页加载
- [x] 事件列表按轨道快捷切换
- [x] 封面图导入与管理
- [x] 正文图片插入（TipTap Image 扩展）

### 5.5 富文本编辑（已完成）

- [x] TipTap 富文本编辑器
- [x] 链接、引用、代码块、表格、图片扩展
- [x] 面包屑导航（项目 / 轨道 / 事件）
- [x] 浅色主题编辑器样式

### 5.6 时间线画布（部分完成）

#### 已完成

- [x] 共享时间尺（吸顶，毛玻璃背景）
- [x] 多轨道并行显示
- [x] 事件节点渲染（点位 + 标题）
- [x] 轨道可见性/折叠控制台
- [x] 基于事件采样的刻度生成
- [x] 事件节点纵向对齐
- [x] Ctrl+滚轮缩放（以鼠标位置为中心，范围 0.3~4.0）
- [x] 左键拖拽平移（移动距离 <3px 视为点击）
- [x] 事件节点拖拽改变时间位置（实时预览 + 回写 sortValue）

- [x] 事件节点卡片渲染（有封面图：2:1 缩略图+标题+概述+Tag；无封面图：纯文本卡片）
- [x] 丝线灵动效果（CSS linear-gradient 渐变，有事件处高亮）
- [x] 卡片交错排列（奇数行上、偶数行下）
- [x] 卡片悬停动效（微弱放大 scale 1.02 + 阴影增强）

### 5.7 时间范围区段（部分完成）

#### 已完成

- [x] 区段数据模型与持久化
- [x] 区段创建（设起点 → 设终点并创建）
- [x] 区段编辑（重命名/简述/颜色，内联编辑）
- [x] 区段删除
- [x] 区段可视化（轨道内有色长方形块）
- [x] 区段筛选（按区段过滤事件）
- [x] 区段防重叠分层（lane 分配）
- [x] 区段创建模式开关（避免与浏览操作冲突）

#### 未完成

- [ ] 区段导出展示（HTML 中带背景色区块，MD 中分隔线+标题）
- [ ] 区段跨轨支持（取消同轨限制，起止事件可跨轨道）

### 5.8 侧边栏导航（部分完成）

#### 已完成

- [x] 项目筛选与搜索
- [x] 项目导航列表
- [x] 轨道管理面板

#### 未完成

- [ ] 手风琴折叠菜单（项目 → 轨道层级）
- [ ] 轨道快捷操作（显隐开关 + 重命名按钮）
- [ ] 悬停交互（柔和灰色背景圆角高亮）

### 5.9 伴侣小窗（部分完成）

#### 已完成

- [x] 小窗独立窗口（always-on-top）
- [x] 半透明丝线风视觉（V1）

#### 未完成

- [ ] 滚轮沿时间轴滚动浏览
- [ ] 跨窗口通信（主窗选中 → 小窗同步滚动）
- [ ] 小窗点击事件通知主窗口定位

### 5.10 数据安全（已完成 4/4）

- [x] 自动保存链路
- [x] 自动快照写入（每次保存，最多保留 20 份）
- [x] 工作区备份导出/导入
- [x] 一键恢复快照

### 5.11 导出（已完成 5/5）

- [x] JSON 导出
- [x] HTML 导出（含样式）
- [x] Markdown 导出
- [x] manifest.json 生成
- [x] ZIP 打包（含资源引用改写）

### 5.12 资源治理（已完成）

- [x] 存储统计面板
- [x] 资源索引与重复资源诊断
- [x] 清理预览与执行（旧导出/快照/未引用资源/重复未引用资源）
- [x] 图片 SHA-256 去重

### 5.13 发布与验收（未完成 0/3）

- [ ] 人工验收（按验收清单）
- [ ] build:win 修复（npm ls JSON 污染 / NSIS 下载超时）
- [ ] 文档收口（README 一致性、导出/备份流程文档）

---

## 6. UI 设计规范

### 6.1 全局布局

- **左侧栏**：固定宽度（`w-64` 或 `w-72`），背景色 `bg-[#F0EFEA]`，无右侧分割线
- **右侧工作区**：占满剩余空间，VSCode 式多页签（Tabs）
  - `时间线画布`（Timeline Canvas）— 常驻页签
  - `事件编辑器`（Event Editor）— 双击事件打开

### 6.2 时间线画布

- **时间尺**：吸顶 Sticky，毛玻璃背景，统一项目历法刻度
- **丝线**：1-2px 极细线条，CSS `linear-gradient` 渐变
- **事件卡片**：
  - 有封面图：左侧 16:9 缩略图 + 右侧标题/概述/胶囊 Tag
  - 无封面图：纯文本卡片（标题+概述+胶囊 Tag）
  - 样式：`rounded-2xl`、毛玻璃背景、自然弥散阴影
  - 交错排列：奇数行丝线上方，偶数行丝线下方
  - 悬停动效：微弱放大 + 阴影增强
- **区段**：轨道内有色长方形块，低饱和半透明
- **控制台**：右侧独立栏（非悬浮遮挡），含缩放/平移/轨道管理/区段管理

### 6.3 事件编辑器

- **面包屑**：左上角 `项目名 / 轨道名 / 事件标题`
- **封面图**：顶部宽幅封面区
- **标题**：无边框大字号输入 `text-4xl font-bold`
- **属性区**：时间点修改框、Tag 按钮
- **富文本**：居中 `max-w-3xl`，工具栏默认收起，焦点/快捷键唤起

### 6.4 伴侣小窗

- **V1（当前）**：半透明暗底 + 毛玻璃，极简丝线风
  - 仅显示时间/标题/轻量标签，无缩略图和概述
  - 标题使用极弱文字阴影保证可读性
- **V2（未来）**：完全透明背景 `transparent: true` + 无边框 `frame: false`

---

## 7. 工作流规则

### 7.1 版本管理

1. **默认版本号**：如不额外说明，所有 git 提交版本编号均为 `0.1.x`
2. **版本号更新**：仅在用户主动说明时才更新版本号，不自行递增
3. **版本更新日志**：每次版本号更新后，将当前项目进度、存在的问题写入 `docs/log.md`，并更新`PROJECT_BACKGROUND.md`

### 7.2 开发流程

1. **先稳定，再扩功能**：每步改动必须有最小验证（至少 `typecheck`，必要时 `build`）
2. **数据结构变更**：必须先更新 shared 类型与兼容策略，再改 UI
3. **不破坏回归**：已实现的能力不得因新改动而退化
4. **提交规范**：仅在用户提出时提交 git，提交信息清晰描述改动。

### 7.3 日志记录

每次迭代在 `docs/log.md` 记录四段摘要：

1. **目标**：本轮要解决什么
2. **改动**：改了哪些模块
3. **验证**：执行了哪些检查
4. **结论**：是否可进入下一步

---

## 8. 当前进度总览

**版本：v0.1.2 | 完成度：35/49 (71%)**

| 类别 | 已完成 | 总数 | 状态 |
|---|---|---|---|
| 基础架构 | 4 | 4 | ✅ 100% |
| Phase 1（交互） | 4 | 4 | ✅ 100% |
| Phase 2（卡片化） | 8 | 8 | ✅ 100% |
| Phase 3（沉浸编辑） | 3 | 3 | ✅ 100% |
| Phase 4（侧边栏） | 3 | 6 | 🔶 50% |
| Phase 5（区段） | 5 | 7 | 🔶 71% |
| Phase 6（小窗） | 2 | 5 | 🔶 40% |
| Phase 7（发布） | 0 | 3 | ⬜ 0% |
| 数据安全 | 4 | 4 | ✅ 100% |
| 导出 | 5 | 5 | ✅ 100% |

### 下一步工作方向

1. **侧边栏层级导航**（Phase 4 剩余 3 项）
2. **区段增强**（Phase 5 剩余 2 项）
3. **小窗增强**（Phase 6 剩余 3 项）
4. **发布收口**（Phase 7 全部 3 项）

---

## 9. 已知风险

1. **Windows 安装包链路（高）** — `build:win` 受外网依赖下载影响（winCodeSign / NSIS 超时），目前只能 `build:unpack` 出绿色包
2. **Schema 兼容性（中）** — 每次结构变更必须保留迁移和回滚路径
3. **main/index.ts 膨胀（中）** — 主进程文件约 2000 行，后续需拆分
