# timEa

> **双窗时间线编辑器** — 面向写作者、世界观构建者和项目管理者的桌面时间线工具

[![Build & Release](https://github.com/Lizinfu/timEA/actions/workflows/release.yml/badge.svg)](https://github.com/Lizinfu/timEA/actions/workflows/release.yml)

---

## 它能做什么？

用 timEa 来整理你的时间线：

- 📖 小说 / 剧本 / 世界观时间线
- 🎓 学习计划与里程碑
- 🧭 人生经历与阶段复盘
- 📋 历史事件或项目大事记

---

## 核心特点

### 双窗协同

主窗口负责全功能编辑，伴侣小窗（置顶悬浮）用于伴随式查阅。两个窗口数据实时同步——在主窗选中事件，小窗自动跟随；在小窗点击事件，主窗自动定位。

### 多轨时间线

每个项目可包含多个轨道（故事线 / 角色弧 / 事件维度），每个轨道有独立的事件序列，支持显隐控制、折叠展开、颜色自定义。

### 时间线画布

可视化时间轴，支持：

- **Ctrl + 滚轮缩放**（以鼠标位置为中心，0.3x ~ 4.0x）
- **Shift + 拖拽平移**
- **拖拽事件节点**改变时间位置
- **事件卡片渲染**（封面图 + 标题 + 概述 + 标签胶囊）
- **丝线渐变连接**，交错排列
- **时间范围区段**（标记"战争时期""第二学期"等叙事结构）

### 富文本编辑

基于 TipTap 的事件编辑器，支持链接、引用、代码块、表格、图片插入。

### 多项目管理

创建、切换、重命名、复制、删除、导入项目，数据完全隔离。

### 导出归档

一键导出 JSON / HTML / Markdown / Manifest / ZIP，含资源引用改写，可直接分享归档。

### 数据安全

自动快照（每次保存，最多保留 20 份）、工作区备份导出 / 导入、一键恢复。

### 资源治理

存储统计、资源索引、SHA-256 图片去重、清理预览与执行。

---

## 下载安装

前往 [Releases](https://github.com/Lizinfu/timEA/releases) 页面下载对应平台的安装包：

| 平台 | 文件 |
|---|---|
| Windows | `timea-x.x.x-setup.exe` |
| macOS | `timea-x.x.x.dmg` |
| Linux | `timea-x.x.x.AppImage` |

下载后直接运行即可，无需安装其他依赖。

---

## 快速开始

### 1. 启动应用

打开安装包或便携版 exe。

### 2. 创建项目

首次启动会自动创建默认项目。你可以在左侧边栏创建新项目。

### 3. 新增事件

点击"新增事件"，在右侧编辑器中填写：

- **时间**（例如 `2026年6月14日` 或 `[星历]1024 3/14`）
- **标题**
- **概述**
- **标签**（用于筛选分类）
- **封面图**（可选）
- **详细内容**（富文本编辑器）

### 4. 查看时间线

切换到"时间线画布"页签，Ctrl + 滚轮缩放，Shift + 拖拽平移。

### 5. 保存与导出

- 点击"保存改动"保存当前项目
- 点击"导出项目"生成可分享的归档文件

### 6. 双窗模式

点击"打开悬浮小窗（置顶）"开启伴侣窗口，适合边写文档边参考时间线。

---

## 数据存储

| 目录 | 说明 |
|---|---|
| `runtime-data/cover-images/` | 封面图副本 |
| `runtime-data/inline-images/` | 正文插图副本 |
| `runtime-data/exports/` | 导出结果 |
| `runtime-data/snapshots/` | 自动快照 |

图片导入后会复制到运行时目录，原图移动不会导致丢失。

---

## 常见问题

**双击没反应？**
确认下载的是对应平台的正确版本。如果是 Linux 的 AppImage，需要先添加可执行权限：`chmod +x timea-*.AppImage`

**图片会因为原图移动而丢失吗？**
不会。应用会把图片复制到自己的运行时目录再引用。

**导出文件在哪？**
在应用内点击"打开导出目录"即可直接打开。

**担心数据丢失？**
记住两件事：经常保存，定期导出工作区备份。

---

## 开发者指南

### 环境要求

- Node.js 20+
- npm

### 本地开发

```bash
npm install          # 安装依赖
npm run dev          # 启动开发模式（热更新）
npm run typecheck    # 类型检查
npm run build        # 类型检查 + 构建
```

### 技术栈

| 层 | 技术 |
|---|---|
| 桌面壳 | Electron |
| 构建 | electron-vite + Vite |
| 前端 | React 18 + TypeScript |
| 样式 | Tailwind CSS |
| 状态管理 | Zustand |
| 富文本 | TipTap |
| 持久化 | electron-store |
| 打包 | electron-builder |

### 架构

```
src/
├── main/               # Electron 主进程（7 个模块）
│   ├── index.ts        #   生命周期、窗口、IPC
│   ├── store.ts        #   项目/轨道/工作区 CRUD
│   ├── export.ts       #   导出 HTML/MD/ZIP
│   ├── backup.ts       #   备份与快照
│   ├── resource-governance.ts  #   资源治理
│   ├── normalization.ts        #   数据规范化
│   └── utils.ts        #   工具函数
├── preload/            # 安全桥（contextBridge）
├── shared/             # 共享类型与工具
└── renderer/           # React 前端
    └── src/
        ├── App.tsx             # 组合层
        ├── store/              # Zustand 状态
        ├── hooks/              # 业务逻辑 Hooks
        ├── components/         # UI 组件
        ├── utils/              # 工具函数
        └── types.ts            # 共享接口
```

### 发布流程

```bash
git tag v1.0.0          # 打版本 tag
git push origin v1.0.0  # 推送 tag，自动触发三平台打包
```

GitHub Actions 会自动在 Windows / macOS / Linux 上构建并发布到 [Releases](https://github.com/Lizinfu/timEA/releases) 页面。

---

## 文档

- [项目背景与需求](docs/PROJECT_BACKGROUND.md)
- [分阶段执行方案](docs/EXECUTION_PLAN.md)
- [执行日志](docs/log.md)
- [开发者 README](README.DEV.md)
- [用户使用说明](README.USER.md)

---

## 问题反馈

提交问题时请附带：

1. 你的操作系统和版本
2. 应用版本号
3. 报错截图（完整窗口）
4. 复现步骤

---

## 许可证

MIT
