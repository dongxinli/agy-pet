# Agy Pet

<p align="center">
  <img src="docs/preview_v8_mage.png" alt="Agy Pet v8 星穹魔法师实机预览" width="840" />
</p>

<p align="center">
  面向 Google Antigravity 的原生透明桌面宠物与多项目任务状态监控插件
</p>

---

## 核心特性

### 1. 默认形象：星穹魔法师 Agy（v8 绘本水彩全图层 Live-Rig）

- **完整无穿模分层架构**（`assets/rig_v8_mage/`）：拆分为星河后发（含闪烁星芒）、前后分离大巫师帽、独立猫耳、奶油褶皱披肩、前/后双层裙摆、独立左右广袖与握杖手、独立左右双腿（`leg_L` / `leg_R` 真实髋关节反相物理）以及伴飞迷你巫师帽星灵团子。
- **三套精致核心动作与无缝过渡**：
  - `idle`（星穹待机）：Antigravity 柔和悬停呼吸、自然双眨眼与 2.5D 球面视线微转。
  - `thinking`（咒语施法）：4.8 s 无缝闭环吟唱与挥杖动画（首尾接缝误差 `< 0.01`）、脚底多层次星光法阵展开、法杖流光与吟唱口型联动。
  - `done`（任务完成）：从容持杖微笑，法杖顶端轻绽 Gemini 四色星火与伴飞星灵微光。
  - **单丝带 UV 变形眼睑**：连续平滑驱动自然眨眼与摸头弯月笑眼→睁眼过渡，无双睫毛残影。
- **双内置形象 + 自定义扩展**：默认启用「星穹魔法师 Agy（v8 全图层版）」，右键菜单可随时切换内置「星辉洛丽塔紫猫娘 Agy（v7 经典版）」（41 层闭合立绘 + 64 帧 RIFE 360° 丝滑转圈），或将自定义透明 `.webm` 素材包放入 `~/.agy-pet/packs/<pack-name>/` 热加载。

### 2. 鲜活互动、柔体物理与工作情绪联动

- **自主待机小剧场**：静止待机期间每 16–32 s 随机触发看星灵、双眨眼、抖猫耳、悠闲晃脚、轻扶巫师帽、好奇张望等微动作，用户任意交互立即平滑让路。
- **全身多部位互动与轻音效**：
  - 戳/扫**伴飞星灵团子**触发独立二阶弹簧回弹、旋转与星光涟漪，魔法师同步转头轻笑；
  - 持续**轻抚头顶**进入深层宠溺状态（弯月眯眼、脸颊泛红、星灵雀跃与飘落爱心）；
  - 轻点**脸颊**（害羞偏头微红）、**猫耳**（机灵竖耳抖动）、**巫师帽**（弹性起跳回落）、**悬浮小靴子**（单腿独立轻踢）、轻扫**长发/广袖/裙摆**（柔体飘动），搭配柔和绘本风 WebAudio 轻音效（遵循免打扰与静音设置）。
- **静驻悬浮与抛飞物理**：
  - 默认关闭自动乱跑（`wanderEnabled: false`），拖拽至屏幕任意高度松手即稳稳悬浮；
  - 帧率无关 `≤ 4 ms` 亚步弹簧拖拽（可切换零延迟紧贴）、快甩抛飞（高速迎风微眯眼、撞边弹性挤压、落地轻喘回稳）、双击按住回拉弹弓发射、多屏无缝穿越、以及可选**太空零重力悬浮**模式。
- **任务节奏与昼夜氛围**：每次工具调用（`PostToolUse`）触发法杖与星灵微脉冲；存在未读报错时待机切换委屈垂耳与暖红星灵提示；夜间自动增强星河发丝微光与稀疏星尘。

### 3. 原生插件托管、生命周期守护与多项目监控

