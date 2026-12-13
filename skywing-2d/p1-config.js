/* =============================================================
 * 《苍穹之翼》SkyWing 2D  —  Part 1 / 3 : 配置 · 数据 · 全局状态
 * 零依赖 Canvas 2D 单文件 Demo（本文件由 build.py 合并进 IIFE）
 * 设计目标：俯视角 2D、去掉三轴飞行姿态、"方便控制"
 * ============================================================= */

const W = 1280, H = 760;

/* --- 全局节奏配置 -------------------------------------------------
 * 与策划案数值表的对应关系：数值表为"基准值"，Demo 通过 SCALE
 * 做街机化缩放（伤害放大、敌机 HP 缩小、升级消耗缩小），
 * 让单关 1~3 分钟内能完整体验"击落→收集→成长→挑战"。 */
const CFG = {
  // 玩家机动：低速度上限 + 高加速度 + 强阻尼 = 松手即停，绝不飘
  playerSpeed: 210,
  playerAccel: 1500,
  playerDamp: 9,
  turnRate: 7.0,              // 机头跟随鼠标的最大角速度 rad/s

  // 机枪：瞄准辅助 + 弹匣上限 + 自动换弹
  aimAssistCone: 0.42,        // 机头 ±24° 内自动吸附最近敌机
  bulletSpeed: 780,
  bulletLife: 1.15,
  dmgScale: 0.85,             // 街机伤害倍率 1.5→0.85（玩家攻击力降低，击杀更需走位集火）
  baseMag: 30,               // 24→30：降低换弹频率，让射击更连贯
  magPerLevel: 4,
  baseReload: 1.05,           // 1.35→1.05：换弹不应占据超过 1/3 的战斗时间
  manualReloadKey: 'r',

  // 导弹：全向搜索，不要求机头对准，不需要锁定时间
  missileSpeed: 340,
  missileTurn: 5.0,
  missileRange: 1600,         // 覆盖整个战场（对角线约 1487），真正全向无死角
  missileCd: 1.0,
  missileLife: 5.5,

  // 敌方：高攻击欲望 + 多样攻击 + 预判射击 + 预警 + 同屏上限
  enemyBulletSpeed: 228,       // 弹速回调 250→228 稍微降低敌人强度
  enemyBulletCap: 52,          // 普通敌机同屏弹量上限
  bossBulletCap: 150,          // Boss 弹幕独立上限（密集弹幕不被普通上限截断）
  enemyWarn: 0.48,            // 预警 0.42→0.48 给更多反应时间
  fireRelax: 0.40,            // 间隔 0.36→0.40 射速回调
  fireRateFloor: 0.60,        // 前期下限 0.55→0.60
  crowdRelax: 0.04,           // 同屏拥挤放慢
  invulnTime: 1.1,            // 0.7→1.1：受击后必须有足够时间脱离弹幕（实测 0.7 时两次受伤间隔仅 0.9s）

  // 新攻击参数
  tracerSpeed: 300,            // 追踪弹速度
  tracerTurn: 2.5,             // 追踪弹转向
  tracerLife: 4.0,
  tracerMax: 8,                // 同屏追踪弹上限（超过后新弹降级为直线弹，避免"接力追人"）
  enemyWarnFar: 1.6,           // 远距离（>760px）提前预警：给玩家更长的躲避窗口
  laserWarn: 1.0,              // 激光预警时间
  laserActive: 0.3,            // 激光持续
  bombSpeed: 90,               // 轰炸机投放的炸弹速度
  bombR: 12,                   // 炸弹半径
  ramDmg: 18,                  // 自爆冲撞伤害

  // 波次规模：大幅提升
  waveScale: 2.8,
  waveMin: 8,
  waveMax: 18,
  escortCount: 3,             // Boss 出场时的护航机数量

  // 障碍物 / 掩体
  obstacleMinGap: 132,        // 障碍之间最小间距
  obstacleSafeR: 175,         // 玩家出生点周围禁放半径
  obstacleBand: [250, 520],   // 只放在战场中段，不挡敌机出生区与 Boss 入场区
  obstacleHP: 14,             // 基准耐久（按类型倍率），约 4~6 秒集中火力可碎
  obstacleSteer: 92,          // 敌机开始绕行的距离余量

  // 收集
  pickupMagnet: 175,
  pickupRadius: 24,
  supplyChance: 0.30,         // 击落掉落"弹药补给"概率
  supplyMissiles: 2,

  // 音频（Web Audio 程序化合成，无外部文件）；实际值由 localStorage 持久化的 AUDIO.musicVol/sfxVol 决定
  musicVolume: 0.30,
  sfxVolume: 0.42,

  maxParticles: 340,
  SCALE: { enemyHP: 0.75, upgradeCost: 0.2 },
};

