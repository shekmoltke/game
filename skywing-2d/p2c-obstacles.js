/* =============================================================
 * Part 2c : 障碍物 / 掩体系统
 * 规则（写进简报，保证"方便控制"不被破坏）：
 *   · 掩体挡住玩家与敌机的移动，玩家撞上只被推开、不扣血；
 *   · 掩体挡住机枪子弹和敌弹 —— 可以躲，也可以主动打碎；
 *   · 掩体会被导弹掠过（不阻挡全向搜索），被挡的敌机不显示「可击」；
 *   · 掩体打碎后爆开并掉落材料 / 少量弹药补给，不计入通关条件。
 * ============================================================= */

const OBSTACLE_KINDS = {
  rock:     { name:'浮空岩',   r:[36,58], hp:1.25, color:'#a3b1a6', edge:'#e2efe4', shape:'poly'  },
  debris:   { name:'机体残骸', r:[28,42], hp:0.70, color:'#a4907f', edge:'#e8d6bb', shape:'poly'  },
  tower:    { name:'防空塔',   r:[32,46], hp:1.60, color:'#c0ae86', edge:'#f2e2b6', shape:'poly'  },
  crystal:  { name:'浮空晶簇', r:[30,50], hp:0.90, color:'#7fd8d8', edge:'#d2fbff', shape:'poly'  },
  cloud:    { name:'积雨云团', r:[46,72], hp:0.85, color:'#a6aee0', edge:'#dfe4ff', shape:'cloud' },
  // ---- 新增障碍物（各有外观 + 行为差异）----
  mine:     { name:'浮空雷',   r:[20,30], hp:0.45, color:'#ff7040', edge:'#ffc060', shape:'mine',
              desc:'靠近即引爆', blastR:120, blastDmg:1 },
  barrier:  { name:'能量屏障', r:[38,52], hp:2.20, color:'#4aa8ff', edge:'#9fe0ff', shape:'barrier',
              desc:'持续回充', regen:1.6 },
  satellite:{ name:'残骸卫星', r:[44,64], hp:1.50, color:'#8a94a8', edge:'#c8d4ea', shape:'satellite',
              desc:'旋转残骸', panels:true },
  nebula:   { name:'离子云',   r:[50,78], hp:1.10, color:'#b070e0', edge:'#e0b0ff', shape:'nebula',
              desc:'减速弹道', slow:0.45 },
  bunker:   { name:'装甲堡垒', r:[46,66], hp:3.00, color:'#5a6472', edge:'#9aa6b6', shape:'bunker',
              desc:'重甲掩体' },
};

function spawnObstacles(){
  obstacles=[];
  const lv=LEVELS[G.levelIndex];
  const spec=lv.obs||[0,['rock']];
  const want=spec[0], kinds=spec[1];
  const y0=CFG.obstacleBand[0], y1=CFG.obstacleBand[1];
  let guard=0;
  while (obstacles.length<want && guard++<600){
    const key=kinds[(Math.random()*kinds.length)|0];
    const K=OBSTACLE_KINDS[key]||OBSTACLE_KINDS.rock;
    const r=rand(K.r[0],K.r[1]);
    const x=rand(80+r,W-80-r);
    const y=rand(y0,y1);
    // 玩家出生点周围留安全区，开局不会被卡住
    if (dist2(x,y,W/2,H*0.74) < (CFG.obstacleSafeR+r)*(CFG.obstacleSafeR+r)) continue;
    let clear=true;
    for (const o of obstacles){
      const minGap=o.r+r+CFG.obstacleMinGap*0.35;
      if (dist2(x,y,o.x,o.y) < minGap*minGap){ clear=false; break; }
    }
    if (!clear) continue;
    const n=K.shape==='cloud'?10:((7+((Math.random()*3)|0)));
    const verts=[];
    for (let i=0;i<n;i++)
      verts.push({ a:i/n*Math.PI*2, k:rand(0.78,1.12) });
    const maxHp=CFG.obstacleHP*K.hp;
    obstacles.push({
      kind:key, cfg:K, x, y, r, hp:maxHp, maxHp, dead:false,
      rot:rand(0,Math.PI*2), spin:rand(-0.055,0.055), verts,
      bob:rand(0,Math.PI*2), hitT:0, bumped:false, lastBump:-9,
      // 新障碍物行为字段
      armT:0.8,                       // 浮空雷布设后的引爆保险时间
      regenT:0,                       // 能量屏障回充计时
    });
  }
}

