/* =============================================================
 * Part 3 / 4 : Canvas 2D 渲染
 * ============================================================= */

let bgClouds = [], bgStars = [], bgSnow = [], lightningT = 0;

function initBackdrop(){
  bgClouds = [];
  for (let i=0;i<16;i++)
    bgClouds.push({ x:rand(-100,W+100), y:rand(0,H), s:rand(90,240), a:rand(0.03,0.10), v:rand(6,20) });
  bgStars = [];
  for (let i=0;i<130;i++)
    bgStars.push({ x:rand(0,W), y:rand(0,H), r:rand(0.5,1.8), a:rand(0.2,0.9), tw:rand(0,6) });
  bgSnow = [];
  for (let i=0;i<90;i++)
    bgSnow.push({ x:rand(0,W), y:rand(0,H), r:rand(1,2.6), v:rand(30,80), drift:rand(-20,20) });
}

function updateBackdrop(dt){
  const lv = LEVELS[G.levelIndex];
  for (const c of bgClouds){ c.y += c.v*dt; if (c.y>H+c.s) { c.y=-c.s; c.x=rand(-100,W+100); } }
  for (const s of bgSnow){
    s.y += s.v*dt; s.x += s.drift*dt;
    if (s.y>H+5){ s.y=-5; s.x=rand(0,W); }
    if (s.x<-5) s.x=W+5; if (s.x>W+5) s.x=-5;
  }
  if (lv.id===5 && Math.random()<0.005) lightningT = 0.13;
  if (lightningT>0) lightningT-=dt;
}

function drawBackground(lv){
  const g = ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0, lv.bg[0]);
  g.addColorStop(0.55, lv.bg[1]);
  g.addColorStop(1, lv.bg[2]);
  ctx.fillStyle=g; ctx.fillRect(-24,-24,W+48,H+48);

  // 俯视地面 / 海面网格，缓慢下移营造飞行感
  ctx.save();
  ctx.strokeStyle='rgba(255,255,255,0.055)';
  ctx.lineWidth=1;
  const off=(G.t*16)%64;
  for (let x=0;x<=W;x+=64){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y=-64+off;y<H+64;y+=64){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  ctx.restore();

  // 视差云团
  ctx.save();
  for (const c of bgClouds){
    const rg=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,c.s);
    rg.addColorStop(0,'rgba(255,255,255,'+c.a+')');
    rg.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=rg;
    ctx.beginPath(); ctx.ellipse(c.x,c.y,c.s,c.s*0.55,0,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();

  // 关卡专属氛围
  if (lv.id===10 || lv.id===6){
    ctx.save();
    for (const s of bgStars){
      ctx.globalAlpha = s.a*(0.65+0.35*Math.sin(G.t*2+s.tw));
      ctx.fillStyle='#ffffff';
      ctx.fillRect(s.x,s.y,s.r,s.r);
    }
    ctx.restore();
  }
  if (lv.id===7){
    ctx.save(); ctx.fillStyle='rgba(220,240,255,0.55)';
    for (const s of bgSnow){ ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill(); }
    ctx.restore();
  }
  if (lv.id===5 && lightningT>0){
    ctx.save();
    ctx.fillStyle='rgba(220,225,255,'+(lightningT*1.8)+')';
    ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='rgba(255,255,255,0.7)'; ctx.lineWidth=2;
    ctx.beginPath();
    let lx=rand(W*0.2,W*0.8);
    ctx.moveTo(lx,0);
    for (let y=0;y<H*0.6;y+=60){ lx+=rand(-45,45); ctx.lineTo(lx,y); }
    ctx.stroke();
    ctx.restore();
  }
  if (lv.id===3){
    // 峡谷岩壁：两侧暗色带，纯装饰，不产生碰撞（保证"方便控制"）
    ctx.save();
    const wg=ctx.createLinearGradient(0,0,150,0);
    wg.addColorStop(0,'rgba(10,20,24,0.55)'); wg.addColorStop(1,'rgba(10,20,24,0)');
    ctx.fillStyle=wg; ctx.fillRect(0,0,150,H);
    const wg2=ctx.createLinearGradient(W,0,W-150,0);
    wg2.addColorStop(0,'rgba(10,20,24,0.55)'); wg2.addColorStop(1,'rgba(10,20,24,0)');
    ctx.fillStyle=wg2; ctx.fillRect(W-150,0,150,H);
    ctx.restore();
  }

  // 关卡水印
  ctx.save();
  ctx.font='700 76px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillStyle='rgba(255,255,255,0.045)';
  ctx.textAlign='left'; ctx.textBaseline='alphabetic';
  ctx.fillText(lv.name, 56, H-52);
  ctx.restore();
}

/* =============================================================
 * 科幻战机涂装（参考 SW-X1 DELTA INTERCEPTOR 蓝图）
 * 统一视觉语言：金属装甲渐变 + 锐利翼面刻线 + 霓虹能量核心 + 引擎辉光。
 * 玩家＝蓝银装甲 / 青色核心；敌机＝暗色装甲 / 各自霓虹色核心。
 * ============================================================= */
function hexMix(a,b,t){
  const parse=h=>{h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');
    return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];};
  const A=parse(a),B=parse(b);
  return 'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join(',')+')';
}
const _hullCache = new Map();
function sciFiHull(g,r,color){
  /* 敌机每帧都重建 3 段线性渐变，同屏十几架时是一笔可观的开销。
   * 渐变只和「颜色 + 半径」有关，做个纯色兜底缓存：
   * 半径按 4px 量化，同类型敌机大多复用同一份渐变对象。 */
  const key = color + '|' + (Math.round(r/4)*4);
  let gr = _hullCache.get(key);
  if (!gr){
    const rr = Math.round(r/4)*4 || 4;
    gr=g.createLinearGradient(-rr*0.9,-rr*1.1,rr*1.1,rr*1.1);
    gr.addColorStop(0,hexMix(color,'#ffffff',0.42));
    gr.addColorStop(0.42,color);
    gr.addColorStop(1,hexMix(color,'#040a14',0.62));
    if (_hullCache.size>64) _hullCache.clear();
    _hullCache.set(key, gr);
  }
  return gr;
}
/* 玩家机：分层翼面 + 座舱 + 菱形能量核心 + 双引擎，所有坐标以 r 为单位 */
function drawPlayerDetail(g,r,color,edge){
  const lw=Math.max(0.8,r*0.035);
  // 两侧主翼：后掠三角洲，带翼面分缝与翼尖航行灯
  for (const s of [-1,1]){
    g.beginPath();
    g.moveTo(r*0.52,s*r*0.20); g.lineTo(r*0.12,s*r*0.42); g.lineTo(-r*0.28,s*r*0.76);
    g.lineTo(-r*0.82,s*r*1.10); g.lineTo(-r*0.88,s*r*0.96); g.lineTo(-r*0.54,s*r*0.44);
    g.lineTo(-r*0.42,s*r*0.22); g.closePath();
    const wg=g.createLinearGradient(0,s*r*0.20,0,s*r*1.10);
    wg.addColorStop(0,'#6fa9d8'); wg.addColorStop(0.55,'#3b7bb4'); wg.addColorStop(1,'#173c63');
    g.fillStyle=wg; g.fill(); g.strokeStyle='rgba(180,230,255,.55)'; g.lineWidth=lw; g.stroke();
    g.strokeStyle='rgba(190,235,255,.30)'; g.lineWidth=Math.max(0.5,r*0.02);
    g.beginPath(); g.moveTo(r*0.02,s*r*0.34); g.lineTo(-r*0.66,s*r*0.92); g.stroke();
    g.fillStyle=s<0?'#7dffb0':'#ff8a8a';
    g.beginPath(); g.arc(-r*0.82,s*r*1.04,r*0.055,0,Math.PI*2); g.fill();
    // 鸭翼（前翼）
    g.beginPath(); g.moveTo(r*0.74,s*r*0.14); g.lineTo(r*0.52,s*r*0.46);
    g.lineTo(r*0.28,s*r*0.42); g.lineTo(r*0.46,s*r*0.16); g.closePath();
    g.fillStyle='#4b8dc4'; g.fill(); g.strokeStyle='rgba(200,240,255,.45)'; g.lineWidth=lw; g.stroke();
    // 外倾双垂尾
    g.beginPath(); g.moveTo(-r*0.48,s*r*0.18); g.lineTo(-r*0.92,s*r*0.52);
    g.lineTo(-r*1.06,s*r*0.46); g.lineTo(-r*0.82,s*r*0.10); g.closePath();
    g.fillStyle='#1d4b74'; g.fill(); g.strokeStyle='rgba(150,220,255,.50)'; g.stroke();
  }
  // 中央脊背装甲
  g.beginPath();
  g.moveTo(r*1.42,0); g.lineTo(r*0.58,-r*0.15); g.lineTo(r*0.05,-r*0.24);
  g.lineTo(-r*0.60,-r*0.22); g.lineTo(-r*0.92,-r*0.11); g.lineTo(-r*0.92,r*0.11);
  g.lineTo(-r*0.60,r*0.22); g.lineTo(r*0.05,r*0.24); g.lineTo(r*0.58,r*0.15); g.closePath();
  const bg=g.createLinearGradient(-r*0.9,0,r*1.4,0);
  bg.addColorStop(0,'#173b5e'); bg.addColorStop(0.45,'#5e9fd2'); bg.addColorStop(1,'#cfeaff');
  g.fillStyle=bg; g.fill(); g.strokeStyle='rgba(210,245,255,.75)'; g.lineWidth=lw; g.stroke();
  // 座舱玻璃罩
  g.beginPath(); g.moveTo(r*0.86,0); g.lineTo(r*0.52,-r*0.13); g.lineTo(r*0.20,-r*0.11);
  g.lineTo(r*0.16,0); g.lineTo(r*0.20,r*0.11); g.lineTo(r*0.52,r*0.13); g.closePath();
  const cg=g.createLinearGradient(r*0.20,0,r*0.86,0);
  cg.addColorStop(0,'#0a3555'); cg.addColorStop(0.6,'#39b9e8'); cg.addColorStop(1,'#d8fbff');
  g.fillStyle=cg; g.fill(); g.strokeStyle='#bff0ff'; g.lineWidth=Math.max(0.6,r*0.022); g.stroke();
  // 菱形能量核心
  g.save(); g.shadowColor='#54e0ff'; g.shadowBlur=Math.max(8,r*0.5); g.fillStyle='#9ff4ff';
  g.beginPath(); g.moveTo(-r*0.02,0); g.lineTo(-r*0.20,-r*0.16);
  g.lineTo(-r*0.38,0); g.lineTo(-r*0.20,r*0.16); g.closePath(); g.fill(); g.restore();
  g.strokeStyle='rgba(220,255,255,.90)'; g.lineWidth=Math.max(0.6,r*0.025); g.stroke();
  g.strokeStyle='rgba(84,224,255,.55)'; g.lineWidth=Math.max(0.6,r*0.022);
  g.beginPath(); g.moveTo(r*0.16,0); g.lineTo(-r*0.02,0); g.stroke();
  // 双引擎喷口
  for (const s of [-1,1]){
    g.beginPath(); g.arc(-r*0.86,s*r*0.22,r*0.10,0,Math.PI*2);
    g.fillStyle='#0b1e2c'; g.fill(); g.strokeStyle='#8fd8ff'; g.lineWidth=Math.max(0.6,r*0.02); g.stroke();
    g.beginPath(); g.arc(-r*0.86,s*r*0.22,r*0.05,0,Math.PI*2);
    g.fillStyle='#bff0ff'; g.fill();
  }
}
/* 敌机：装甲刻线 + 霓虹六边形核心 + 引擎辉光，保留各机型轮廓辨识度 */
function drawEnemyDetail(g,r,color,edge,shape){
  const hot=edge||color;
  g.strokeStyle='rgba(255,255,255,.18)'; g.lineWidth=Math.max(0.6,r*0.022);
  g.beginPath(); g.moveTo(r*0.85,0); g.lineTo(-r*0.60,0); g.stroke();
  for (const s of [-1,1]){
    g.beginPath(); g.moveTo(r*0.20,s*r*0.18);
    g.lineTo(-r*0.42,s*r*(shape==='bomber'?0.95:0.62)); g.stroke();
  }
  g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(6,r*0.3); g.fillStyle=hot;
  g.beginPath();
  for (let i=0;i<6;i++){
    const a=i*Math.PI/3, x=r*0.14+Math.cos(a)*r*0.13, y=Math.sin(a)*r*0.13;
    if (i===0) g.moveTo(x,y); else g.lineTo(x,y);
  }
  g.closePath(); g.fill(); g.restore();
  g.fillStyle='rgba(255,255,255,.90)';
  g.beginPath(); g.arc(r*0.14,0,r*0.045,0,Math.PI*2); g.fill();
  for (const s of [-1,1]){
    const ey=s*r*((shape==='twin'||shape==='bomber')?0.55:0.30);
    g.beginPath(); g.arc(-r*0.62,ey,r*0.07,0,Math.PI*2);
    g.fillStyle='rgba(255,255,255,.55)'; g.fill();
  }
}
/* 俯视角战机：机头朝 +X，调用时按 angle 旋转。
 * shape 决定轮廓——玩家是 SW-X1 蓝银三角翼，敌机各有科幻化轮廓。 */