- **随 Antigravity 自动托管**：通过 `mcp_config.json`（`agy-pet_host`）与 `hooks.json` 自动启动与桥接，内置 `host-leases` 活跃租约、会话级暂停与陈旧回收 PID 自动恢复机制；支持**开启 Antigravity 时自动打开**开关（默认开启，可随时在侧边栏、托盘或 MCP 中关闭）。
- **多项目工作汇报**：同步追踪多个工作区会话的 `运行中 / 后台运行中 / 已完成 / 报错 / 已取消 / 超时无响应` 状态，自动正确识别 `/compact` 等斜杠指令不误报异常；以简洁克制的工作汇报文案通过气泡、状态胶囊、Windows 系统通知与可销毁式悬浮项目看板汇总呈现。
- **原生侧边栏控制面板**（`sidecars/panel/`）：一键打开/置前、暂时隐藏、暂停退出、展开项目看板、归位右下角、点播姿态、调节 75%–140% 尺寸以及开关零重力与自动启动。

### 4. 超低待机功耗与高清零白线渲染管线

- **待机 0% GPU 占用**：默认关闭 Electron 透明窗口硬件 3D 加速（`app.disableHardwareAcceleration()`），避免笔记本待机时持续唤醒独立/核显 3D 引擎导致风扇噪音（如需强制启用 GPU 渲染可设置环境变量 `AGY_PET_USE_GPU=1`）。
- **预烘焙直绘与无缝切片**：启动首帧一次性将接触投影、材质光泽与内侧边缘光烘焙到各零件缓存，消除每帧离屏 FBO 切换、实时 `shadowBlur` 与跨 GPU 管道回读；变形切片采用严格等比例 `4.8` 世界像素重叠，杜绝透明缝隙白线。
- **多档自适应帧率 + 双库超清待机缓存**：
  - 交互 / 拖拽 / 抛飞 / 全部待机小动作 / 近距眼神追踪：**60 fps**；
  - 待机自然双眨眼窗口：**45 fps**（28 槽专用缓存）；
  - 咒语施法 / 完成星火 / 远距转头：**30–32 fps**；
  - 平静呼吸待机：**15 fps**（60 槽高清缓存，定时器休眠唤醒，避免 220/240 Hz 高刷屏 VSync 空转）。
  - 待机缓存槽首次渲染采用 `544 px` 2× 超采样两步高质量降采样 + Alpha 感知 CAS 墨线锐化，热命中后纯 1:1 位图回放（`< 0.1 ms`），在保持手绘锐度的同时将稳态待机占用压至约 **5% 单核 CPU / 0.00% GPU**。

<details>
<summary>查看内置经典形象：星辉洛丽塔紫猫娘 Agy（v7 经典版 & 64 帧 360° 转圈）</summary>

<p align="center">
  <img src="docs/preview.png" alt="Agy Pet v7 经典版预览" width="760" />
</p>
<p align="center">
  <img src="docs/anim_spin.gif" alt="v7 经典版 360 度转圈预览" width="210" />
</p>

</details>

---

## 安装方式

### 方式一：源码克隆安装（推荐，获取最新星穹魔法师 v8 与低功耗优化）

需要 **Node.js >= 20**：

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

脚本会将插件安装至 `~/.gemini/config/plugins/agy-pet`（若目标目录尚未安装 Electron 运行时，会自动执行 `npm install`）。安装完成后重启 Antigravity，或在 **Customizations → Plugins** 中启用 **Agy Pet**。

### 方式二：GitHub Release 离线包