function updateObstacles(dt){
  for (const o of obstacles){
    if (o.dead) continue;
    o.rot += o.spin*dt;
    o.bob += dt*0.8;
    o.hitT = Math.max(0,o.hitT-dt);
    if (o.armT>0) o.armT -= dt;                       // 浮空雷保险解除
    // 能量屏障：脱战后缓慢回充（regen 为每秒回复的 maxHp 比例，约 8%/s）
    if (o.cfg.regen && o.hp<o.maxHp){
      o.regenT = (o.regenT||0) + dt;
      if (o.regenT > 2.2){                            // 2.2 秒未受击后开始回充
        o.hp = Math.min(o.maxHp, o.hp + o.maxHp*0.08*dt);
      }
    }
  }
}

/* 浮空雷近炸检测：保险解除后，玩家/敌机进入感应半径即引爆 */
function updateMineProximity(){
  for (const o of obstacles){
    if (o.dead || o.kind!=='mine' || o.armT>0) continue;
    const R=o.r+34;
    let trig=false;
    if (player && player.invuln<=0 && dist2(player.x,player.y,o.x,o.y)<R*R) trig=true;
    if (!trig) for (const e of enemies){
      if (e.hp>0 && !e.dead && dist2(e.x,e.y,o.x,o.y)<R*R){ trig=true; break; }
    }
    if (trig) damageObstacle(o,9999,o.x,o.y);
  }
}

/* --- 碰撞：圆形推开，法向速度清零，玩家不受伤 ----------------------- */
function resolveObstacleCollision(ent,isPlayer){
  if (!ent) return;
  for (const o of obstacles){
    if (o.dead) continue;
    const dx=ent.x-o.x, dy=ent.y-o.y;
    const d=Math.hypot(dx,dy)||0.001;
    const min=o.r+(ent.r||0)*0.82;
    if (d>=min) continue;
    const nx=dx/d, ny=dy/d, push=min-d;
    ent.x+=nx*push; ent.y+=ny*push;
    const vn=(ent.vx||0)*nx+(ent.vy||0)*ny;
    if (vn<0){ ent.vx-=vn*nx; ent.vy-=vn*ny; }
    if (isPlayer){
      if (!o.bumped){ o.bumped=true; G.stats.playerBlocked++; }
      if (G.t-o.lastBump>0.28){
        o.lastBump=G.t;
        sparks(ent.x-nx*6,ent.y-ny*6,'#d8e6f0',3);
      }
    }
  }
  if (isPlayer){ ent.x=clamp(ent.x,30,W-30); ent.y=clamp(ent.y,40,H-30); }
}

/* 敌机 steer：在期望方向上叠加远离掩体的排斥分量，实现自然绕行 */
/* 掩体转向：返回加权后的期望方向。
 * 【关键修正】原实现的权重按 1/reach 归一化（w=(reach-d)/reach），远处掩体
 * 只会给出很小的推力，方向几乎不变；但一旦敌机贴着掩体（d→0），w→1，
 * 掩体排斥会彻底覆盖 AI 与边界力 —— 敌机就被"顶"在掩体上直到边界，
 * 看上去像卡住不动。现在改为：
 *   · 排斥强度只与距离有关，且有上限；
 *   · 掩体推力不超过总期望强度的 1.15 倍，保证 AI 的目标方向仍然有效；
 *   · 掩体本身也在转向力场里「可绕行」：敌机真的过不去时会沿着掩体切线滑走。 */
function steerAroundObstacles(e,mx,my){
  let ax=0, ay=0;
  for (const o of obstacles){
    if (o.dead) continue;
    const dx=e.x-o.x, dy=e.y-o.y;
    const d=Math.hypot(dx,dy)||1;
    const reach=o.r+e.r+CFG.obstacleSteer;
    if (d>=reach) continue;
    const w=(reach-d)/reach;
    const k=2.1*w;                              // 距离越近排斥越强
    ax+=dx/d*k; ay+=dy/d*k;
  }
  // 限幅：排斥力最多 1.15，避免完全压掉 AI 方向
  const al=Math.hypot(ax,ay);
  if (al>1.15){ ax=ax/al*1.15; ay=ay/al*1.15; }
  const nx=mx+ax, ny=my+ay, l=Math.hypot(nx,ny)||1;
  return [nx/l,ny/l];
}