/* --- 敌机数据（HP / 伤害 / 经验 / 掉落沿用策划案 3.4 节） -------- */
/* fire = 开火基准间隔（秒，越小越主动）。
 * atk = 攻击类型：
 *   single  单发直射
 *   spread  三发散射
 *   tracer  追踪弹（缓慢追踪玩家）
 *   laser   激光预警→直线穿透
 *   ram     自爆冲撞（不射击，加速撞玩家）
 *   bomb    投放区域炸弹（轰炸机专用）
 * shape = 渲染轮廓，用于敌我辨识 */
const ENEMY = {
  scout:   { name:'蜂鸟·侦察机',   hp:22,  speed:88,  turn:1.10, fire:1.7,  dmg:1,  exp:10, r:18, color:'#5a9ad0', edge:'#8fcfff', ai:'chase',  atk:'single', shape:'arrow',   drop:[1,1,0] },
  light:   { name:'海燕·轻型截击机', hp:42, speed:104, turn:1.40, fire:1.45, dmg:1, exp:12, r:22, color:'#e07a4a', edge:'#ffb070', ai:'chase',  atk:'spread', shape:'diamond', drop:[2,2,0] },
  medium:  { name:'中型战机', hp:105, speed:92,  turn:1.10, fire:1.25,  dmg:2,  exp:30, r:28, color:'#d04030', edge:'#ff8060', ai:'flank',  atk:'spread', shape:'twin',   drop:[3,3,1] },
  heavy:   { name:'重锤·追踪火力机', hp:210, speed:72, turn:0.85, fire:1.15, dmg:2, exp:35, r:34, color:'#b03040', edge:'#ff5060', ai:'chase', atk:'tracer', shape:'block', drop:[5,4,2] },
  elite:   { name:'精英战机', hp:350, speed:118, turn:1.65, fire:1.05,  dmg:1,  exp:85, r:30, color:'#c050e0', edge:'#e08aff', ai:'flank',  atk:'tracer', shape:'dart',   drop:[5,6,3] },
  bomber:  { name:'夜枭·轰炸机', hp:170, speed:62, turn:0.30, fire:2.0, dmg:2, exp:45, r:40, color:'#6a7a96', edge:'#a0b0d0', ai:'bomber', atk:'bomb',  shape:'bomber', drop:[4,3,1] },
  // 固定炮塔：黄色激光，1 点伤害，可穿透掩体，无瞄准预警（直接发射）
  turret:  { name:'铁壁·激光炮台', hp:140, speed:0, turn:0, fire:1.5, dmg:1, exp:22, r:30, color:'#c0a050', edge:'#ffd870', ai:'turret', atk:'laser', shape:'hex', drop:[3,2,1] },
  rammer:  { name:'狂徒·自爆无人机', hp:30, speed:140, turn:2.00, fire:0, dmg:2, exp:15, r:20, color:'#ff6030', edge:'#ffaa40', ai:'chase', atk:'ram', shape:'shark', drop:[2,0,0] },
  stealth: { name:'白雾·隐形战机', hp:200, speed:126, turn:1.55, fire:1.35, dmg:1, exp:65, r:26, color:'#5fd0c0', edge:'#a0ffe8', ai:'flank', atk:'spread', shape:'ghost', drop:[3,4,3] },
};

