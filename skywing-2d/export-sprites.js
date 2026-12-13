/* 导出全部敌机贴图（PNG）
 *
 * 背景：游戏里敌机不是图片资源，而是每帧用 Canvas 矢量绘制的
 *   drawPlane()（轮廓/装甲渐变） + drawEnemyDetail()（霓虹核心/刻线/发光）
 * 本脚本把真实渲染管线搬到离屏画布上，按「机头朝上」的姿态输出成品 PNG，
 * 供美术存档、外部工具复用或做图鉴用。
 *
 * 输出目录：sprites/
 *   enemy-<key>.png      单机贴图（透明底，机头朝上）
 *   enemy-<key>@2x.png   2 倍图
 *   boss-<key>.png       每个 Boss 单独一张
 *   sheet.png            全部敌机图集（带名称标注）
 *
 * 用法: node export-sprites.js [--scale=2] [--size=256]
 */
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const PW_CANDIDATES = [
  'C:/Users/zhou/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright',
  'playwright', 'playwright-core',
];
let pw = null;
for (const c of PW_CANDIDATES){ try { pw = require(c); break; } catch (e) {} }
if (!pw) throw new Error('Playwright not found');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => fs.existsSync(p));

const HTML = path.resolve(__dirname, '..', '05-2D可玩Demo.html');
const OUT  = path.join(__dirname, 'sprites');

/* 敌机/Boss 类型表定义在游戏 IIFE 内部，页面里取不到。
 * 直接从 p1-config.js 源码里截取 ENEMY / BOSSES 两个对象字面量再求值。 */
function readManifest(){
  const src = fs.readFileSync(path.join(__dirname, 'p1-config.js'), 'utf8');
  const grab = (name) => {
    const i = src.indexOf('const ' + name + ' = {');
    if (i < 0) throw new Error('p1-config.js 里找不到 ' + name);
    let d = 0, k = src.indexOf('{', i);
    for (; k < src.length; k++){
      if (src[k] === '{') d++;
      else if (src[k] === '}'){ d--; if (!d){ k++; break; } }
    }
    return src.slice(src.indexOf('{', i), k);
  };
  return { ENEMY: eval('(' + grab('ENEMY') + ')'), BOSSES: eval('(' + grab('BOSSES') + ')') };
}
const MANIFEST = readManifest();

const argv = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = argv.find(a => a.startsWith('--' + k + '='));
  return hit ? Number(hit.split('=')[1]) : d;
};
const SCALE = argOf('scale', 2);     // 单张图倍率
const SIZE  = argOf('size', 512);    // 单张画布边长（CSS px）

/* 页面内执行：把每个单位画到独立画布并返回 dataURL。
 * 关键点：
 *   · 姿态统一 —— 游戏里机头朝 +X（右），导出时额外 rotate(-90°) 变成机头朝上；
 *   · 留白按机体实际外扩范围算（Boss 有环/尖刺会超出 r），避免被裁；
 *   · 用 opt.g 传离屏 context，drawPlane 内部会用它而不是主画布。 */
const EXPORT_FN = `(function(cfg){
  const S = window.SkyWing2D;
  S.start(1);                                   // 初始化引擎，让 hexMix / sciFiHull 等可用
  const drawPlane = S.drawPlane;                 // 真实渲染管线（机头朝 +X）
  const cat = S.catalog();                       // 类型表快照（引擎内才有 ENEMY/BOSSES）
  const ENEMY = cat.enemies, BOSSES = cat.bosses;
  const out = { enemies: [], bosses: [] };

  function render(unit, size, scale){
    const isBoss = !!unit.isBoss;
    const pad = isBoss ? 1.28 : 1.18;           // 相对 r 的外扩系数（Boss 环/尖刺更大）
    const r   = unit.r;
    const half = r * pad;
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.round(size * scale);
    const g = cv.getContext('2d');
    g.scale(size*scale/(half*2), size*scale/(half*2));
    g.translate(half, half);
    g.rotate(-Math.PI/2);                       // 机头朝 +X → 朝上
    /* 阴影会溢出机体范围，先设好留白再画；shadowBlur 在离屏画布上
     * 按 CSS px 计算，这里已由 scale 放大，视觉上一致。 */
    try {
      drawPlane(0, 0, 0, r, unit.color, {
        g, shape: unit.shape, edge: unit.edge, alpha: 1,
        boss: isBoss, bossType: isBoss ? unit.type : null, glow: true,
      });
    } catch (err){
      return { error: String(err && err.message || err) };
    }
    return { url: cv.toDataURL('image/png'), w: cv.width, h: cv.height };
  }

  /* 枚举敌机类型（跳过 speed=0 的固定炮塔之外不做区分，炮塔也要导出） */
  for (const key of Object.keys(ENEMY)){
    const c = ENEMY[key];
    const res = render({ type:key, r:c.r, color:c.color, edge:c.edge, shape:c.shape, isBoss:false }, cfg.size, cfg.scale);
    out.enemies.push(Object.assign({ key, name:c.name, r:c.r, color:c.color, edge:c.edge, shape:c.shape }, res));
  }
  for (const key of Object.keys(BOSSES)){
    const c = BOSSES[key];
    const res = render({ type:key, r:c.r, color:c.color, edge:c.edge, shape:'boss', isBoss:true }, cfg.size, cfg.scale);
    out.bosses.push(Object.assign({ key, name:c.name, r:c.r, color:c.color, edge:c.edge, shape:'boss' }, res));
  }

  const all = out.enemies.concat(out.bosses);
  const rows = Math.ceil(all.length / 7);

  /* 图集：7 列网格，每格带名称 + 色点。
   * 页面内无法同步等待 Image 加载，所以改为：所有单图 dataURL 传回 Node 后，
   * 再用 Playwright 开一张空白页，把图片写到临时 <img> 并等待 onload，
   * 然后绘制到离屏 canvas。这样无需安装 canvas/skia 包。 */
  return { out, grid: { cols:7, rows, cell:220, labelH:34, sheetW:7*220, sheetH: rows*(220+34)+56 } };
})`;