也可前往 [Releases](https://github.com/dongxinli/agy-pet/releases) 下载对应版本的完整离线包（Windows 免 `npm install`）或轻量插件包，解压后运行上述安装脚本。

### 可选环境变量

| 环境变量 | 说明 |
| :--- | :--- |
| `AGY_PET_USE_GPU=1` | 重新启用 Electron 硬件 GPU 加速（默认关闭以保持待机 `0%` GPU 与风扇静音） |
| `AGY_PET_DATA_DIR` | 自定义运行数据与自定义素材包存储目录（默认 `~/.agy-pet`） |

---

## 常用交互与控制

### 桌面与侧边栏交互

| 操作 | 效果 |
| :--- | :--- |
| Antigravity 侧边栏「Agy 桌宠」 | 打开/置前、暂时隐藏、暂停退出、打开看板、归位、点播姿态、调整尺寸、开关零重力与自动启动 |
| 单击桌宠身体 | 即刻以气泡播报当前多项目工作状态摘要 |
| 单击伴飞星灵 / 猫耳 / 脸颊 / 巫师帽 / 靴子 | 触发对应部位的专属物理反应、微表情、粒子与轻音效 |
| 鼠标在头顶左右轻抚 | 触发平滑弯月眯眼，持续抚摸进入深层宠溺与爱心反馈 |
| 双击桌宠 / 点击状态胶囊 / 单击托盘图标 | 展开或收起悬浮项目看板（支持 `✕`、`Esc`、右键及点击外部关闭） |
| 拖拽轻放 | 在屏幕任意位置保持悬浮驻留 |
| 快甩 / 双击按住回拉 | 惯性抛飞（含边界反弹、迎风眯眼与跨屏穿越）/ 弹弓发射 |
| 右键桌宠或系统托盘图标 | 打开动作点播、模拟测试、物理手感、外观尺寸、素材包切换、自动启动与通知菜单 |

### 对话 / MCP 工具控制（`agy_pet_control`）

在 Antigravity 对话中提及桌宠或通过 `agy-pet_host` MCP 工具调用 `agy_pet_control`，支持以下 `action`：

- `status`：查看桌宠进程健康状态、当前设置及多项目会话计数；
- `show` / `hide`：显示（或自动拉起）/ 暂时隐藏桌宠窗口；
- `panel`：打开并聚焦悬浮项目看板；
- `play`（`pose`: `"idle" | "thinking" | "working" | "done" | "error" | "spin" | "sleep" | "drag"`）：点播指定姿态；
- `reset_position`：归位至主屏默认右下角位置；
- `set_scale`（`scale`: `0.75`–`1.6`）：实时调整桌宠尺寸；
- `toggle_zero_gravity`：切换太空零重力抛飞与经典重力抛飞；
- `set_auto_launch`（`autoLaunch`: `true | false`）：开关「开启 Antigravity 时自动打开」。

---

## 目录结构

```text
agy-pet/
├── app/
│   ├── core/          # 配置与窗口度量、生命周期/租约管理、素材包加载、多会话状态存储
│   ├── main/          # Electron 主进程、preload 脚本、托盘图标、本地桥接 HTTP 服务
│   ├── renderer/      # 桌宠窗口、悬浮看板、v8 星穹魔法师/v7 经典渲染器、live-rig 物理引擎、WebAudio 音效
│   └── shared/        # 帧率无关二阶弹簧与抛飞碰撞物理引擎
├── assets/
│   ├── logo.png       # 插件图标
│   ├── packs/         # 用户自定义透明 WebM 素材包示例清单
│   ├── rig_v8_mage/   # 默认 v8 星穹魔法师绘本水彩全分层原画（含独立左右双腿与星灵）
│   └── rig_v7/        # 内置 v7 经典紫猫娘 41 层立绘与 64 帧 360° 转圈帧序列
├── docs/              # README 实机预览图（v8 星穹魔法师 / v7 经典版与转圈动图）
├── scripts/           # Windows/macOS/Linux 安装脚本与 Release 打包脚本
├── sidecars/
│   ├── hook-bridge.mjs # Antigravity 生命周期事件桥接
│   ├── mcp-host.mjs    # MCP 宿主守护与 `agy_pet_control` 工具
│   └── panel/          # Antigravity 原生侧边栏控制面板
├── skills/agy-pet/    # 插件随附 Skill 使用说明
├── tests/             # 物理、渲染调度、状态存储与自动启动生命周期单元测试
├── hooks.json
├── mcp_config.json
├── package.json
└── plugin.json
```

---

## 开发与校验

```bash
npm test             # 运行全部 node:test 单元测试（plugin.test.mjs + autolaunch.test.mjs）
npm run pack:release # 生成 dist/ 下的轻量插件包、Windows 离线完整包与 SHA256SUMS.txt
```

---

## 致谢与许可

- 拖拽悬浮、抛飞惯性与跨屏边界物理架构参考 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)。
- 本项目基于 [MIT License](LICENSE) 开源。