/* --- Boss（HP 加大、弹幕更密、新增 spiral 与 cross 模式） ------------- */
const BOSSES = {
  gunboat:   { name:'剃刀-01 · 峡谷伏击者',   hp:900,  r:68, speed:56, fire:1.0, dmg:1,  exp:220, color:'#d04050', edge:'#ff6070', pattern:'fan',     drop:[20,18,6,0] },
  heavyboss: { name:'雷鸣之锤 · 风暴猎手',   hp:1500, r:74, speed:66, fire:0.9, dmg:2,  exp:300, color:'#e05030', edge:'#ff7050', pattern:'ring',    drop:[24,22,8,0] },
  phantom:   { name:'幽灵-零号 · 极夜刺客',  hp:1300, r:64, speed:86, fire:1.0, dmg:1,  exp:320, color:'#40c0d0', edge:'#80ffe8', pattern:'spiral',  drop:[26,24,8,0], stealth:true },
  fortress:  { name:'堡垒意志·赫拉 · 云海守门人', hp:2400, r:96, speed:44, fire:0.85,dmg:2, exp:440, color:'#c87030', edge:'#ffa850', pattern:'cross', drop:[32,30,12,0] },
  // 终极要塞：攻击间隔 0.75→0.52（更主动），基础伤害 2 点（普通弹幕）
  citadel:   { name:'神谕之穹 · 苍穹终极要塞', hp:4600, r:112,speed:50, fire:0.34,dmg:2,  exp:650, color:'#d0308a', edge:'#ff60b0', pattern:'stages',  drop:[50,44,20,3] },
};

/* --- 10 关（名称 / 环境 / 新要素 / Boss 分布严格对齐策划案 4.1） ---- */
/* obs: [掩体数量, 允许的类型]。掩体挡双方子弹与移动，可被打碎掉落材料；
 * 导弹从掩体上方掠过，不会被阻挡。 */