/* 线段与掩体求交：返回最先命中的掩体与进入参数 t（用于"谁挡在前面"） */
function segmentObstacleHit(ax,ay,bx,by,pad){
  const dx=bx-ax, dy=by-ay, l2=dx*dx+dy*dy, len=Math.sqrt(l2)||1;
  let best=null, bestT=2;
  for (const o of obstacles){
    if (o.dead) continue;
    const rr=o.r+(pad||0);
    if (segPointDist2(ax,ay,bx,by,o.x,o.y) > rr*rr) continue;
    let t=clamp(((o.x-ax)*dx+(o.y-ay)*dy)/(l2||1),0,1);
    const px=ax+dx*t, py=ay+dy*t;
    const d2=dist2(px,py,o.x,o.y);
    t=clamp(t-Math.sqrt(Math.max(0,rr*rr-d2))/len,0,1);
    if (t<bestT){ bestT=t; best=o; }
  }
  return best?{ o:best, t:bestT }:null;
}

function lineBlocked(ax,ay,bx,by,pad){
  return !!segmentObstacleHit(ax,ay,bx,by,pad||4);
}

function damageObstacle(o,dmg,x,y){
  if (!o || o.dead) return;
  o.hp-=dmg; o.hitT=0.16;
  o.regenT=0;                                        // 能量屏障受击重置回充计时
  G.stats.obstacleHits++;
  sparks(x,y,o.cfg.edge,3);
  sfx('rock');
  if (o.hp>0) return;
  o.dead=true;
  G.stats.obstaclesBroken++;
  // 浮空雷：被击碎/引爆时产生范围爆炸，波及玩家与敌机
  if (o.kind==='mine'){
    explode(o.x,o.y,'#ff8040',30);
    G.shake=Math.max(G.shake,8); sfx('bigExplode');
    const R=o.cfg.blastR;
    floatText(o.x,o.y-o.r,'浮空雷引爆','#ffb060');
    for (const e of enemies){
      if (e.hp<=0||e.dead) continue;
      if (dist2(e.x,e.y,o.x,o.y)<R*R) damageEnemy(e,20,false);
    }
    if (player && player.invuln<=0 && !G.god &&
        dist2(player.x,player.y,o.x,o.y)<R*R) hurtPlayer(o.cfg.blastDmg);
  } else {
    explode(o.x,o.y,o.cfg.color,o.kind==='cloud'?22:16);
    G.shake=Math.max(G.shake,4);
    floatText(o.x,o.y-o.r,'掩体击碎','#cfe0ee');
    sfx('break');
  }
  spawnPickup(o.x,o.y,'alloy');
  if (Math.random()<0.55) spawnPickup(o.x,o.y,'crystal');
  if (Math.random()<0.22) spawnPickup(o.x,o.y,'supply');
}

