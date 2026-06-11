# timEa 开发者 README（快速接手版）

> 适用对象：继续开发本项目的工程师（前端 / Electron / 全栈）
> 最后更新：2026-05-27

---

## 1. 项目一句话

`timEa` 是一个 **Electron + React + TypeScript** 的“双窗时间线编辑器”：

- 主窗：重编辑（事件详情、富文本、导出、项目管理）
- 小窗：轻浏览与快速新增（置顶伴侣）

---

## 2. 当前项目状态（你接手时）

### 2.1 综合完成度

- 工程可交付度：**约 89%**（见 `docs/log.md` 第 33 节）

### 2.2 已完成核心能力

1. 双窗架构可用（主窗 + 小窗，实时同步）
2. 事件 CRUD + 本地持久化可用
3. TipTap 富文本链路已接入（含表格/链接/图片等扩展）
4. 导出链路可用：JSON / HTML / Markdown / manifest / ZIP（按项目隔离）
5. 多项目管理可用：创建/切换/重命名/删除（含“最后一个不可删”保护）
6. 运行时目录策略已收敛（开发态与发布态分流）
7. Launcher 体系已完成（dev/release + visible/silent + unified menu）

### 2.3 当前主要阻塞

Windows 安装包打包（`npm run build:win`）受外网下载依赖阻塞：

- `winCodeSign` / `NSIS` 资源下载不稳定（GitHub 网络超时）
- 当前可用替代：`npm run build:unpack`（已通过，产物 `dist/win-unpacked/`）

详见：

- `docs/WINDOWS_RELEASE_CHECKLIST.md`
- `docs/log.md` 第 34、35 节

---

## 3. 快速启动（开发）

### 3.1 环境

- Node.js LTS（建议 20+）
- npm
- Windows 11 / macOS / Linux（当前验证以 Windows 为主）

### 3.2 命令

```bash
npm install
npm run dev
```

### 3.3 常用命令

```bash
# 类型检查
npm run typecheck

# 构建（不打包安装器）
npm run build

# Windows 解包产物（推荐用于当前网络环境）
npm run build:unpack

# Windows 安装包（当前可能因外网依赖失败）
npm run build:win
```

### 3.4 启动器

- `launcher-dev.bat` / `launcher-dev.vbs`
- `launcher-release.bat` / `launcher-release.vbs`
- `launcher.bat`（统一菜单入口）

---

## 4. 关键目录与职责

```text
src/main/       # Electron Main：IPC、文件系统、导出、项目存储
src/preload/    # 安全桥：向 Renderer 暴露白名单 API
src/renderer/   # React UI：主窗/小窗视图与交互
src/shared/     # 共享类型与模型工具（schema/排序等）
runtime-data/   # 开发态运行时数据（封面、导出、正文图片）
docs/           # 计划、日志、发布清单、回滚文档
```

---

## 5. 架构约束（开发必须遵守）

1. **Renderer 不直连 Node API**，统一走 Preload + IPC。
2. **共享类型优先**：改数据结构先改 `src/shared`，再联动 main/preload/renderer。
3. **显示时间与排序时间解耦**：`displayLabel` 与 `sortValue` 不可混用。
4. **双窗单一真相源**：持久化与广播由 Main 统一执行。
5. **运行时资源目录策略不可回退**（开发态 `runtime-data/`，发布态 `userData/runtime-data`）。

---

## 6. 当前待办（按优先级）

### P0（立即）

1. 打通 `build:win` 网络依赖（代理/镜像/稳定网络）
2. 执行 `docs/WINDOWS_RELEASE_CHECKLIST.md` 全量手工验收
3. 回写验收结果到 `docs/log.md`

### P1（短期）

1. 富文本高级能力继续打磨（交互细节、语义保真）
2. 导出语义与资源一致性进一步增强
3. 发布流程固化（版本节奏、回滚演练）

---

## 7. 接手建议工作流

1. 先读：`docs/log.md`（看最近 3 个章节）
2. 再读：`docs/WINDOWS_RELEASE_CHECKLIST.md`（确认阻塞项）
3. 本地执行：`npm run typecheck && npm run build:unpack`
4. 用 `dist/win-unpacked/timea.exe` 做一次冒烟
5. 开始新改动前，在 `docs/log.md` 新增章节记录目标与范围

---

## 8. 文档索引

- 总日志：`docs/log.md`
- 项目计划：`docs/PROJECT_PLAN.MD`
- 发布清单：`docs/WINDOWS_RELEASE_CHECKLIST.md`
- 发布与回滚：`docs/RELEASE_AND_ROLLBACK.md`