const LEVELS = [
  { id:1, name:'初次升空', env:'晴空 · 海洋', new:'基本操作教学',
    bg:['#0d2c50','#2f7ac4','#9fd0ee'], accent:'#54e0ff',
    brief:'教学关：WASD 移动，鼠标指向哪里机头就转向哪里。敌机会主动开火，看到红色预警线就横向拉开。',
    story:'太平洋晴空之下，凯尔驾驶「苍穹之翼」强行离舰。成群「蜂鸟」侦察突击机率先扑来，用密密麻麻的预警线试探这架新机。凯尔在实战第一刻熟悉机动与规避，打响人类夺回制空权的第一枪。',
    diff:{ dmg:0.34, fireRate:0.46, turn:0.62, openFire:840 }, targetTime:110, mode:'waves', boss:null,
    obs:[1,['rock','debris']],
    waves:[ ['scout','scout','scout'], ['scout','scout','light','light'] ] },

  { id:2, name:'暮色突袭', env:'黄昏 · 海岸', new:'导弹全向搜索 + 散射弹',
    bg:['#2a1436','#8a3f6a','#f6b07a'], accent:'#ffb066',
    brief:'轻型战机会三发散射弹，横向移动才能全躲。按 F 发射导弹可全屏自动搜索。',
    story:'赤红暮色笼罩海岸线，「海燕」轻型截击机群正疯狂封锁联合军海上补给线。凯尔带队俯冲切入战局，导弹全向锁定系统首次全功率投入实战，在夕阳余晖中将扑向补给舰队的敌机逐一锁死。',
    diff:{ dmg:0.46, fireRate:0.54, turn:0.74, openFire:900 }, targetTime:145, mode:'waves', boss:null,
    obs:[2,['rock','debris','mine']],
    waves:[ ['light','light','scout','scout'], ['light','medium','light','scout'], ['medium','light','light','bomber'] ] },

  { id:3, name:'峡谷穿越', env:'峡谷 · 岩壁', new:'地形规避 + 首个 Boss',
    bg:['#101d28','#3b5a62','#8fa6a0'], accent:'#7fe0c0',
    brief:'峡谷浮岩密布，敌机会绕行包抄。Boss 炮艇机会发射扇形弹幕，注意走位。',
    story:'为绕开防空网，联合军深入敌后穿越裂谷。浮空岩壁间潜伏着重型炮艇机「剃刀-01」——它冷酷地卡住崖壁死角，用重炮逼迫凯尔走入险境。凯尔在乱石与交叉火力中迎来首次 Boss 战，拼出通往敌后纵队的唯一生路。',
    diff:{ dmg:0.59, fireRate:0.63, turn:0.84, openFire:960 }, targetTime:200, mode:'waves', boss:'gunboat',
    obs:[3,['rock','tower','barrier']],
    waves:[ ['medium','light','light','scout'], ['medium','medium','heavy','light'] ] },

  { id:4, name:'钢铁要塞', env:'山地 · 要塞', new:'防空炮激光 + 自爆机',
    bg:['#241c16','#5a4838','#a08a6c'], accent:'#ffc078',
    brief:'防空炮台发射激光前有 1 秒黄色预警线。自爆机会加速冲撞，提前击落或闪避。',
    story:'冲出峡谷，一座山地要塞横亘眼前。「铁壁」激光炮塔织成封锁光网，「狂徒」自爆机则发疯般尖啸撞来。凯尔在弹雨与撞击的双重夹击下强行突围，摧毁要塞防空节点，为后续部队撕开缺口。',
    diff:{ dmg:0.75, fireRate:0.80, turn:0.95, openFire:1020 }, targetTime:195, mode:'waves', boss:null,
    obs:[5,['tower','rock','bunker']],
    waves:[ ['turret','scout','scout','rammer'], ['turret','turret','light','light','rammer'], ['turret','turret','medium','medium','rammer'] ] },

  { id:5, name:'雷暴交锋', env:'雷暴 · 积雨云', new:'追踪弹 + 中型 Boss',
    bg:['#0b1024','#2c2c58','#5c4a78'], accent:'#b08cff',
    brief:'重型战机会发射追踪弹，持续移动才能甩掉。击落重型战机·改即可通关。',
    story:'凯尔钻入狂暴的积雨云层，「重锤」战机发射的追踪弹死死咬住尾焰，而风暴眼中的王牌「雷鸣之锤」已狂傲亮剑。电闪雷鸣之间，凯尔与这位风暴猎手展开生死缠斗，在强干扰与狂风中硬生生杀出一条血路。',
    diff:{ dmg:0.85, fireRate:0.85, turn:1.00, openFire:1080 }, targetTime:220, mode:'waves', boss:'heavyboss',
    obs:[6,['cloud','rock','satellite']],
    waves:[ ['medium','medium','elite','light'], ['heavy','medium','elite','light'] ] },

  { id:6, name:'轰炸拦截', env:'夜空 · 城市', new:'区域轰炸 + 自爆机',
    bg:['#070d20','#172a4a','#3a5a7a'], accent:'#6aa8ff',
    brief:'轰炸机投放区域炸弹，落地范围爆炸。自爆机混入编队，优先清理。',
    story:'夜幕降临，庞大的「夜枭」轰炸机群正借着黑夜对后方城市实施地毯式轰炸，几架「狂徒」自爆机还混在编队里伺机冲撞。凯尔小队全速返航拦截，在火光映照的夜空里争分夺秒，赶在城市沦为焦土前清剿全部目标。',
    diff:{ dmg:0.85, fireRate:0.90, turn:1.00, openFire:1100 }, targetTime:200, mode:'waves', boss:null,
    obs:[4,['debris','tower','mine']],
    waves:[ ['bomber','bomber','light','rammer'], ['bomber','bomber','medium','light','rammer'], ['bomber','bomber','bomber','heavy','rammer'] ] },

  { id:7, name:'暗夜猎杀', env:'夜间 · 雪原', new:'隐身敌机 + 螺旋弹幕 Boss',
    bg:['#08121f','#1c3550','#6f90a8'], accent:'#9fe8ff',
    brief:'隐形战机周期性半透明，开火瞬间显形。Boss 幽灵发射螺旋弹幕，间隙穿过。',
    story:'极地极夜死寂冰冷，「白雾」隐形战机只在开火瞬间暴露火光，而王牌刺客「幽灵-零号」更以冰冷的螺旋弹幕封死空域。凯尔在漆黑雪夜中死盯每一次闪光，在绝境之中反猎杀隐匿的幽灵。',
    diff:{ dmg:0.90, fireRate:0.95, turn:1.05, openFire:1160 }, targetTime:225, mode:'waves', boss:'phantom',
    obs:[5,['crystal','cloud','nebula']],
    waves:[ ['stealth','stealth','light','scout'], ['stealth','elite','medium','light'] ] },

  { id:8, name:'最终防线', env:'日出 · 云海', new:'大规模混战 + 十字弹幕 Boss',
    bg:['#3a1e38','#b45f52','#ffd08a'], accent:'#ffd08a',
    brief:'本关敌机数量最多。Boss 空中堡垒发射十字交叉弹幕，找安全角度穿过。',
    story:'第一缕晨光刺破云海，联合军吹响全面反攻号角，空中堡垒「堡垒意志·赫拉」却冷酷守住通往敌都的最后防线。它把整片云海变成精密的几何死局，十字交叉弹幕层层推进，凯尔迎着日出强行破阵，击碎敌军最后一道屏障。',
    diff:{ dmg:0.95, fireRate:1.00, turn:1.05, openFire:1200 }, targetTime:260, mode:'waves', boss:'fortress',
    obs:[7,['rock','tower','bunker','barrier']],
    waves:[ ['heavy','heavy','elite','light','rammer'], ['elite','elite','medium','medium','light','rammer'] ] },

  { id:9, name:'深入敌后', env:'暴风 · 深渊', new:'高强度生存 + 限时',
    bg:['#04121a','#123a3c','#2f6a60'], accent:'#6fe0b0',
    brief:'生存战：撑过 55 秒即为胜利。敌机分批增援，同屏压力适中，不必清场，活着最重要。',
    story:'突破防线后，凯尔单机孤军深入敌军腹地却遭重重包围，「风暴围猎群」从四面八方持续压上。无援军、无退路，狂暴风暴席卷深渊——凯尔死死咬牙撑过 55 秒，用顽强的求生意志等到主力抵达。活着，就是唯一的胜利。',
    diff:{ dmg:0.95, fireRate:0.95, turn:1.00, openFire:1180 }, targetTime:65, mode:'survive', duration:55, boss:null,
    obs:[5,['cloud','rock','mine','nebula']],
    // 生存模式专属刷怪参数：节奏适中，给玩家喘息空间
    survive:{ spawnGap:4.6, aliveCap:7, waveSize:4 },
    waves:[ ['light','light','medium','rammer'],
            ['elite','heavy','light','scout'],
            ['medium','medium','elite','rammer'],
            ['heavy','elite','elite','light','rammer'],
            ['scout','scout','medium','heavy','rammer'],
            ['elite','heavy','heavy','light','light','rammer'] ] },

  { id:10, name:'苍穹之巅', env:'平流层 · 太空边缘', new:'终极 Boss 四阶段',
    bg:['#04040f','#1a1030','#4a1e50'], accent:'#ff7ac0',
    brief:'最终决战。终极要塞随血量切换四种弹幕：扇形→环形→螺旋→全弹齐射，阶段切换时短暂停火。',
    story:'主力终于杀到，凯尔驾驶「苍穹之翼」一路拉升，冲破云层直抵稀薄的平流层与太空边缘。苍穹终极要塞「神谕之穹」悬浮云端，随血量下降依次切换四种狂暴弹幕，居高临下考验人类极限。凯尔拼尽全力将其击溃——此战之后，人类解锁两项科技研发，彻底改写战争结局。',
    diff:{ dmg:1.00, fireRate:1.10, turn:1.10, openFire:1280 }, targetTime:280, mode:'waves', boss:'citadel',
    obs:[8,['crystal','cloud','satellite','nebula']],
    waves:[ ['elite','elite','heavy','heavy','rammer'] ] },
];

