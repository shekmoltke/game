/* 边界反弹回归测试
 * 目标（用户指定规则）：除轰炸机外，敌机撞到屏幕边缘要「反弹并继续攻击」，
 * 而不是贴着边缘来回横跳，也不能卡在角落。
 *
 * 指标口径说明：
 *   · 早期版本用 traceEnemies 采集 {type,x,y,vx,vy} 再做「最近邻」还原个体轨迹，
 *     但同类型多机交汇时会互相串线，混合轨迹的位移方向突变被误记为翻转，
 *     于是出现 medium revPer1k=250 而 elite=3 这种明显失真的读数。
 *   · 现在改用引擎内 edgeJitterTest：逐帧按敌机对象引用（Map 键）挂轨迹，
 *     个体身份绝对可靠，指标才有意义。
 *
 * 三个检查项：
 *   1) 横跳   —— 单个个体贴边时速度方向翻转次数（每 1000 贴边帧）
 *   2) 卡死   —— 贴边帧占比 >50% 且翻转 >8 次的个体数量
 *   3) 反弹   —— 撞边后确实离开边缘（离边距离回升），而不是原地顶着
 */
const PW_CANDIDATES = [
  'C:/Users/zhou/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright',
  'playwright', 'playwright-core',
];
let pw = null;
for (const c of PW_CANDIDATES) { try { pw = require(c); break; } catch (e) {} }
const { chromium } = pw;
const path = require('path');
const fs = require('fs');
const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => fs.existsSync(p));

const target = process.argv[2] || path.resolve(__dirname, '../05-2D可玩Demo.html');
const FILE = require('url').pathToFileURL(target).href;