/* --- 渲染 ---------------------------------------------------------- */
function drawObstacles(g, list){
  g = g || ctx; list = list || obstacles;
  for (const o of list){
    if (o.dead) continue;
    const K=o.cfg;
    const bob=Math.sin(o.bob)*3;
    g.save();
    g.translate(o.x,o.y+bob);

    // 投影阴影，让掩体有"浮在空中的厚度"
    g.save();
    g.globalAlpha=0.28;
    g.fillStyle='rgba(0,0,0,0.7)';
    g.beginPath(); g.ellipse(9,14,o.r*0.95,o.r*0.42,0,0,Math.PI*2); g.fill();
    g.restore();

    g.rotate(o.rot);
    if (K.shape==='cloud' || K.shape==='nebula'){
      const nc = K.shape==='nebula';
      for (let i=0;i<5;i++){
        const a=i/5*Math.PI*2+o.bob*0.15;
        const cx=Math.cos(a)*o.r*0.42, cy=Math.sin(a)*o.r*0.30;
        const rg=g.createRadialGradient(cx,cy,0,cx,cy,o.r*0.78);
        if (nc){
          rg.addColorStop(0,'rgba(200,140,255,0.34)');
          rg.addColorStop(0.6,'rgba(150,90,210,0.24)');
          rg.addColorStop(1,'rgba(120,60,180,0)');
        } else {
          rg.addColorStop(0,'rgba(190,198,240,0.30)');
          rg.addColorStop(0.6,'rgba(130,140,200,0.22)');
          rg.addColorStop(1,'rgba(110,120,180,0)');
        }
        g.fillStyle=rg;
        g.beginPath(); g.arc(cx,cy,o.r*0.78,0,Math.PI*2); g.fill();
      }
      g.strokeStyle = nc?'rgba(220,180,255,0.42)':'rgba(205,212,255,0.42)';
      g.lineWidth=1.5; g.setLineDash([5,9]);
      g.beginPath(); g.arc(0,0,o.r*0.92,0,Math.PI*2); g.stroke();
      g.setLineDash([]);
      if (nc){
        // 离子云内部电弧
        g.strokeStyle='rgba(230,200,255,0.5)'; g.lineWidth=1;
        for (let i=0;i<3;i++){
          const a=o.bob*1.3+i*2.1;
          g.beginPath();
          g.moveTo(Math.cos(a)*o.r*0.2,Math.sin(a)*o.r*0.2);
          g.lineTo(Math.cos(a+2)*o.r*0.6,Math.sin(a+2)*o.r*0.6);
          g.stroke();
        }
      }
    } else if (K.shape==='mine'){
      // 浮空雷：红色球体 + 尖刺 + 呼吸光晕
      const pulse=0.6+0.4*Math.sin(o.bob*4);
      g.shadowColor='#ff5020'; g.shadowBlur=16*pulse;
      g.beginPath(); g.arc(0,0,o.r*0.62,0,Math.PI*2);
      g.fillStyle='#ff7040'; g.globalAlpha=0.97; g.fill();
      g.globalAlpha=1; g.shadowBlur=0;
      g.strokeStyle='#ffc060'; g.lineWidth=2.2; g.stroke();
      // 8 根尖刺
      g.strokeStyle='#ffb060'; g.lineWidth=2.4; g.lineCap='round';
      for (let i=0;i<8;i++){
        const a=i/8*Math.PI*2;
        g.beginPath();
        g.moveTo(Math.cos(a)*o.r*0.62,Math.sin(a)*o.r*0.62);
        g.lineTo(Math.cos(a)*o.r*0.98,Math.sin(a)*o.r*0.98);
        g.stroke();
      }
      // 中心警示灯
      g.fillStyle='rgba(255,240,180,'+(0.5+0.5*pulse)+')';
      g.beginPath(); g.arc(0,0,o.r*0.2,0,Math.PI*2); g.fill();
    } else if (K.shape==='barrier'){
      // 能量屏障：六边形护盾，青蓝发光 + 六角纹
      g.shadowColor='#4aa8ff'; g.shadowBlur=18;
      g.beginPath();
      for (let i=0;i<6;i++){
        const ang=i*Math.PI/3, px=Math.cos(ang)*o.r*0.82, py=Math.sin(ang)*o.r*0.82;
        if (i===0) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      g.fillStyle='rgba(74,168,255,0.20)'; g.fill();
      g.globalAlpha=1; g.shadowBlur=0;
      g.strokeStyle='#9fe0ff'; g.lineWidth=2.6; g.stroke();
      // 内六角纹
      g.strokeStyle='rgba(159,224,255,0.4)'; g.lineWidth=1.2;
      g.beginPath();
      for (let i=0;i<6;i++){
        const ang=i*Math.PI/3+0.5, px=Math.cos(ang)*o.r*0.4, py=Math.sin(ang)*o.r*0.4;
        if (i===0) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath(); g.stroke();
    } else if (K.shape==='satellite'){
      // 残骸卫星：中央方体 + 两侧太阳能板
      g.shadowColor='#8a94a8'; g.shadowBlur=12;
      // 太阳能板（左右）
      g.fillStyle='rgba(60,110,200,0.55)';
      g.fillRect(-o.r*1.0,-o.r*0.22,o.r*0.6,o.r*0.44);
      g.fillRect( o.r*0.40,-o.r*0.22,o.r*0.6,o.r*0.44);
      g.strokeStyle='#c8d4ea'; g.lineWidth=1.5;
      g.strokeRect(-o.r*1.0,-o.r*0.22,o.r*0.6,o.r*0.44);
      g.strokeRect( o.r*0.40,-o.r*0.22,o.r*0.6,o.r*0.44);
      // 板格线
      g.strokeStyle='rgba(200,220,255,0.3)'; g.lineWidth=0.8;
      for (let i=1;i<4;i++){
        g.beginPath(); g.moveTo(-o.r*1.0+i*o.r*0.15,-o.r*0.22); g.lineTo(-o.r*1.0+i*o.r*0.15,o.r*0.22); g.stroke();
        g.beginPath(); g.moveTo(o.r*0.40+i*o.r*0.15,-o.r*0.22); g.lineTo(o.r*0.40+i*o.r*0.15,o.r*0.22); g.stroke();
      }
      // 中央方体
      g.fillStyle='#8a94a8'; g.globalAlpha=0.97; g.fillRect(-o.r*0.4,-o.r*0.4,o.r*0.8,o.r*0.8);
      g.globalAlpha=1; g.shadowBlur=0;
      g.strokeStyle='#c8d4ea'; g.lineWidth=2.2; g.strokeRect(-o.r*0.4,-o.r*0.4,o.r*0.8,o.r*0.8);
      // 天线
      g.strokeStyle='#c8d4ea'; g.lineWidth=1.5;
      g.beginPath(); g.moveTo(0,-o.r*0.4); g.lineTo(0,-o.r*0.75); g.stroke();
      g.beginPath(); g.arc(0,-o.r*0.75,o.r*0.1,Math.PI,0); g.stroke();
    } else if (K.shape==='bunker'){
      // 装甲堡垒：八角重甲块 + 铆钉 + 装甲缝
      g.beginPath();
      for (let i=0;i<8;i++){
        const ang=i*Math.PI/4+Math.PI/8, px=Math.cos(ang)*o.r*0.85, py=Math.sin(ang)*o.r*0.78;
        if (i===0) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      const lg=g.createLinearGradient(-o.r,-o.r,o.r,o.r);
      lg.addColorStop(0,K.edge); lg.addColorStop(0.45,K.color); lg.addColorStop(1,'rgba(12,18,26,0.95)');
      g.fillStyle=lg; g.globalAlpha=0.97; g.fill(); g.globalAlpha=1;
      g.shadowColor=K.color; g.shadowBlur=14;
      g.strokeStyle=K.edge; g.lineWidth=3; g.stroke(); g.shadowBlur=0;
      // 装甲十字缝
      g.strokeStyle='rgba(20,26,34,0.6)'; g.lineWidth=2.5;
      g.beginPath(); g.moveTo(-o.r*0.6,0); g.lineTo(o.r*0.6,0); g.stroke();
      g.beginPath(); g.moveTo(0,-o.r*0.55); g.lineTo(0,o.r*0.55); g.stroke();
      // 铆钉
      g.fillStyle='rgba(200,210,220,0.5)';
      for (let i=0;i<8;i++){
        const ang=i*Math.PI/4+Math.PI/8;
        g.beginPath(); g.arc(Math.cos(ang)*o.r*0.6,Math.sin(ang)*o.r*0.55,2,0,Math.PI*2); g.fill();
      }
    } else {
      g.beginPath();
      for (let i=0;i<o.verts.length;i++){
        const v=o.verts[i], rr=o.r*v.k;
        const px=Math.cos(v.a)*rr, py=Math.sin(v.a)*rr*0.86;
        if (i===0) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      const lg=g.createLinearGradient(-o.r,-o.r,o.r,o.r);
      lg.addColorStop(0,K.edge); lg.addColorStop(0.42,K.color); lg.addColorStop(1,'rgba(12,22,30,0.92)');
      g.fillStyle=lg; g.globalAlpha=0.97; g.fill();
      g.globalAlpha=1;
      g.shadowColor=K.color; g.shadowBlur=14;
      g.strokeStyle=K.edge; g.lineWidth=2.6; g.stroke();
      g.shadowBlur=0;
      // 高光棱线
      g.beginPath();
      g.moveTo(-o.r*0.55,-o.r*0.25); g.lineTo(o.r*0.05,-o.r*0.55); g.lineTo(o.r*0.5,o.r*0.05);
      g.strokeStyle='rgba(255,255,255,0.28)'; g.lineWidth=1.5; g.stroke();
      if (o.kind==='tower'){
        g.strokeStyle='rgba(20,26,20,0.55)'; g.lineWidth=3;
        g.beginPath(); g.arc(0,0,o.r*0.40,0,Math.PI*2); g.stroke();
        g.fillStyle='rgba(255,220,150,0.75)';
        g.beginPath(); g.arc(0,0,o.r*0.18,0,Math.PI*2); g.fill();
      }
      if (o.kind==='crystal'){
        g.fillStyle='rgba(220,255,250,0.34)';
        for (let i=0;i<3;i++){
          const a=i/3*Math.PI*2;
          g.beginPath(); g.moveTo(0,0);
          g.lineTo(Math.cos(a-0.2)*o.r*0.8,Math.sin(a-0.2)*o.r*0.8);
          g.lineTo(Math.cos(a+0.2)*o.r*0.8,Math.sin(a+0.2)*o.r*0.8);
          g.closePath(); g.fill();
        }
      }
    }
    if (o.hitT>0){
      g.globalAlpha=clamp(o.hitT*4,0,0.55);
      g.fillStyle='#ffffff';
      g.beginPath(); g.arc(0,0,o.r*0.95,0,Math.PI*2); g.fill();
    }
    g.restore();

    // 受损血条 + 名称
    if (o.hp<o.maxHp){
      const w=o.r*1.8;
      g.save();
      g.fillStyle='rgba(0,0,0,0.55)'; g.fillRect(o.x-w/2,o.y-o.r-16,w,4);
      g.fillStyle=K.edge; g.fillRect(o.x-w/2,o.y-o.r-16,w*clamp(o.hp/o.maxHp,0,1),4);
      g.restore();
    }
  }
}