/* --- 升级表（基准值来自 02-数值验算表.csv；消耗按 SCALE 缩放） ----- */
/* --- 武器升级树（6 种武器，各自独立等级至 8 级，机库切换） -----------
 * bullet:    普通直射弹，高射速
 * shotgun:   三发散弹，近距离大范围，弹道扩散
 * ricochet:  反弹弹，碰到边界反弹 1~3 次，弹道折线
 * 每种武器 cost 数组：下标 0 = 解锁价（需先买），1+ = 升级价。
 * 购买 cost[0] 时解锁并切换到该武器；已有武器升级走 cost[1+]。 */
const UP = {
  weapons: {
    bullet:   { label:'普通弹',   tag:'普', color:'#8fe8ff', feat:'直射 · 高射速',
                mat:'alloy',   unlock:0,  cost:[0,10,24,50,100,200,340,520],
                dmg:[4,6,8,11,15,21,28,36], rate:[11,12,13,14,15,17,18,19], mag:[24,28,32,36,40,44,48,52] },
    shotgun:  { label:'散弹',     tag:'散', color:'#ffcf9a', feat:'散射 · 近距离覆盖',
                mat:'alloy',   unlock:30, cost:[30,14,30,60,110,190,300,460],
                dmg:[4,5,6,8,11,15,20,27], rate:[2.6,2.8,3.0,3.3,3.6,4.0,4.3,4.6], pellets:3, spread:0.34, mag:[8,10,12,14,16,20,24,28] },
    ricochet: { label:'反弹弹',   tag:'反', color:'#d9a8ff', feat:'反弹 · 折线搜索',
                mat:'crystal', unlock:50, cost:[50,22,46,90,160,280,440,660],
                dmg:[3,4,5,7,9,12,16,21], rate:[3.5,3.8,4.2,4.6,5.0,5.5,5.9,6.3], bounces:1, mag:[16,20,24,28,32,36,40,44] },
    // ---- 新增武器（机库可解锁） ----
    homing:   { label:'追踪弹',   tag:'追', color:'#ffb066', feat:'自动锁定 · 拐弯追踪',
                mat:'crystal', unlock:70, cost:[70,28,58,110,190,330,520,780],
                dmg:[10,14,18,24,32,44,58,75], rate:[4,4.5,5,5.5,6,7,7.5,8], mag:[10,12,14,16,18,22,26,30] },
    minigun:  { label:'机炮',     tag:'炮', color:'#ff8a5a', feat:'密集火力 · 弹雨压制',
                mat:'alloy',   unlock:90, cost:[90,34,70,130,230,400,620,920],
                dmg:[3,4,5,6,8,11,14,18], rate:[16,17,18,19,21,23,25,27], spread:0.06, pellets:1, mag:[40,48,56,64,72,84,96,108] },
    ion:      { label:'离子炮',   tag:'离', color:'#ff5aa8', feat:'重型穿透 · 打穿一整列',
                mat:'core',    unlock:100, cost:[100,36,70,120,190,280,400,560],
                dmg:[26,36,48,64,86,116,152,196], rate:[1.4,1.6,1.8,2.0,2.2,2.5,2.7,3.0], pen:5, mag:[6,7,8,9,10,12,14,16] },
  },
  weaponOrder: ['bullet','shotgun','ricochet','homing','minigun','ion'],
  missile: { label:'导弹', tag:'弹', mat:'crystal', cost:[0,15,40,100,225,475], dmg:[28,38,52,70,95,126],   ammo:[8,10,12,14,16,20] },
  engine:  { label:'引擎', tag:'擎', mat:'core',    cost:[0,5,15,35,80,170],   speed:[1,1.06,1.12,1.2,1.3,1.45], hp:[0,1,2,3,4,5] },
  shield:  { label:'护盾', tag:'盾', mat:'alloy',   cost:[50,130,290],         val:[0,1,2,3], regen:[0,0.3,0.45,0.6] },
  // 通关最后一关（第 10 关，best>=10）后解锁研发的科技
  missileFast: { label:'导弹快速发射', tag:'速', mat:'chip', unlockAt:10,
                 cost:[26], cd:[1.0,0.35] },        // 一次研发即满级：冷却 1.0s → 0.35s
  autoLoad:    { label:'自动装填',     tag:'填', mat:'chip', unlockAt:10,
                 cost:[30], reload:[1.0,0.4] },     // 一次研发即满级：自动换弹 + 速度 ×2.5
};
const TECH_KEYS = ['missileFast','autoLoad'];   // 通关最后一关后可研发的科技
function techUnlocked(key){ return (G.save.best||0) >= (UP[key].unlockAt||1); }
const MAT_NAME  = { alloy:'合金', crystal:'晶体', core:'核心', chip:'芯片' };
const MAT_COLOR = { alloy:'#dfe6ee', crystal:'#ffa94d', core:'#54b8ff', chip:'#c77dff' };
const MAT_KEYS  = ['alloy','crystal','core','chip'];
const XP_TABLE  = [0,200,500,1000,1800,3000,4800,7500,11000,16000];

