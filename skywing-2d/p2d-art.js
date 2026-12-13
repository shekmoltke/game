/* =============================================================
 * Part 2d : 敌机 / 障碍物 美术增强
 * 参考《苍穹破晓》敌我图鉴风格重绘：金属装甲分片 + 霓虹发光核心 + 精细刻线
 * 本分片在 PARTS 最后加载，覆盖 drawEnemyDetail / drawObstacles 的基础版本。
 * 坐标约定：战机 g 已 translate 到中心并 rotate(angle)，机头朝 +X；r 为机体半径。
 * ============================================================= */

/* ---------- 通用绘图工具 ---------- */
function artGlow(g,x,y,r,color,alpha){
  g.save();
  g.globalAlpha = alpha===undefined?1:alpha;
  g.shadowColor=color; g.shadowBlur=r*2.6;
  g.fillStyle=color; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  g.restore();
  g.save(); g.globalAlpha = alpha===undefined?1:alpha;
  g.fillStyle='rgba(255,255,255,0.92)'; g.beginPath(); g.arc(x,y,Math.max(0.5,r*0.40),0,Math.PI*2); g.fill();
  g.restore();
}
function artHexPath(g,x,y,r,rot){
  g.beginPath();
  for (let i=0;i<6;i++){const a=rot+i*Math.PI/3;const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;if(!i)g.moveTo(px,py);else g.lineTo(px,py);}
  g.closePath();
}
function artDiamondPath(g,x,y,rx,ry){
  g.beginPath(); g.moveTo(x+rx,y); g.lineTo(x,y+ry); g.lineTo(x-rx,y); g.lineTo(x,y-ry); g.closePath();
}
function artPlate(g,pts,fill,stroke,lw){
  g.beginPath(); pts.forEach((p,i)=>{if(!i)g.moveTo(p[0],p[1]);else g.lineTo(p[0],p[1]);}); g.closePath();
  if(fill){g.fillStyle=fill;g.fill();}
  if(stroke){g.strokeStyle=stroke;g.lineWidth=lw||1;g.stroke();}
}

/* =============================================================
 * 敌机细节增强（覆盖 p2b-render.js 的基础版）
 * 各 shape 对照图鉴：蜂鸟箭形 / 海燕四瓣菱 / 中型双翼 / 重锤宽体 /
 * 精英三叉 / 夜枭轰炸 / 铁壁炮台 / 狂徒自爆 / 白雾隐形 / boss 多层
 * ============================================================= */
