# timEa（双窗时间线编辑器）

> 一款面向 **零基础用户** 的桌面时间线工具：
> 主窗口负责创作，小窗口负责悬浮查阅。

---

## 1. 这个软件能做什么？

你可以用 timEa 来整理：

- 人生经历与阶段复盘
- 学习计划与里程碑
- 小说/剧本/世界观时间线
- 历史事件或项目大事记

核心特点：

1. **双窗协作**：主窗编辑 + 悬浮小窗查阅
2. **图文编辑**：支持富文本、封面图、正文插图
3. **多项目管理**：新建/切换/重命名/复制/删除项目
4. **导出归档**：JSON / HTML / Markdown / Manifest / ZIP
5. **数据安全**：工作区备份、自动快照恢复、清理治理工具

---

## 2. 零基础用户如何快速开始（Windows）

### 2.1 最推荐（唯一推荐）：直接启动 exe

请直接双击：

- `timEa\dist\win-unpacked\timea.exe`

> ✅ 本项目默认用户启动入口就是这个 exe。  
> 不建议普通用户依赖 bat/vbs 脚本。

### 2.2 如果找不到 `timea.exe`

先在项目根目录执行：

```bash
npm run build:unpack
```

执行成功后会生成：

- `dist\win-unpacked\timea.exe`

然后直接双击该 exe 启动。

### 2.3 bat/vbs 脚本的定位（仅排错/开发）

- `launcher-dev.bat`：开发调试，显示日志
- `launcher-dev.vbs`：开发调试，静默启动
- `launcher-release.bat / .vbs`：历史兼容入口（不作为普通用户推荐方式）

---

## 3. 新手 5 分钟上手流程

1. 打开应用后，在左侧点击 **“新增事件”**。
2. 在右侧填写：显示时间、标题、摘要、标签、详细内容。
3. 需要图片时：
   - **封面图**：用于事件卡片展示
   - **正文插图**：插入详细内容中
4. 点击 **保存**。
5. 需要分享时，点击 **导出项目**。

---

## 4. 常用功能说明

### 4.1 双窗模式

- 主窗：完整编辑工作台
- 悬浮小窗：轻量查阅，适合边写文档边参考时间线

在主窗点击“打开悬浮小窗（置顶）”即可打开。

### 4.2 项目管理

你可以在“项目区”完成：

- 新建项目
- 复制项目
- 导入项目（JSON）
- 切换/筛选项目
- 重命名 / 删除项目

### 4.3 导出能力

支持导出：

- JSON（结构化数据）
- HTML（可浏览展示）
- Markdown（便于二次编辑）
- Manifest（导出清单）
- ZIP（打包归档）

### 4.4 数据安全与治理

- 导出工作区备份
- 导入工作区备份
- 从最新自动快照恢复
- 存储统计 / 资源索引 / 清理预览与执行

---

## 5. 数据文件位置（开发态）

项目目录下：

- `runtime-data/cover-images/`：封面图副本
- `runtime-data/inline-images/`：正文图副本
- `runtime-data/exports/`：导出结果

> 发布态默认写入用户目录（`userData/runtime-data`），避免安装目录权限问题。

---

## 6. 常见问题（FAQ）

### Q1：双击没反应怎么办？

先确认你双击的是：`dist\win-unpacked\timea.exe`。  
如果该文件不存在，先执行 `npm run build:unpack` 生成。

若仍无法启动，再用 `launcher-dev.bat` 查看报错日志定位问题。

### Q2：图片会不会因为原图移动而丢失？

不会。应用会把你选中的图片复制到运行时目录再引用。

### Q3：导出文件在哪？

在 `runtime-data/exports/` 下按项目分目录保存。

### Q4：删除项目会误删别的项目吗？

项目是隔离管理的，并且有安全保护逻辑。

### Q5：为什么我找不到启动文件？

最常见原因是尚未生成解包版 exe。  
请先执行：

```bash
npm run build:unpack
```

然后直接启动：`dist\win-unpacked\timea.exe`。

---

## 7. 面向开发者（可跳过）

### 7.1 安装依赖

```bash
npm install
```

### 7.2 本地开发

```bash
npm run dev
```

### 7.3 质量检查

```bash
npm run typecheck
npm run build
```

### 7.4 打包

```bash
# Windows
npm run build:win

# macOS
npm run build:mac

# Linux
npm run build:linux
```

---

## 8. 文档导航

- 开发者说明：`README.DEV.md`
- 用户说明（扩展版）：`README.USER.md`
- 项目执行日志：`docs/log.md`
- Windows 发布验收：`docs/WINDOWS_RELEASE_CHECKLIST.md`
- 发布与回滚：`docs/RELEASE_AND_ROLLBACK.md`

---

## 9. 问题反馈建议

提交问题时请附带：

1. 你使用的启动方式（例如 `dist\\win-unpacked\\timea.exe`）
2. 报错截图（完整窗口）
3. 复现步骤（你先点了什么、再做了什么）

这样我们可以最快帮你定位与修复。