/* --- 存档 ---------------------------------------------------------- */
const SAVE_KEY = 'skywing2d.save.v1';
function defaultSave(){
  return {
    exp:0, mat:{ alloy:48, crystal:16, core:6, chip:0 },
    up:{ weapon:'bullet',
         weapons:{ bullet:1, shotgun:0, ricochet:0, homing:0, minigun:0, ion:0 },
         missile:1, engine:1, shield:0, missileFast:0, autoLoad:0 },
    best:0, ranks:{}
  };
}
function loadSave(){
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!s || !s.up || !s.mat) return defaultSave();
    const d = defaultSave();
    const up = Object.assign({}, d.up, s.up);
    // 武器等级对象兜底
    if (!up.weapons || typeof up.weapons!=='object') up.weapons = Object.assign({}, d.up.weapons);
    else up.weapons = Object.assign({}, d.up.weapons, up.weapons);
    if (!UP.weapons[up.weapon]) up.weapon = 'bullet';
    return {
      exp: s.exp || 0,
      mat: Object.assign({}, d.mat, s.mat),
      up,
      best: s.best || 0,
      ranks: s.ranks || {},
    };
  } catch (e) { return defaultSave(); }
}
function saveGame(){
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) { /* file:// 下可能禁用，忽略 */ }
}
function playerLevel(){
  let lv = 1;
  for (let i=1;i<XP_TABLE.length;i++) if (G.save.exp >= XP_TABLE[i]) lv = i+1;
  return lv;
}