function drawEnemyDetail(g,r,color,edge,shape,bossType){
  const hot = edge || color;
  const lw  = Math.max(0.5, r*0.022);
  const dark = hexMix(color,'#040a14',0.62);
  const lite = hexMix(color,'#ffffff',0.55);

  // ---- 通用：脊线 + 翼面刻线 ----
  if (shape!=='boss'){
    g.strokeStyle='rgba(255,255,255,0.16)'; g.lineWidth=lw;
    g.beginPath(); g.moveTo(r*0.86,0); g.lineTo(-r*0.58,0); g.stroke();
    for (const s of [-1,1]){
      g.beginPath(); g.moveTo(r*0.22,s*r*0.16);
      g.lineTo(-r*0.44,s*r*(shape==='bomber'?0.92:0.60)); g.stroke();
    }
  }

  if (shape==='arrow'){
    // 蜂鸟：青蓝箭形 + 尖翼分片 + 菱形能量核心
    for (const s of [-1,1]){
      artPlate(g,[[r*0.42,s*r*0.10],[r*0.02,s*r*0.30],[-r*0.34,s*r*0.72],[-r*0.56,s*r*0.58],[-r*0.20,s*r*0.24]],
        hexMix(color,'#ffffff',0.22),'rgba(190,235,255,.55)',lw);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(6,r*0.36); g.fillStyle=hot;
    artDiamondPath(g,r*0.16,0,r*0.20,r*0.11); g.fill(); g.restore();
    g.fillStyle='rgba(255,255,255,.92)'; g.beginPath(); g.arc(r*0.16,0,Math.max(0.5,r*0.04),0,Math.PI*2); g.fill();
    for (const s of [-1,1]) artGlow(g,-r*0.56,s*r*0.20,r*0.07,'#63d8ff',0.9);
  }
  else if (shape==='diamond'){
    // 海燕：橙金四瓣菱 + 装甲分片 + 六边核
    for (const s of [-1,1]){
      artPlate(g,[[r*0.30,s*r*0.20],[r*0.02,s*r*0.92],[-r*0.24,s*r*0.30],[-r*0.60,s*r*0.12]],
        hexMix(color,'#ffffff',0.20),'rgba(255,220,170,.55)',lw);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(7,r*0.38); g.fillStyle=hot;
    artHexPath(g,r*0.14,0,r*0.16,0); g.fill(); g.restore();
    g.strokeStyle='rgba(255,245,220,.9)'; g.lineWidth=lw; artHexPath(g,r*0.14,0,r*0.16,0); g.stroke();
    artGlow(g,r*0.14,0,r*0.05,'#fff2c0',1);
    for (const s of [-1,1]) artGlow(g,-r*0.50,s*r*0.22,r*0.06,'#ffcf8a',0.85);
  }
  else if (shape==='twin'){
    // 中型：暗红双展翼 + 双引擎 + 中央核
    for (const s of [-1,1]){
      artPlate(g,[[r*0.20,s*r*0.24],[-r*0.10,s*r*1.02],[-r*0.40,s*r*0.94],[-r*0.30,s*r*0.38]],
        hexMix(color,'#ffffff',0.16),'rgba(255,160,140,.5)',lw);
      artGlow(g,-r*0.52,s*r*0.50,r*0.09,'#ff7a5a',0.95);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(7,r*0.4); g.fillStyle=hot;
    artDiamondPath(g,r*0.18,0,r*0.17,r*0.10); g.fill(); g.restore();
    artGlow(g,r*0.18,0,r*0.05,'#ffd0b0',1);
  }
  else if (shape==='block'){
    // 重锤：红色宽体 + 网格装甲 + 多炮口
    g.strokeStyle='rgba(255,120,110,.30)'; g.lineWidth=Math.max(0.4,r*0.015);
    for (let i=-2;i<=2;i++){ g.beginPath(); g.moveTo(-r*0.30,i*r*0.16); g.lineTo(r*0.62,i*r*0.16); g.stroke(); }
    for (const s of [-1,1]){
      artGlow(g,r*0.62,s*r*0.16,r*0.055,'#ff5040',0.9);
      artGlow(g,-r*0.34,s*r*0.40,r*0.07,'#ff6a4a',0.9);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(8,r*0.42); g.fillStyle=hot;
    artHexPath(g,r*0.12,0,r*0.18,0); g.fill(); g.restore();
    artGlow(g,r*0.12,0,r*0.06,'#ffb0a0',1);
  }
  else if (shape==='dart'){
    // 精英：紫色三叉 + 尖刺 + 相位核心
    for (const s of [-1,1]){
      artPlate(g,[[r*0.30,s*r*0.12],[-r*0.16,s*r*0.42],[-r*0.44,s*r*0.88],[-r*0.20,s*r*0.26]],
        hexMix(color,'#ffffff',0.22),'rgba(230,170,255,.6)',lw);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(9,r*0.5); g.fillStyle=hot;
    artDiamondPath(g,r*0.20,0,r*0.22,r*0.13); g.fill(); g.restore();
    g.strokeStyle='rgba(240,205,255,.8)'; g.lineWidth=lw; artDiamondPath(g,r*0.20,0,r*0.22,r*0.13); g.stroke();
    artGlow(g,r*0.20,0,r*0.07,'#ffd8ff',1);
  }
  else if (shape==='bomber'){
    // 夜枭：深蓝宽体轰炸机 + 多引擎 + 炸弹舱线
    for (const s of [-1,1]){
      artPlate(g,[[r*0.30,s*r*0.18],[-r*0.20,s*r*0.80],[-r*0.62,s*r*0.86],[-r*0.40,s*r*0.30]],
        hexMix(color,'#ffffff',0.18),'rgba(170,200,255,.5)',lw);
      artGlow(g,-r*0.56,s*r*0.42,r*0.09,'#7cb8ff',0.9);
      artGlow(g,-r*0.30,s*r*0.60,r*0.07,'#9fd0ff',0.85);
    }
    g.strokeStyle='rgba(150,190,255,.35)'; g.lineWidth=Math.max(0.4,r*0.018);
    g.beginPath(); g.moveTo(r*0.10,-r*0.16); g.lineTo(-r*0.30,-r*0.16); g.moveTo(r*0.10,r*0.16); g.lineTo(-r*0.30,r*0.16); g.stroke();
    artGlow(g,r*0.10,0,r*0.10,'#8fc8ff',0.95);
  }
  else if (shape==='hex'){
    // 铁壁：金色炮台 + 环形刻线 + 黄色能量核
    g.strokeStyle='rgba(255,220,140,.55)'; g.lineWidth=lw;
    g.beginPath(); g.arc(0,0,r*0.52,0,Math.PI*2); g.stroke();
    g.beginPath(); g.arc(0,0,r*0.72,0,Math.PI*2); g.stroke();
    for (let i=0;i<6;i++){
      const a=i*Math.PI/3;
      g.beginPath(); g.moveTo(Math.cos(a)*r*0.52,Math.sin(a)*r*0.52);
      g.lineTo(Math.cos(a)*r*0.72,Math.sin(a)*r*0.72); g.stroke();
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(9,r*0.5); g.fillStyle=hot;
    artHexPath(g,0,0,r*0.30,Math.PI/6); g.fill(); g.restore();
    g.strokeStyle='rgba(255,245,210,.9)'; g.lineWidth=lw; artHexPath(g,0,0,r*0.30,Math.PI/6); g.stroke();
    artGlow(g,0,0,r*0.12,'#fff0b0',1);
  }
  else if (shape==='shark'){
    // 狂徒：橙红尖刺 + 警示纹 + 核心
    for (const s of [-1,1]){
      for (let i=0;i<3;i++){
        const bx=-r*0.10+i*r*0.22;
        artPlate(g,[[bx,s*r*0.22],[bx+r*0.06,s*r*(0.5+i*0.12)],[bx-r*0.06,s*r*0.30]],
          hexMix(color,'#ffffff',0.25),'rgba(255,190,110,.6)',lw);
      }
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(8,r*0.44); g.fillStyle=hot;
    artDiamondPath(g,r*0.10,0,r*0.18,r*0.12); g.fill(); g.restore();
    artGlow(g,r*0.10,0,r*0.06,'#ffd090',1);
  }
  else if (shape==='ghost'){
    // 白雾：青绿隐形 + 相位尖角 + 半透明环
    g.save(); g.globalAlpha=0.5; g.setLineDash([r*0.14,r*0.10]);
    g.strokeStyle=hot; g.lineWidth=lw;
    g.beginPath(); g.arc(0,0,r*0.78,0,Math.PI*2); g.stroke(); g.setLineDash([]); g.restore();
    for (const s of [-1,1]){
      artPlate(g,[[r*0.28,s*r*0.10],[-r*0.20,s*r*0.50],[-r*0.52,s*r*0.82],[-r*0.26,s*r*0.20]],
        'rgba(120,255,230,0.22)','rgba(160,255,235,.6)',lw);
    }
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(10,r*0.55); g.fillStyle=hot;
    artDiamondPath(g,r*0.18,0,r*0.20,r*0.10); g.fill(); g.restore();
    artGlow(g,r*0.18,0,r*0.06,'#d0fff0',1);
  }
  else if (shape==='boss'){
    // 5 个 Boss 各有专属 UI 造型，杜绝雷同（外轮廓由 drawPlane 提供，此处叠加标志性结构）
    if (bossType==='gunboat'){
      // 剃刀-01 · 峡谷伏击者：暗红剃刀——上弯镰刀主翼 + 下勾倒刺 + 血眼 + 能量血槽
      g.save(); g.strokeStyle='#ff3040'; g.lineWidth=Math.max(1.5,r*0.035);
      g.setLineDash([r*0.08,r*0.14]); g.globalAlpha=0.85;
      g.beginPath(); g.arc(0,0,r*1.04,0,Math.PI*2); g.stroke(); g.setLineDash([]); g.restore();
      for (const s of [-1,1]){
        // 上弯镰刀主翼
        artPlate(g,[[r*0.08,s*r*0.08],[-r*0.20,s*r*0.56],[-r*0.02,s*r*1.04],
                    [r*0.34,s*r*0.72],[r*0.42,s*r*0.22]],
          hexMix(color,'#300010',0.55),'rgba(255,50,70,.8)',lw);
        // 下勾倒刺
        artPlate(g,[[r*0.06,s*r*0.10],[r*0.28,s*r*0.52],[r*0.16,s*r*0.78],
                    [-r*0.10,s*r*0.24]],
          hexMix(color,'#1a0008',0.7),'rgba(255,80,100,.65)',lw);
      }
      // 机头血眼
      g.save(); g.shadowColor='#ff0020'; g.shadowBlur=Math.max(16,r*0.7); g.fillStyle='#ff1030';
      artDiamondPath(g,r*0.26,0,r*0.18,r*0.22); g.fill(); g.restore();
      artGlow(g,r*0.26,0,r*0.10,'#ff6070',1);
      // 脊骨血槽
      g.strokeStyle='rgba(255,30,50,.9)'; g.lineWidth=Math.max(1.2,r*0.04);
      g.beginPath(); g.moveTo(-r*0.55,0); g.lineTo(r*0.45,0); g.stroke();
    }
    else if (bossType==='heavyboss'){
      // 雷鸣之锤 · 风暴猎手：橙红重锤——巨型锤头 + 双推进翼 + 闪电眼 + 电弧
      for (const s of [-1,1]){
        // 巨型锤头翼
        artPlate(g,[[r*0.20,s*r*0.24],[-r*0.18,s*r*0.66],[-r*0.55,s*r*1.12],
                    [-r*0.35,s*r*0.34]],
          hexMix(color,'#2a0800',0.5),'rgba(255,120,60,.85)',lw);
        // 双推进翼
        artPlate(g,[[-r*0.20,s*r*0.10],[-r*0.68,s*r*0.38],[-r*0.52,s*r*0.58],
                    [-r*0.10,s*r*0.30]],
          hexMix(color,'#1a0500',0.6),'rgba(255,200,80,.55)',lw);
        // 炮管口
        artGlow(g,r*0.92,s*r*0.42,r*0.07,'#ffcc40',0.95);
      }
      // 闪电眼
      g.save(); g.strokeStyle='#ffe85a'; g.lineWidth=Math.max(1,r*0.03);
      for (let i=0;i<3;i++){const a=i*Math.PI*2/3;
        g.beginPath();
        g.moveTo(Math.cos(a)*r*0.18,Math.sin(a)*r*0.18);
        g.lineTo(Math.cos(a+0.2)*r*0.46,Math.sin(a+0.2)*r*0.46);
        g.lineTo(Math.cos(a-0.15)*r*0.72,Math.sin(a-0.15)*r*0.72); g.stroke();}
      g.restore();
      g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(14,r*0.65); g.fillStyle=hot;
      artHexPath(g,0,0,r*0.24,0); g.fill(); g.restore();
      artGlow(g,0,0,r*0.11,'#fff0c0',1);
    }
    else if (bossType==='phantom'){
      // 幽灵-零号 · 极夜刺客：青色幽灵——蝠翼 + 三道冷光镰 + 相位虚影 + 独眼
      for (const s of [-1,1]){
        // 蝠翼
        artPlate(g,[[r*0.10,s*r*0.10],[-r*0.10,s*r*0.42],[-r*0.66,s*r*0.86],
                    [-r*0.26,s*r*0.18]],
          'rgba(40,220,200,0.18)','rgba(120,255,235,.75)',lw);
        // 冷光镰
        g.strokeStyle='rgba(160,255,240,.85)'; g.lineWidth=Math.max(1.4,r*0.04);
        g.beginPath();
        g.moveTo(r*0.06,s*r*0.14);
        g.quadraticCurveTo(-r*0.10,s*r*0.52,-r*0.48,s*r*0.92); g.stroke();
      }
      // 相位虚影外圈
      g.save(); g.setLineDash([r*0.12,r*0.10]); g.strokeStyle='rgba(120,255,235,.55)';
      g.lineWidth=lw; g.beginPath(); g.arc(0,0,r*0.96,0,Math.PI*2); g.stroke(); g.setLineDash([]); g.restore();
      // 独眼
      g.save(); g.shadowColor='#40ffe0'; g.shadowBlur=Math.max(16,r*0.7); g.fillStyle='#20f0d0';
      g.beginPath(); g.ellipse(r*0.22,0,r*0.18,r*0.12,0,0,Math.PI*2); g.fill(); g.restore();
      artGlow(g,r*0.24,0,r*0.08,'#a0fff0',1);
      // 尾迹尖刺
      g.fillStyle='rgba(80,255,230,0.35)';
      for (let i=0;i<5;i++){const a=Math.PI+(i-2)*0.22;
        g.beginPath(); g.moveTo(Math.cos(a)*r*0.28,Math.sin(a)*r*0.28);
        g.lineTo(Math.cos(a)*r*1.04,Math.sin(a)*r*1.04);
        g.lineTo(Math.cos(a+0.16)*r*0.32,Math.sin(a+0.16)*r*0.32); g.fill();}
    }
    else if (bossType==='fortress'){
      // 堡垒意志·赫拉 · 云海守门人：金色重型要塞——三层厚重环 + 八向炮塔 + 审判眼
      for (const rr of [0.50,0.72,0.94]){
        g.strokeStyle=hexMix(color,'#ffffff',0.32); g.lineWidth=Math.max(1.2,r*rr*0.085);
        g.beginPath(); g.arc(0,0,r*rr,0,Math.PI*2); g.stroke();
      }
      // 八向炮塔
      for (let i=0;i<8;i++){const a=i*Math.PI/4;
        g.save(); g.rotate(a);
        g.fillStyle=hexMix(color,'#0a0800',0.45);
        g.fillRect(r*0.62,-r*0.09,r*0.38,r*0.18);
        g.strokeStyle=hot; g.lineWidth=lw; g.strokeRect(r*0.62,-r*0.09,r*0.38,r*0.18);
        artGlow(g,r*0.98,0,r*0.055,'#ffe0a0',0.9);
        g.restore();
      }
      // 审判眼
      g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(16,r*0.65); g.fillStyle=hot;
      artHexPath(g,0,0,r*0.30,Math.PI/6); g.fill(); g.restore();
      g.fillStyle='rgba(60,30,0,.95)'; g.beginPath(); g.arc(0,0,r*0.12,0,Math.PI*2); g.fill();
      artGlow(g,0,0,r*0.06,'#fff0c0',1);
    }
    else if (bossType==='citadel'){
      // 神谕之穹 · 苍穹终极要塞：紫色终极核心——十二芒星 + 三重星环 + 黑洞奇点
      g.save(); g.strokeStyle=hot; g.lineWidth=Math.max(1.2,r*0.032); g.globalAlpha=0.9;
      for (const rr of [0.62,0.86,1.12]){
        g.beginPath();
        for (let i=0;i<12;i++){const a=i*Math.PI/6;
          const px=Math.cos(a)*r*rr, py=Math.sin(a)*r*rr;
          if(!i)g.moveTo(px,py); else g.lineTo(px,py);} g.closePath(); g.stroke();
      }
      g.restore();
      // 十二辐条镰刀
      for (let i=0;i<12;i++){const a=i*Math.PI/6;
        artPlate(g,[[Math.cos(a-0.08)*r*0.30,Math.sin(a-0.08)*r*0.30],
                    [Math.cos(a)*r*1.18,Math.sin(a)*r*1.18],
                    [Math.cos(a+0.08)*r*0.30,Math.sin(a+0.08)*r*0.30]],
          hexMix(color,'#1a0014',0.45),'rgba(255,120,220,.7)',lw);}
      // 黑洞奇点
      const rg=g.createRadialGradient(0,0,0,0,0,r*0.34);
      rg.addColorStop(0,'#000000'); rg.addColorStop(0.55,'#501040'); rg.addColorStop(1,'rgba(200,80,180,0)');
      g.fillStyle=rg; g.beginPath(); g.arc(0,0,r*0.34,0,Math.PI*2); g.fill();
      artGlow(g,0,0,r*0.10,'#ff80d0',1);
      artGlow(g,0,0,r*0.045,'#ffffff',1);
    }
    else {
      // 兜底：通用多层能量环 + 尖刺阵列
      g.save();
      g.strokeStyle=hot; g.globalAlpha=0.75; g.lineWidth=Math.max(0.8,r*0.028);
      g.setLineDash([r*0.16,r*0.10]);
      g.beginPath(); g.arc(0,0,r*1.12,0,Math.PI*2); g.stroke(); g.setLineDash([]);
      g.restore();
      for (let i=0;i<8;i++){
        const a=i*Math.PI/4;
        artPlate(g,[[Math.cos(a)*r*0.62,Math.sin(a)*r*0.62],
                    [Math.cos(a-0.10)*r*0.98,Math.sin(a-0.10)*r*0.98],
                    [Math.cos(a+0.10)*r*0.98,Math.sin(a+0.10)*r*0.98]],
          hexMix(color,'#ffffff',0.28),'rgba(255,255,255,.35)',lw);
      }
      g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(12,r*0.6); g.fillStyle=hot;
      artHexPath(g,r*0.22,0,r*0.26,0); g.fill(); g.restore();
      artGlow(g,r*0.22,0,r*0.10,'#ffffff',1);
    }
  }
  else {
    // 通用兜底
    g.save(); g.shadowColor=hot; g.shadowBlur=Math.max(6,r*0.3); g.fillStyle=hot;
    artHexPath(g,r*0.14,0,r*0.13,0); g.fill(); g.restore();
    artGlow(g,r*0.14,0,r*0.05,'#ffffff',1);
  }
}

/* =============================================================
 * 障碍物绘制增强（覆盖 p2c-obstacles.js 的基础版）
 * 复用游戏内对象结构，对照图鉴重绘 10 种掩体质感。
 * ============================================================= */
function drawObstacles(g, list){
  g = g || ctx; list = list || obstacles;
  for (const o of list){
    if (o.dead) continue;
    const K=o.cfg;
    const bob=Math.sin(o.bob)*3;
    g.save();
    g.translate(o.x,o.y+bob);

    // 投影阴影
    g.save(); g.globalAlpha=0.28; g.fillStyle='rgba(0,0,0,0.7)';
    g.beginPath(); g.ellipse(9,14,o.r*0.95,o.r*0.42,0,0,Math.PI*2); g.fill(); g.restore();

    g.rotate(o.rot);

    if (K.shape==='cloud' || K.shape==='nebula'){
      // 积雨云 / 离子云：多层云团 + 闪电 / 漩涡星核
      const nc = K.shape==='nebula';
      for (let i=0;i<6;i++){
        const a=i/6*Math.PI*2+o.bob*0.15;
        const cx=Math.cos(a)*o.r*0.42, cy=Math.sin(a)*o.r*0.30;
        const rg=g.createRadialGradient(cx,cy,0,cx,cy,o.r*0.82);
        if (nc){
          rg.addColorStop(0,'rgba(220,160,255,0.40)'); rg.addColorStop(0.5,'rgba(150,80,215,0.28)'); rg.addColorStop(1,'rgba(110,50,170,0)');
        } else {
          rg.addColorStop(0,'rgba(205,212,248,0.34)'); rg.addColorStop(0.55,'rgba(130,140,205,0.24)'); rg.addColorStop(1,'rgba(105,115,180,0)');
        }
        g.fillStyle=rg; g.beginPath(); g.arc(cx,cy,o.r*0.82,0,Math.PI*2); g.fill();
      }
      g.strokeStyle = nc?'rgba(225,185,255,0.5)':'rgba(210,216,255,0.45)';
      g.lineWidth=1.5; g.setLineDash([5,9]);
      g.beginPath(); g.arc(0,0,o.r*0.92,0,Math.PI*2); g.stroke(); g.setLineDash([]);
      if (nc){
        // 漩涡旋臂 + 亮核
        g.save(); g.translate(0,0); g.rotate(o.bob*0.5);
        for (let arm=0;arm<3;arm++){
          g.beginPath();
          for (let k=0;k<=16;k++){
            const th=k/16*Math.PI*1.6 + arm*Math.PI*2/3;
            const rr=o.r*(0.08+k/16*0.62);
            const px=Math.cos(th)*rr, py=Math.sin(th)*rr;
            if(!k)g.moveTo(px,py); else g.lineTo(px,py);
          }
          g.strokeStyle='rgba(235,200,255,0.42)'; g.lineWidth=2.2; g.stroke();
        }
        g.restore();
        artGlow(g,0,0,o.r*0.13,'#e0a8ff',0.95);
      } else {
        // 云内闪电
        g.strokeStyle='rgba(200,220,255,0.75)'; g.lineWidth=1.4;
        for (let i=0;i<3;i++){
          const a=o.bob*1.3+i*2.1;
          g.beginPath();
          g.moveTo(Math.cos(a)*o.r*0.16,Math.sin(a)*o.r*0.16);
          g.lineTo(Math.cos(a+0.4)*o.r*0.42,Math.sin(a+0.4)*o.r*0.42);
          g.lineTo(Math.cos(a+2)*o.r*0.62,Math.sin(a+2)*o.r*0.62);
          g.stroke();
        }
      }
    }
    else if (K.shape==='mine'){
      // 浮空雷：铜红球 + 8尖刺 + 红色聚能核
      const pulse=0.6+0.4*Math.sin(o.bob*4);
      g.save(); g.shadowColor='#ff5020'; g.shadowBlur=18*pulse;
      const sg=g.createRadialGradient(-o.r*0.2,-o.r*0.2,0,0,0,o.r*0.62);
      sg.addColorStop(0,'#ffb060'); sg.addColorStop(0.55,'#d84820'); sg.addColorStop(1,'#7a1c10');
      g.beginPath(); g.arc(0,0,o.r*0.62,0,Math.PI*2); g.fillStyle=sg; g.fill(); g.restore();
      g.strokeStyle='#ffc060'; g.lineWidth=2.2; g.beginPath(); g.arc(0,0,o.r*0.62,0,Math.PI*2); g.stroke();
      for (let i=0;i<8;i++){
        const a=i/8*Math.PI*2;
        g.beginPath(); g.moveTo(Math.cos(a)*o.r*0.58,Math.sin(a)*o.r*0.58);
        g.lineTo(Math.cos(a)*o.r*0.98,Math.sin(a)*o.r*0.98);
        g.strokeStyle='#ffb060'; g.lineWidth=2.6; g.lineCap='round'; g.stroke();
        g.fillStyle='#ffd890'; g.beginPath(); g.arc(Math.cos(a)*o.r*0.98,Math.sin(a)*o.r*0.98,o.r*0.05,0,Math.PI*2); g.fill();
      }
      artGlow(g,0,0,o.r*0.22,'#ff5018',0.7+0.3*pulse);
      g.fillStyle='rgba(255,240,180,'+(0.5+0.5*pulse)+')';
      g.beginPath(); g.arc(0,0,o.r*0.10,0,Math.PI*2); g.fill();
    }
    else if (K.shape==='barrier'){
      // 能量屏障：蓝色能量球 + 六边形蜂窝网格 + 电弧
      g.save(); g.shadowColor='#4aa8ff'; g.shadowBlur=20;
      const bg=g.createRadialGradient(-o.r*0.2,-o.r*0.2,0,0,0,o.r*0.85);
      bg.addColorStop(0,'rgba(150,220,255,0.42)'); bg.addColorStop(0.6,'rgba(60,150,255,0.24)'); bg.addColorStop(1,'rgba(30,90,200,0.10)');
      g.beginPath(); g.arc(0,0,o.r*0.84,0,Math.PI*2); g.fillStyle=bg; g.fill(); g.restore();
      g.strokeStyle='#9fe0ff'; g.lineWidth=2.6; g.beginPath(); g.arc(0,0,o.r*0.84,0,Math.PI*2); g.stroke();
      // 蜂窝网格
      g.strokeStyle='rgba(170,230,255,0.42)'; g.lineWidth=1; g.save();
      g.beginPath(); g.arc(0,0,o.r*0.82,0,Math.PI*2); g.clip();
      const hs=o.r*0.26;
      for (let row=-3;row<=3;row++){
        for (let col=-3;col<=3;col++){
          const hx=col*hs*1.5, hy=row*hs*1.732 + (col%2?hs*0.866:0);
          artHexPath(g,hx,hy,hs*0.92,0); g.stroke();
        }
      }
      g.restore();
      // 边缘电弧
      g.strokeStyle='rgba(210,245,255,0.7)'; g.lineWidth=1.4;
      for (let i=0;i<4;i++){
        const a=o.bob*2+i*1.6;
        g.beginPath(); g.arc(0,0,o.r*0.84,a,a+0.35); g.stroke();
      }
      artGlow(g,0,0,o.r*0.10,'#c0f0ff',0.85);
    }
    else if (K.shape==='satellite'){
      // 残骸卫星：金色本体 + 蓝太阳能板 + 天线
      g.save(); g.shadowColor='#8a94a8'; g.shadowBlur=12;
      // 太阳能板
      for (const s of [-1,1]){
        const bx=s<0?-o.r*1.02:o.r*0.42;
        const pg=g.createLinearGradient(0,-o.r*0.24,0,o.r*0.24);
        pg.addColorStop(0,'#3a6fd0'); pg.addColorStop(0.5,'#2a4f9a'); pg.addColorStop(1,'#1a2f66');
        g.fillStyle=pg; g.fillRect(bx,-o.r*0.24,o.r*0.60,o.r*0.48);
        g.strokeStyle='#a8c4ea'; g.lineWidth=1.6; g.strokeRect(bx,-o.r*0.24,o.r*0.60,o.r*0.48);
        g.strokeStyle='rgba(200,225,255,0.4)'; g.lineWidth=0.8;
        for (let i=1;i<5;i++){ g.beginPath(); g.moveTo(bx+i*o.r*0.12,-o.r*0.24); g.lineTo(bx+i*o.r*0.12,o.r*0.24); g.stroke(); }
        g.beginPath(); g.moveTo(bx,0); g.lineTo(bx+o.r*0.60,0); g.stroke();
      }
      // 本体
      const cg=g.createLinearGradient(-o.r*0.4,-o.r*0.4,o.r*0.4,o.r*0.4);
      cg.addColorStop(0,'#c8b070'); cg.addColorStop(0.5,'#8a8060'); cg.addColorStop(1,'#3a3830');
      g.fillStyle=cg; g.fillRect(-o.r*0.38,-o.r*0.38,o.r*0.76,o.r*0.76);
      g.strokeStyle='#e0d8b0'; g.lineWidth=2; g.strokeRect(-o.r*0.38,-o.r*0.38,o.r*0.76,o.r*0.76);
      g.restore();
      // 雷达天线
      g.strokeStyle='#d8e0f0'; g.lineWidth=1.6;
      g.beginPath(); g.moveTo(0,-o.r*0.38); g.lineTo(0,-o.r*0.82); g.stroke();
      g.beginPath(); g.arc(0,-o.r*0.82,o.r*0.13,Math.PI,0); g.stroke();
      artGlow(g,0,0,o.r*0.10,'#ffd890',0.9);
      for (const s of [-1,1]) artGlow(g,s*o.r*0.26,o.r*0.26,o.r*0.04,'#ff9a50',0.8);
    }
    else if (K.shape==='bunker'){
      // 装甲堡垒：多层装甲块 + 铆钉 + 装甲缝 + 警示灯
      for (let layer=0;layer<2;layer++){
        const sr=o.r*(layer?0.66:0.88);
        g.beginPath();
        for (let i=0;i<8;i++){
          const ang=i*Math.PI/4+Math.PI/8, px=Math.cos(ang)*sr, py=Math.sin(ang)*sr*0.92;
          if(!i)g.moveTo(px,py); else g.lineTo(px,py);
        }
        g.closePath();
        const lg=g.createLinearGradient(-sr,-sr,sr,sr);
        lg.addColorStop(0,layer?'#aab2be':'#8f9aa8'); lg.addColorStop(0.5,'#5a6472'); lg.addColorStop(1,'#242c38');
        g.fillStyle=lg; g.fill();
        g.strokeStyle=layer?'#d0d8e4':'#9aa6b6'; g.lineWidth=layer?1.8:2.8; g.stroke();
      }
      g.strokeStyle='rgba(20,26,34,0.7)'; g.lineWidth=2.4;
      g.beginPath(); g.moveTo(-o.r*0.6,0); g.lineTo(o.r*0.6,0); g.stroke();
      g.beginPath(); g.moveTo(0,-o.r*0.55); g.lineTo(0,o.r*0.55); g.stroke();
      for (let i=0;i<8;i++){
        const ang=i*Math.PI/4+Math.PI/8;
        g.fillStyle='rgba(210,220,235,0.65)';
        g.beginPath(); g.arc(Math.cos(ang)*o.r*0.62,Math.sin(ang)*o.r*0.56,2.2,0,Math.PI*2); g.fill();
      }
      artGlow(g,0,0,o.r*0.11,'#ffb050',0.9);
      for (const s of [-1,1]) artGlow(g,s*o.r*0.56,0,o.r*0.04,'#6fd8ff',0.8);
    }
    else {
      // poly：浮空岩 / 机体残骸 / 防空塔 / 浮空晶簇
      g.beginPath();
      for (let i=0;i<o.verts.length;i++){
        const v=o.verts[i], rr=o.r*v.k;
        const px=Math.cos(v.a)*rr, py=Math.sin(v.a)*rr*0.86;
        if(!i)g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      const lg=g.createLinearGradient(-o.r,-o.r,o.r,o.r);
      lg.addColorStop(0,K.edge); lg.addColorStop(0.42,K.color); lg.addColorStop(1,'rgba(12,22,30,0.92)');
      g.fillStyle=lg; g.globalAlpha=0.97; g.fill(); g.globalAlpha=1;
      g.shadowColor=K.color; g.shadowBlur=14; g.strokeStyle=K.edge; g.lineWidth=2.6; g.stroke(); g.shadowBlur=0;
      // 高光棱线 + 内部裂纹
      g.beginPath();
      g.moveTo(-o.r*0.55,-o.r*0.25); g.lineTo(o.r*0.05,-o.r*0.55); g.lineTo(o.r*0.5,o.r*0.05);
      g.strokeStyle='rgba(255,255,255,0.28)'; g.lineWidth=1.5; g.stroke();
      g.strokeStyle='rgba(0,0,0,0.28)'; g.lineWidth=1.2;
      g.beginPath(); g.moveTo(-o.r*0.2,o.r*0.1); g.lineTo(o.r*0.25,o.r*0.45); g.stroke();
      // 陨石坑
      if (o.kind==='rock'){
        g.fillStyle='rgba(0,0,0,0.30)';
        for (let i=0;i<3;i++){
          const a=i*2.2, cx=Math.cos(a)*o.r*0.32, cy=Math.sin(a)*o.r*0.30;
          g.beginPath(); g.ellipse(cx,cy,o.r*0.14,o.r*0.10,a,0,Math.PI*2); g.fill();
          g.strokeStyle='rgba(255,255,255,0.16)'; g.lineWidth=1; g.stroke();
        }
      }
      // 机体残骸：断裂金属板 + 火花
      if (o.kind==='debris'){
        g.fillStyle='rgba(40,48,58,0.75)';
        artPlate(g,[[-o.r*0.55,-o.r*0.2],[-o.r*0.1,-o.r*0.5],[o.r*0.25,-o.r*0.15],[-o.r*0.2,o.r*0.1]],null,'rgba(220,230,240,.5)',1.4);
        artGlow(g,o.r*0.45,o.r*0.1,o.r*0.05,'#ffb050',0.85);
        artGlow(g,-o.r*0.5,o.r*0.35,o.r*0.04,'#ff8a40',0.8);
      }
      if (o.kind==='tower'){
        // 雷达塔：炮塔环 + 炮管 + 警示灯
        g.strokeStyle='rgba(20,26,20,0.6)'; g.lineWidth=3;
        g.beginPath(); g.arc(0,0,o.r*0.40,0,Math.PI*2); g.stroke();
        g.fillStyle='#4a4638'; g.fillRect(-o.r*0.10,-o.r*0.62,o.r*0.20,o.r*0.34);
        g.strokeStyle='#d8c890'; g.lineWidth=2; g.strokeRect(-o.r*0.10,-o.r*0.62,o.r*0.20,o.r*0.34);
        artGlow(g,0,0,o.r*0.18,'#ffd060',0.95);
        for (const s of [-1,1]) artGlow(g,s*o.r*0.38,o.r*0.30,o.r*0.05,'#ff9a40',0.85);
      }
      if (o.kind==='crystal'){
        // 浮空晶簇：多面折射晶体 + 冰晶光
        g.fillStyle='rgba(220,255,250,0.38)';
        for (let i=0;i<4;i++){
          const a=i/4*Math.PI*2;
          g.beginPath(); g.moveTo(0,0);
          g.lineTo(Math.cos(a-0.22)*o.r*0.78,Math.sin(a-0.22)*o.r*0.78);
          g.lineTo(Math.cos(a)*o.r*0.92,Math.sin(a)*o.r*0.92);
          g.lineTo(Math.cos(a+0.22)*o.r*0.78,Math.sin(a+0.22)*o.r*0.78);
          g.closePath(); g.fill();
          g.strokeStyle='rgba(210,255,255,0.6)'; g.lineWidth=1; g.stroke();
        }
        artGlow(g,0,0,o.r*0.16,'#c0ffff',0.9);
      }
    }
    if (o.hitT>0){
      g.globalAlpha=clamp(o.hitT*4,0,0.55);
      g.fillStyle='#ffffff'; g.beginPath(); g.arc(0,0,o.r*0.95,0,Math.PI*2); g.fill();
      g.globalAlpha=1;
    }
    g.restore();

    // 受损血条
    if (o.hp<o.maxHp){
      const w=o.r*1.8;
      g.save();
      g.fillStyle='rgba(0,0,0,0.55)'; g.fillRect(o.x-w/2,o.y-o.r-16,w,4);
      g.fillStyle=K.edge; g.fillRect(o.x-w/2,o.y-o.r-16,w*clamp(o.hp/o.maxHp,0,1),4);
      g.restore();
    }
  }
}
