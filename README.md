# Agy Pet

<p align="center">
  <img src="docs/preview.png" alt="Agy Pet 预览图" width="760" />
</p>

<p align="center">
  面向 Google Antigravity 的原生桌面宠物与多项目任务状态汇报插件（v1.0.0）
</p>

## 主要特性

- **原生插件托管**：通过 `mcp_config.json`（`agy-pet_host`）与 `hooks.json` 自动随 Antigravity 启动与回收；提供 Antigravity 侧边栏 UI 控制面板（`sidecars/panel/`），随时一键打开、隐藏、暂停退出或切换姿态与缩放。
- **工作汇报式任务监控**：追踪多个工作区会话的 `运行中 / 后台运行中 / 已完成 / 报错 / 已取消 / 超时无响应` 状态，以简洁克制的工作汇报短语通过气泡、系统通知、提示音、状态胶囊与悬浮项目看板同步进度；单击桌宠即刻播报当前摘要。
- **41 层闭合 Live-Rig 与 8 方位 360° 转圈动画**：
  - 4 套完整闭合原生动作：`idle`（乖巧待机）、`thinking`（摸下巴思考）、`done`（举手欢呼，含四段白蕾丝立体翻转）、`sleep`（吹泡打盹）。
  - `spin`（转圈圈）：原生分层 `happy` 骨架蓄力 → 7 帧独立绘制立体视角（`45°`–`315°`）叠加 28 段垂直离心丝带随动与三色旋风弧光 → 落地无缝回接原生骨架惯性刹车。
  - Gemini 双标识（发卡与围裙宝石）采用低频偶发星辉流光，日常安静不刺眼；朝左镜像时自动反向校正 `?` 与 `Zzz` 字形。
- **清晰度与 1× 屏适配**：赛璐璐简化头发质感、渐进超采样下采样（`1024 → 590 → 373 → 236`）、统一深紫墨外轮廓描边、静止态物理像素锁定以及 Alpha 感知邻域夹紧锐化（CAS 思路）。
- **静驻悬浮与柔体物理**：
  - 默认关闭自动乱跑（`wanderEnabled: false`），拖拽到屏幕任意高度松手即稳稳悬浮驻留。
  - 帧率无关亚步拖拽弹簧、快甩抛飞、双击按住弹弓发射、多屏无反弹穿越、可选太空零重力模式，以及 17 自由度头发/猫耳/呆毛/裙摆耦合弹簧与 2.5D 球面视差。
  - 鼠标扫过耳朵、长卷发或裙摆触发柔体随动，来回轻抚头顶触发爱心反馈。
- **自定义 WebM 扩展**：支持将自定义透明 `.webm` 动画包放入 `~/.agy-pet/packs/<pack-name>/` 并通过右键菜单热切换。

<p align="center">
  <img src="docs/anim_spin.gif" alt="8 方位 360 度转圈预览" width="220" />
</p>

## 安装方式

### 方式一：Windows 离线完整包（推荐，免 `npm install`）

1. 前往 [Releases](https://github.com/dongxinli/agy-pet/releases/tag/v1.0.0) 下载 `agy-pet-v1.0.0-win-x64-full.zip` 并解压。
2. 在解压目录运行 PowerShell 一键安装脚本：

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
   ```

3. 重启 Antigravity，或在 Customizations → Plugins 页面启用 **Agy Pet**。

### 方式二：轻量插件包或源码安装（需 Node.js >= 20）

下载 `agy-pet-v1.0.0-plugin.zip` 解压，或克隆仓库：

```bash
git clone https://github.com/dongxinli/agy-pet.git
cd agy-pet
```

- **Windows (PowerShell)**：

  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
  ```

- **macOS / Linux**：

  ```bash
  chmod +x ./scripts/install.sh
  ./scripts/install.sh
  ```

脚本会将插件安装到 `~/.gemini/config/plugins/agy-pet`（如目标目录不含 Electron 运行时，会自动执行 `npm install`）。

## 常用交互

| 操作 | 效果 |
| :--- | :--- |
| Antigravity 侧边栏「Agy 桌宠」 | 打开/置前显示、暂时隐藏、暂停退出、切换看板、点播姿态、调整尺寸与零重力开关 |
| 对话中输入 `/agy-pet` | 通过内置 MCP 工具 `agy_pet_control` 控制桌宠 |
| 单击桌宠 | 实时播报当前项目工作状态摘要 |
| 双击桌宠 / 点击状态胶囊 / 单击托盘图标 | 打开或收起悬浮项目看板（支持 `✕`、`Esc`、右键及点击外部关闭） |
| 拖拽轻放 | 在屏幕任意位置保持悬浮 |
| 快甩 / 双击按住回拉 | 惯性抛飞（含边界反弹与跨屏穿越）/ 弹弓发射 |
| 右键桌宠或托盘图标 | 打开完整动作、模拟测试、物理手感、尺寸、置顶与通知菜单 |

## 目录结构

```text
agy-pet/
├── app/
│   ├── core/          # 配置、工具摘要、素材包加载、会话状态存储
│   ├── main/          # Electron 主进程、preload 脚本、托盘图标、本地桥接 HTTP 服务
│   ├── renderer/      # 桌宠窗口、悬浮项目看板、v7 分层渲染器、live-rig 物理引擎
│   └── shared/        # 帧率无关二阶弹簧与抛飞碰撞物理引擎
├── assets/
│   ├── logo.png       # 插件图标
│   ├── packs/         # 随包扩展目录说明
│   └── rig_v7/        # 41 层去重立绘、道具及 7 帧 360° 立体转向原画
├── docs/              # README 预览图与转圈动图
├── scripts/           # 安装脚本与 Release 打包脚本
├── sidecars/
│   ├── hook-bridge.mjs # Antigravity 生命周期事件桥接
│   ├── mcp-host.mjs    # MCP 宿主守护与 `agy_pet_control` 工具
│   └── panel/          # Antigravity 原生侧边栏 UI 控制面板
├── skills/agy-pet/    # 插件随附 Skill 说明
├── tests/             # 物理、素材包加载与状态存储单元测试
├── hooks.json
├── mcp_config.json
├── package.json
└── plugin.json
```

## 开发与校验

```bash
npm test            # 运行内置 node:test 单元测试
npm run pack:release # 生成 dist/ 下的轻量包、离线完整包与 SHA256SUMS.txt
```

## 致谢与许可

- 拖拽悬浮、抛飞惯性与跨屏边界物理设计灵感参考 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)。
- 本项目基于 [MIT License](LICENSE) 开源。