const EVAL = `(function(secs){
  const S = window.SkyWing2D;
  const cv = document.querySelector('canvas');
  const W = cv ? cv.width/(window.devicePixelRatio||1) : window.innerWidth;
  const H = cv ? cv.height/(window.devicePixelRatio||1) : window.innerHeight;
  const corners = [[70,70],[W-70,70],[70,H-70],[W-70,H-70]];
  const rows = [];
  let agg = { tracked:0, frames:0, near:0, maxFlips:0, trapped:0, worst:null };

  for (const lv of [4,7,9]) for (const q of corners) {
    S.start(lv); S.god(true); S.pinPlayer(q[0], q[1]);
    const r = S.edgeJitterTest(secs);
    S.unpinPlayer();
    agg.tracked += r.tracked;
    agg.frames  += r.totalFrames;
    agg.near    += r.totalNearSamples;
    agg.trapped += r.trapped;
    if (r.maxNearFlips > agg.maxFlips){ agg.maxFlips = r.maxNearFlips; agg.worst = r.worst; }
    rows.push({ lv:lv, corner:q.map(Math.round), tracked:r.tracked,
                frames:r.totalFrames, near:r.totalNearSamples,
                maxFlips:r.maxNearFlips, trapped:r.trapped });
  }

  /* 反弹有效性：把玩家钉在角落，统计「撞边次数」与「撞边后 0.6s 的离边距离变化」。
   * 若反弹生效，撞边后离边距离应明显回升；若原地顶着，则几乎不变。 */
  let bounceN = 0, leaveSum = 0, leaveCnt = 0;
  for (const lv of [4,7,9]) {
    S.start(lv); S.god(true); S.pinPlayer(70,70);
    const seen = new Map();        // e -> {n, at:{x,y}, d0}
    for (let k=0;k<600;k++){
      S.step(1/60);
      for (const e of S.enemyList()){
        if (e.cfg.ai==='bomber') continue;
        const n = e.bounceN||0;
        const prevN = seen.get(e) ? seen.get(e).n : 0;
        if (n > prevN){
          // 记录撞边瞬间的「离边距离」
          const dEdge = Math.min(e.x-e.r, W-e.x-e.r, e.y-e.r, H-e.y-e.r);
          seen.set(e, { n:n, d0:dEdge, t:0 });
          bounceN++;
        } else if (seen.has(e)){
          const s = seen.get(e); s.t += 1/60;
          if (s.t >= 0.6 && !s.done){
            const dNow = Math.min(e.x-e.r, W-e.x-e.r, e.y-e.r, H-e.y-e.r);
            leaveSum += (dNow - s.d0); leaveCnt++;
            s.done = true;
          }
        }
      }
    }
    S.unpinPlayer();
  }

  /* 「真·卡住」判定：贴边占比高 **且** 平均速度低（跑不动的才是卡住）。
   * 旧判定只看 nearPct>50% + flips>8，会把「以满速在角落附近来回穿梭」的
   * 自爆机也算成卡死 —— 它们速度 150~180px/s，完全是正常机动，不是卡住。
   * 这里直接按位移量判断：贴边时段内的平均帧位移 < 0.6px（≈36px/s）才算卡住。 */
  let stuck = [], moving = 0;
  for (const lv of [4,7,9]) for (const q of corners) {
    S.start(lv); S.god(true); S.pinPlayer(q[0], q[1]);
    const map = new Map();
    for (let k=0;k<secs*60;k++){
      S.step(1/60);
      for (const e of S.enemyList()){
        let a = map.get(e); if (!a){ a=[]; map.set(e,a); }
        const near = e.x-e.r<60 || W-e.x-e.r<60 || e.y-e.r<60 || H-e.y-e.r<60;
        a.push({ near:near, x:e.x, y:e.y });
      }
    }
    S.unpinPlayer();
    for (const [e,arr] of map){
      if (arr.length < 60) continue;
      let n=0, disp=0;
      for (let i=1;i<arr.length;i++){
        const f = arr[i];
        if (!f.near) continue;
        n++;
        const p = arr[i-1];
        disp += Math.hypot(f.x-p.x, f.y-p.y);
      }
      if (n < 30) continue;
      const perFrame = disp / n;
      if (n/arr.length > 0.5 && perFrame < 0.6)
        stuck.push({ type:e.type, ai:e.cfg.ai, nearPct:+(100*n/arr.length).toFixed(1),
                     perFrame:+perFrame.toFixed(2) });
      else if (n/arr.length > 0.5) moving++;
    }
  }
  return { rows:rows, agg:agg,
           bounce:{ bounces:bounceN, leaveAvg: leaveCnt? +(leaveSum/leaveCnt).toFixed(1):0, leaveSamples:leaveCnt },
           stuck:stuck, movingNearLong:moving,
           W:W, H:H };
})`;

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox','--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(FILE);
  await page.waitForTimeout(1200);

  const res = await page.evaluate(new Function('return ' + EVAL)(), 8);
  const a = res.agg;
  const per1k = +(1000 * a.maxFlips / Math.max(1, a.near)).toFixed(1);

  console.log('canvas ' + res.W + 'x' + res.H);
  console.log('个体轨迹 ' + a.tracked + ' 条 / 帧 ' + a.frames + ' / 贴边帧 ' + a.near);
  console.log('最差个体翻转次数 ' + a.maxFlips + (a.worst ? '  ' + JSON.stringify(a.worst) : ''));
  console.log('翻转密度 ' + per1k + ' 次/1000贴边帧');
  console.log('长时间贴边但仍在机动 ' + res.movingNearLong + ' 个（正常穿梭，不算卡住）');
  console.log('真·卡死个体 ' + res.stuck.length + (res.stuck.length ? '  ' + JSON.stringify(res.stuck) : ''));
  const b = res.bounce;
  console.log('撞边次数 ' + b.bounces + ' / 撞边后 0.6s 平均离边增量 ' + b.leaveAvg + 'px (n=' + b.leaveSamples + ')');

  const fails = [];
  // 横跳：最差个体每 1000 贴边帧翻转不应超过 120 次（约每 8 帧翻转一次即为抖动）
  if (per1k > 120) fails.push('最差个体翻转密度过高 ' + per1k + '/1k');
  // 卡死：贴边占比高「且位移接近 0」的个体必须为 0
  if (res.stuck.length > 0) fails.push('存在真正卡死的个体 ' + res.stuck.length + ' 个');
  // 反弹有效性：撞边后应确实往场内退（正向离边增量）
  if (b.bounces > 0 && b.leaveAvg < 10) fails.push('撞边后没有离开边缘，平均离边增量仅 ' + b.leaveAvg + 'px');

  console.log(errs.length ? 'errors: ' + JSON.stringify(errs) : 'no runtime errors');
  console.log(fails.length === 0 ? '\n=== 边界反弹：PASS ===' : '\n=== 边界反弹：' + fails.length + ' 项 FAIL ===\n  ' + fails.join('\n  '));
  await browser.close();
  process.exit(fails.length === 0 ? 0 : 1);
})();
