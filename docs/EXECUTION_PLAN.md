# timEa 分阶段执行方案

> 创建时间：2026-06-12
> 最后更新：2026-06-13
> 基线版本：v0.1.4（完成度 88%，43/49）
> 范围：仅功能实现，暂不含软件发行
> 目标：推进至 46/49（94%），即 Phase 7 发布收口全部闭合

---

## 0. 前置说明

### 当前代码实况（v0.1.4）

经 v0.1.2 结构重构和 v0.1.4 技术债清理后，项目结构如下：

**Main 进程（6 个模块）：**

| 文件 | 行数 | 职责 |
|---|---|---|
| `main/index.ts` | ~350 | App 生命周期、窗口创建、IPC handler 注册 |
| `main/store.ts` | ~480 | electron-store 初始化、项目/轨道/工作区 CRUD |
| `main/export.ts` | ~300 | 导出资产准备、HTML/MD 生成、ZIP 打包 |
| `main/resource-governance.ts` | ~330 | 存储统计、资源索引、清理预览与执行 |
| `main/backup.ts` | ~130 | 工作区备份、自动快照、快照恢复 |
| `main/normalization.ts` | ~70 | 项目存储/渲染双向规范化 |
| `main/utils.ts` | ~160 | 路径/图片/字符串工具、目录扫描 |

**Renderer（18 个文件）：**

| 文件 | 行数 | 职责 |
|---|---|---|
| `App.tsx` | ~600 | 纯组合层，状态声明 + Hook 调用 + JSX 组合 |
| `store/timelineStore.ts` | ~314 | Zustand 核心状态 |
| `hooks/useTimelineCalculations.ts` | ~249 | 事件排序、标签聚合、时间轴映射 |
| `hooks/useAppActions.ts` | ~700 | 全部 async action 函数 |
| `hooks/useAppEffects.ts` | ~161 | 初始化、监听、快捷键、封面解析 |
| `components/Sidebar.tsx` | ~267 | 项目筛选、手风琴列表、轨道管理 |
| `components/TimelineCanvas.tsx` | ~425 | 时间线画布（刻度、轨道、卡片、区段） |
| `components/EventListPanel.tsx` | ~280 | 事件列表（主窗 + 伴侣窗模式） |
| `components/EventEditorPanel.tsx` | ~161 | 事件编辑器（lazy 加载） |
| `components/WorkspacePanels.tsx` | ~340 | 数据安全、导出、治理、诊断面板 |
| `components/RichTextEditor.tsx` | ~353 | TipTap 富文本编辑器 |
| `utils/format.ts` | ~12 | formatBytes 工具函数 |
| `utils/cleanup.ts` | ~10 | getCleanupTargetLabel 工具函数 |

### 功能完成实况

| 功能项 | 状态 | 备注 |
|---|---|---|
| 基础架构（4/4） | ✅ | Schema v3、IPC 30+ 通道 |
| 多项目管理（7/7） | ✅ | 增删改查/复制/导入导出 |
| 轨道管理（7/7） | ✅ | 含颜色/隐藏/排序/折叠 |
| 事件管理（7/7） | ✅ | 含封面/标签/分页 |
| 富文本编辑（4/4） | ✅ | TipTap 全套扩展 |
| 时间线画布（10/10） | ✅ | 缩放/拖拽/卡片/丝线渐变 |
| 范围区段（8/8） | ✅ | 可视化/防重叠/过滤/导出 |
| 侧边栏导航（6/6） | ✅ | 手风琴/搜索/快速操作 |
| 伴读窗口（5/5） | ✅ | 置顶/跨窗口同步 |
| 数据安全（4/4） | ✅ | 自动快照/备份/恢复 |
| 导出（5/5） | ✅ | JSON/HTML/MD/ZIP（跨平台） |
| 资源治理（4/4） | ✅ | SHA-256 去重/清理预览 |

### 版本管理约定

- 每个步骤完成后执行 `npm run typecheck` + `npm run build` 验证
- 仅在用户主动要求时更新版本号并写入 `docs/log.md`

---

## Phase 7：发布收口（剩余 3 项）

> **目标**：达到可发布状态
> **当前完成度**：43/49（88%）

### Task 7.1：`build:win` 修复

**问题**：
- `npm ls` 输出 JSON 污染导致 electron-builder 解析失败
- NSIS 安装包下载超时（外网依赖）

**方案**：
- 尝试 `electron-builder --win --dir`（仅打包目录，跳过 NSIS）
- 或配置 `electron-builder.yml` 使用 `portable` 目标替代 `nsis`
- 清理 `npm ls` 输出管道

### Task 7.2：人工验收测试

**验收清单**：

- [ ] 项目 CRUD（创建/切换/重命名/删除/复制/导入）
- [ ] 轨道管理（创建/重命名/隐藏/排序/折叠）
- [ ] 事件 CRUD + 封面图 + 标签 + 分页
- [ ] 富文本编辑器（TipTap 全功能）
- [ ] 时间线画布（Ctrl+缩放/拖拽平移/事件拖拽/卡片渲染）
- [ ] 范围区段（创建/编辑/删除/可视化/过滤）
- [ ] 伴读窗口打开 + 跨窗口同步
- [ ] 导出（JSON/HTML/MD/ZIP）— 验证 ZIP 可正常解压
- [ ] 备份/恢复（工作区备份/自动快照/一键恢复）
- [ ] 资源治理（存储统计/资源索引/清理预览/执行清理）

### Task 7.3：文档收口

- [ ] README.md 一致性检查
- [ ] 导出/备份流程文档补全
- [ ] CHANGELOG.md 创建（基于 docs/log.md）

---

## 执行顺序

```
当前状态：v0.1.4（技术债清理完成，43/49）
    │
    ▼
Task 7.1：build:win 修复
    │
    ▼
Task 7.2：人工验收测试
    │
    ▼
Task 7.3：文档收口
    │
    ▼
发布准备完成
```

---

## 每步验证清单

每个 Task 完成后必须执行：

1. `npm run typecheck` — 零报错
2. `npm run build` — 构建成功
3. 功能行为正确（人工验证）
4. 回归检查 — 已有能力不退化