/* --- 全局状态 ------------------------------------------------------ */
const G = {
  phase: 'menu',            // menu | intro | playing | hangar | result | end | arsenal
  levelIndex: 0,
  introLv: 0,               // 开场界面正在展示的关卡
  arsenalFrom: 'menu',      // 武器库来源：menu | intro，决定返回目标
  save: loadSave(),
  run: null,
  paused: false,
  t: 0,
  shake: 0,
  flash: 0,
  toastMsg: '', toastT: 0,
  mouse: { x:W/2, y:H*0.30, inside:false },
  autoFire: false,           // 默认手动开火：左键射击，不再自动
  aimMode: 'mouse',         // mouse | auto（T 键切换全自动瞄准）
  god: false,
  touch: { active:false, id:-1, ox:0, oy:0, dx:0, dy:0 },
  touchAim: { active:false, id:-1 },
  stats: { enemyShots:0, obstacleHits:0, obstaclesBroken:0, playerBlocked:0, shotsBlocked:0 },
};

let player = null;
let enemies = [], bullets = [], eBullets = [], missiles = [], pickups = [], particles = [], floaters = [], obstacles = [], fx = [];
let canvas = null, ctx = null, dpr = 1, viewScale = 1;
const keys = Object.create(null);
let fireHeld = false;
let lastTs = 0, rafId = 0;

/* --- 小工具 -------------------------------------------------------- */
const $ = id => document.getElementById(id);
const rand = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => v<a?a:(v>b?b:v);
const lerp = (a,b,t) => a+(b-a)*t;
const dist2 = (ax,ay,bx,by) => { const dx=bx-ax, dy=by-ay; return dx*dx+dy*dy; };
const dist = (ax,ay,bx,by) => Math.hypot(bx-ax, by-ay);
const normAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
function rotateTowards(a,b,maxStep){ return a + clamp(normAngle(b-a), -maxStep, maxStep); }
function fmtTime(s){
  s = Math.max(0, Math.floor(s));
  return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
}
function toast(msg, dur){
  G.toastMsg = msg; G.toastT = dur || 1.8;
}
function floatText(x,y,text,color){
  if (floaters.length > 40) floaters.shift();
  floaters.push({ x, y, text, color:color||'#ffffff', life:0.9, max:0.9 });
}
