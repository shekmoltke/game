# 破晓苍穹 · 2D Demo

一个纯前端、单文件可离线运行的纵版弹幕射击游戏。全部代码与美术资源都由 JavaScript / Canvas
在运行时生成，没有外部图片依赖，构建产物是一个可以双击打开的 `.html`。

---

## 快速开始

```bash
# 1. 构建（需要 Python 3）
python skywing-2d/build.py

# 2. 打开生成的单文件
#    产物路径：05-2D可玩Demo.html
```

构建会把 7 个源模块和所有内嵌资源（海报、开场插画、BGM）Base64 打包进一个 HTML，
所以**改完源码必须重新构建**，直接刷新旧的 HTML 不会生效。

---

## 目录结构

```
05-2D可玩Demo.html          构建产物（不提交，由 build.py 生成）
01-策划案骨架.html           策划文档
02-数值验算表.csv            数值表
skywing-2d/
├── build.py                构建脚本：合并模块 + 内嵌资源
├── shell.html              HTML 外壳模板，含两个占位符：
│                             /*__GAME2D__*/   → 合并后的游戏代码
│                             __POSTER_B64__   → 菜单海报
├── p1-config.js            ① 配置：敌机类型表 ENEMY、Boss 表 BOSSES、全局 CFG
├── p1b-audio.js            ② 音频：WebAudio 合成音效 + BGM 播放
├── p2-engine.js            ③ 核心逻辑：敌机 AI、子弹、碰撞、关卡流程、Boss 战
├── p2c-obstacles.js        ④ 掩体：生成、碰撞、绕行转向
├── p2b-render.js           ⑤ 渲染：主绘制循环、HUD、特效
├── p2d-art.js              ⑥ 美术：飞机/子弹/拾取物的矢量绘制
├── p3-flow.js              ⑦ 流程与入口：场景切换、UI、测试钩子
├── menu-poster.webp        菜单海报
├── intro-1..10.webp        10 关开场插画
├── bgm-*.mp3               背景音乐
├── test-bounce.js          边界反弹回归测试
├── test-corner.js          角落卡死回归测试
├── verify.js               全量验证套件
├── verify-layout.js        UI 布局验证
└── export-sprites.js       导出敌机贴图 PNG
```

**模块顺序很重要**：`build.py` 的 `PARTS` 列表按上面 ①→⑦ 顺序拼接，
所有模块共享同一个 IIFE 作用域，后面的模块可以直接用前面定义的函数和常量。

---

## 常见改动位置

| 想改什么 | 改哪个文件 | 关键位置 |
|---|---|---|
| 敌机血量 / 速度 / 弹速 | `p1-config.js` | `ENEMY` 表、`CFG.SCALE` |
| 敌机行为（追踪、绕飞、撞边） | `p2-engine.js` | `updateFighter()`、`bounceEnemy()` |
| 自爆机冲撞逻辑 | `p2-engine.js` | `updateEnemyFire()` 的 `atk==='ram'` 分支 |
| Boss 招式 / 阶段 | `p2-engine.js` + `p1-config.js` | `BOSSES` 表、Boss 状态机 |
| 飞机外形 | `p2d-art.js` | `drawPlane()`、`drawEnemyDetail()` |
| HUD / 特效 / 后处理 | `p2b-render.js` | 绘制主循环 |
| 关卡节奏 / 出怪表 | `p2-engine.js` | 关卡波次配置 |
| UI 文案 / 界面切换 | `p3-flow.js` | 场景状态机 |

### 关于边界反弹

除轰炸机外，所有敌机撞到屏幕边缘会**台球式反射**（垂直那一轴速度取反），
并在 0.55 秒「离场期」内不追踪玩家，改为沿反射方向 + 朝场地中心偏移，
保证真正离开边缘而不是贴着边抖。轰炸机纵向循环穿越屏幕，不参与反弹。

实现见 `p2-engine.js` 的 `bounceEnemy()`，调用点在 `updateFighter()` 末尾。

---

## 测试

测试用 Playwright 驱动无头 Chrome 加载构建产物，需要先构建。

```bash
cd skywing-2d

node test-bounce.js       # 撞边反弹：翻转密度 / 卡死个体 / 离边增量
node test-corner.js       # 角落卡死：按机种速度归一化的低位移占比
node verify.js            # 全量套件（含边界、战斗、数值、存档等 40+ 项）
node verify-layout.js     # UI 布局无重叠 / 不越界
```

依赖 Playwright 与本地 Chrome。脚本会按 `PW_CANDIDATES` 顺序尝试解析
`playwright` 包，并自动查找 `C:/Program Files/Google/Chrome/Application/chrome.exe`。
换机器时若路径不同，设环境变量 `CHROME` 与 `PW_CANDIDATES` 指向实际位置。

### 判据说明（重要）

两个边界测试都曾因为**指标口径错误**给出误导性读数，改造后才是可信的：

- **个体跟踪必须按对象引用**（`Map` 以敌机对象为键）。早期版本用「最近邻匹配」
  重建轨迹，同类型多机交汇时会互相串线，把不同飞机的位移接在一起当成方向翻转，
  导致 `medium` 的翻转密度测出 250/1k，而同一指标的 `elite` 只有 3.2 —— 这个矛盾
  就是串线的铁证。
- **低位移阈值必须按机种巡航速度归一化**。重型机 `cfgSpeed` 只有 72px/s，
  用统一绝对值 0.55px 判断，正常飞行也会被记成「没动」。

---

## 导出敌机贴图

```bash
cd skywing-2d
node export-sprites.js
```

调用游戏内真实渲染管线（`drawPlane` / `drawEnemyDetail`）把 9 种敌机和 5 个 Boss
渲染成 1024×1024 透明底 PNG，另出一张带中文名称的图集 `sheet.png`。
机头朝上（游戏内朝右，导出时旋转 -90°）。输出到 `skywing-2d/sprites/`。

---

## 调试钩子

构建产物在 `window.SkyWing2D` 上暴露了一组接口，方便在浏览器控制台或自动化脚本里驱动：

```js
SkyWing2D.start(level)        // 直接开指定关
SkyWing2D.god(true)           // 无敌
SkyWing2D.pinPlayer(x, y)     // 把玩家钉在指定坐标（压测敌机 AI）
SkyWing2D.step(1/60)          // 只步进逻辑，不渲染
SkyWing2D.enemyList()         // 存活敌机的真实对象引用
SkyWing2D.drawPlane(...)      // 调用真实绘制函数
SkyWing2D.catalog()           // 敌机 / Boss 类型表快照
```

存档在 `localStorage` 的 `skywing2d.save.v1` 键下。注意：**要在 `start()` 之前**
注入存档，因为开局会重置状态。

---

## 技术约束

- Canvas 逻辑分辨率 **1440×855**（DPR 1）。读画布尺寸要用
  `cv.width / (devicePixelRatio || 1)`，不要用视口尺寸 —— 两者不同。
- 所有美术是矢量实时绘制，没有图片资源。改外形就是改绘制函数。
- 单文件产物约 **28MB**，体积主要来自 Base64 内嵌的 5 首 BGM 和 11 张插画。
