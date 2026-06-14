# timEa 开发者 README（快速接手版）

> 适用对象：继续开发本项目的工程师（前端 / Electron / 全栈）
> 最后更新：2026-06-13
> 版本：v0.1.4

---

## 1. 项目一句话

`timEa` 是一个 **Electron + React + TypeScript** 的"双窗时间线编辑器"：

- 主窗：重编辑（事件详情、富文本、导出、项目管理）
- 小窗：轻浏览与快速新增（置顶伴侣）

---

## 2. 当前项目状态

### 2.1 综合完成度

- **v0.1.4 · 43/49（88%）**
- 剩余 6 项均为发布收口（人工验收、build:win 修复、文档收口）

### 2.2 技术栈

| 层 | 技术 |
|---|---|
| 桌面壳 | Electron 35+ |
| 构建 | electron-vite 5 + Vite 7 |
| 前端 | React 18 + TypeScript 5.9 |
| 样式 | Tailwind CSS 3 |
| 状态管理 | Zustand 5 |
| 富文本 | TipTap 3.23（StarterKit + Link/Image/Table/Placeholder） |
| 持久化 | electron-store 8 |
| 导出 ZIP | archiver 8（跨平台） |

### 2.3 当前主要阻塞

`build:win` 受外网依赖下载阻塞（NSIS 超时）。替代方案：`npm run build:unpack`。

---

## 3. 快速启动

### 3.1 环境

- Node.js LTS（建议 20+）
- npm
- Windows 11 / macOS / Linux（当前验证以 Windows 为主）

### 3.2 命令

```bash
npm install          # 安装依赖
npm run dev          # 开发模式（热更新）
npm run typecheck    # 类型检查
npm run build        # 类型检查 + 构建
npm run build:unpack # Windows 解包产物（推荐）
```

### 3.3 启动器

- `launcher-dev.bat`：开发调试，显示日志
- `launcher-dev.vbs`：开发调试，静默启动
- `launcher.bat`：统一菜单入口

---

## 4. 架构概览

### 4.1 四层结构

```
src/main/           # Electron Main（7 个模块）
  index.ts          # 生命周期、窗口创建、IPC handler 注册（~350行）
  store.ts          # electron-store CRUD（项目/轨道/工作区）
  export.ts         # 导出 HTML/MD/ZIP（archiver 跨平台）
  resource-governance.ts  # 资源索引、清理预览与执行
  backup.ts         # 工作区备份、自动快照
  normalization.ts  # 存储↔渲染双向规范化
  utils.ts          # 路径/图片/字符串工具

src/preload/        # 安全桥：contextBridge 暴露 window.api
src/shared/         # 共享类型 + 归一化 + 日期解析（timeline.ts）
src/renderer/src/   # React UI
  App.tsx           # 纯组合层（~600行）
  store/            # Zustand 状态
  hooks/            # 3 个 Hooks（Calculations / Actions / Effects）
  components/       # 6 个 Components
  utils/            # 2 个工具模块（format / cleanup）
  types.ts          # 共享接口（ExportArtifacts / NoticeKind）
```

### 4.2 IPC 通道

所有 IPC 通道以 `timeline:` 前缀命名，共 30+ 个，通过 `TimelineApi` 接口（`shared/timeline.ts`）定义，preload 桥接，renderer 通过 `window.api.*` 调用。

---

## 5. 架构约束（必须遵守）

1. **Renderer 不直连 Node API**，统一走 Preload + IPC
2. **共享类型优先**：改数据结构先改 `src/shared`，再联动 main/preload/renderer
3. **显示时间与排序时间解耦**：`displayLabel` 与 `sortValue` 不可混用
4. **双窗单一真相源**：持久化与广播由 Main 统一执行
5. **运行时资源目录策略不可回退**（开发态 `runtime-data/`，发布态 `userData/runtime-data`）

---

## 6. 当前待办

### 发布收口（Phase 7）

1. `build:win` 修复（尝试 `--dir` 或 `portable` 目标绕过 NSIS）
2. 人工验收测试（10 项清单，见 `docs/EXECUTION_PLAN.md`）
3. 文档收口（README 一致性、CHANGELOG 创建）

---

## 7. 接手建议工作流

1. 先读：`docs/PROJECT_BACKGROUND.md`（项目总纲）
2. 再读：`docs/EXECUTION_PLAN.md`（当前阶段与待办）
3. 再读：`docs/log.md`（最近版本日志）
4. 本地执行：`npm install && npm run typecheck && npm run build`
5. 用 `dist/win-unpacked/timea.exe` 做一次冒烟
6. 开始新改动前，在 `docs/log.md` 新增章节记录目标与范围

---

## 8. 文档索引

- 项目背景与需求：`docs/PROJECT_BACKGROUND.md`
- 分阶段执行方案：`docs/EXECUTION_PLAN.md`
- 项目执行日志：`docs/log.md`
- 用户说明：`README.md` / `README.USER.md`