function drawPlane(x,y,angle,r,color,opt){
  opt = opt || {};
  const g = opt.g || ctx;   // 可选目标画布（开场插图用 introCtx）
  const a = opt.alpha===undefined ? 1 : opt.alpha;
  if (a<=0.02) return;
  const shape = opt.shape || 'player';
  const edge = opt.edge || color;
  g.save();
  g.translate(x,y); g.rotate(angle);
  g.globalAlpha = a;
  const hull = sciFiHull(g,r,color);   // 金属装甲渐变（敌我通用）

  // ---- 玩家：蓝色流线三角翼，机头尖、双翼后掠 ----
  if (shape==='player'){
    g.beginPath();
    g.moveTo( r*1.40, 0 );                      // 机头尖
    g.lineTo( r*0.30, -r*0.35 );
    g.lineTo( r*0.05, -r*0.50 );
    g.lineTo(-r*0.30, -r*1.10 );                // 左翼尖
    g.lineTo(-r*0.58, -r*0.95 );
    g.lineTo(-r*0.48, -r*0.30 );
    g.lineTo(-r*1.05, -r*0.18 );                // 左尾翼
    g.lineTo(-r*1.05,  r*0.18 );                // 右尾翼
    g.lineTo(-r*0.48,  r*0.30 );
    g.lineTo(-r*0.58,  r*0.95 );
    g.lineTo(-r*0.30,  r*1.10 );                // 右翼尖
    g.lineTo( r*0.05,  r*0.50 );
    g.lineTo( r*0.30,  r*0.35 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.65; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=opt.glow?22:12;
    g.strokeStyle='#bff0ff'; g.lineWidth=2.5; g.stroke();
    g.shadowBlur=0;
    // 蓝色座舱
    g.beginPath(); g.ellipse(r*0.35,0,r*0.28,r*0.16,0,0,Math.PI*2);
    g.fillStyle='#e0f4ff'; g.fill();
    g.strokeStyle='rgba(95,184,255,0.7)'; g.lineWidth=1; g.stroke();
  }
  // ---- arrow：侦察机/自爆机，细长三角快刀 ----
  else if (shape==='arrow'){
    g.beginPath();
    g.moveTo( r*1.35, 0 );
    g.lineTo(-r*0.30, -r*0.85 );
    g.lineTo(-r*0.60, -r*0.30 );
    g.lineTo(-r*0.80,  0 );
    g.lineTo(-r*0.60,  r*0.30 );
    g.lineTo(-r*0.30,  r*0.85 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.60; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=opt.boss?9:10;
    g.strokeStyle=edge; g.lineWidth=2; g.stroke();
    g.shadowBlur=0;
    g.beginPath(); g.ellipse(r*0.25,0,r*0.18,r*0.10,0,0,Math.PI*2);
    g.fillStyle='rgba(255,230,210,0.7)'; g.fill();
  }
  // ---- diamond：轻型战机，四瓣菱形（明显区别于三角系） ----
  else if (shape==='diamond'){
    g.beginPath();
    g.moveTo( r*1.05, 0 );                     // 前尖
    g.lineTo( r*0.32, -r*0.34 );
    g.lineTo( r*0.02, -r*1.05 );               // 上花瓣尖
    g.lineTo(-r*0.30, -r*0.34 );
    g.lineTo(-r*1.02, 0 );                     // 后尖
    g.lineTo(-r*0.30,  r*0.34 );
    g.lineTo( r*0.02,  r*1.05 );               // 下花瓣尖
    g.lineTo( r*0.32,  r*0.34 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.58; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=10;
    g.strokeStyle=edge; g.lineWidth=2; g.stroke();
    g.shadowBlur=0;
    // 菱形中缝 + 座舱
    g.strokeStyle='rgba(255,255,255,0.18)'; g.lineWidth=1;
    g.beginPath(); g.moveTo(r*0.95,0); g.lineTo(-r*0.95,0); g.stroke();
    g.beginPath(); g.ellipse(r*0.30,0,r*0.19,r*0.12,0,0,Math.PI*2);
    g.fillStyle='rgba(255,235,220,0.7)'; g.fill();
  }
  // ---- twin：中型战机，双翼宽展 ----
  else if (shape==='twin'){
    g.beginPath();
    g.moveTo( r*1.15, 0 );
    g.lineTo( r*0.40, -r*0.30 );
    g.lineTo( r*0.20, -r*0.55 );
    g.lineTo(-r*0.10, -r*1.15 );         // 左大展翼
    g.lineTo(-r*0.45, -r*1.05 );
    g.lineTo(-r*0.35, -r*0.45 );
    g.lineTo(-r*0.70, -r*0.35 );
    g.lineTo(-r*0.90,  0 );
    g.lineTo(-r*0.70,  r*0.35 );
    g.lineTo(-r*0.35,  r*0.45 );
    g.lineTo(-r*0.45,  r*1.05 );
    g.lineTo(-r*0.10,  r*1.15 );         // 右大展翼
    g.lineTo( r*0.20,  r*0.55 );
    g.lineTo( r*0.40,  r*0.30 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.62; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=12;
    g.strokeStyle=edge; g.lineWidth=2.2; g.stroke();
    g.shadowBlur=0;
    // 双引擎
    g.fillStyle='rgba(255,200,120,0.8)';
    g.beginPath(); g.arc(-r*0.55,-r*0.50,r*0.10,0,Math.PI*2); g.fill();
    g.beginPath(); g.arc(-r*0.55, r*0.50,r*0.10,0,Math.PI*2); g.fill();
    g.beginPath(); g.ellipse(r*0.30,0,r*0.22,r*0.13,0,0,Math.PI*2);
    g.fillStyle='rgba(255,235,220,0.7)'; g.fill();
  }
  // ---- block：重型战机，方钝宽体（唯一非尖头机型） ----
  else if (shape==='block'){
    g.beginPath();
    g.moveTo( r*0.85, -r*0.30 );              // 方钝机头
    g.lineTo( r*1.00,  0 );
    g.lineTo( r*0.85,  r*0.30 );
    g.lineTo( r*0.30,  r*0.48 );
    g.lineTo(-r*0.20,  r*0.52 );
    g.lineTo(-r*0.30,  r*0.98 );              // 方翼尖（右）
    g.lineTo(-r*0.72,  r*0.98 );
    g.lineTo(-r*0.80,  r*0.50 );
    g.lineTo(-r*1.00,  r*0.42 );
    g.lineTo(-r*1.00, -r*0.42 );
    g.lineTo(-r*0.80, -r*0.50 );
    g.lineTo(-r*0.72, -r*0.98 );              // 方翼尖（左）
    g.lineTo(-r*0.30, -r*0.98 );
    g.lineTo(-r*0.20, -r*0.52 );
    g.lineTo( r*0.30, -r*0.48 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.68; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=14;
    g.strokeStyle=edge; g.lineWidth=2.8; g.stroke();
    g.shadowBlur=0;
    // 装甲板纹 + 方块炮塔
    g.strokeStyle='rgba(255,255,255,0.20)'; g.lineWidth=1;
    g.beginPath(); g.moveTo(r*0.55,-r*0.24); g.lineTo(-r*0.70,-r*0.24); g.stroke();
    g.beginPath(); g.moveTo(r*0.55, r*0.24); g.lineTo(-r*0.70, r*0.24); g.stroke();
    g.fillStyle='rgba(255,200,90,0.75)';
    g.fillRect(-r*0.20,-r*0.20,r*0.34,r*0.40);
    g.strokeStyle='rgba(90,60,20,0.8)'; g.lineWidth=1.2; g.strokeRect(-r*0.20,-r*0.20,r*0.34,r*0.40);
    g.beginPath(); g.ellipse(r*0.42,0,r*0.20,r*0.14,0,0,Math.PI*2);
    g.fillStyle='rgba(255,235,220,0.7)'; g.fill();
  }
  // ---- dart：精英/隐形，三叉箭矢（双侧前刺，区别于单刺 arrow） ----
  else if (shape==='dart'){
    g.beginPath();
    g.moveTo( r*1.55, 0 );                     // 主矛尖（最长）
    g.lineTo( r*0.10, -r*0.30 );
    g.lineTo( r*0.62, -r*1.00 );               // 上侧前刺
    g.lineTo(-r*0.22, -r*0.72 );
    g.lineTo(-r*0.40, -r*1.02 );               // 上侧后刺
    g.lineTo(-r*0.68, -r*0.34 );
    g.lineTo(-r*1.00,  0 );                    // 尾端
    g.lineTo(-r*0.68,  r*0.34 );
    g.lineTo(-r*0.40,  r*1.02 );               // 下侧后刺
    g.lineTo(-r*0.22,  r*0.72 );
    g.lineTo( r*0.62,  r*1.00 );               // 下侧前刺
    g.lineTo( r*0.10,  r*0.30 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.55; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=12;
    g.strokeStyle=edge; g.lineWidth=2; g.stroke();
    g.shadowBlur=0;
    // 能量核心
    g.fillStyle='rgba(255,240,230,0.75)';
    g.beginPath(); g.ellipse(r*0.32,0,r*0.19,r*0.11,0,0,Math.PI*2); g.fill();
    g.strokeStyle='rgba(255,255,255,0.35)'; g.lineWidth=1;
    g.beginPath(); g.moveTo(r*1.20,0); g.lineTo(-r*0.55,0); g.stroke();
  }
  // ---- bomber：轰炸机，矩形长体 + 四引擎宽翼 ----
  else if (shape==='bomber'){
    g.beginPath();
    g.moveTo( r*0.80, -r*0.26 );              // 钝机头
    g.lineTo( r*0.80,  r*0.26 );
    g.lineTo( r*0.34,  r*0.40 );
    g.lineTo(-r*0.05,  r*0.42 );
    g.lineTo(-r*0.10,  r*1.18 );              // 矩形外翼（右）
    g.lineTo(-r*0.52,  r*1.18 );
    g.lineTo(-r*0.56,  r*0.40 );
    g.lineTo(-r*1.06,  r*0.34 );
    g.lineTo(-r*1.06, -r*0.34 );
    g.lineTo(-r*0.56, -r*0.40 );
    g.lineTo(-r*0.52, -r*1.18 );              // 矩形外翼（左）
    g.lineTo(-r*0.10, -r*1.18 );
    g.lineTo(-r*0.05, -r*0.42 );
    g.lineTo( r*0.34, -r*0.40 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.62; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=12;
    g.strokeStyle=edge; g.lineWidth=2.5; g.stroke();
    g.shadowBlur=0;
    // 四台引擎
    g.fillStyle='rgba(255,190,80,0.85)';
    [[-0.30,-1.02],[-0.30,1.02],[-0.62,-0.55],[-0.62,0.55]].forEach(p=>{
      g.beginPath(); g.arc(r*p[0], r*p[1], r*0.11, 0, Math.PI*2); g.fill();
    });
    // 弹舱
    g.fillStyle='rgba(255,180,60,0.5)';
    g.fillRect(-r*0.30,-r*0.12,r*0.45,r*0.24);
    g.strokeStyle='rgba(255,200,80,0.7)'; g.lineWidth=1; g.strokeRect(-r*0.30,-r*0.12,r*0.45,r*0.24);
    g.beginPath(); g.ellipse(r*0.36,0,r*0.20,r*0.13,0,0,Math.PI*2);
    g.fillStyle='rgba(255,235,220,0.7)'; g.fill();
  }
  // ---- hex：炮台，六边形固定 ----
  else if (shape==='hex'){
    g.beginPath();
    for (let i=0;i<6;i++){
      const ang=i*Math.PI/3, px=Math.cos(ang)*r, py=Math.sin(ang)*r;
      if (i===0) g.moveTo(px,py); else g.lineTo(px,py);
    }
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.55; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=10;
    g.strokeStyle=edge; g.lineWidth=2.5; g.stroke();
    g.shadowBlur=0;
    // 炮管（朝机头方向）
    g.strokeStyle=edge; g.lineWidth=4;
    g.beginPath(); g.moveTo(r*0.20,0); g.lineTo(r*0.85,0); g.stroke();
    // 中心炮塔
    g.fillStyle='rgba(255,220,120,0.85)';
    g.beginPath(); g.arc(0,0,r*0.25,0,Math.PI*2); g.fill();
    g.strokeStyle='rgba(80,60,20,0.8)'; g.lineWidth=1.5; g.stroke();
  }
  // ---- shark：自爆机，前突鲨鱼头（明显区别于 arrow 的对称箭簇） ----
  else if (shape==='shark'){
    g.beginPath();
    g.moveTo( r*1.55, 0 );                     // 前突尖吻
    g.lineTo( r*0.42, -r*0.42 );
    g.lineTo(-r*0.02, -r*0.30 );
    g.lineTo(-r*0.30, -r*0.98 );              // 上背鳍（后掠大刺）
    g.lineTo(-r*0.62, -r*0.46 );
    g.lineTo(-r*0.78, -r*0.62 );
    g.lineTo(-r*1.05, -r*0.16 );              // 上尾鳍
    g.lineTo(-r*1.05,  r*0.16 );
    g.lineTo(-r*0.78,  r*0.62 );              // 下尾鳍
    g.lineTo(-r*0.62,  r*0.46 );
    g.lineTo(-r*0.30,  r*0.98 );              // 下背鳍
    g.lineTo(-r*0.02,  r*0.30 );
    g.lineTo( r*0.42,  r*0.42 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.68; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=opt.glow?16:11;
    g.strokeStyle=edge; g.lineWidth=2.4; g.stroke();
    g.shadowBlur=0;
    // 尖吻上的橙色自爆引信 + 眼
    g.fillStyle='rgba(255,240,120,0.9)';
    g.beginPath(); g.arc(r*0.85,0,r*0.13,0,Math.PI*2); g.fill();
    g.fillStyle='rgba(30,10,0,0.75)';
    g.beginPath(); g.arc(r*0.42,-r*0.16,r*0.07,0,Math.PI*2); g.fill();
    g.beginPath(); g.arc(r*0.42, r*0.16,r*0.07,0,Math.PI*2); g.fill();
  }
  // ---- ghost：隐形战机，虚线幽灵轮廓（独有的半透明虚线边） ----
  else if (shape==='ghost'){
    g.beginPath();
    g.moveTo( r*1.30, 0 );
    g.lineTo( r*0.15, -r*0.50 );
    g.lineTo(-r*0.55, -r*0.72 );
    g.lineTo(-r*0.35, -r*0.14 );
    g.lineTo(-r*1.00, -r*0.30 );              // 飘带状尾翼
    g.lineTo(-r*0.86,  0 );
    g.lineTo(-r*1.00,  r*0.30 );
    g.lineTo(-r*0.35,  r*0.14 );
    g.lineTo(-r*0.55,  r*0.72 );
    g.lineTo( r*0.15,  r*0.50 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.32; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=14;
    g.strokeStyle=edge; g.lineWidth=2; g.setLineDash([5,4]); g.stroke();
    g.setLineDash([]); g.shadowBlur=0;
    // 相位核心
    g.strokeStyle='rgba(200,255,245,0.65)'; g.lineWidth=1.2;
    g.beginPath(); g.arc(r*0.30,0,r*0.26,0,Math.PI*2); g.stroke();
    g.fillStyle='rgba(230,255,250,0.55)';
    g.beginPath(); g.arc(r*0.30,0,r*0.11,0,Math.PI*2); g.fill();
  }
  // ---- boss：5 类型各自独立外轮廓（邪恶感 + 体型差异）----
  else if (shape==='boss'){
    const bt=opt.bossType;
    // 各 Boss 主体轮廓：形状语言完全不同，避免雷同
    g.beginPath();
    if (bt==='phantom'){
      // 幽灵-零号：极细长匕首形 + 外张侧刃（小巧、锐利）
      g.moveTo(r*1.62,0);
      g.lineTo(r*0.24,-r*0.30);
      g.lineTo(-r*0.26,-r*0.96);
      g.lineTo(-r*0.12,-r*0.24);
      g.lineTo(-r*1.16,-r*0.78);
      g.lineTo(-r*0.74,-r*0.08);
      g.lineTo(-r*1.16, r*0.78);
      g.lineTo(-r*0.12, r*0.24);
      g.lineTo(-r*0.26, r*0.96);
      g.lineTo(r*0.24, r*0.30);
    } else if (bt==='gunboat'){
      // 剃刀-01：前倾双犄角剃刀（凶悍、中等）
      g.moveTo(r*1.44,0);
      g.lineTo(r*0.56,-r*0.34);
      g.lineTo(r*0.78,-r*0.98);
      g.lineTo(r*0.10,-r*0.44);
      g.lineTo(-r*0.24,-r*1.02);
      g.lineTo(-r*0.64,-r*0.82);
      g.lineTo(-r*0.50,-r*0.30);
      g.lineTo(-r*1.08,-r*0.36);
      g.lineTo(-r*1.08, r*0.36);
      g.lineTo(-r*0.50, r*0.30);
      g.lineTo(-r*0.64, r*0.82);
      g.lineTo(-r*0.24, r*1.02);
      g.lineTo(r*0.10, r*0.44);
      g.lineTo(r*0.78, r*0.98);
      g.lineTo(r*0.56, r*0.34);
    } else if (bt==='heavyboss'){
      // 雷鸣之锤：厚重锤头 + 四片巨型翼（笨重、宽大）
      g.moveTo(r*1.30,0);
      g.lineTo(r*0.86,-r*0.58);
      g.lineTo(r*0.26,-r*0.52);
      g.lineTo(r*0.06,-r*1.14);
      g.lineTo(-r*0.36,-r*1.10);
      g.lineTo(-r*0.58,-r*0.58);
      g.lineTo(-r*1.06,-r*0.44);
      g.lineTo(-r*1.06, r*0.44);
      g.lineTo(-r*0.58, r*0.58);
      g.lineTo(-r*0.36, r*1.10);
      g.lineTo(r*0.06, r*1.14);
      g.lineTo(r*0.26, r*0.52);
      g.lineTo(r*0.86, r*0.58);
    } else if (bt==='fortress'){
      // 堡垒意志·赫拉：十六齿齿轮堡垒（厚重、环形）
      for (let i=0;i<16;i++){
        const a=i*Math.PI/8, rr=(i%2?0.80:1.14)*r;
        const px=Math.cos(a)*rr, py=Math.sin(a)*rr;
        if(!i) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
    } else if (bt==='citadel'){
      // 神谕之穹：八芒星 + 四根长十字臂（最大、最邪恶）
      for (let i=0;i<16;i++){
        const a=i*Math.PI/8;
        const rr=(i%2 ? (i%4===0?0.70:0.70) : 1.30)*r;
        const px=Math.cos(a)*rr, py=Math.sin(a)*rr;
        if(!i) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
    } else {
      // 兜底通用外形
      g.moveTo( r*1.20, 0 );
      g.lineTo( r*0.60, -r*0.50 );
      g.lineTo( r*0.20, -r*0.65 );
      g.lineTo(-r*0.30, -r*1.05 );
      g.lineTo(-r*0.70, -r*0.95 );
      g.lineTo(-r*0.55, -r*0.40 );
      g.lineTo(-r*1.00, -r*0.30 );
      g.lineTo(-r*1.00,  r*0.30 );
      g.lineTo(-r*0.55,  r*0.40 );
      g.lineTo(-r*0.70,  r*0.95 );
      g.lineTo(-r*0.30,  r*1.05 );
      g.lineTo( r*0.20,  r*0.65 );
      g.lineTo( r*0.60,  r*0.50 );
    }
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.62; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=opt.boss?26:12;
    g.strokeStyle=edge; g.lineWidth=opt.boss?4:2.4; g.stroke();
    g.shadowBlur=0;
    // 内层装甲：按类型用不同几何（六边 / 圆 / 菱形）
    if (bt==='fortress'){
      g.beginPath(); g.arc(0,0,r*0.62,0,Math.PI*2);
      g.fillStyle='rgba(255,225,170,0.14)'; g.fill();
      g.strokeStyle='rgba(255,225,170,0.42)'; g.lineWidth=2; g.stroke();
    } else if (bt==='citadel'){
      g.beginPath();
      for (let i=0;i<6;i++){
        const a=Math.PI/6+i*Math.PI/3;
        const px=Math.cos(a)*r*0.58, py=Math.sin(a)*r*0.58;
        if(!i) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      g.fillStyle='rgba(255,180,230,0.14)'; g.fill();
      g.strokeStyle='rgba(255,180,230,0.42)'; g.lineWidth=2; g.stroke();
    } else if (bt==='phantom'){
      g.beginPath(); g.moveTo(r*0.70,0); g.lineTo(0,-r*0.26); g.lineTo(-r*0.60,0); g.lineTo(0,r*0.26); g.closePath();
      g.fillStyle='rgba(160,255,240,0.13)'; g.fill();
      g.strokeStyle='rgba(160,255,240,0.40)'; g.lineWidth=1.8; g.stroke();
    } else {
      g.beginPath();
      g.moveTo( r*0.92, 0 );
      g.lineTo( r*0.14, -r*0.46 );
      g.lineTo(-r*0.54, -r*0.56 );
      g.lineTo(-r*0.76, 0 );
      g.lineTo(-r*0.54,  r*0.56 );
      g.lineTo( r*0.14,  r*0.46 );
      g.closePath();
      g.fillStyle='rgba(255,255,255,0.12)'; g.fill();
      g.strokeStyle='rgba(255,255,255,0.28)'; g.lineWidth=1.5; g.stroke();
    }
    // 引擎核心（按类型分布不同）
    g.fillStyle='#ffd08a';
    g.shadowColor='#ffaa50'; g.shadowBlur=12;
    if (bt==='citadel'){
      for (const s of [-1,1]){ for (const px of [-0.70,-0.40]){
        g.beginPath(); g.arc(r*px,s*r*0.32,r*0.07,0,Math.PI*2); g.fill(); } }
    } else if (bt==='phantom'){
      for (const s of [-1,1]){ g.beginPath(); g.arc(-r*0.80,s*r*0.42,r*0.06,0,Math.PI*2); g.fill(); }
    } else {
      for (const px of [-r*0.62, -r*0.32]){
        for (const py of [-r*0.52, r*0.52]){
          g.beginPath(); g.arc(px,py,r*0.08,0,Math.PI*2); g.fill();
        }
      }
    }
    g.shadowBlur=0;
    // 座舱：幽灵为细长眼，其余为椭圆
    if (bt==='phantom'){
      g.beginPath(); g.ellipse(r*0.44,0,r*0.30,r*0.09,0,0,Math.PI*2);
    } else {
      g.beginPath(); g.ellipse(r*0.35,0,r*0.25,r*0.15,0,0,Math.PI*2);
    }
    g.fillStyle='rgba(255,240,220,0.8)'; g.fill();
  }
  // fallback：旧版通用形状
  else {
    g.beginPath();
    g.moveTo( r*1.30, 0 );
    g.lineTo( r*0.18, -r*0.40 );
    g.lineTo(-r*0.22, -r*0.36 );
    g.lineTo(-r*0.48, -r*1.00 );
    g.lineTo(-r*0.80, -r*0.92 );
    g.lineTo(-r*0.70, -r*0.28 );
    g.lineTo(-r*1.02, -r*0.20 );
    g.lineTo(-r*1.02,  r*0.20 );
    g.lineTo(-r*0.70,  r*0.28 );
    g.lineTo(-r*0.80,  r*0.92 );
    g.lineTo(-r*0.48,  r*1.00 );
    g.lineTo(-r*0.22,  r*0.36 );
    g.lineTo( r*0.18,  r*0.40 );
    g.closePath();
    g.fillStyle=hull; g.globalAlpha=a*0.58; g.fill();
    g.globalAlpha=a;
    g.shadowColor=color; g.shadowBlur=opt.glow?20:10;
    g.strokeStyle=color; g.lineWidth=opt.boss?3:2.4; g.stroke();
    g.shadowBlur=0;
    g.beginPath(); g.ellipse(r*0.32,0,r*0.30,r*0.17,0,0,Math.PI*2);
    g.fillStyle=opt.player?'#d8f4ff':'rgba(255,235,220,0.75)'; g.fill();
  }

  // 统一科幻涂装细节：玩家蓝银分层装甲 / 敌机霓虹核心
  if (shape==='player') drawPlayerDetail(g,r,color,edge);
  else drawEnemyDetail(g,r,color,edge,shape,opt.bossType);

  if (opt.hit){
    g.globalAlpha=a*0.8;
    g.beginPath(); g.arc(0,0,r*1.25,0,Math.PI*2);
    g.fillStyle='rgba(255,255,255,0.35)'; g.fill();
  }
  g.restore();
}

function drawWarnings(){
  ctx.save();
  for (const e of enemies){
    if (e.hp<=0 || e.dead) continue;
    // 炮台激光走 laserState/laserT，不设 warnT —— 也必须有预警线，否则看起来像没在攻击
    const isLaser = e.laserState==='warn';
    if (!isLaser && e.warnT<=0) continue;
    const a=e.aimA, cs=Math.cos(a), sn=Math.sin(a);
    // 预警线只需覆盖画面：限制到画布范围，避免绘制远超视口的长线
    let ex=e.x+cs*1600, ey=e.y+sn*1600;
    ex=Math.max(-20,Math.min(W+20,ex));
    ey=Math.max(-20,Math.min(H+20,ey));

    const pulse=0.35+0.35*Math.abs(Math.sin(G.t*22));
    ctx.setLineDash(isLaser?[16,8]:[11,9]);

    if (isLaser){
      // 激光预警：用「宽半透明底层 + 窄实色顶层」模拟发光。
      // 绝不能用 shadowBlur —— 在 2x+ 大画布上做模糊卷积约 8ms/帧，
      // 炮塔持续瞄准 1 秒会直接把帧率拖垮（实测 30 倍差距）。
      const glowA=0.16+0.12*Math.abs(Math.sin(G.t*18));
      ctx.strokeStyle='rgba(255,230,64,'+glowA+')';
      ctx.lineWidth=10;
      ctx.beginPath(); ctx.moveTo(e.x+cs*e.r, e.y+sn*e.r); ctx.lineTo(ex,ey); ctx.stroke();

      ctx.strokeStyle='rgba(255,240,120,'+(0.62+0.30*Math.abs(Math.sin(G.t*18)))+')';
      ctx.lineWidth=3.5;
      ctx.beginPath(); ctx.moveTo(e.x+cs*e.r, e.y+sn*e.r); ctx.lineTo(ex,ey); ctx.stroke();
    } else {
      ctx.strokeStyle='rgba(255,95,95,'+pulse+')';
      ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(e.x+cs*e.r, e.y+sn*e.r); ctx.lineTo(ex,ey); ctx.stroke();
    }

    ctx.setLineDash([]);
    // 炮口警示环：同样用双层描边代替阴影
    if (isLaser){
      ctx.strokeStyle='rgba(255,230,64,0.22)'; ctx.lineWidth=6;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r+7,0,Math.PI*2); ctx.stroke();
      ctx.strokeStyle='rgba(255,240,140,0.95)'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r+7,0,Math.PI*2); ctx.stroke();
    } else {
      ctx.strokeStyle='rgba(255,120,120,0.85)'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(e.x,e.y,e.r+7,0,Math.PI*2); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPickups(){
  // 拾取物成堆出现时（Boss 击坠一次可掉 40+ 个）关闭模糊：
  // 每个对象各做一次卷积，与密集弹幕叠加会让帧时间明显上升。
  const denseP = pickups.length > 14;
  for (const q of pickups){
    const isSup = q.kind==='supply';
    const col = isSup ? '#7dffb0' : MAT_COLOR[q.kind];
    const pulse = 0.75+0.25*Math.sin(q.t*5);
    ctx.save();
    ctx.translate(q.x,q.y); ctx.rotate(q.t*1.8);
    if (denseP){ ctx.shadowBlur=0; }
    else { ctx.shadowColor=col; ctx.shadowBlur=12*pulse; }
    ctx.fillStyle=col; ctx.globalAlpha=clamp(q.life/2,0,1);
    ctx.beginPath();
    if (isSup){
      ctx.rect(-6,-8,12,16); ctx.fill();
      ctx.fillStyle='#08251a'; ctx.fillRect(-2,-5,4,10);
    } else {
      ctx.moveTo(0,-8); ctx.lineTo(7,0); ctx.lineTo(0,8); ctx.lineTo(-7,0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

/* 敌弹绘制核心：可指定目标画布（主画布 / 图鉴导出画布） */
function drawBulletsOn(c){
  c.save();
  c.lineCap='round';
  // 敌人子弹：按 vis 区分形状与光效，一眼可辨敌机类型
  // vis = 纯视觉形状；kind = 行为（tracer 追踪 / bomb 炸弹 / laser 激光）
  // 弹幕密集时关闭 shadowBlur：在 2x+ 大画布上，每发子弹的模糊卷积代价极高，
  // 40+ 发弹幕时单帧可达 18ms（掉到 50FPS）。密集时改用纯色描边，
  // 视觉差异很小，但帧率能回到 150+。
  const dense = eBullets.length > 12;
  for (const b of eBullets){
    const col=b.color||'#ff8a6a'; const glow=b.glow||col;
    const kind=b.kind||'bullet';
    const vis=b.vis|| (kind==='tracer'?'heavy' : kind==='bomb'?'bomb' : kind==='laser'?'laser' : 'bolt');
    const w=b.w||4; const tail=b.tail||12;
    const ang=Math.atan2(b.y-b.py,b.x-b.px);
    const tx=b.x-Math.cos(ang)*tail, ty=b.y-Math.sin(ang)*tail;
    if (dense){ c.shadowBlur=0; }
    else { c.shadowColor=glow; c.shadowBlur=10; }
    if (vis==='bomb'){
      // 炸弹：圆球 + 灼热外圈
      c.fillStyle=col; c.beginPath(); c.arc(b.x,b.y,b.r||7,0,Math.PI*2); c.fill();
      c.strokeStyle=glow; c.lineWidth=2; c.beginPath(); c.arc(b.x,b.y,(b.r||7)*1.4,0,Math.PI*2); c.stroke();
    } else if (vis==='laser'){
      if (b.warnT>0){
        /* 预警态：一条快速闪烁的细红瞄准线 + 落点标记，
         * 让玩家在 0.55s 内看清「哪里会落下」，从而侧移躲开。 */
        const blink = 0.55 + 0.45*Math.sin(performance.now()*0.035);
        c.shadowBlur=0;
        c.strokeStyle='rgba(255,90,150,'+(0.45+0.4*blink)+')';
        c.lineWidth=2;
        c.beginPath(); c.moveTo(b.x,-10); c.lineTo(b.x,H+10); c.stroke();
        c.setLineDash([9,7]);
        c.strokeStyle='rgba(255,170,210,'+(0.30+0.35*blink)+')';
        c.lineWidth=1.5;
        c.beginPath(); c.moveTo(b.x,-10); c.lineTo(b.x,H+10); c.stroke();
        c.setLineDash([]);
        // 落点警示圈
        c.strokeStyle='rgba(255,120,190,'+(0.35+0.45*blink)+')';
        c.lineWidth=2.5;
        c.beginPath(); c.arc(b.x, H-26, 26*(0.55+0.45*blink), 0, Math.PI*2); c.stroke();
      } else {
        // 激光：粗光柱
        c.strokeStyle=col; c.lineWidth=w; c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
        c.strokeStyle='#ffffff'; c.lineWidth=w*0.3; c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      }
    } else if (vis==='phase'){
      // 相位针：青色菱形 + 虚线尾
      c.save(); c.translate(b.x,b.y); c.rotate(ang);
      c.fillStyle=col;
      c.beginPath(); c.moveTo(w*1.2,0); c.lineTo(0,w*0.5); c.lineTo(-w*0.8,0); c.lineTo(0,-w*0.5); c.closePath(); c.fill();
      c.restore();
      c.setLineDash([4,5]); c.strokeStyle=col; c.lineWidth=w*0.5;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke(); c.setLineDash([]);
    } else if (vis==='needle'){
      // 针弹：细长尖刺
      c.strokeStyle=col; c.lineWidth=w*0.6;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x+w*1.2,b.y); c.stroke();
      c.fillStyle=glow; c.beginPath(); c.arc(b.x,b.y,w*0.35,0,Math.PI*2); c.fill();
    } else if (vis==='fork'){
      // 海燕双叉：Y 形双尖
      c.strokeStyle=col; c.lineWidth=w*0.7;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      c.beginPath(); c.moveTo(b.x,b.y); c.lineTo(b.x-Math.cos(ang+0.35)*w,b.y-Math.sin(ang+0.35)*w);
      c.moveTo(b.x,b.y); c.lineTo(b.x-Math.cos(ang-0.35)*w,b.y-Math.sin(ang-0.35)*w); c.stroke();
    } else if (vis==='ball'){
      // 中型战机能量球
      c.strokeStyle=col; c.lineWidth=w;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      c.fillStyle=glow; c.beginPath(); c.arc(b.x,b.y,w*0.55,0,Math.PI*2); c.fill();
    } else if (vis==='spike'){
      // 自爆机：锐利尖刺 + 熔岩尾
      c.save(); c.translate(b.x,b.y); c.rotate(ang);
      c.fillStyle=col;
      c.beginPath(); c.moveTo(w*1.6,0); c.lineTo(0,w*0.6); c.lineTo(-w*0.3,0); c.lineTo(0,-w*0.6); c.closePath(); c.fill();
      c.restore();
      c.strokeStyle='rgba(255,140,60,0.65)'; c.lineWidth=w*0.7;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
    } else if (vis==='heavy'){
      // 重型追踪机：粗光柱 + 环纹
      c.strokeStyle=col; c.lineWidth=w;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      c.strokeStyle='#ffffff'; c.lineWidth=w*0.32;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      c.strokeStyle=glow; c.lineWidth=1.4;
      c.beginPath(); c.arc(b.x,b.y,w*0.8,0,Math.PI*2); c.stroke();
    } else if (vis==='star'){
      // Boss 星芒弹
      c.save(); c.translate(b.x,b.y); c.rotate(ang);
      c.fillStyle=col;
      const R=w*0.9, ir=w*0.35;
      c.beginPath();
      for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2, a2=a+Math.PI/5;
        c.lineTo(Math.cos(a)*R,Math.sin(a)*R); c.lineTo(Math.cos(a2)*ir,Math.sin(a2)*ir);}
      c.closePath(); c.fill();
      c.restore();
      c.strokeStyle=col; c.lineWidth=w*0.45;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
    } else {
      // bolt 默认：青蓝光柱
      c.strokeStyle=col; c.lineWidth=w;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
      c.strokeStyle='#ffffff'; c.lineWidth=w*0.3;
      c.beginPath(); c.moveTo(tx,ty); c.lineTo(b.x,b.y); c.stroke();
    }
  }
  c.shadowBlur=6;
  for (const b of bullets){
    // 按武器类型区分弹道外观 —— 每种武器都有专属光效与颜色
    if (b.kind==='ion'){
      // 离子炮：粗光柱，宽度随武器等级增长（b.w 由发射时按等级计算）
      const iw = b.w || 8;
      // 视觉拖尾：每帧位移只有几像素，直接画 px→xy 会退化成一个圆点；
      // 沿速度方向反推一段光柱，让"弹道随等级变宽"肉眼可见（不影响碰撞判定）
      const spd = Math.hypot(b.vx||0, b.vy||0) || 1;
      const tail = Math.max(16, iw*1.6);
      const sx = b.x - (b.vx||0)/spd*tail, sy = b.y - (b.vy||0)/spd*tail;
      c.shadowColor='#ff5aa8'; c.shadowBlur=16;
      c.strokeStyle='rgba(255,90,168,0.85)'; c.lineWidth=iw;
      c.beginPath(); c.moveTo(sx,sy); c.lineTo(b.x,b.y); c.stroke();
      c.shadowBlur=6; c.strokeStyle='#ffd0e8'; c.lineWidth=Math.max(2,iw*0.3);
      c.beginPath(); c.moveTo(sx,sy); c.lineTo(b.x,b.y); c.stroke();
    } else if (b.kind==='shot'){
      // 散弹：暖橙色弹丸，短粗有火舌感
      c.shadowColor='#ffb066'; c.shadowBlur=10;
      c.strokeStyle='#ffcf9a'; c.lineWidth=3.5;
      c.beginPath(); c.moveTo(b.px,b.py); c.lineTo(b.x,b.y); c.stroke();
    } else if (b.kind==='ricochet'){
      // 反弹弹：紫色能量弹，带脉冲光晕
      c.shadowColor='#c77dff'; c.shadowBlur=12;
      c.strokeStyle='#d9a8ff'; c.lineWidth=3.5;
      c.beginPath(); c.moveTo(b.px,b.py); c.lineTo(b.x,b.y); c.stroke();
      // 反弹后闪亮点
      if (b.bounced>0){
        c.fillStyle='#e8c8ff'; c.globalAlpha=0.6;
        c.beginPath(); c.arc(b.x,b.y,3,0,Math.PI*2); c.fill();
        c.globalAlpha=1;
      }
    } else {
      // 普通弹：浅蓝白弹道
      c.shadowColor='#9fe8ff'; c.shadowBlur=8;
      c.strokeStyle='#bff0ff'; c.lineWidth=3;
      c.beginPath(); c.moveTo(b.px,b.py); c.lineTo(b.x,b.y); c.stroke();
    }
  }
  c.restore();
}

function drawBullets(){ drawBulletsOn(ctx); }

function drawMissiles(){
  for (const m of missiles){
    ctx.save();
    for (let i=0;i<m.trail.length;i++){
      const q=m.trail[i], a=(i+1)/m.trail.length;
      ctx.globalAlpha=a*0.5;
      ctx.fillStyle=i%2?'#ffb066':'#ffe6a0';
      ctx.beginPath(); ctx.arc(q.x,q.y,1+a*3,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha=1;
    ctx.translate(m.x,m.y); ctx.rotate(m.angle);
    ctx.shadowColor='#ffc07a'; ctx.shadowBlur=14;
    ctx.fillStyle='#fff0d0';
    ctx.beginPath(); ctx.moveTo(9,0); ctx.lineTo(-5,4); ctx.lineTo(-5,-4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawEnemies(){
  for (const e of enemies){
    if (e.hp<=0 || e.dead) continue;
    let alpha = 1;
    if (e.stealth!==undefined && (e.cfg.stealth)) alpha = 0.18 + 0.72*e.stealth;
    if (e.spawnT>0) alpha *= 0.5+0.5*(1-e.spawnT);
    drawPlane(e.x,e.y,e.angle,e.r,e.cfg.color,{ alpha, boss:e.isBoss, bossType:e.isBoss?e.type:null, hit:e.hitT>0, shape:e.isBoss?'boss':e.cfg.shape, edge:e.cfg.edge });
    if (e.isBoss){
      // Boss 外圈 + 阶段标识 + 狂暴红色脉冲
      ctx.save();
      ctx.globalAlpha=alpha*0.8;
      // 狂暴状态：红色脉冲外圈 + 能量涌动
      if (e.enraged){
        const pulse=0.5+0.5*Math.sin(G.t*9);
        ctx.strokeStyle='rgba(255,60,80,'+(0.55+0.35*pulse)+')';
        ctx.lineWidth=4+2*pulse;
        ctx.setLineDash([4,6]);
        ctx.beginPath(); ctx.arc(e.x,e.y,e.r+18+pulse*4,0,Math.PI*2); ctx.stroke();
        ctx.setLineDash([]);
        // 内部红色能量环 + 双重脉冲
        ctx.strokeStyle='rgba(255,120,90,'+(0.3+0.3*pulse)+')';
        ctx.lineWidth=2;
        ctx.beginPath(); ctx.arc(e.x,e.y,e.r*0.7,0,Math.PI*2); ctx.stroke();
        ctx.strokeStyle='rgba(255,180,120,'+(0.25+0.35*pulse)+')';
        ctx.lineWidth=1.5;
        ctx.beginPath(); ctx.arc(e.x,e.y,e.r*1.05+pulse*3,0,Math.PI*2); ctx.stroke();
      } else {
        ctx.strokeStyle=e.cfg.color; ctx.lineWidth=3;
        ctx.setLineDash([6,10]);
        ctx.beginPath(); ctx.arc(e.x,e.y,e.r+16+Math.sin(G.t*2)*3,0,Math.PI*2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    } else if (e.hitT>0 || e.hp<e.maxHp){
      // 小血条
      const w=e.r*2.1, hpx=e.x-w/2, hpy=e.y-e.r-13;
      ctx.save();
      ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(hpx,hpy,w,4);
      ctx.fillStyle=e.cfg.color; ctx.fillRect(hpx,hpy,w*clamp(e.hp/e.maxHp,0,1),4);
      ctx.restore();
    }
  }
}

function drawPlayer(){
  const p=player;
  if (!p) return;
  // 引擎尾焰
  const bx=p.x-Math.cos(p.angle)*20, by=p.y-Math.sin(p.angle)*20;
  const fl=11+5*Math.sin(p.glow*28);
  ctx.save();
  ctx.translate(bx,by); ctx.rotate(p.angle);
  for (const s of [-1,1]){
    ctx.save(); ctx.translate(0,s*p.r*0.22);
    const fg=ctx.createLinearGradient(-fl,0,4,0);
    fg.addColorStop(0,'rgba(84,224,255,0)');
    fg.addColorStop(0.55,'rgba(84,224,255,0.55)');
    fg.addColorStop(1,'rgba(226,252,255,0.98)');
    ctx.fillStyle=fg;
    ctx.beginPath(); ctx.moveTo(-fl,0); ctx.lineTo(0,-3.5); ctx.lineTo(0,3.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  let alpha=1;
  if (p.invuln>0 && Math.floor(G.t*16)%2===0) alpha=0.42;
  drawPlane(p.x,p.y,p.angle,p.r,'#5fb8ff',{ alpha, player:true, glow:true, shape:'player', edge:'#bff0ff' });

  // 护盾环：只有护盾值 >0 时才显示金色环；护盾被击破(=0)时完全消失
  if (p.shield>0){
    ctx.save();
    const pulse=0.5+0.5*Math.sin(G.t*4);
    ctx.globalAlpha=0.55+0.25*pulse;
    ctx.strokeStyle='#ffd257'; ctx.lineWidth=2.6;
    ctx.shadowColor='#ffb020'; ctx.shadowBlur=12;
    ctx.beginPath(); ctx.arc(p.x,p.y,p.r+9,0,Math.PI*2); ctx.stroke();
    // 双层细环，护盾满时更亮
    if (p.maxShield>0 && p.shield>=p.maxShield){
      ctx.globalAlpha=0.28+0.18*pulse; ctx.lineWidth=1.2;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r+13,0,Math.PI*2); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawParticles(){
  ctx.save();
  for (const q of particles){
    ctx.globalAlpha=clamp(q.life/q.max,0,1);
    ctx.fillStyle=q.color;
    ctx.beginPath(); ctx.arc(q.x,q.y,q.r,0,Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha=1;
  ctx.textAlign='center';
  ctx.font='700 15px "Segoe UI","Microsoft YaHei",sans-serif';
  for (const f of floaters){
    ctx.globalAlpha=clamp(f.life/f.max,0,1);
    ctx.fillStyle=f.color;
    ctx.fillText(f.text,f.x,f.y);
  }
  ctx.restore();
}

/* 战斗特效：受击冲击环 + 击坠冲击波环，配合粒子与击坠文字 */
function drawFx(){
  ctx.save();
  for (const f of fx){
    const pr = 1 - f.life/f.max;        // 0→1 进度
    ctx.globalAlpha = clamp(f.life/f.max,0,1);
    if (f.kind==='hit'){
      // 受击：短促白色冲击环 + 十字火花
      ctx.strokeStyle=f.color; ctx.lineWidth=2.5;
      ctx.shadowColor=f.color; ctx.shadowBlur=10;
      ctx.beginPath(); ctx.arc(f.x,f.y, f.r+pr*14, 0, Math.PI*2); ctx.stroke();
      ctx.shadowBlur=0;
      ctx.globalAlpha=clamp(f.life/f.max,0,1)*0.9;
      ctx.beginPath();
      ctx.moveTo(f.x-8-pr*6,f.y); ctx.lineTo(f.x+8+pr*6,f.y);
      ctx.moveTo(f.x,f.y-8-pr*6); ctx.lineTo(f.x,f.y+8+pr*6);
      ctx.stroke();
    } else if (f.kind==='boom'){
      // 击坠：双层扩张冲击波
      ctx.strokeStyle=f.color; ctx.lineWidth=4*(1-pr)+1;
      ctx.shadowColor=f.color; ctx.shadowBlur=18;
      ctx.beginPath(); ctx.arc(f.x,f.y, f.r*(0.5+pr*1.6), 0, Math.PI*2); ctx.stroke();
      ctx.shadowBlur=0;
      ctx.globalAlpha=clamp(f.life/f.max,0,1)*0.55;
      ctx.fillStyle=f.color;
      ctx.beginPath(); ctx.arc(f.x,f.y, f.r*(0.25+pr*0.5), 0, Math.PI*2); ctx.fill();
    } else if (f.kind==='ring'){
      // 击坠：白色细环快速外扩
      ctx.strokeStyle='#ffffff'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(f.x,f.y, f.r+pr*f.r*2.4, 0, Math.PI*2); ctx.stroke();
    }
  }
  ctx.restore();
}

/* 当前可击目标：细方框 + 四角 + 文字，明确告诉新手"这一枪能中" */
function drawAimHint(){
  const p=player;
  if (!p || G.phase!=='playing') return;
  const e=assistTarget(p);
  if (!e) return;
  const s=e.r+13;
  ctx.save();
  ctx.strokeStyle='rgba(125,255,176,0.9)'; ctx.lineWidth=1.5;
  const L=8;
  const x0=e.x-s, y0=e.y-s, x1=e.x+s, y1=e.y+s;
  ctx.beginPath();
  ctx.moveTo(x0,y0+L); ctx.lineTo(x0,y0); ctx.lineTo(x0+L,y0);
  ctx.moveTo(x1-L,y0); ctx.lineTo(x1,y0); ctx.lineTo(x1,y0+L);
  ctx.moveTo(x1,y1-L); ctx.lineTo(x1,y1); ctx.lineTo(x1-L,y1);
  ctx.moveTo(x0+L,y1); ctx.lineTo(x0,y1); ctx.lineTo(x0,y1-L);
  ctx.stroke();
  ctx.fillStyle='rgba(125,255,176,0.9)';
  ctx.font='600 12px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';
  ctx.fillText('可击', e.x, y0-7);
  ctx.restore();
}

function drawBossBar(){
  const b = enemies.find(e=>e.isBoss && !e.dead && e.hp>0);
  if (!b) return;
  const w=520, x=(W-w)/2, y=32, h=12;
  ctx.save();
  ctx.fillStyle='rgba(4,10,20,0.72)';
  ctx.fillRect(x-12,y-20,w+24,h+40);
  ctx.strokeStyle='rgba(255,255,255,0.18)'; ctx.lineWidth=1;
  ctx.strokeRect(x-12,y-20,w+24,h+40);
  ctx.fillStyle='rgba(255,255,255,0.12)'; ctx.fillRect(x,y,w,h);
  const g=ctx.createLinearGradient(x,0,x+w,0);
  // 狂暴时血条转红色脉动
  if (b.enraged){
    g.addColorStop(0,'#ff2f4f'); g.addColorStop(1,'#ff7a50');
  } else {
    g.addColorStop(0,'#ff5f7a'); g.addColorStop(1,'#ffb066');
  }
  ctx.fillStyle=g; ctx.fillRect(x,y,w*clamp(b.hp/b.maxHp,0,1),h);
  ctx.fillStyle='#fff';
  ctx.font='700 13px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign='left';
  ctx.fillText(b.cfg.name + (b.enraged?'  ⚠ 狂暴':''), x, y-6);
  ctx.textAlign='right';
  ctx.fillText(Math.ceil(b.hp)+' / '+b.maxHp + (b.pattern==='stages'?'   阶段 '+b.phase:''), x+w, y-6);
  ctx.restore();
}

/* 主菜单封面：以《苍穹破晓》海报为蓝本 —— 顶部敌方母舰 + 橙红弹幕 +
 * 地球弧线 + 仰视玩家战机 + 爆炸火光。中央被菜单卡遮住，重点元素布置在
 * 顶部带与左侧带，保证在任何视口下都能看到海报氛围。 */
function drawMenuDecor(){
  const t=G.t;
  ctx.save();

  // ---- 1. 底：深空兜底（图片未解码时也不会白屏）----
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#02030a'); sky.addColorStop(0.5,'#0a1c30'); sky.addColorStop(1,'#02060e');
  ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);

  // ---- 2. 《苍穹破晓》海报：cover 铺满画布，居中 ----
  // 竖版海报 cover 横屏时，上下（标题 / 标语）会被裁掉，故下面用 canvas 补画。
  const poster=document.getElementById('menuPoster');
  if (poster && poster.complete && poster.naturalWidth>0){
    const sw=poster.naturalWidth, sh=poster.naturalHeight;
    const scale=Math.max(W/sw, H/sh);          // cover
    const dw=sw*scale, dh=sh*scale;
    const dx=(W-dw)/2, dy=(H-dh)/2;
    // 极轻微呼吸缩放，让静态海报有生命感，不影响可读性
    const breathe=1+Math.sin(t*0.35)*0.006;
    ctx.save();
    ctx.translate(W/2,H/2); ctx.scale(breathe,breathe); ctx.translate(-W/2,-H/2);
    ctx.drawImage(poster,dx,dy,dw,dh);
    ctx.restore();
  } else {
    // 图片还没加载：画几颗星与地球弧线过渡，避免空白
    for (let i=0;i<120;i++){
      const x=(i*197+31)%W, y=(i*137+19)%H;
      ctx.globalAlpha=0.25+0.5*Math.abs(Math.sin(t+i));
      ctx.fillStyle=i%11===0?'#9fd8ff':'#ffffff';
      ctx.fillRect(x,y,1.4,1.4);
    }
    ctx.globalAlpha=1;
  }

  // ---- 3. 顶/底压暗渐变：保证标题与 UI 文字清晰 ----
  let vg=ctx.createLinearGradient(0,0,0,H*0.26);
  vg.addColorStop(0,'rgba(2,6,14,0.58)'); vg.addColorStop(1,'rgba(2,6,14,0)');
  ctx.fillStyle=vg; ctx.fillRect(0,0,W,H*0.26);
  vg=ctx.createLinearGradient(0,H*0.74,0,H);
  vg.addColorStop(0,'rgba(2,6,14,0)'); vg.addColorStop(1,'rgba(2,6,14,0.62)');
  ctx.fillStyle=vg; ctx.fillRect(0,H*0.74,W,H*0.26);

  // ---- 4. 游戏标题「破晓苍穹」+ 副标题「2147 最后一搏」----
  // 纯 canvas 艺术字：多层实心描边（外深→中亮）+ 金属渐变填充 + 顶部高光
  // 不使用 shadowBlur（会产生重影/发虚），所有描边均为不透明实色，边缘锐利
  ctx.save();
  ctx.textAlign='center'; ctx.textBaseline='alphabetic';
  const cx=W*0.5;

  // --- 极轻的顶部渐隐压暗（线性、两端透明，无硬边）---
  const scrim=ctx.createLinearGradient(0,0,0,170);
  scrim.addColorStop(0,'rgba(2,7,16,0.55)');
  scrim.addColorStop(0.55,'rgba(2,7,16,0.30)');
  scrim.addColorStop(1,'rgba(2,7,16,0)');
  ctx.fillStyle=scrim;
  ctx.fillRect(0,0,W,170);

  // --- 标题两侧装饰细线（科技感）---
  ctx.strokeStyle='rgba(150,215,255,0.45)'; ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(cx-300,80); ctx.lineTo(cx-206,80);
  ctx.moveTo(cx+206,80); ctx.lineTo(cx+300,80);
  ctx.stroke();
  ctx.fillStyle='rgba(150,215,255,0.75)';
  ctx.beginPath(); ctx.arc(cx-306,80,2.2,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx+306,80,2.2,0,Math.PI*2); ctx.fill();

  // --- 主标题：逐字带字距绘制，三层描边成艺术字 ---
  const title='破晓苍穹';
  const chars=[...title];
  ctx.font='900 62px "Microsoft YaHei","PingFang SC","Noto Sans SC","Segoe UI",sans-serif';
  ctx.lineJoin='round'; ctx.miterLimit=2;
  const gap=7;
  let tw=0; chars.forEach(ch=>{ tw+=ctx.measureText(ch).width; });
  tw += gap*(chars.length-1);
  const startX=cx-tw/2;
  const pos=[]; let px=startX;
  chars.forEach(ch=>{ const w=ctx.measureText(ch).width; pos.push({ch,x:px+w/2}); px+=w+gap; });

  const paint=(fn)=>{ pos.forEach(p=>fn(p.ch,p.x)); };
  // 1) 外层深色实心描边（把字从任何背景上"抠"出来）
  ctx.strokeStyle='#040d18'; ctx.lineWidth=13;
  paint((ch,x)=>ctx.strokeText(ch,x,90));
  // 2) 中层钢蓝描边（金属边缘）
  ctx.strokeStyle='#1d5c8a'; ctx.lineWidth=7.5;
  paint((ch,x)=>ctx.strokeText(ch,x,90));
  // 3) 渐变填充：顶部高光白 → 中段冰蓝 → 底部深青，金属立体感
  const tg=ctx.createLinearGradient(0,38,0,96);
  tg.addColorStop(0,'#ffffff');
  tg.addColorStop(0.42,'#f2fbff');
  tg.addColorStop(0.62,'#b8e8ff');
  tg.addColorStop(0.86,'#63b8ec');
  tg.addColorStop(1,'#3d8fc9');
  ctx.fillStyle=tg;
  paint((ch,x)=>ctx.fillText(ch,x,90));
  // 4) 顶部高光反射（上半部再薄薄叠一层亮白，模拟金属反光）
  ctx.save();
  ctx.beginPath(); ctx.rect(0,38,tw+80,30); ctx.clip();
  const hg=ctx.createLinearGradient(0,40,0,70);
  hg.addColorStop(0,'rgba(255,255,255,0.85)');
  hg.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=hg;
  paint((ch,x)=>ctx.fillText(ch,x,90));
  ctx.restore();

  // --- 副标题：金色实心描边 + 双色渐变 ---
  ctx.font='800 23px "Microsoft YaHei","PingFang SC","Segoe UI",sans-serif';
  ctx.lineJoin='round';
  ctx.strokeStyle='#2a1400'; ctx.lineWidth=7;
  ctx.strokeText('2147 · 最后一搏',cx,124);
  ctx.strokeStyle='#8a4a10'; ctx.lineWidth=3.4;
  ctx.strokeText('2147 · 最后一搏',cx,124);
  const sg=ctx.createLinearGradient(0,106,0,126);
  sg.addColorStop(0,'#fff2b8'); sg.addColorStop(0.5,'#ffcc5a'); sg.addColorStop(1,'#f09a1e');
  ctx.fillStyle=sg;
  ctx.fillText('2147 · 最后一搏',cx,124);

  // --- 英文副标（小字，清晰等宽，带细描边保证可读）---
  ctx.font='700 11px ui-monospace,"SF Mono",Consolas,monospace';
  ctx.strokeStyle='rgba(2,10,20,0.9)'; ctx.lineWidth=3.4;
  ctx.strokeText('S K Y W A R D   D A W N',cx,144);
  ctx.fillStyle='rgba(205,232,255,0.95)';
  ctx.fillText('S K Y W A R D   D A W N',cx,144);
  ctx.restore();

  ctx.restore();
}

/* 六种武器专属图标：画在战斗 HUD 的武器徽章里，形状与弹道特性一一对应 */
function drawWeaponIcon(c, key, color){
  if (!c) return;
  // 按画布实际像素自适应：图标在 46×46 逻辑空间绘制，任何尺寸画布都不会被裁切
  const cw=(c.canvas && c.canvas.width) || 92;
  const S=Math.max(1, cw/46);
  c.setTransform(S,0,0,S,0,0);
  c.clearRect(0,0,46,46);
  const cx=23, cy=23;
  c.save();
  c.lineCap='round'; c.lineJoin='round';
  c.strokeStyle=color; c.fillStyle=color;
  c.shadowColor=color; c.shadowBlur=8;
  c.lineWidth=2.6;
  if (key==='bullet'){
    // 直射：三条平行直线 + 箭头
    for (const dy of [-7,0,7]){
      c.beginPath(); c.moveTo(7,cy+dy); c.lineTo(33,cy+dy); c.stroke();
    }
    c.beginPath(); c.moveTo(30,cy-12); c.lineTo(39,cy); c.lineTo(30,cy+12); c.stroke();
  } else if (key==='shotgun'){
    // 散射：三发扇形
    for (const a of [-0.5,0,0.5]){
      c.beginPath(); c.moveTo(9,cy); c.lineTo(9+Math.cos(a)*30,cy+Math.sin(a)*30); c.stroke();
    }
    c.beginPath(); c.arc(9,cy,3,0,Math.PI*2); c.fill();
  } else if (key==='ricochet'){
    // 反弹：折线路径
    c.beginPath(); c.moveTo(8,cy-12); c.lineTo(24,cy-12); c.lineTo(24,cy+10); c.lineTo(38,cy+10); c.stroke();
    c.beginPath(); c.arc(24,cy-12,2.6,0,Math.PI*2); c.fill();
    c.beginPath(); c.arc(24,cy+10,2.6,0,Math.PI*2); c.fill();
  } else if (key==='homing'){
    // 追踪：弯曲弧线 + 目标十字
    c.beginPath(); c.moveTo(8,cy+12); c.quadraticCurveTo(24,cy-18,34,cy+2); c.stroke();
    c.beginPath(); c.moveTo(37,cy-3); c.lineTo(37,cy+7); c.moveTo(32,cy+2); c.lineTo(42,cy+2); c.stroke();
  } else if (key==='minigun'){
    // 机炮：密集点阵
    for (let i=0;i<12;i++){
      const x=8+(i%6)*6, y=cy-8+Math.floor(i/6)*16;
      c.beginPath(); c.arc(x,y,2.1,0,Math.PI*2); c.fill();
    }
  } else {
    // 离子炮：粗光柱 + 白芯
    c.lineWidth=9; c.globalAlpha=0.75;
    c.beginPath(); c.moveTo(6,cy); c.lineTo(38,cy); c.stroke();
    c.globalAlpha=1; c.strokeStyle='#ffffff'; c.lineWidth=2.5;
    c.beginPath(); c.moveTo(6,cy); c.lineTo(38,cy); c.stroke();
  }
  c.restore();
}

/* 主菜单右侧的 SW-X1 资料卡大图：与战场玩家机共用 drawPlane，保证完全一致 */
function drawMenuHero(){
  const el=document.getElementById('menuPlane');
  if (!el || !el.getContext) return;
  const c=el.getContext('2d');
  c.setTransform(2,0,0,2,0,0);
  c.clearRect(0,0,236,418);
  const t=G.t;
  const cx=118, cy=180;
  // 蓝图刻度环 + 十字线
  c.save();
  c.strokeStyle='rgba(84,224,255,0.16)'; c.lineWidth=1;
  c.beginPath(); c.arc(cx,cy,96,0,Math.PI*2); c.stroke();
  c.setLineDash([3,6]);
  c.beginPath(); c.arc(cx,cy,112,0,Math.PI*2); c.stroke();
  c.setLineDash([]);
  c.beginPath(); c.moveTo(12,cy); c.lineTo(224,cy); c.moveTo(cx,58); c.lineTo(cx,312); c.stroke();
  // 四角取景框
  c.strokeStyle='rgba(84,224,255,0.42)'; c.lineWidth=1.5;
  const L=12, x0=14, x1=222, y0=62, y1=310;
  c.beginPath();
  c.moveTo(x0,y0+L); c.lineTo(x0,y0); c.lineTo(x0+L,y0);
  c.moveTo(x1-L,y0); c.lineTo(x1,y0); c.lineTo(x1,y0+L);
  c.moveTo(x1,y1-L); c.lineTo(x1,y1); c.lineTo(x1-L,y1);
  c.moveTo(x0+L,y1); c.lineTo(x0,y1); c.lineTo(x0,y1-L); c.stroke();
  c.restore();
  // 核心脉冲光晕
  const rg=c.createRadialGradient(cx,cy,8,cx,cy,88);
  rg.addColorStop(0,'rgba(84,224,255,'+(0.16+0.06*Math.sin(t*2.4))+')');
  rg.addColorStop(1,'rgba(84,224,255,0)');
  c.fillStyle=rg; c.beginPath(); c.arc(cx,cy,88,0,Math.PI*2); c.fill();
  // 主角机：与游戏内完全同一绘制函数，机头朝上
  drawPlane(cx,cy,-Math.PI/2+Math.sin(t*0.45)*0.035,72,'#5fb8ff',
    {g:c,shape:'player',edge:'#bff0ff',alpha:1,glow:true});
  // 双引擎尾焰
  c.save(); c.translate(cx,cy+68);
  for (const s of [-1,1]){
    const fg=c.createLinearGradient(0,0,0,46);
    fg.addColorStop(0,'rgba(226,252,255,0.9)');
    fg.addColorStop(0.5,'rgba(84,224,255,0.45)');
    fg.addColorStop(1,'rgba(84,224,255,0)');
    c.fillStyle=fg;
    c.beginPath(); c.moveTo(s*12-6,0); c.lineTo(s*12+6,0); c.lineTo(s*12+2,46); c.lineTo(s*12-2,46); c.closePath(); c.fill();
  }
  c.restore();
  // 动态扫描线
  const sy=70+((t*34)%238);
  c.fillStyle='rgba(160,230,255,0.07)'; c.fillRect(16,sy,204,2);
}

/* =============================================================
 * 开场战斗画面：统一的 HUD / 锁定框 / 弹道 / 敌机组件。
 * 每关配置不同的敌机、视角与交火角度，保证"场景不同、UI 一致"。
 * 坐标统一用 0~1 归一化，避免不同分辨率下错位。
 * 敌机元组: [nx, ny, 名称, 半径, shape, 颜色, 边线色, 朝向偏移]
 * ============================================================= */
const INTRO_COMBAT = {
  1:{ px:0.85,py:0.40,pa:-Math.PI/2,
      enemies:[[0.94,0.15,'侦察机',19,'arrow','#5a9ad0','#9fd8ff',0.6]],
      beam:[0.86,0.34,0.94,0.19,'#54e0ff',3], label:'COMBAT FEED · 首次锁定' },
  2:{ px:0.82,py:0.62,pa:-Math.PI/2+0.35,
      enemies:[[0.94,0.38,'轻型战机',20,'diamond','#e07a4a','#ffb070',-0.5],
               [0.90,0.80,'轻型战机',18,'diamond','#e07a4a','#ffb070',0.4]],
      beam:[0.83,0.58,0.94,0.42,'#54e0ff',3], label:'COMBAT FEED · 散射拦截' },
  3:{ px:0.88,py:0.55,pa:-Math.PI/2-0.5,
      enemies:[[0.95,0.26,'中型战机',22,'twin','#d04030','#ff8060',0.8],
               [0.94,0.80,'轻型战机',18,'diamond','#e07a4a','#ffb070',-0.6]],
      beam:[0.88,0.50,0.95,0.30,'#54e0ff',3], label:'COMBAT FEED · 峡谷俯冲' },
  4:{ px:0.82,py:0.32,pa:0.25,
      enemies:[[0.94,0.16,'防空炮台',20,'hex','#c0a050','#ffd870',0],
               [0.91,0.54,'自爆机',17,'shark','#ff6030','#ffaa40',-1.2]],
      beam:[0.84,0.34,0.94,0.19,'#ffd870',3], label:'COMBAT FEED · 压制防空' },
  5:{ px:0.83,py:0.55,pa:-Math.PI/2+0.7,
      enemies:[[0.93,0.27,'重型战机',25,'block','#b03040','#ff5060',0.5],
               [0.95,0.76,'中型战机',20,'twin','#d04030','#ff8060',-0.7]],
      beam:[0.84,0.52,0.93,0.31,'#54e0ff',3], label:'COMBAT FEED · 雷暴缠斗' },
  6:{ px:0.84,py:0.62,pa:Math.PI*0.78,
      enemies:[[0.90,0.20,'轰炸机',27,'bomber','#6a7a96','#a0b0d0',0.2],
               [0.95,0.39,'轰炸机',25,'bomber','#6a7a96','#a0b0d0',0.2]],
      beam:[0.85,0.58,0.90,0.25,'#54e0ff',3], label:'COMBAT FEED · 夜间拦截' },
  7:{ px:0.84,py:0.62,pa:-0.5,
      enemies:[[0.91,0.28,'隐形战机',22,'ghost','#5fd0c0','#a0ffe8',0.6],
               [0.95,0.44,'精英战机',20,'dart','#c050e0','#e08aff',-0.8]],
      beam:[0.85,0.58,0.91,0.32,'#a0ffe8',3], label:'COMBAT FEED · 相位锁定' },
  8:{ px:0.86,py:0.55,pa:Math.PI*0.65,
      enemies:[[0.92,0.17,'重型战机',24,'block','#b03040','#ff5060',0.4],
               [0.95,0.36,'精英战机',20,'dart','#c050e0','#e08aff',-0.6],
               [0.90,0.80,'轻型战机',18,'diamond','#e07a4a','#ffb070',0.9]],
      beam:[0.87,0.52,0.92,0.21,'#54e0ff',3], label:'COMBAT FEED · 全面混战' },
  9:{ px:0.13,py:0.45,pa:-Math.PI/2-0.8,
      enemies:[[0.07,0.19,'精英战机',21,'dart','#c050e0','#e08aff',-0.5],
               [0.06,0.72,'隐形战机',20,'ghost','#5fd0c0','#a0ffe8',0.7]],
      beam:[0.14,0.42,0.07,0.23,'#54e0ff',3], label:'COMBAT FEED · 深渊突入' },
  10:{ px:0.86,py:0.60,pa:-Math.PI/2+0.35,
      enemies:[[0.08,0.66,'精英护航',20,'dart','#c050e0','#e08aff',0.5],
               [0.22,0.72,'中型护航',19,'twin','#d04030','#ff8060',-0.5]],
      beam:[0.20,0.46,0.10,0.62,'#ff60b0',3], label:'COMBAT FEED · 终极要塞' },
};
function introCombat(c,o){
  if (!o) return;
  const t=G.t;
  const px=o.px*W, py=o.py*H, ba=o.pa||-Math.PI/2;
  // 速度线：沿机尾方向绘制，强化俯冲 / 视角差异
  c.save();
  c.strokeStyle='rgba(160,230,255,0.22)'; c.lineWidth=1.4; c.lineCap='round';
  for (let i=0;i<7;i++){
    const off=(i-3)*11;
    const bx=px-Math.cos(ba)*(34+i*7)+Math.sin(ba)*off;
    const by=py-Math.sin(ba)*(34+i*7)-Math.cos(ba)*off;
    c.beginPath(); c.moveTo(bx,by);
    c.lineTo(bx-Math.cos(ba)*(20+i*4),by-Math.sin(ba)*(20+i*4)); c.stroke();
  }
  c.restore();
  // 敌机 + 红色锁定框
  for (const en of o.enemies){
    const ex=en[0]*W, ey=en[1]*H;
    const ea=Math.atan2(py-ey,px-ex)+(en[7]||0);
    drawPlane(ex,ey,ea,en[3],en[5],{g:c,shape:en[4],edge:en[6],alpha:0.94,glow:true});
    const s=en[3]+13;
    c.save();
    c.strokeStyle='rgba(255,105,125,0.85)'; c.lineWidth=1.4; c.setLineDash([5,4]);
    c.strokeRect(ex-s,ey-s,s*2,s*2); c.setLineDash([]);
    c.fillStyle='rgba(255,155,165,0.92)';
    c.font='600 10px ui-monospace,Consolas,monospace'; c.textAlign='center';
    c.fillText(en[2]||'HOSTILE',ex,ey-s-7);
    c.restore();
  }
  // 交火弹道：缓慢推进的亮头 + 半透明基线
  if (o.beam){
    const x1=o.beam[0]*W, y1=o.beam[1]*H, x2=o.beam[2]*W, y2=o.beam[3]*H;
    const col=o.beam[4]||'#54e0ff', bw=o.beam[5]||3;
    const ph=(t*0.65)%1;
    const hx=x1+(x2-x1)*ph, hy=y1+(y2-y1)*ph;
    c.save(); c.lineCap='round';
    c.strokeStyle=col; c.shadowColor=col; c.shadowBlur=12;
    c.globalAlpha=0.32; c.lineWidth=bw;
    c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2); c.stroke();
    c.globalAlpha=1; c.lineWidth=Math.max(2,bw*0.65);
    c.beginPath(); c.moveTo(x1,y1); c.lineTo(hx,hy); c.stroke();
    c.fillStyle='#ffffff'; c.shadowBlur=18;
    c.beginPath(); c.arc(hx,hy,4+2*Math.sin(t*9),0,Math.PI*2); c.fill();
    c.restore();
  }
  // 战斗 HUD：固定在左上边缘，避开中央文字卡
  c.save();
  c.font='600 10px ui-monospace,Consolas,monospace'; c.textAlign='left';
  c.fillStyle='rgba(160,225,255,0.78)'; c.fillText(o.label||'COMBAT FEED · LOCK ON',20,72);
  c.fillStyle=(LEVELS[G.introLv||0]||{}).accent||'#54e0ff'; c.fillRect(20,80,110,2);
  c.restore();
}

/* =============================================================
 * 每关开场插图：为 10 关各绘制一个差异化的动态场景剪影，
 * 配合背景故事，在开场界面（#screen-intro）的 introScene 画布上播放。
 * 每个 scene 用 lv.bg 配色 + 专属元素（海面/峡谷/要塞/雷暴/星空…）。
 * ============================================================= */
function drawIntroScene(){
  const c = introCtx;
  if (!c) return;
  const lv = LEVELS[G.introLv||0];
  const t = G.t;
  // 与主画布保持一致：必须用 viewScale（= 显示缩放 × dpr），否则图片会被二次放大
  const s = viewScale||dpr||1;
  c.setTransform(s,0,0,s,0,0);
  // 天空渐变（沿用关卡配色）
  const g=c.createLinearGradient(0,0,0,H);
  g.addColorStop(0,lv.bg[0]); g.addColorStop(0.55,lv.bg[1]); g.addColorStop(1,lv.bg[2]);
  c.fillStyle=g; c.fillRect(0,0,W,H);

  const id=lv.id;

  // ---- 0) 优先使用关卡专属插画（intro-N.webp，序号 = 关卡号）----
  // contain 完整展示整张图（不裁切），四周用同一张图的模糊放大版填充，无黑边
  const art = document.getElementById('introArt'+id);
  if (art && art.complete && art.naturalWidth>0){
    const sw=art.naturalWidth, sh=art.naturalHeight;
    const breathe=1+Math.sin(t*0.3)*0.006;

    // 1) 背景层：同一张图放大并重度模糊，铺满画布，填补 contain 留白
    const bgSc=Math.max(W/sw, H/sh)*1.12;
    const bw=sw*bgSc, bh=sh*bgSc;
    c.save();
    c.globalAlpha=0.55;
    try { c.filter='blur(26px) saturate(1.15)'; } catch(e){}
    c.drawImage(art,(W-bw)/2+(Math.sin(t*0.21)*10),(H-bh)/2,(bw),(bh));
    try { c.filter='none'; } catch(e){}
    c.restore();

    // 2) 主图层：contain 居中，完整呈现整张插画（不裁掉任何内容）
    const sc=Math.min(W/sw, H/sh);
    const dw=sw*sc*breathe, dh=sh*sc*breathe;
    const dx=(W-dw)/2, dy=(H-dh)/2;

    // 画面的柔和投影，让主体从模糊背景上"浮"起来
    c.save();
    c.shadowColor='rgba(0,0,0,0.65)'; c.shadowBlur=38;
    c.fillStyle='#000';
    c.fillRect(dx,dy,dw,dh);
    c.restore();

    c.drawImage(art,dx,dy,dw,dh);

    // 3) 边缘渐隐：让主图与模糊背景自然衔接（上下左右各一条渐变）
    const fade=Math.min(dw,dh)*0.055;
    const dirs=[
      [dx,dy,dx,dy+fade,'top'],
      [dx,dy+dh-fade,dx,dy+dh,'bottom'],
      [dx,dy,dx+fade,dy,'left'],
      [dx+dw-fade,dy,dx+dw,dy,'right'],
    ];
    for (const [x0,y0,x1,y1,side] of dirs){
      const lg = (side==='top'||side==='bottom')
        ? c.createLinearGradient(0,y0,0,y1||y0+1)
        : c.createLinearGradient(x0,0,x1||x0+1,0);
      const inward = (side==='top'||side==='left');
      lg.addColorStop(0,inward?'rgba(3,8,16,0.42)':'rgba(3,8,16,0)');
      lg.addColorStop(1,inward?'rgba(3,8,16,0)':'rgba(3,8,16,0.42)');
      c.fillStyle=lg;
      if (side==='top')    c.fillRect(dx,dy,dw,fade);
      if (side==='bottom') c.fillRect(dx,dy+dh-fade,dw,fade);
      if (side==='left')   c.fillRect(dx,dy,fade,dh);
      if (side==='right')  c.fillRect(dx+dw-fade,dy,fade,dh);
    }

    // 4) 整体压暗，保证叠加的卡片文字可读
    const vg=c.createLinearGradient(0,0,0,H);
    vg.addColorStop(0,'rgba(3,8,16,0.42)');
    vg.addColorStop(0.35,'rgba(3,8,16,0.20)');
    vg.addColorStop(0.7,'rgba(3,8,16,0.24)');
    vg.addColorStop(1,'rgba(3,8,16,0.50)');
    c.fillStyle=vg; c.fillRect(0,0,W,H);
    return;
  }

  // ---- 1 初次升空：海面 + 太阳 + 玩家单机巡航 ----
  if (id===1){
    // 太阳
    c.fillStyle='rgba(255,240,200,0.85)';
    c.beginPath(); c.arc(W*0.78,H*0.30,60,0,Math.PI*2); c.fill();
    c.fillStyle='rgba(255,240,200,0.18)';
    c.beginPath(); c.arc(W*0.78,H*0.30,110,0,Math.PI*2); c.fill();
    // 海面波纹
    c.strokeStyle='rgba(180,230,255,0.22)'; c.lineWidth=1.5;
    for(let i=0;i<14;i++){
      const y=H*0.62+i*14;
      c.beginPath();
      for(let x=0;x<=W;x+=24) c.lineTo(x, y+Math.sin(x*0.02+t*1.5+i)*3);
      c.stroke();
    }
    // 单机巡航（移到右侧，避开中央文字卡）
    drawPlane(W*0.85,H*0.40+Math.sin(t*1.2)*8, -Math.PI/2, 44,'#5fb8ff',{g:c,alpha:0.9,shape:'player',edge:'#bff0ff',glow:true});
    // 尾迹
    c.strokeStyle='rgba(180,235,255,0.4)'; c.lineWidth=2;
    c.beginPath(); c.moveTo(W*0.85+34,H*0.40+Math.sin(t*1.2)*8+30);
    c.lineTo(W*0.85+34,H*0.40+Math.sin(t*1.2)*8+90); c.stroke();
  }
  // ---- 2 暮色突袭：晚霞 + 海岸线 + 机群剪影 ----
  else if (id===2){
    // 落日（左侧边缘，避开中央文字卡）
    c.fillStyle='rgba(255,190,120,0.9)';
    c.beginPath(); c.arc(W*0.12,H*0.34,70,0,Math.PI*2); c.fill();
    c.fillStyle='rgba(255,150,90,0.25)';
    c.beginPath(); c.arc(W*0.12,H*0.34,120,0,Math.PI*2); c.fill();
    // 海岸线剪影
    c.fillStyle='rgba(20,10,24,0.85)';
    c.beginPath(); c.moveTo(0,H*0.78);
    for(let x=0;x<=W;x+=40) c.lineTo(x,H*0.72+Math.sin(x*0.01)*18+((x*7)%23));
    c.lineTo(W,H); c.lineTo(0,H); c.fill();
    // 玩家机贴海面掠过（右下角，避开中央卡）
    drawPlane(W*0.82,H*0.62+Math.sin(t*1.4)*5,-Math.PI/2+0.35,36,'#5fb8ff',
      {g:c,alpha:0.92,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 3 峡谷穿越：两侧岩壁 + 浮岩 ----
  else if (id===3){
    c.fillStyle='rgba(8,16,20,0.8)';
    c.beginPath(); c.moveTo(0,0); c.lineTo(W*0.26,0);
    for(let y=0;y<=H;y+=30) c.lineTo(W*0.26+Math.sin(y*0.03)*22+((y*13)%17),y);
    c.lineTo(0,H); c.fill();
    c.beginPath(); c.moveTo(W,0); c.lineTo(W*0.74,0);
    for(let y=0;y<=H;y+=30) c.lineTo(W*0.74-Math.sin(y*0.028)*22+((y*11)%15),y);
    c.lineTo(W,H); c.fill();
    // 浮岩（放到左侧可见区，避开中央文字卡）
    for(let i=0;i<5;i++){
      const x=W*0.08+((i*31)%Math.floor(W*0.12)), y=H*0.28+i*90+Math.sin(t*0.8+i)*6;
      c.fillStyle='rgba(143,166,160,0.6)';
      c.beginPath();
      for(let k=0;k<7;k++){const a=k/7*Math.PI*2; c.lineTo(x+Math.cos(a)*22*(0.8+((i+k)%3)*0.12), y+Math.sin(a)*18);}
      c.fill();
    }
    // 右侧浮岩
    for(let i=0;i<3;i++){
      const x=W*0.90+((i*47)%Math.floor(W*0.06)), y=H*0.32+i*120+Math.sin(t*0.9+i)*6;
      c.fillStyle='rgba(143,166,160,0.5)';
      c.beginPath();
      for(let k=0;k<7;k++){const a=k/7*Math.PI*2; c.lineTo(x+Math.cos(a)*18*(0.8+((i+k)%3)*0.12), y+Math.sin(a)*15);}
      c.fill();
    }
    drawPlane(W*0.88,H*0.55+Math.sin(t*1.1)*10,-Math.PI/2-0.5,38,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 4 钢铁要塞：山地 + 防空塔剪影 + 探照灯 ----
  else if (id===4){
    c.fillStyle='rgba(36,28,22,0.9)';
    c.beginPath(); c.moveTo(0,H);
    for(let x=0;x<=W;x+=50) c.lineTo(x,H*0.7-Math.abs(Math.sin(x*0.008))*120);
    c.lineTo(W,H); c.fill();
    // 防空塔
    for(let i=0;i<3;i++){
      const x=W*0.25+i*W*0.25, y=H*0.70;
      c.fillStyle='rgba(90,72,56,0.95)';
      c.fillRect(x-10,y-70,20,70);
      c.beginPath(); c.arc(x,y-75,14,0,Math.PI*2); c.fill();
      // 探照灯光束
      const a=-Math.PI/2+Math.sin(t*0.6+i*2)*0.4;
      c.save(); c.translate(x,y-75); c.rotate(a);
      const lg=c.createLinearGradient(0,0,0,-240);
      lg.addColorStop(0,'rgba(255,220,150,0.4)'); lg.addColorStop(1,'rgba(255,220,150,0)');
      c.fillStyle=lg; c.beginPath(); c.moveTo(-6,0); c.lineTo(6,0); c.lineTo(30,-240); c.lineTo(-30,-240); c.fill();
      c.restore();
    }
    drawPlane(W*0.82,H*0.32+Math.sin(t*1.0)*8,0.25,36,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 5 雷暴交锋：积雨云 + 闪电 ----
  else if (id===5){
    for(let i=0;i<6;i++){
      const x=W*0.15+i*W*0.14+Math.sin(t*0.3+i)*10, y=H*0.22+(i%2)*40;
      const rg=c.createRadialGradient(x,y,0,x,y,90);
      rg.addColorStop(0,'rgba(90,90,150,0.5)'); rg.addColorStop(1,'rgba(60,60,110,0)');
      c.fillStyle=rg; c.beginPath(); c.arc(x,y,90,0,Math.PI*2); c.fill();
    }
    // 闪电（周期性）
    if (Math.sin(t*2.3)>0.93){
      c.strokeStyle='rgba(220,225,255,0.9)'; c.lineWidth=2.5;
      c.beginPath(); let lx=W*0.35; c.moveTo(lx,H*0.15);
      for(let y=H*0.15;y<H*0.6;y+=30){lx+=(((y*37)%19)-9); c.lineTo(lx,y);}
      c.stroke();
      c.fillStyle='rgba(200,210,255,0.18)'; c.fillRect(0,0,W,H);
    }
    // 雨丝
    c.strokeStyle='rgba(150,170,220,0.25)'; c.lineWidth=1;
    for(let i=0;i<50;i++){
      const x=(i*97+t*300)%W, y=(i*211+t*500)%H;
      c.beginPath(); c.moveTo(x,y); c.lineTo(x-3,y+14); c.stroke();
    }
    drawPlane(W*0.83,H*0.55+Math.sin(t*1.3)*10,-Math.PI/2+0.7,38,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 6 轰炸拦截：夜空城市 + 轰炸机 + 爆炸火光 ----
  else if (id===6){
    // 城市天际线
    c.fillStyle='rgba(8,12,26,0.95)';
    for(let x=0;x<W;x+=46){
      const bh=60+((x*31)%110);
      c.fillRect(x,H-bh,40,bh);
      // 窗户灯光
      c.fillStyle='rgba(255,200,120,0.5)';
      for(let wy=H-bh+8;wy<H-8;wy+=14) for(let wx=x+6;wx<x+36;wx+=11) if((wx+wy)%3===0) c.fillRect(wx,wy,5,7);
      c.fillStyle='rgba(8,12,26,0.95)';
    }
    // 远处爆炸火光
    for(let i=0;i<3;i++){
      const x=W*0.2+i*W*0.3, y=H*0.85;
      const fr=0.6+0.4*Math.sin(t*3+i);
      const rg=c.createRadialGradient(x,y,0,x,y,50*fr);
      rg.addColorStop(0,'rgba(255,150,60,0.7)'); rg.addColorStop(1,'rgba(255,80,30,0)');
      c.fillStyle=rg; c.beginPath(); c.arc(x,y,50*fr,0,Math.PI*2); c.fill();
    }
    // 轰炸机群（左上方，避开中央文字卡）
    for(let i=0;i<2;i++){
      drawPlane(W*0.12+i*90,H*0.22+i*36+Math.sin(t*0.9+i)*6,-Math.PI/2,46,'#6a7a96',{g:c,alpha:0.85,shape:'bomber',edge:'#a0b0d0'});
    }
    drawPlane(W*0.84,H*0.62,Math.PI*0.78,34,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 7 暗夜猎杀：雪原极夜 + 雪花 + 幽灵机 ----
  else if (id===7){
    // 极光
    for(let i=0;i<3;i++){
      const rg=c.createLinearGradient(0,H*0.1+i*30,0,H*0.4+i*30);
      rg.addColorStop(0,'rgba(80,255,180,0)'); rg.addColorStop(0.5,'rgba(80,255,180,0.18)');
      rg.addColorStop(1,'rgba(80,200,255,0)');
      c.fillStyle=rg; c.fillRect(0,H*0.1+i*30,W,H*0.3);
    }
    // 雪原
    c.fillStyle='rgba(20,32,48,0.9)';
    c.beginPath(); c.moveTo(0,H);
    for(let x=0;x<=W;x+=60) c.lineTo(x,H*0.8+Math.sin(x*0.012)*22);
    c.lineTo(W,H); c.fill();
    // 雪花
    c.fillStyle='rgba(220,240,255,0.6)';
    for(let i=0;i<70;i++){
      const x=(i*137+t*60)%W, y=(i*89+t*120)%H;
      c.beginPath(); c.arc(x,y,1.6,0,Math.PI*2); c.fill();
    }
    // 幽灵隐形机（半透明，右侧可见区）
    drawPlane(W*0.86,H*0.30+Math.sin(t*1.1)*10,-Math.PI/2,34,'#40c0d0',{g:c,alpha:0.5+0.2*Math.sin(t*2),shape:'ghost',edge:'#80ffe8'});
    drawPlane(W*0.84,H*0.62,-0.5,34,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 8 最终防线：日出云海 + 大规模机群 ----
  else if (id===8){
    c.fillStyle='rgba(255,208,138,0.9)';
    c.beginPath(); c.arc(W*0.5,H*0.72,120,0,Math.PI*2); c.fill();
    c.fillStyle='rgba(255,150,110,0.3)';
    c.beginPath(); c.arc(W*0.5,H*0.72,200,0,Math.PI*2); c.fill();
    // 云海
    for(let i=0;i<8;i++){
      const x=(i*211+t*20)%W, y=H*0.62+((i*97)%80);
      const rg=c.createRadialGradient(x,y,0,x,y,70);
      rg.addColorStop(0,'rgba(255,220,190,0.5)'); rg.addColorStop(1,'rgba(255,200,170,0)');
      c.fillStyle=rg; c.beginPath(); c.arc(x,y,70,0,Math.PI*2); c.fill();
    }
    // 大规模机群对峙（左右两侧，避开中央卡）
    for(let i=0;i<5;i++){
      drawPlane(W*0.10+i*30,H*0.20+i*20,-Math.PI/2,22,'#b03040',{g:c,alpha:0.8,shape:i%2?'arrow':'diamond',edge:'#ff8060'});
    }
    drawPlane(W*0.86,H*0.55,Math.PI*0.65,40,'#5fb8ff',{g:c,alpha:0.9,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 9 深入敌后：暴风深渊 + 环绕风暴 ----
  else if (id===9){
    // 风暴漩涡（右侧，避开中央卡）
    c.save(); c.translate(W*0.85,H*0.38); c.rotate(t*0.4);
    for(let i=0;i<5;i++){
      c.strokeStyle='rgba(111,224,176,'+(0.3-i*0.05)+')'; c.lineWidth=3;
      c.beginPath(); c.arc(0,0,40+i*24,0,Math.PI*1.3); c.stroke();
    }
    c.restore();
    // 深渊
    c.fillStyle='rgba(4,18,26,0.7)';
    c.beginPath(); c.moveTo(0,H);
    for(let x=0;x<=W;x+=40) c.lineTo(x,H*0.82+Math.sin(x*0.02+t*2)*10);
    c.lineTo(W,H); c.fill();
    drawPlane(W*0.13,H*0.45+Math.sin(t*1.5)*12,-Math.PI/2-0.8,36,'#5fb8ff',{g:c,alpha:0.85,shape:'player',edge:'#bff0ff',glow:true});
  }
  // ---- 10 苍穹之巅：平流层星空 + 终极要塞 ----
  else {
    // 星空
    c.fillStyle='#ffffff';
    for(let i=0;i<120;i++){
      c.globalAlpha=0.3+0.6*Math.abs(Math.sin(i*1.7+t*1.5));
      c.fillRect((i*173)%W,(i*211)%(H*0.7),1.5,1.5);
    }
    c.globalAlpha=1;
    // 终极要塞（大型多层 Boss 剪影）——移到左侧可见区，避开中央文字卡
    const bx=W*0.15, by=H*0.40+Math.sin(t*0.6)*8;
    drawPlane(bx,by,-Math.PI/2,72,'#d0308a',{g:c,alpha:0.95,shape:'boss',edge:'#ff60b0'});
    // 引擎光
    for(let i=0;i<4;i++){
      const x=bx-24+i*16, y=by+74;
      const rg=c.createRadialGradient(x,y,0,x,y,17);
      rg.addColorStop(0,'rgba(255,120,180,0.85)'); rg.addColorStop(1,'rgba(255,60,120,0)');
      c.fillStyle=rg; c.beginPath(); c.arc(x,y,17,0,Math.PI*2); c.fill();
    }
    // 玩家战机在右侧，与要塞对峙（内移避免被屏幕边缘裁剪）
    const px=W*0.86, py=H*0.60+Math.sin(t*1.1)*8;
    drawPlane(px,py,-Math.PI/2+0.55,38,'#5fb8ff',{g:c,alpha:0.95,shape:'player',edge:'#bff0ff',glow:true});
    // 玩家尾迹
    c.strokeStyle='rgba(180,235,255,0.45)'; c.lineWidth=2.2;
    c.beginPath();
    c.moveTo(px+24,py+28);
    c.lineTo(px+24,py+88); c.stroke();
    // 弹道连接要塞与玩家（对决感）
    c.strokeStyle='rgba(255,120,180,0.30)'; c.lineWidth=1.5; c.setLineDash([6,10]);
    c.beginPath(); c.moveTo(bx,H*0.46); c.lineTo(px-20,py-10); c.stroke();
    c.setLineDash([]);
  }
  // 统一战斗层：敌机 / 锁定框 / 弹道 / HUD（每关配置不同视角与交火对象）
  introCombat(c, INTRO_COMBAT[id]);
}

function drawCrosshair(){
  if (G.phase!=='playing' || G.aimMode!=='mouse' || !G.mouse.inside) return;
  const x=G.mouse.x, y=G.mouse.y;
  ctx.save();
  ctx.strokeStyle='rgba(160,230,255,0.65)'; ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(x-12,y); ctx.lineTo(x-4,y);
  ctx.moveTo(x+4,y);  ctx.lineTo(x+12,y);
  ctx.moveTo(x,y-12); ctx.lineTo(x,y-4);
  ctx.moveTo(x,y+4);  ctx.lineTo(x,y+12);
  ctx.stroke();
  ctx.restore();
}

function render(){
  ctx.setTransform(viewScale||dpr,0,0,viewScale||dpr,0,0);
  ctx.clearRect(0,0,W,H);
  const lv=LEVELS[G.levelIndex];
  ctx.save();
  if (G.shake>0){
    ctx.translate(rand(-G.shake,G.shake), rand(-G.shake,G.shake));
  }
    drawBackground(lv);

    if (G.phase==='menu'){
      drawMenuDecor();
    } else {
      drawObstacles();
      drawWarnings();
      drawPickups();
      drawBullets();
      drawMissiles();
      drawEnemies();
      drawPlayer();
      drawParticles();
      drawFx();
      drawAimHint();
      drawBossBar();
    drawCrosshair();
  }
  ctx.restore();

  // 受击红边
  if (G.flash>0){
    ctx.save();
    const v=ctx.createRadialGradient(W/2,H/2,H*0.25,W/2,H/2,H*0.78);
    v.addColorStop(0,'rgba(255,40,40,0)');
    v.addColorStop(1,'rgba(255,40,40,'+clamp(G.flash*0.9,0,0.55)+')');
    ctx.fillStyle=v; ctx.fillRect(0,0,W,H);
    ctx.restore();
  }
  // 暂停/结算时压暗
  if (G.phase!=='playing' && G.phase!=='menu'){
    ctx.save(); ctx.fillStyle='rgba(2,7,16,0.45)'; ctx.fillRect(0,0,W,H); ctx.restore();
  }
}