function saveDataURL(dataURL, file){
  const b64 = dataURL.split(',')[1];
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}

async function buildSheetInPage(page, res, outDir){
  const { out, grid } = res;
  const all = out.enemies.concat(out.bosses);
  const { cols, cell, labelH, sheetW, sheetH } = grid;
  const payload = JSON.stringify({ units: all, grid });
  const dataURL = await page.evaluate((json) => {
    const { units, grid } = JSON.parse(json);
    return new Promise((resolve, reject) => {
      const cols = grid.cols, cell = grid.cell, labelH = grid.labelH;
      const sheetW = grid.sheetW, sheetH = grid.sheetH;
      const canvas = document.createElement('canvas');
      canvas.width = sheetW; canvas.height = sheetH;
      const g = canvas.getContext('2d');
      g.fillStyle = '#0b1220'; g.fillRect(0, 0, sheetW, sheetH);
      g.fillStyle = '#9fd0ee'; g.font = 'bold 22px "Microsoft YaHei",sans-serif';
      g.fillText('破晓苍穹 · 敌方单位图集', 24, 38);

      const imgs = units.map(() => null);
      let pend = 0, loaded = 0;
      const tryDraw = () => {
        if (loaded !== pend) return;
        for (let i = 0; i < units.length; i++){
          const u = units[i];
          const cx = (i % cols) * cell, cy = 56 + Math.floor(i / cols) * (cell + labelH);
          if (u.url && imgs[i]) g.drawImage(imgs[i], cx + 10, cy + 6, cell - 20, cell - 20);
          g.fillStyle = u.color;
          g.beginPath(); g.arc(cx + 18, cy + cell + 12, 5, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#dfe9f5'; g.font = '13px "Microsoft YaHei",sans-serif';
          g.fillText(u.name, cx + 30, cy + cell + 17);
        }
        resolve(canvas.toDataURL('image/png'));
      };
      units.forEach((u, i) => {
        if (!u.url) return;
        pend++;
        const img = new Image();
        img.onload = () => { imgs[i] = img; loaded++; tryDraw(); };
        img.onerror = () => { loaded++; tryDraw(); };
        img.src = u.url;
      });
      if (pend === 0) tryDraw();
    });
  }, payload);
  saveDataURL(dataURL, path.join(outDir, 'sheet.png'));
}

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const b = await pw.chromium.launch({
    executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'],
  });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(pathToFileURL(HTML).href);
  await p.waitForTimeout(1500);

  const res = await p.evaluate(
    new Function('return ' + EXPORT_FN)(),
    { size: SIZE, scale: SCALE }
  );

  /* 图集：在 Node 侧用 Playwright 页面再绘制一次，避免同步 Image 加载问题 */
  await buildSheetInPage(p, res, OUT);

  let ok = 0, bad = [];
  const write = (unit, prefix) => {
    if (!unit.url){ bad.push(prefix + unit.key + ': ' + (unit.error || 'no data')); return; }
    saveDataURL(unit.url, path.join(OUT, prefix + unit.key + '.png'));
    ok++;
  };
  for (const u of res.out.enemies) write(u, 'enemy-');
  for (const u of res.out.bosses)  write(u, 'boss-');

  console.log('输出目录 ' + OUT);
  console.log('单图 ' + ok + ' 张（' + SIZE*SCALE + '×' + SIZE*SCALE + '）');
  console.log('图集 sheet.png ' + res.grid.sheetW + '×' + res.grid.sheetH);
  if (bad.length) console.log('失败: ' + bad.join(' | '));
  if (errs.length) console.log('页面错误: ' + errs.slice(0,3).join(' | '));
  await b.close();
})();
