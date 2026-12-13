/* =============================================================
 * Part 2 / 4 : 输入 · 实体 · 战斗逻辑
 * ============================================================= */

/* 测试钩子：把玩家钉在固定坐标，逼敌机贴边（生产环境恒为 null） */
var _pinForTest = null;
/* 每帧采样钩子（默认空函数，仅调试/测试时赋值）。
 * 注意：默认实现必须仍然调用 onAfter，否则调用方拿不到任何数据。 */
var _dbgOnTick = null, _dbgOnAfter = null;
function _dbgTick(e,dt,list){ if (_dbgOnTick) _dbgOnTick(e,dt,list); }
function _dbgAfter(e){ if (_dbgOnAfter) _dbgOnAfter(e); }
function setDbg(onTick, onAfter){ _dbgOnTick = onTick||null; _dbgOnAfter = onAfter||null; }

/* --- 输入 ---------------------------------------------------------- */
function bindInput(){
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k===' ' || k.indexOf('arrow')===0 || k==='tab') e.preventDefault();

    if (k===' ' || k==='j') fireHeld = true;
    if (G.phase==='playing' && !G.paused){
      if (k==='r') startReload();
      // F 键也可发射导弹（与鼠标右键等效，方便不习惯右键的玩家）
      else if (k==='f') fireMissile();
      // 战斗中切换武器：1~4 直选，Q 循环
      else if (k==='q') cycleWeapon(1);
      else if (k==='1'||k==='2'||k==='3'||k==='4') selectWeaponByIndex(+k-1);
    }
    if (k==='t'){
      G.aimMode = G.aimMode==='mouse' ? 'auto' : 'mouse';
      toast('瞄准模式：' + (G.aimMode==='auto' ? '全自动锁定' : '鼠标指向'), 1.5);
      updateHUD();
    }
    if (k==='h'){
      G.aimMode = G.aimMode==='mouse' ? 'auto' : 'mouse';
      toast('瞄准模式：' + (G.aimMode==='auto' ? '全自动锁定' : '鼠标指向'), 1.5);
      updateHUD();
    }
    if (k==='m'){
      toggleMute();
      toast(AUDIO.muted ? '音乐与音效已关闭' : '音乐与音效已开启', 1.3);
      sfx('ui');
    }
    if (k==='p' || k==='escape'){
      if (G.phase==='playing') togglePause();
      else if (G.phase==='intro'){ setPhase('menu'); renderMenu(); sfx('ui'); }
    }
    // 开场界面：Enter / 空格 出击
    if (G.phase==='intro' && (k==='enter' || k===' ')){ beginRun(G.introLv); }
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    keys[k] = false;
    if (k===' ' || k==='j') fireHeld = false;
  });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    fireHeld = false;
  });

  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return {
      x: clamp((e.clientX-r.left)/Math.max(r.width,1)*W, 0, W),
      y: clamp((e.clientY-r.top)/Math.max(r.height,1)*H, 0, H),
    };
  };

  canvas.addEventListener('pointerdown', e => {
    const q = pos(e);
    if (e.pointerType==='touch'){
      if (q.x < W*0.45 && !G.touch.active){
        G.touch.active=true; G.touch.id=e.pointerId;
        G.touch.ox=q.x; G.touch.oy=q.y; G.touch.dx=0; G.touch.dy=0;
      } else {
        G.touchAim.active=true; G.touchAim.id=e.pointerId;
        G.mouse.x=q.x; G.mouse.y=q.y; G.mouse.inside=true;
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    if (e.button===2){ if (G.phase==='playing' && !G.paused) fireMissile(); }
    else if (G.phase==='playing' && !G.paused){
      // 换弹中无法攻击：左键射击在 updatePlayer 中由 fireGun 的 reloading 检查拦截
      fireHeld = true; G.mouse.inside=true;
    } else {
      // 非战斗状态（菜单/开场/结算）只更新鼠标位置，绝不能置开火标记，
      // 否则点一下菜单进入战斗后会持续自动开火。
      G.mouse.inside=true;
    }
  });
  canvas.addEventListener('pointermove', e => {
    const q = pos(e);
    if (e.pointerType==='touch'){
      if (G.touch.active && e.pointerId===G.touch.id){
        G.touch.dx = clamp((q.x-G.touch.ox)/60,-1,1);
        G.touch.dy = clamp((q.y-G.touch.oy)/60,-1,1);
      } else if (G.touchAim.active && e.pointerId===G.touchAim.id){
        G.mouse.x=q.x; G.mouse.y=q.y; G.mouse.inside=true;
      }
      return;
    }
    G.mouse.x=q.x; G.mouse.y=q.y; G.mouse.inside=true;
  });
  const endPointer = e => {
    if (e.pointerType!=='touch'){ fireHeld=false; return; }
    if (e.pointerId===G.touch.id){
      G.touch.active=false; G.touch.id=-1; G.touch.dx=0; G.touch.dy=0;
    }
    if (e.pointerId===G.touchAim.id){ G.touchAim.active=false; G.touchAim.id=-1; }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType!=='touch') G.mouse.inside=false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

/* --- 玩家 ---------------------------------------------------------- */
/* 点数制 HP：默认 3 点，引擎升级每级 +1 点，驾驶员等级每 3 级 +1 点。
 * 敌弹伤害按「点」计：普通 1 点、重型/自爆 2 点。 */
function makePlayer(){
  const u = G.save.up;
  const maxHp = 3 + UP.engine.hp[u.engine-1] + Math.floor((playerLevel()-1)/3);
  const maxShield = UP.shield.val[u.shield] || 0;
  const wpn = u.weapons[u.weapon] || 1;
  const wcfg = UP.weapons[u.weapon] || UP.weapons.bullet;
  const mag = wcfg.mag ? wcfg.mag[wpn-1] : CFG.baseMag + CFG.magPerLevel*(wpn-1);
  const msl = UP.missile.ammo[u.missile-1];
  return {
    x:W/2, y:H*0.74, vx:0, vy:0, angle:-Math.PI/2, r:22,
    hp:maxHp, maxHp, shield:maxShield, maxShield, shieldT:0,
    gunLv:wpn, missileLv:u.missile, engineLv:u.engine, shieldLv:u.shield,
    weapon:u.weapon, weaponLv:wpn,
    magSize:mag, mag, reloading:false, reloadT:0, gunCd:0,
    missileMax:msl, missiles:msl, missileCd:0,
    invuln:0, glow:0,
  };
}

function updatePlayer(dt){
  const p = player;
  if (!p) return;

  // 8 向移动：加速度 + 无输入强阻尼 + 硬性速度上限 = 不会失控
  let ix=0, iy=0;
  if (keys['a'] || keys['arrowleft'])  ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (keys['w'] || keys['arrowup'])    iy -= 1;
  if (keys['s'] || keys['arrowdown'])  iy += 1;
  if (G.touch.active){ ix += G.touch.dx; iy += G.touch.dy; }
  const il = Math.hypot(ix,iy);
  if (il>1){ ix/=il; iy/=il; }

  const maxSpd = CFG.playerSpeed * UP.engine.speed[p.engineLv-1];
  p.vx += ix*CFG.playerAccel*dt;
  p.vy += iy*CFG.playerAccel*dt;
  if (!ix) p.vx *= Math.exp(-CFG.playerDamp*dt);
  if (!iy) p.vy *= Math.exp(-CFG.playerDamp*dt);
  const sp = Math.hypot(p.vx,p.vy);
  if (sp>maxSpd){ p.vx=p.vx/sp*maxSpd; p.vy=p.vy/sp*maxSpd; }
  p.x = clamp(p.x+p.vx*dt, 30, W-30);
  p.y = clamp(p.y+p.vy*dt, 40, H-30);
  // 掩体：只推开、不扣血，避免"撞墙就死"的挫败感
  resolveObstacleCollision(p,true);

  // 机头：鼠标指向 / 全自动锁定（T 切换）；转向有速度上限，平滑不突兀
  let targetA = p.angle;
  if (G.aimMode==='auto'){
    const e = nearestEnemy(p.x,p.y,1e9);
    if (e) targetA = Math.atan2(e.y-p.y, e.x-p.x);
  } else if (G.mouse.inside){
    targetA = Math.atan2(G.mouse.y-p.y, G.mouse.x-p.x);
  } else {
    const e = nearestEnemy(p.x,p.y,1e9);
    if (e) targetA = Math.atan2(e.y-p.y, e.x-p.x);
  }
  p.angle = normAngle(rotateTowards(p.angle, targetA, CFG.turnRate*dt));
  p.glow += dt;

  p.gunCd     = Math.max(0, p.gunCd-dt);
  p.missileCd = Math.max(0, p.missileCd-dt);
  p.invuln    = Math.max(0, p.invuln-dt);

  if (p.reloading){
    p.reloadT -= dt;
    if (p.reloadT<=0){ p.reloading=false; p.mag=p.magSize; }
  }
  if (p.maxShield>0){
    p.shieldT += dt;
    if (p.shieldT>3 && p.shield<p.maxShield)
      p.shield = Math.min(p.maxShield, p.shield + UP.shield.regen[p.shieldLv]*dt);
  }

  if (fireHeld && !p.reloading) fireGun();

  // 引擎尾焰
  if (Math.random()<0.55){
    const bx = p.x - Math.cos(p.angle)*18, by = p.y - Math.sin(p.angle)*18;
    particles.push({ x:bx, y:by, vx:-Math.cos(p.angle)*rand(30,90)+rand(-20,20),
      vy:-Math.sin(p.angle)*rand(30,90)+rand(-20,20), life:0.28, max:0.28,
      r:rand(2,4.5), color: Math.random()<0.5?'#7fd8ff':'#ffb066' });
    if (particles.length>CFG.maxParticles) particles.shift();
  }
}

function nearestEnemy(x,y,range){
  let best=null, bd=range*range;
  for (const e of enemies){
    if (e.hp<=0 || e.dead) continue;
    const d = dist2(x,y,e.x,e.y);
    if (d<bd){ bd=d; best=e; }
  }
  return best;
}

/* 瞄准辅助：机头 ±24° 内自动吸附最近敌机，解决 2D 下"对不准"的挫败感 */
function assistTarget(p){
  let best=null, bd=1e18;
  const fx=Math.cos(p.angle), fy=Math.sin(p.angle);
  for (const e of enemies){
    if (e.hp<=0 || e.dead) continue;
    const dx=e.x-p.x, dy=e.y-p.y, d=Math.hypot(dx,dy)||1;
    if ((dx/d)*fx+(dy/d)*fy < Math.cos(CFG.aimAssistCone)) continue;
    // 被掩体挡住的敌机不算「可击」：机枪打不穿，改用 F 导弹掠过掩体
    if (lineBlocked(p.x,p.y,e.x,e.y,4)) continue;
    if (d<bd){ bd=d; best=e; }
  }
  return best;
}

/* --- 武器射击：弹匣上限 + 手动换弹 + 4 种武器弹道 ------------------- */
function fireGun(){
  const p = player;
  if (!p || p.reloading || p.gunCd>0) return;
  if (p.mag<=0){
    /* 打空即自动换弹。
     * 旧设计：未解锁「自动装填」科技时打空只是弹个提示，必须手动按 R——
     * 新手前一小时里几乎每 2.4 秒就要按一次 R，实测站桩 3 秒后火力永久中断，
     * 击落数直接卡在 2。这属于操作设计缺陷，不是难度。
     * 现在：所有玩家打空自动换弹（手动按 R 提前换弹仍然有效，可省时间）。 */
    startReload();
    return;
  }
  p._emptyToast = false;
  p.mag--;

  const wpn = p.weapon || 'bullet';
  const wcfg = UP.weapons[wpn] || UP.weapons.bullet;
  const lv = p.weaponLv || 1;
  const maxLv = wcfg.dmg.length;
  const idx = clamp(lv-1, 0, maxLv-1);
  const dmg = (wcfg.dmg[idx]||6) * CFG.dmgScale;
  p.gunCd = 1 / (wcfg.rate[idx]||10);

  let a = p.angle;
  const t = assistTarget(p);
  if (t) a = Math.atan2(t.y-p.y, t.x-p.x);
  a += rand(-0.012,0.012);

  const sp = CFG.bulletSpeed, x = p.x+Math.cos(a)*22, y = p.y+Math.sin(a)*22;

  if (wpn==='shotgun'){
    // 散弹：三发散弹，近距离大范围
    const pellets = wcfg.pellets||3, spread = wcfg.spread||0.30;
    const n = Math.min(pellets + Math.floor((lv-1)/2), 7);
    for (let i=0;i<n;i++){
      const off = (i - (n-1)/2) * (spread/n);
      const aa = a + off;
      bullets.push({ x, y, px:x, py:y, vx:Math.cos(aa)*sp*0.9, vy:Math.sin(aa)*sp*0.9,
        life:CFG.bulletLife*0.7, dmg:dmg*0.7, r:3.5, kind:'shot' });
    }
    sfx('shotgun');
  } else if (wpn==='ricochet'){
    // 反弹弹：碰到边界反弹 bounces 次
    bullets.push({ x, y, px:x, py:y, vx:Math.cos(a)*sp*0.85, vy:Math.sin(a)*sp*0.85,
      life:CFG.bulletLife*1.5, dmg, r:4, kind:'ricochet', bounces:wcfg.bounces||1, bounced:0 });
    sfx('gun');
  } else if (wpn==='homing'){
    // 追踪弹：飞行中缓慢转向最近敌机
    const t = assistTarget(p) || nearestEnemy(p.x,p.y,700);
    bullets.push({ x, y, px:x, py:y, vx:Math.cos(a)*sp*0.8, vy:Math.sin(a)*sp*0.8,
      life:CFG.bulletLife*1.6, dmg, r:4, kind:'homing',
      tx:t?t.x:null, ty:t?t.y:null, turn:2.4+lv*0.2 });
    sfx('gun');
  } else if (wpn==='minigun'){
    // 机炮：密集小弹丸（微散布）
    const spread=wcfg.spread||0.06;
    for (let i=-1;i<=1;i+=2){
      const aa = a + rand(-spread,spread);
      bullets.push({ x, y, px:x, py:y, vx:Math.cos(aa)*sp*1.05, vy:Math.sin(aa)*sp*1.05,
        life:CFG.bulletLife*0.9, dmg:dmg*0.6, r:2.5, kind:'shot', color:'#ff9a5a' });
    }
    sfx('minigun');
  } else if (wpn==='ion'){
    // 离子炮：超粗光柱，大穿透；弹道宽度随等级增长（1 级 8px → 8 级 26px）
    const beamW = 8 + (idx)*2.6;
    bullets.push({ x, y, px:x, py:y, vx:Math.cos(a)*sp*1.5, vy:Math.sin(a)*sp*1.5,
      life:CFG.bulletLife*1.0, dmg, r:9, w:beamW, kind:'ion', pen:wcfg.pen||3, hits:0 });
    sfx('laser');
  } else {
    // 普通弹
    bullets.push({ x, y, px:x, py:y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
      life:CFG.bulletLife, dmg, r:4 });
    sfx('gun');
  }
  if (bullets.length>200) bullets.shift();
}

/* 科技等级（首次通关后研发，未研发恒为 0） */
function techLv(key){ return (G.save.up && G.save.up[key]) || 0; }

function startReload(){
  const p = player;
  if (!p || p.reloading || p.mag>=p.magSize) return;
  p.reloading = true;
  const fast = UP.autoLoad.reload[clamp(techLv('autoLoad'),0,UP.autoLoad.reload.length-1)];
  p.reloadT = Math.max(0.6, CFG.baseReload - 0.05*(p.weaponLv-1)) * (fast||1);
}

/* --- 战斗中的武器切换：数字键直选 / Q 循环 ------------------------- */
function unlockedWeaponList(){
  // 返回已解锁武器 key 数组（等级>0），顺序固定
  return UP.weaponOrder.filter(k => (G.save.up.weapons[k]||0) > 0);
}
function equipWeapon(key){
  const p = player;
  if (!p || G.phase!=='playing' || G.paused) return;
  if (!UP.weapons[key]) return;
  if ((G.save.up.weapons[key]||0) <= 0){ toast('该武器未解锁 · 到机库购买', 1.4); return; }
  if (p.weapon===key){ return; }
  const wcfg=UP.weapons[key], lv=G.save.up.weapons[key]||1;
  p.weapon=key; p.weaponLv=lv;
  p.magSize=wcfg.mag ? wcfg.mag[clamp(lv-1,0,wcfg.mag.length-1)] : CFG.baseMag;
  p.mag=Math.min(p.mag, p.magSize);      // 保留当前弹药量（切到更大弹匣不补满）
  p.reloading=false; p.reloadT=0; p.gunCd=Math.max(p.gunCd,0.25);
  // 武器徽章脉冲：切换瞬间放大发光，强化"不同武器"的感知
  const badge=document.getElementById('wpBadge');
  if (badge){ badge.classList.remove('pulse'); void badge.offsetWidth; badge.classList.add('pulse'); }
  toast('切换武器：' + wcfg.label + ' ['+wcfg.tag+']', 1.1);
  updateHUD();
}
function selectWeaponByIndex(i){
  const list=unlockedWeaponList();
  if (i<0 || i>=list.length) return;
  equipWeapon(list[i]);
}
function cycleWeapon(dir){
  const list=unlockedWeaponList();
  if (list.length<=1) return;
  const cur=list.indexOf(player?player.weapon:G.save.up.weapon);
  const nxt=((cur<0?0:cur)+dir+list.length)%list.length;
  equipWeapon(list[nxt]);
}

/* --- 导弹：全向搜索（不看机头、不需要锁定时间） --------------------- */
function pickMissileTarget(p){
  let best=null, score=-1e9;
  const R2 = CFG.missileRange*CFG.missileRange;
  for (const e of enemies){
    if (e.hp<=0 || e.dead) continue;
    const d2 = dist2(p.x,p.y,e.x,e.y);
    if (d2>R2) continue;
    const s = (e.isBoss?1e6:0) - Math.sqrt(d2);   // Boss 优先，否则最近
    if (s>score){ score=s; best=e; }
  }
  return best;
}

function fireMissile(){
  const p = player;
  if (!p || G.phase!=='playing' || G.paused) return;
  // 换弹期间导弹也锁定：换弹 = 全武器停火，需等换弹完成
  if (p.reloading){
    toast('换弹中 · 导弹已锁定', 1.0);
    return;
  }
  if (p.missileCd>0) return;
  if (p.missiles<=0){
    toast('导弹已用尽 · 击落敌机可拾取弹药补给', 1.5);
    p.missileCd=0.5; return;
  }
  const t = pickMissileTarget(p);
  if (!t){
    toast('全向搜索：射程内没有目标', 1.2);
    p.missileCd=0.45; return;
  }
  p.missiles--;
  const fast = UP.missileFast.cd[clamp(techLv('missileFast'),0,UP.missileFast.cd.length-1)];
  p.missileCd = CFG.missileCd * (fast||1);
  const a = rand(0,Math.PI*2);
  missiles.push({ x:p.x, y:p.y, px:p.x, py:p.y, angle:a, speed:CFG.missileSpeed*0.6,
    target:t, life:CFG.missileLife, dmg:UP.missile.dmg[p.missileLv-1]*CFG.dmgScale, trail:[] });
  sfx('missile');
  toast('导弹发射 → ' + (t.cfg.name||'目标'), 0.9);
}

function updateMissiles(dt){
  for (let i=missiles.length-1;i>=0;i--){
    const m = missiles[i];
    m.life -= dt;
    if (m.life<=0){ explode(m.x,m.y,'#ffb066',8); missiles.splice(i,1); continue; }
    if (!m.target || m.target.hp<=0 || m.target.dead) m.target = pickMissileTarget(player);
    if (m.target){
      const want = Math.atan2(m.target.y-m.y, m.target.x-m.x);
      m.angle = normAngle(rotateTowards(m.angle, want, CFG.missileTurn*dt));
    }
    m.speed = Math.min(CFG.missileSpeed, m.speed+520*dt);
    m.px=m.x; m.py=m.y;
    m.x += Math.cos(m.angle)*m.speed*dt;
    m.y += Math.sin(m.angle)*m.speed*dt;
    m.trail.push({x:m.x,y:m.y});
    if (m.trail.length>14) m.trail.shift();

    let hit=null;
    for (const e of enemies){
      if (e.hp<=0 || e.dead) continue;
      const rr=e.r+10;
      if (dist2(m.x,m.y,e.x,e.y) < rr*rr){ hit=e; break; }
    }
    if (hit){
      explode(m.x,m.y,'#ffc07a',18);
      damageEnemy(hit, m.dmg, true);
      sfx('explode');
      G.shake=Math.max(G.shake,5);
      missiles.splice(i,1);
    } else if (m.x<-80||m.x>W+80||m.y<-80||m.y>H+80){
      missiles.splice(i,1);
    }
  }
}

/* --- 子弹 / 连续碰撞 ------------------------------------------------ */
function segPointDist2(ax,ay,bx,by,px,py){
  const dx=bx-ax, dy=by-ay, l2=dx*dx+dy*dy;
  let t = l2>0 ? ((px-ax)*dx+(py-ay)*dy)/l2 : 0;
  t = clamp(t,0,1);
  const cx=ax+dx*t, cy=ay+dy*t;
  return (px-cx)*(px-cx)+(py-cy)*(py-cy);
}

/* 线段求交同时比较掩体与敌机的"谁在前面"，避免子弹隔墙打人 */
function updateBullets(dt){
  for (let i=bullets.length-1;i>=0;i--){
    const b=bullets[i];
    b.life-=dt;
    if (b.life<=0){ bullets.splice(i,1); continue; }

    // 追踪弹：向最近敌机转向
    if (b.kind==='homing' && b.tx!==null && b.tx!==undefined){
      const target = nearestEnemy(b.x, b.y, 900);
      if (target){
        b.tx=target.x; b.ty=target.y;
      }
      if (b.tx!==null){
        const wa = Math.atan2(b.ty-b.y, b.tx-b.x);
        const ca = Math.atan2(b.vy, b.vx);
        const na = rotateTowards(ca, wa, (b.turn||2.5)*dt);
        const spd = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(na)*spd; b.vy = Math.sin(na)*spd;
      }
    }

    b.px=b.x; b.py=b.y;
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    const dx=b.x-b.px, dy=b.y-b.py, l2=dx*dx+dy*dy, len=Math.sqrt(l2)||1;
    const oh=segmentObstacleHit(b.px,b.py,b.x,b.y,3);
    let eh=null;
    for (const e of enemies){
      if (e.hp<=0 || e.dead) continue;
      const rr=e.r+6;
      if (segPointDist2(b.px,b.py,b.x,b.y,e.x,e.y) >= rr*rr) continue;
      let t=clamp(((e.x-b.px)*dx+(e.y-b.py)*dy)/(l2||1),0,1);
      const cx=b.px+dx*t, cy=b.py+dy*t;
      t=clamp(t-Math.sqrt(Math.max(0,rr*rr-dist2(cx,cy,e.x,e.y)))/len,0,1);
      if (!eh || t<eh.t) eh={ e, t };
    }
    if (oh && (!eh || oh.t<=eh.t)){
      damageObstacle(oh.o,b.dmg,b.px+dx*oh.t,b.py+dy*oh.t);
      if (b.kind==='ricochet' && b.bounces>0){ b.bounces--; b.bounced++; }
      else if (!b.kind || b.kind==='shot' || b.kind==='ricochet'){ bullets.splice(i,1); }
    } else if (eh){
      damageEnemy(eh.e,b.dmg,false);
      sparks(b.x,b.y,'#ffe6a0',4);
      if (b.kind==='ion'){
        // 离子炮：穿透，命中后继续飞，耗一次穿透
        if (b.pen>0) b.pen--;
        if (b.pen<=0) bullets.splice(i,1);
      } else if (b.kind==='ricochet'){
        if (b.bounces>=0){ /* 保留，靠边界反弹寿命 */ }
      } else {
        bullets.splice(i,1);
      }
    } else if (b.x<-40||b.x>W+40||b.y<-40||b.y>H+40){
      if (b.kind==='ricochet' && b.bounces>0){
        // 反弹弹：边界反弹
        b.bounces--;
        b.bounced++;
        const m = 8; // 反弹内缩量
        if (b.x<-40){ b.x=-38; b.vx=Math.abs(b.vx); }
        else if (b.x>W+40){ b.x=W+38; b.vx=-Math.abs(b.vx); }
        if (b.y<-40){ b.y=-38; b.vy=Math.abs(b.vy); }
        else if (b.y>H+40){ b.y=H+38; b.vy=-Math.abs(b.vy); }
        sfx('ricochet');
      } else {
        bullets.splice(i,1);
      }
    }
  }
}

/* 敌弹更新：追踪弹缓慢追踪玩家；激光和炸弹有特殊渲染；掩体吸收所有敌弹 */
function updateEnemyBullets(dt){
  const p=player;
  for (let i=eBullets.length-1;i>=0;i--){
    const b=eBullets[i];
    if (!b || typeof b.life !== 'number' || !isFinite(b.x)){ eBullets.splice(i,1); continue; }
    b.life-=dt;
    if (b.life<=0){ eBullets.splice(i,1); continue; }
    /* 预警态：只显示瞄准线，既不动也不造成伤害。
     * 给玩家明确的「要来了」信号，是能否躲开审判光柱的关键。 */
    if (b.warnT>0){
      b.warnT-=dt;
      b.px=b.x; b.py=b.y;
      continue;
    }
    // 追踪弹：只在「追踪窗口」内转向玩家，之后转直线飞行。
    // 原实现整个 life(7s) 都在转向，配合 turn 2.6rad/s 几乎无解——
    // 玩家 4 秒内必死（实测阶段3 从 3 血打到 0）。改为限时追踪 + 转向衰减。
    if (b.kind==='tracer' && p){
      b.seekT = (b.seekT===undefined ? (b.seek||1.0) : b.seekT) - dt;
      if (b.seekT > 0){
        const want=Math.atan2(p.y-b.y,p.x-b.x);
        const cur=Math.atan2(b.vy,b.vx);
        // 追踪末段转向力衰减，给玩家「甩尾」机会
        const decay = 0.35 + 0.65*Math.min(1, b.seekT/Math.max(0.001,(b.seek||1.0)));
        const na=normAngle(rotateTowards(cur,want,(b.turn||2.5)*(b.seek?decay:1)*dt));
        const sp=Math.hypot(b.vx,b.vy);
        b.vx=Math.cos(na)*sp; b.vy=Math.sin(na)*sp;
      }
    }
    b.px=b.x; b.py=b.y;
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    const oh=segmentObstacleHit(b.px,b.py,b.x,b.y,4);
    if (oh && !b.pierceObstacle){          // 激光标记了 pierceObstacle：直接穿过掩体
      const dx=b.x-b.px, dy=b.y-b.py;
      sparks(b.px+dx*oh.t,b.py+dy*oh.t,b.color||'#ff8a6a',3);
      G.stats.shotsBlocked++;
      if (b.kind==='bomb'||b.kind==='tracer') sfx('hit');
      eBullets.splice(i,1);
      continue;
    }
    if (p && p.invuln<=0 && !G.god &&
        segPointDist2(b.px,b.py,b.x,b.y,p.x,p.y) < (p.r+(b.r||5))*(p.r+(b.r||5))){
      hurtPlayer(b.dmg);
      eBullets.splice(i,1);
    } else if (b.x<-40||b.x>W+40||b.y<-40||b.y>H+40){
      eBullets.splice(i,1);
    }
  }
}

/* --- 敌机生成 ------------------------------------------------------- */
/* 敌人随关卡逐渐变强：关卡编号越高，敌机 HP / 速度 / 转向 / 开火欲望越高 */
function spawnEnemy(type, idx, total){
  const c = ENEMY[type];
  // 关卡递增倍率：每关 +7.5% HP、+2% 速度、+2% 转向（强度曲线放缓）
  const lvScale = 1 + (G.levelIndex||0)*0.075;
  const spScale = 1 + (G.levelIndex||0)*0.02;
  let x, y, angle=Math.PI/2;
  if (c.ai==='turret'){
    // 固定炮塔不会移动，必须保证落位不重叠：
    // 原实现 y 只在 120~210 随机，两波各刷炮塔时几乎必然叠在一起。
    const cols = Math.max(1,Math.min(total,4));
    const baseX = W*(0.20 + 0.60*(cols===1?0.5:(idx%cols)/(cols-1)));
    const baseY = rand(115,195);
    const gap = c.r*2 + 26;                 // 候选点间距
    const want = 18;                        // 与其它敌机期望留出的余量
    let best=null, bestScore=-1e9;
    // 以 baseX/baseY 为中心做网格搜索，取「与所有敌机最远」的候选点。
    // 即使空间被占满，也会退化为最宽松的位置，而不是硬塞在原点重叠。
    for (let row=0; row<11; row++){
      for (const dx of [0,-1,1,-2,2,-3,3]){
        const tx = clamp(baseX + dx*gap, 80, W-80);
        const ty = clamp(baseY + row*gap, 100, H*0.55);
        let score = 1e9;
        for (const e of enemies){
          if (e.dead) continue;
          score = Math.min(score, Math.hypot(e.x-tx, e.y-ty) - (e.r + c.r));
        }
        if (score > bestScore){ bestScore = score; best = { x:tx, y:ty }; }
        if (bestScore >= want) break;
      }
      if (bestScore >= want) break;
    }
    if (best){ x=best.x; y=best.y; }
    else { x=clamp(baseX,80,W-80); y=clamp(baseY,100,H*0.55); }
  } else if (c.ai==='bomber'){
    x = W*(0.18 + 0.64*((idx*0.37+0.2)%1));
    y = -50;
  } else {
    x = rand(150,W-150);
    y = rand(70,215);
  }
  const hp = c.hp*CFG.SCALE.enemyHP*lvScale;
  enemies.push({
    type, cfg:c, x, y, vx:0, vy:0, angle, r:c.r,
    hp, maxHp:hp, fireT:rand(1.4,3.2), warnT:0, aimA:0,
    hitT:0, dead:false, isBoss:false, spawnT:0.45,
    phaseT:rand(0,6), phaseT2:rand(0,6), stealth:0,
    wobble:rand(0,Math.PI*2), stagePause:0, phase:1,
    spScale,           // 速度/转向倍率，AI 移动时应用
    /* —— 边界反弹 / 环绕机动的状态字段，统一显式初始化 ——
     * 全部在这里给出确定的初值，避免依赖 undefined 判断（那样一旦某处
     * 忘了赋值，行为会随着"是否已飞过一帧"而漂移，很难复现）。 */
    bounceT:0,          // 反弹后的离场期剩余（秒），>0 时不追踪玩家
    bounceN:0,          // 累计撞边次数（调试/测试用）
    steerA:angle,       // 期望方向的低通值
    flankSide:(Math.random()<0.5?1:-1),   // flank 型绕飞方向，撞边后翻转
    orbitSide:(Math.random()<0.5?1:-1),   // chase 型环绕方向，定时翻转
    orbitT:0,           // 环绕换向计时
    ramT:0,             // 自爆机冲撞计时
  });
}

/* 敌机随关卡变强的速度/转向应用（在 updateFighter 中调用） */
function enemyLevelScale(){
  return 1 + (G.levelIndex||0)*0.02;
}

function spawnBoss(key){
  const c = BOSSES[key];
  // Boss 随关卡变强：HP 每关 +5%（基于其所在关卡的难度）
  const lvBoss = 1 + (G.levelIndex||0)*0.05;
  const hp = Math.round(c.hp*lvBoss);
  const b = {
    type:key, cfg:c, x:W/2, y:-100, vx:0, vy:0, angle:Math.PI/2, r:c.r,
    hp, maxHp:hp, fireT:2.0, warnT:0, aimA:0,
    hitT:0, dead:false, isBoss:true, spawnT:1.0,
    phaseT:0, phaseT2:rand(0,6), stealth:0,
    wobble:0, stagePause:1.2, phase:1, pattern:c.pattern,
    summonT:6.0,      // 召唤护航计时
    enraged:false,
    volleyCount:0,    // 弹幕轮次计数（用于轮换特殊攻击）
    volleyGap:1,
    chargeT:6.0, charging:0, chargeAng:0,   // 剃刀-01 冲撞
    blinkN:0,                               // 幽灵-零号 瞬移计数
  };
  enemies.push(b);
  toast('警告 · ' + c.name + ' 进入战场', 2.4);
  G.shake = 9;
  sfx('boss');
  return b;
}

/* --- 敌机 AI -------------------------------------------------------- */
function updateEnemies(dt){
  const df = LEVELS[G.levelIndex].diff, p = player;
  if (_pinForTest && p){ p.x=_pinForTest.x; p.y=_pinForTest.y; p.vx=0; p.vy=0; }
  for (let i=enemies.length-1;i>=0;i--){
    const e = enemies[i];
    if (e.dead){ enemies.splice(i,1); continue; }
    _dbgTick(e,dt,enemies);
    e.hitT   = Math.max(0,e.hitT-dt);
    e.phaseT += dt; e.phaseT2 += dt;
    if (e.spawnT>0) e.spawnT -= dt;

    if (e.isBoss) updateBoss(e,dt,df,p);
    else updateFighter(e,dt,df,p);
    e.muzzle = Math.max(0,(e.muzzle||0)-dt);
    if (!e.isBoss) resolveObstacleCollision(e,false);   // Boss 在掩体带上方，不参与

    if (e.cfg.stealth && !e.isBoss)
      e.stealth = 0.55 + 0.45*Math.sin(e.phaseT*1.7);

    // 碰撞伤害（自爆机伤害更高，普通敌机系数低 + 长无敌帧）
    if (p && p.invuln<=0 && !G.god &&
        dist2(e.x,e.y,p.x,p.y) < (e.r+p.r)*(e.r+p.r)){
      const isRam=(e.cfg.atk||'')==='ram';
      const ramDmg=isRam?2:Math.max(1,Math.round(e.cfg.dmg||1));   // 点数制：自爆 2 点、普通撞 1 点
      hurtPlayer(ramDmg);
      const a = Math.atan2(p.y-e.y,p.x-e.x);
      p.vx += Math.cos(a)*120; p.vy += Math.sin(a)*120;
      if (isRam){
        // 自爆机撞上后自毁
        explode(e.x,e.y,'#ff6030',24);
        sfx('bigExplode');
        e.dead=true; e.hp=0;
      }
    }
  }
}

/* --- 屏幕边界：撞击反弹 -------------------------------------------------
 * 规则（用户指定）：除轰炸机外，所有敌机一旦撞到屏幕边缘就"反弹"飞开，
 * 同时继续攻击玩家。实现要点：
 *   · 反弹 = 把垂直于边界的那一轴速度取反（并保底离边速度），
 *     与台球撞库一致，视觉上干脆、没有犹豫；
 *   · 反射后的方向同时写回「航向」，机头跟着调头，不会有"机头朝外还在飞"的错位；
 *   · 记录 e.bounceT（反弹后 0.55 秒的"离场期"），期间 AI 不再把玩家
 *     方向强行拉回来 —— 否则一反弹就被追踪力顶回去，又变成贴边抖动。
 *     离场期内改为：沿反射方向飞 + 朝场地中部的轻微偏置。 */
const BOUNCE_GRACE = 0.55;         // 反弹后的"离场期"（秒）
const BOUNCE_MIN_V = 62;           // 反弹保底离边速度（px/s）

/* 边界「预备偏置」：在真正撞上之前就轻微往场内偏，让反弹不是唯一手段。
 * 只做弱的软偏置（权重远小于追踪），所以不会像旧版力场那样压掉 AI 意图；
 * 它的作用是让「贴着边缘长时间滑行」变成「斜着切向场内」，从源头减少撞边。 */
const EDGE_SOFT_ZONE = 88;         // 进入这个宽度就开始偏置（px）
const EDGE_SOFT_W    = 0.55;       // 偏置最大权重（相对追踪方向）

/* 返回 [nx, ny] 的单位化「朝场内」方向 + 强度 0~1（弱偏置用） */
function edgeSoftBias(e){
  const m = e.r + 6;
  let bx = 0, by = 0;
  const zl = e.x - m, zr = W - m - e.x, zt = e.y - m, zb = H - m - e.y;
  if (zl < EDGE_SOFT_ZONE) bx += (EDGE_SOFT_ZONE - Math.max(0,zl)) / EDGE_SOFT_ZONE;
  if (zr < EDGE_SOFT_ZONE) bx -= (EDGE_SOFT_ZONE - Math.max(0,zr)) / EDGE_SOFT_ZONE;
  if (zt < EDGE_SOFT_ZONE) by += (EDGE_SOFT_ZONE - Math.max(0,zt)) / EDGE_SOFT_ZONE;
  if (zb < EDGE_SOFT_ZONE) by -= (EDGE_SOFT_ZONE - Math.max(0,zb)) / EDGE_SOFT_ZONE;
  const l = Math.hypot(bx,by);
  if (l < 1e-4) return null;
  return [bx/l, by/l, Math.min(1, l)];
}

function bounceEnemy(e){
  const m = e.r + 6;
  let hit = 0;                     // 位标记：1左 2右 4上 8下
  let rvx = e.vx, rvy = e.vy;
  if (e.x < m){ e.x = m; rvx = Math.max(Math.abs(e.vx)*0.92, BOUNCE_MIN_V); hit|=1; }
  else if (e.x > W-m){ e.x = W-m; rvx = -Math.max(Math.abs(e.vx)*0.92, BOUNCE_MIN_V); hit|=2; }
  if (e.y < m){ e.y = m; rvy = Math.max(Math.abs(e.vy)*0.92, BOUNCE_MIN_V); hit|=4; }
  else if (e.y > H-m){ e.y = H-m; rvy = -Math.max(Math.abs(e.vy)*0.92, BOUNCE_MIN_V); hit|=8; }
  if (!hit) return false;
  e.vx = rvx; e.vy = rvy;
  e.angle = normAngle(Math.atan2(rvy, rvx));   // 机头立刻对齐反射方向
  e.bounceT = BOUNCE_GRACE;
  e.bounceN += 1;
  /* 撞边后翻转绕飞侧向：避免 flank 敌机长期被同一侧向分量压在同一个边界上。
   * chase 型的环绕方向也一并翻转，让它换个方向绕，不在同一处反复擦边。 */
  e.flankSide = -e.flankSide;
  e.orbitSide = -e.orbitSide;
  /* 撞在角上（两轴同时命中）时给一个朝场内的额外推力，避免沿对角线反复撞角 */
  if ((hit & 3) === 3 && (hit & 12) === 12){
    e.vx = (e.vx<0? -1:1) * Math.max(Math.abs(e.vx), BOUNCE_MIN_V*1.5);
    e.vy = (e.vy<0? -1:1) * Math.max(Math.abs(e.vy), BOUNCE_MIN_V*1.5);
  }
  /* 撞边火花做成"偶尔冒一下"，每次撞都炸一簇会在大群敌机贴边时刷屏 */
  if (G.t - (e._lastSpk||-9) > 0.25){ e._lastSpk = G.t; sparks(e.x, e.y, '#8fd8ff', 3); }
  return true;
}

function updateFighter(e,dt,df,p){
  const c=e.cfg;
  // 敌机随关卡变强：速度/转向倍率（每关 +2%）
  const lvScale = e.spScale || enemyLevelScale();
  const tx = p?p.x:W/2, ty = p?p.y:H/2;

  if (c.ai==='turret'){
    if (p) e.angle = normAngle(rotateTowards(e.angle, Math.atan2(ty-e.y,tx-e.x), 2.0*dt*lvScale));
  } else if (c.ai==='bomber'){
    e.vx = Math.sin(e.phaseT*0.7)*18;
    e.vy = c.speed*lvScale;
    e.angle = Math.PI/2;
    e.x += e.vx*dt; e.y += e.vy*dt;
    if (e.y>H+70){ e.y=-60; e.x=rand(120,W-120); }   // 循环下穿直到被击落
  } else {
    /* 反弹后的「离场期」递减：期间忽略对玩家的追踪，只沿反射方向往外飞。
     * 没有这段，AI 一撞边就把机头掰回玩家，敌机就会贴着边缘反复折返。 */
    if (e.bounceT>0) e.bounceT -= dt;

    const d = dist(e.x,e.y,tx,ty)||1;
    let mx=(tx-e.x)/d, my=(ty-e.y)/d;
    if (c.ai==='flank'){
      /* 侧向绕飞的符号：默认随机，但每次撞边后翻转一次。
       * 原先符号由 wobble 固定、长期不变，配合「玩家钉在角落」会让侧向分量
       * 一直朝同一侧推，机体被持续压在同一个边界上，于是出现单轴连续翻转
       * （反复横跳）。撞边即换向，等于强制它在两条绕飞弧线之间交替。 */
      const side = e.flankSide;
      const ox=mx, oy=my;
      mx = ox*0.55 - oy*side*0.85;
      my = oy*0.55 + ox*side*0.85;
    } else if (d < 260){
      /* 纯 chase 型（侦查/轻型/重型）：接近玩家后不再笔直怼上去，而是沿切线
       * 环绕飞行。原实现靠近后把速度压到 0.35 倍「蹭」过去，看起来像在原地
       * 慢慢爬（实测每帧位移仅 0.5px），既不好看也不好打。
       * 改成在近距离维持切线环绕：追得动、也不贴脸撞。 */
      const side = e.orbitSide;
      const wOrb = clamp(1 - (d-70)/190, 0, 1) * 0.78;   // 越近环绕越明显
      const ox=mx, oy=my;
      mx = ox*(1-wOrb) - oy*side*wOrb;
      my = oy*(1-wOrb) + ox*side*wOrb;
      // 环绕方向定期换向，避免长期单向绕飞后一直刷到同一侧边界
      e.orbitT += dt;
      if (e.orbitT > 3.4){ e.orbitT = 0; e.orbitSide = -side; }
    }
    if (e.bounceT>0){
      /* 离场期：保留自身当前飞行方向为主，叠加一点朝场地中部的偏置，
       * 这样既"顺着反弹惯性飞"，又能保证真的离开边缘而不是沿边平移。 */
      const il = Math.hypot(e.vx,e.vy)||1;
      const cx=(W/2-e.x)/(W*0.5), cy=(H/2-e.y)/(H*0.5);   // 归一化朝中心偏置
      const cl = Math.hypot(cx,cy)||1;
      mx = (e.vx/il)*0.78 + (cx/cl)*0.22;
      my = (e.vy/il)*0.78 + (cy/cl)*0.22;
    } else {
      /* 非离场期：加一点弱的边界预备偏置，把「沿边长时间滑行」变成「斜切进场内」 */
      const eb = edgeSoftBias(e);
      if (eb){
        const w = EDGE_SOFT_W * eb[2];
        mx = mx*(1-w) + eb[0]*w;
        my = my*(1-w) + eb[1]*w;
      }
    }

    const st = steerAroundObstacles(e,mx,my);
    mx=st[0]; my=st[1];                                  // 绕开掩体，不会一头撞死在岩石上
    const want = Math.atan2(my,mx);
    /* 期望方向做一阶低通：绕障/反弹切换时 want 可能单帧跳 100°+，
     * 直接硬跟会让速度与机头互相打架，表现为抖动。 */
    if (e.steerA===undefined) e.steerA = want;
    e.steerA = normAngle(e.steerA + normAngle(want - e.steerA)*(1-Math.exp(-28*dt)));
    /* 离场期转向更快，尽快把机头掰到反射方向上 */
    const turnMul = e.bounceT>0 ? 2.2 : 1;
    e.angle = normAngle(rotateTowards(e.angle, e.steerA, c.turn*df.turn*lvScale*turnMul*dt));
    /* 速度：不再对近距离敌机做 0.35 倍「刹车」。近距离改由上面的切线环绕
     * 解决贴脸问题；保留刹车只会让敌机在玩家周围慢速蠕动（观感差、也不好打）。 */
    const sp = (c.speed*df.turn*0.9*lvScale)
             * (e.bounceT>0 ? 1.2 : 1);            // 离场期别"刹车"，尽快拉开距离
    // 速度按机头方向合成，用同一角度插值，避免「朝向/速度不同步」
    const kv = 1-Math.exp(-4*dt);
    e.vx = lerp(e.vx, Math.cos(e.angle)*sp, kv);
    e.vy = lerp(e.vy, Math.sin(e.angle)*sp, kv);
    e.x += e.vx*dt; e.y += e.vy*dt;
    bounceEnemy(e);                                // 撞边 → 台球式反射（含机头对齐）
    _dbgAfter(e);
  }
  updateEnemyFire(e,dt,df,p);
}

function updateBoss(e,dt,df,p){
  if (e.y<150) e.y = Math.min(150, e.y+72*dt);
  else {
    e.x = W/2 + Math.sin(e.phaseT*0.42)*W*0.27;
    e.y = 150 + Math.sin(e.phaseT*0.8)*20;
  }
  if (p) e.angle = normAngle(rotateTowards(e.angle, Math.atan2(p.y-e.y,p.x-e.x), 1.2*dt));

  // 狂暴模式：血量 <40% 时攻速/弹速提升，红色脉冲（更紧张、更有挑战）
  const hpFrac = e.hp/e.maxHp;
  e.enraged = hpFrac < 0.40;
  if (e.enraged && !e._rageOn){
    e._rageOn = true;
    toast('⚠ ' + e.cfg.name + ' 进入狂暴状态！', 2.0);
    G.shake = Math.max(G.shake, 10);
    sfx('boss');
  } else if (!e.enraged) e._rageOn = false;

  // 召唤护航机：每 7 秒召唤 2 架轻型/侦察机，增加战斗压力
  e.summonT = (e.summonT===undefined)?7.0:e.summonT;
  e.summonT -= dt;
  if (e.summonT<=0 && hpFrac>0.15){
    e.summonT = 7.0;
    const escortTypes = ['light','scout','rammer'];
    const n = 2 + (e.enraged?1:0);
    for (let i=0;i<n;i++){
      const ty = escortTypes[(Math.random()*escortTypes.length)|0];
      spawnEnemy(ty, i, n);
      const esc = enemies[enemies.length-1];
      if (esc){ esc.x = e.x + rand(-80,80); esc.y = e.y + e.r + 40; }
    }
    floatText(e.x, e.y-e.r-20, '召唤护航', '#ff9a7a');
    sfx('warn');
  }

  if (e.pattern==='stages'){
    const f = e.hp/e.maxHp;
    const want = f>0.75?1:(f>0.5?2:(f>0.25?3:4));
    if (want!==e.phase){
      e.phase=want; e.stagePause=1.1; e.fireT=1.5;
      toast('终极要塞 · 阶段 ' + want, 1.8);
      G.shake=7;
    }
  }
  if (e.stagePause>0) e.stagePause-=dt;
  if (e.cfg.stealth) e.stealth = (e.warnT>0||e.hitT>0) ? 1 : (0.35+0.2*Math.sin(e.phaseT*2));
  updateEnemyFire(e,dt,df,p);
}

/* 开火：根据 atk 类型走不同分支。
 * single  —— 单发直射（侦察机）
 * spread  —— 三发散射（轻型/中型/隐形）
 * tracer  —— 追踪弹，缓慢追踪玩家（重型/精英）
 * laser   —— 1 秒黄色预警线→0.3 秒穿透激光（炮台）
 * ram     —— 不射击，加速冲撞玩家（自爆机）
 * bomb    —— 投放慢速区域炸弹（轰炸机） */
function updateEnemyFire(e,dt,df,p){
  const c=e.cfg;
  if (!p || e.spawnT>0 || e.stagePause>0) return;
  const atk=c.atk||'single';

  // 自爆机：不射击，加速冲撞
  if (atk==='ram'){
    e.ramT += dt;
    /* 注意：bounceT 的递减只在这里和 updateFighter 的追击分支里做，
     * 自爆机走的是本分支（updateFighter 里 chase 分支不会执行到），
     * 所以必须在这里减，否则离场期永远不过期、自爆机再也不冲撞。 */
    if (e.bounceT>0) e.bounceT -= dt;
    const d=dist(e.x,e.y,p.x,p.y);
    /* 离场期（刚撞过边）内不接管速度，让反弹惯性把机体带离边缘；
     * 否则冲撞力会立刻把它顶回墙里，又变成贴边走。 */
    if (d<400 && e.ramT>1.5 && e.bounceT<=0){
      /* 只在「正面朝玩家」时全速冲刺。若玩家就在墙边、自爆机被反弹后
       * 又立刻贴回同一条边，用侧向加速绕开更合理 —— 这样不会出现
       * 「贴着一条边连续撞 5 次」的画风。判据：目标方向与边界法线的夹角。 */
      const a=Math.atan2(p.y-e.y,p.x-e.x);
      const eb = edgeSoftBias(e);
      let aim = a;
      if (eb && eb[2] > 0.35){
        // 贴边较近：把冲刺方向朝着场内掰一部分（绕开边界再冲）
        const w = Math.min(0.45, eb[2]*0.5);
        aim = Math.atan2(Math.sin(a)*(1-w) + eb[1]*w, Math.cos(a)*(1-w) + eb[0]*w);
      }
      const spRam = c.speed*2.2;
      /* 速度与朝向用同一套插值：先按固定速率把机头掰向目标，
       * 再由机头方向合成速度，避免"机头朝内、速度朝外"的反向尖峰。 */
      e.angle = normAngle(rotateTowards(e.angle, aim, 4.5*dt));
      const k = 1-Math.exp(-5*dt);
      e.vx = lerp(e.vx, Math.cos(e.angle)*spRam, k);
      e.vy = lerp(e.vy, Math.sin(e.angle)*spRam, k);
    }
    e.x += e.vx*dt; e.y += e.vy*dt;
    bounceEnemy(e);                 // 撞边 → 台球式反射
    return;
  }

  if (!c.fire) return;

  // 激光炮塔：无预警，直接发射黄色激光束
  // 特点：1 点伤害、可穿透障碍物、弹道 = 炮口指向玩家的直线
  if (atk==='laser'){
    e.fireT -= dt;
    if (e.fireT>0) return;
    const d = dist(e.x,e.y,p.x,p.y);
    if (d>=df.openFire || eBullets.length>=CFG.enemyBulletCap){
      e.fireT = 0.35;
      return;
    }
    // 直射玩家当前位置（不做预判、不做预警，方向即时可见）
    const a = Math.atan2(p.y-e.y, p.x-e.x);
    e.aimA = a;
    const sp = CFG.enemyBulletSpeed*2.4;
    // 沿射线排成一串，形成连续光束；全部标记 pierceObstacle
    for (let i=0;i<5;i++){
      if (eBullets.length>=CFG.enemyBulletCap) break;
      const off = e.r+8+i*20;
      const ox = e.x+Math.cos(a)*off, oy = e.y+Math.sin(a)*off;
      eBullets.push({
        x:ox, y:oy, px:ox-Math.cos(a)*2, py:oy-Math.sin(a)*2,
        vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
        life:1.2, dmg:1, r:7,
        color:'#ffe640', glow:'#fff6b0',
        kind:'laser', vis:'laser', w:7, tail:24,
        pierceObstacle:true,     // 穿透掩体
      });
    }
    G.stats.enemyShots += 5;
    sfx('laser');
    const rate = Math.max(df.fireRate, CFG.fireRateFloor);
    e.fireT = c.fire*CFG.fireRelax/rate;
    return;
  }

  // 普通攻击：预警→出弹
  // 「远距离提前预警」：距离越远，预警越早。原来统一 0.48s，远处敌人开火后
  // 弹道横穿半个屏幕只需 1.5s 左右，玩家常常反应不过来（视觉上像"突然中弹"）。
  if (e.warnT>0){
    e.warnT-=dt;
    if (e.warnT<=0) enemyShoot(e,df);
    return;
  }
  e.fireT-=dt;
  if (e.fireT>0) return;
  if (dist(e.x,e.y,p.x,p.y)>=df.openFire || eBullets.length>=CFG.enemyBulletCap){
    e.fireT=0.3;
    return;
  }
  e.aimA=Math.atan2(p.y-e.y,p.x-e.x);
  // 激光类预警时间更长；远距离再加一层预警
  const far = clamp((dist(e.x,e.y,p.x,p.y)-520)/340, 0, 1);   // 520px 起算，860px 满额
  const warnBase = atk==='laser' ? CFG.laserWarn : CFG.enemyWarn;
  e.warnT = warnBase + far*(CFG.enemyWarnFar - CFG.enemyWarn);
  const alive=enemies.reduce((n,x)=>n+((!x.dead&&x.hp>0)?1:0),0);
  const crowd=1+Math.max(0,alive-6)*CFG.crowdRelax;
  const rate=Math.max(df.fireRate,CFG.fireRateFloor);
  // 狂暴 Boss：攻速提升近 2 倍（开火间隔大幅缩短）
  const rageMult = (e.isBoss && e.enraged) ? 0.55 : 1;
  // 敌机随关卡变强：开火间隔每关 -2.5%（更主动）
  const lvFire = 1 - (G.levelIndex||0)*0.025;
  e.fireT=(c.fire*CFG.fireRelax/rate*crowd + rand(-0.1,0.3))*rageMult*lvFire;
  sfx('warn');
}

/* --- 预判射击（lead aim）--------------------------------------------
 * 敌机不再瞄准玩家"当前位置"，而是按玩家当前速度 + 弹丸飞行时间推算
 * 拦截点，射向玩家"将要到达的位置"。系数截断保证仍可横向急停躲开。
 * 返回预测后的瞄准角；玩家几乎静止时退化为直线瞄准。 */
function predictAim(ex,ey,p,bulletSpd){
  // 防御：参数错位时退回直线瞄准，绝不产生 NaN 角度（NaN 子弹会卡满弹幕上限）
  if (!isFinite(ex)||!isFinite(ey)||!p||!isFinite(p.x)||!isFinite(p.y))
    return (p && isFinite(p.x)) ? Math.atan2(p.y-(isFinite(ey)?ey:p.y), p.x-(isFinite(ex)?ex:p.x)) : 0;
  const base = Math.atan2(p.y-ey, p.x-ex);
  const pvx = p.vx||0, pvy = p.vy||0;
  const pv = Math.hypot(pvx,pvy);
  if (pv < 30) return base;                       // 玩家几乎静止，无需预判
  // 迭代求拦截时间：t = dist / 弹速，再用 t 推算提前量
  let t = dist(ex,ey,p.x,p.y) / Math.max(120,bulletSpd);
  t = Math.min(t, 0.80) * 0.62;                   // 截断 + 大幅打折：保留预判特色但可急停躲开
  return Math.atan2(p.y+pvy*t-ey, p.x+pvx*t-ex);
}

function enemyShoot(e,df){
  const c=e.cfg;
  // 狂暴 Boss：弹速提升 28%
  const rage = (e.isBoss && e.enraged) ? 1.28 : 1;
  // 敌机随关卡变强：弹速每关 +1.5%
  const lvSpd = 1 + (G.levelIndex||0)*0.015;
  const sp=CFG.enemyBulletSpeed*(0.9+0.02*G.levelIndex)*rage*lvSpd;
  // 点数制：普通 1 点、重击 2 点（不乘 df.dmg，保证 3 点血下的容错）
  const dmg=Math.max(1, Math.round(c.dmg||1));
  const atk=c.atk||'single';
  // 预判射击：直接弹道类（single/spread + Boss 弹幕）按拦截点瞄准；
  // tracer/bomb 自带追踪或范围，仍指向当前位置。
  const useLead = (atk==='single' || atk==='spread' || e.isBoss);
  const a = useLead ? predictAim(e.x,e.y,player,sp) : e.aimA;
  const ox=e.x+Math.cos(a)*(e.r+6), oy=e.y+Math.sin(a)*(e.r+6);
  e.muzzle=0.14;
  G.stats.enemyShots++;
  sfx('efire');

  // Boss 专属弹道视觉（本体弹与弹幕共用）
  const BOSS_BULLET = {
    gunboat:   { color:'#ff6070', glow:'#ffaeb0', vis:'bolt',  w:4.0, tail:14 },
    heavyboss: { color:'#ff8040', glow:'#ffc070', vis:'ball',  w:5.5, tail:12 },
    phantom:   { color:'#60f0e0', glow:'#a0fff0', vis:'phase', w:3.6, tail:16 },
    fortress:  { color:'#ffb040', glow:'#ffe0a0', vis:'needle',w:4.2, tail:18 },
    citadel:   { color:'#ff60b0', glow:'#ffa0d0', vis:'star',  w:5.0, tail:20 },
  };
  // 按敌机类型定制子弹外观：颜色/形状/拖尾各有特色
  const BULLET_VIS = {
    scout:   { color:'#7fd8ff', glow:'#b0f0ff', vis:'bolt',  w:3.0, tail:12 },
    light:   { color:'#ff7060', glow:'#ffb0a0', vis:'fork',  w:3.4, tail:14 },
    medium:  { color:'#ff4a30', glow:'#ff9070', vis:'ball',  w:5.0, tail:10 },
    heavy:   { color:'#ff5060', glow:'#ff90a0', vis:'heavy', w:4.2, tail:16 },
    elite:   { color:'#d060ff', glow:'#e8a0ff', vis:'needle',w:3.2, tail:18 },
    bomber:  { color:'#ffaa30', glow:'#ffdd80', vis:'bomb',  w:CFG.bombR*2, tail:8 },
    turret:  { color:'#ffe640', glow:'#fff0a0', vis:'laser', w:7.0, tail:22 },
    rammer:  { color:'#ff6030', glow:'#ffaa40', vis:'spike', w:3.0, tail:10 },
    stealth: { color:'#40f0d0', glow:'#90fff0', vis:'phase', w:3.4, tail:14 },
  };
  const bv = (e.isBoss ? BOSS_BULLET[e.type] : BULLET_VIS[e.type]) || BULLET_VIS.scout;

  if (atk==='spread'){
    for (let i=-1;i<=1;i++){
      if (eBullets.length>=CFG.enemyBulletCap) break;   // 同屏上限：突发弹幕也受约束
      const sa=a+i*0.22;
      eBullets.push({ x:ox,y:oy,px:ox,py:oy,vx:Math.cos(sa)*sp,vy:Math.sin(sa)*sp,
        life:5,dmg,r:5,color:c.edge||bv.color,glow:bv.glow,vis:bv.vis,w:bv.w,tail:bv.tail });
    }
    G.stats.enemyShots+=2;
  } else if (atk==='tracer'){
    /* 限制追踪弹数量：密集追踪弹会互相"接力"追到玩家，玩家体感就是无解。
     * 同屏超过 8 发时本次降级为直线弹，仍会开火但不再无限追人。 */
    let tracers=0;
    for (const b of eBullets) if (b.kind==='tracer') tracers++;
    if (tracers>=CFG.tracerMax){
      eBullets.push({ x:ox,y:oy,px:ox,py:oy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,
        life:5,dmg,r:5,color:c.edge||bv.color,glow:bv.glow,vis:bv.vis,w:bv.w,tail:bv.tail });
    } else {
    eBullets.push({ x:ox,y:oy,px:ox,py:oy,vx:Math.cos(a)*sp*0.7,vy:Math.sin(a)*sp*0.7,
      life:CFG.tracerLife,dmg,r:6,color:c.edge||bv.color,glow:bv.glow,kind:'tracer',vis:bv.vis,
      tx:player.x,ty:player.y,turn:CFG.tracerTurn,seek:0.85,w:bv.w,tail:bv.tail });
    }
  } else if (atk==='bomb'){
    // 轰炸机投放的炸弹：慢速、大半径，重击 2 点
    eBullets.push({ x:ox,y:oy,px:ox,py:oy,vx:Math.cos(a)*CFG.bombSpeed,vy:Math.sin(a)*CFG.bombSpeed,
      life:6,dmg:2,r:CFG.bombR,color:'#ffaa30',glow:'#ffdd80',kind:'bomb',vis:'bomb',w:CFG.bombR*2,tail:8 });
  } else {
    // single / laser / ram 等：kind 由攻击方式决定，vis 决定外观
    // 炮塔激光统一 1 点伤害 + 穿透掩体（与 updateEnemyFire 里的激光束一致）
    const isLaser=atk==='laser';
    eBullets.push({ x:ox,y:oy,px:ox,py:oy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,
      life:5, dmg: isLaser?1:dmg, r:5, color:c.edge||bv.color, glow:bv.glow,
      kind:(isLaser?'laser':'bullet'), vis:bv.vis, w:bv.w, tail:bv.tail,
      pierceObstacle: isLaser });
  }
  if (e.isBoss) bossVolley(e,df,sp,dmg);
}

/* Boss 弹幕：fan/ring/spiral/cross/stages 五种模式，狂暴时弹数加密
 * 直接弹幕（fan/cross + stages 扇形）以预判角为基准，命中率更高；
 * 环形/螺旋为全向覆盖，不依赖瞄准角。 */
/* ============ Boss 弹幕系统：每个 Boss 有完全不同的攻击机制 ============
 * gunboat  剃刀-01    —— 镰刀扫射（三道旋转刀锋）+ 蓄力冲撞近身绞杀
 * heavyboss 雷鸣之锤  —— 落雷阵（垂直闪电柱）+ 追踪雷球 + 冲击波
 * phantom  幽灵-零号  —— 瞬移背刺（传送到玩家侧后）+ 螺旋相位针 + 隐身偷袭
 * fortress 赫拉       —— 十字炮塔阵（四向转塔扫射）+ 环形要塞弹幕 + 护盾脉冲
 * citadel  神谕之穹   —— 四阶段复合弹幕（扇形→环→双螺旋→全弹齐射+审判光柱）
 * 特殊攻击（重击弹/激光/落雷/冲撞）伤害更高，普通弹幕保持 1 点。      */

/* 通用：向 eBullets 推入一颗带视觉配置的 Boss 弹 */
function pushBossBullet(e, a, spd, opts){
  // Boss 用独立上限（默认 150），普通敌机仍受 enemyBulletCap 约束
  const cap = CFG.bossBulletCap || CFG.enemyBulletCap;
  if (eBullets.length>=cap) return false;
  const o = opts || {};
  const off = o.off!==undefined ? o.off : e.r*0.6;
  const ox=e.x+Math.cos(a)*off, oy=e.y+Math.sin(a)*off;
  const BB = {
    gunboat:   { color:'#ff6070', glow:'#ffaeb0', vis:'bolt',  w:4.0, tail:14 },
    heavyboss: { color:'#ff8040', glow:'#ffc070', vis:'ball',  w:5.5, tail:12 },
    phantom:   { color:'#60f0e0', glow:'#a0fff0', vis:'phase', w:3.6, tail:16 },
    fortress:  { color:'#ffb040', glow:'#ffe0a0', vis:'needle',w:4.2, tail:18 },
    citadel:   { color:'#ff60b0', glow:'#ffa0d0', vis:'star',  w:5.0, tail:20 },
  };
  const bbv = o.vis ? { color:o.color||e.cfg.edge, glow:o.glow||e.cfg.edge, vis:o.vis,
                        w:o.w||4, tail:o.tail||16 } : (BB[e.type]||BB.gunboat);
  eBullets.push({
    x:ox, y:oy, px:ox, py:oy,
    vx:Math.cos(a)*spd, vy:Math.sin(a)*spd,
    life:o.life||5.5,
    dmg:o.dmg!==undefined?o.dmg:Math.max(1,Math.round(e.cfg.dmg||1)),
    r:o.r||5,
    color:o.color||e.cfg.edge||bbv.color,
    glow:o.glow||bbv.glow,
    vis:o.vis||bbv.vis,
    w:o.w||bbv.w,
    tail:o.tail||bbv.tail,
    kind:o.kind,            /* tracer 追踪 / laser 穿透 */
    turn:o.turn, tx:o.tx, ty:o.ty,
    pierce:o.pierce,
  });
  G.stats.enemyShots++;
  return true;
}

/* --- 1) 剃刀-01：镰刀扫射 + 蓄力冲撞（近身绞杀） ------------------- */
function bossGunboat(e,df,sp,dmg,base){
  const rage = e.enraged?1.8:1;
  /* 镰刀：三道旋转刀锋，以玩家方向为轴来回扫 */
  const n = Math.round(3*rage);
  const sweep = Math.sin(e.phaseT*2.2)*0.55;      // 刀锋摆动
  for (let i=0;i<n;i++){
    const a = base + sweep + (i-(n-1)/2)*0.26;
    pushBossBullet(e, a, sp*0.92, { w:5.5, tail:20, vis:'bolt' });
  }
  /* 重击：每第 3 轮射一枚高伤穿甲弹 */
  if (e.volleyCount%3===2){
    pushBossBullet(e, base, sp*1.15, { dmg:3, w:9, tail:26, r:8, color:'#ff3040', glow:'#ff8090', vis:'heavy' });
  }
  /* 冲撞：血量 <65% 后每隔一段冲入玩家侧 */
  e.chargeT = (e.chargeT===undefined)?6.0:e.chargeT;
  e.chargeT -= e.volleyGap||1;
  if (e.hp/e.maxHp<0.65 && e.chargeT<=0 && player){
    e.chargeT = 7.5;
    e.charging = 0.85;                    // 冲撞持续时长
    e.chargeAng = Math.atan2(player.y-e.y, player.x-e.x);
    floatText(e.x, e.y-e.r-18, '冲撞！', '#ff5060');
    sfx('warn');
    G.shake = Math.max(G.shake,7);
  }
  if (e.charging>0){
    e.charging -= 0.35;
    const cs = 190;
    e.x += Math.cos(e.chargeAng)*cs*0.35;
    e.y += Math.sin(e.chargeAng)*cs*0.35;
    // 冲撞轨迹上抛撒撞击火花伤害判定由碰撞系统处理
    if (Math.random()<0.5) sparks(e.x,e.y,'#ff5060',2);
  }
}

/* --- 2) 雷鸣之锤：落雷阵 + 追踪雷球 + 环形冲击 -------------------- */
function bossHeavyboss(e,df,sp,dmg,base){
  const rage = e.enraged?1.8:1;
  /* 主攻：环形雷球（12 发），带旋转 */
  const n = Math.round(12*rage);
  for (let i=0;i<n;i++){
    const a = i*Math.PI*2/n + e.phaseT*0.55;
    pushBossBullet(e, a, sp*0.82, { w:5.5, tail:12, vis:'ball' });
  }
  /* 追踪雷球：限时追踪 0.9s 后转直线。
   * 原为全程追踪 6 秒 × 2 发，配合落雷直接形成「无解组合」。 */
  const tn = e.enraged?2:1;
  for (let i=0;i<tn;i++){
    pushBossBullet(e, base+(i?0.35:-0.35), sp*0.70, {
      dmg:3, kind:'tracer', turn:1.5, seek:0.9, tx:player.x, ty:player.y,
      w:8, tail:16, r:7, color:'#ffd040', glow:'#ffe890', vis:'ball', life:4.0
    });
  }
  /* 落雷：改为「瞄准当前位置 + 预警 0.5s」。
   * 原实现是 player.x±90 随机撒 3 道，恰好把玩家的躲避空间全部覆盖，
   * 属于「无法躲避」。现在先亮出 0.5s 预警，玩家侧移即可躲开。 */
  if (e.volleyCount%2===1 && player){
    const baseX = player.x;
    for (let i=0;i<2;i++){
      const tx = clamp(baseX + (i? 92 : -92), 46, W-46);
      eBullets.push({ x:tx, y:H*0.5, px:tx, py:H*0.5,
        vx:0, vy:CFG.enemyBulletSpeed*2.8, life:2.0, dmg:3, r:9,
        color:'#ffe85a', glow:'#fff8b0', vis:'laser', w:9, tail:40, kind:'laser',
        warnT:0.5 });
      G.stats.enemyShots++;
    }
    floatText(e.x, e.y-e.r-18, '落雷', '#ffe85a');
    sfx('laser');
    G.shake = Math.max(G.shake,6);
  }
}

/* --- 3) 幽灵-零号：瞬移背刺 + 螺旋相位针 + 隐身偷袭 ---------------- */
function bossPhantom(e,df,sp,dmg,base){
  const rage = e.enraged?1.8:1;
  /* 螺旋相位针：两组反向，细针 */
  const n = Math.round(6*rage);
  for (let i=0;i<n;i++){
    pushBossBullet(e, e.phaseT*1.7 + i*Math.PI*2/n, sp*0.9,
      { w:3.6, tail:20, vis:'phase' });
    pushBossBullet(e, -e.phaseT*1.7 + i*Math.PI*2/n + Math.PI/n, sp*0.9,
      { w:3.6, tail:20, vis:'phase' });
  }
  /* 瞬移背刺：每 5 轮传送到玩家侧后并近距离三连针（高伤特殊攻击） */
  if (e.volleyCount%5===0 && player){
    const side = Math.random()<0.5?-1:1;
    e.x = clamp(player.x + side*230, 90, W-90);
    e.y = clamp(player.y - 150, 90, H*0.6);
    const a = Math.atan2(player.y-e.y, player.x-e.x);
    for (let i=-1;i<=1;i++){
      pushBossBullet(e, a+i*0.16, sp*1.35,
        { dmg:3, w:5.5, tail:16, r:7, color:'#40ffe0', glow:'#c0fff8', vis:'needle', off:e.r*0.4 });
    }
    floatText(e.x, e.y-e.r-16, '瞬移背刺', '#60ffe8');
    sparks(e.x,e.y,'#80fff0',10);
    sfx('warn');
  }
}

/* --- 4) 堡垒意志·赫拉：十字炮塔阵 + 要塞环弹 + 护盾脉冲 ------------ */
function bossFortress(e,df,sp,dmg,base){
  const rage = e.enraged?1.8:1;
  /* 八向炮塔：8 个固定方向各射一发（要塞感） */
  for (let k=0;k<8;k++){
    const a = k*Math.PI/4 + e.phaseT*0.18;
    pushBossBullet(e, a, sp*0.78, { w:4.2, tail:18, vis:'needle', off:e.r*0.75 });
  }
  /* 十字主炮（特殊攻击，重弹）：四向长弹道，用 ball 视觉区别于普通针弹 */
  for (let q=0;q<4;q++){
    pushBossBullet(e, base + q*Math.PI/2, sp*1.05,
      { dmg:3, w:7, tail:24, r:7, color:'#ffd040', glow:'#fff0b0',
        vis:'ball', off:e.r*0.8 });
  }
  /* 要塞环弹：内圈反向慢速环 */
  const n = Math.round(10*rage);
  for (let i=0;i<n;i++){
    pushBossBullet(e, -i*Math.PI*2/n + e.phaseT*0.4, sp*0.55,
      { w:4, tail:14, vis:'needle', off:e.r*0.5 });
  }
  /* 护盾脉冲：每 4 轮释放一圈高速扩散弹（无法穿透但压力大） */
  if (e.volleyCount%4===3){
    const m = Math.round(16*rage);
    for (let i=0;i<m;i++){
      pushBossBullet(e, i*Math.PI*2/m, sp*1.25,
        { dmg:3, w:5.5, tail:10, vis:'needle', off:e.r*0.3 });
    }
    floatText(e.x, e.y-e.r-18, '护盾脉冲', '#ffd060');
    G.shake = Math.max(G.shake,5);
    sfx('boss');
  }
}

/* --- 5) 神谕之穹：四阶段复合弹幕 + 审判光柱 ------------------------
 * 设计原则：每个阶段都必须留下「可读、可躲」的缝隙。
 * 原版弹幕是全方向无死角覆盖 + 追踪弹全程追人，实测满级 11 血玩家
 * 存活 8~12 秒必死，属于「无解」，而不是「难」。
 * 现改为：每波都有一条明确的生路（开口/缝隙/预警），难度靠密度而非无解。
 */
function bossCitadel(e,df,sp,dmg,base){
  const mode = e.phase||1;
  const nm = e.enraged?1.55:1.15;      // 弹数倍率：2.2/1.35 → 1.55/1.15
  const N = 2;                         // 普通弹幕伤害档
  const gap = e.phaseT*0.0;            // 预留：便于以后加旋转开口

  if (mode===1){
    /* 阶段1：三重扇形压制 —— 主扇 + 两侧补射，整体偏向玩家一侧，
     * 另一侧天然留出躲避空间（原版两侧同时夹击，左右都堵死）。 */
    const main = Math.round(9*nm);
    for (let i=0;i<main;i++)
      pushBossBullet(e, base+(i-(main-1)/2)*0.16, sp*0.90, { dmg:N, w:5, tail:20, vis:'star' });
    // 侧翼补射改为「隔一轮」出现，且始终在同一侧——
    // 保证每一波都有一侧是干净的，玩家可以稳定绕到那一侧。
    if ((e.volleyCount||0) % 2 === 1){
      const side = Math.max(2, Math.round(2*nm));
      for (let i=0;i<side;i++)
        pushBossBullet(e, base+0.72+(i-1)*0.17, sp*0.82, { dmg:N, w:4.5, tail:16, vis:'star' });
    }
  } else if (mode===2){
    /* 阶段2：三层环 —— 每层都留一个固定角度的「安全缺口」，
     * 缺口随阶段旋转，玩家需要跟着转而不是无脑躲边。 */
    const n = Math.round(11*nm);
    const gapA = e.phaseT*0.45;         // 缺口缓慢旋转
    const gapW = 0.62;                  // 缺口宽度（弧度）
    const inGap = (a)=>{ let d=Math.abs(normAngle(a-gapA)); return d < gapW*0.5; };
    for (let i=0;i<n;i++){
      const a1 = i*Math.PI*2/n;
      if (!inGap(a1))
        pushBossBullet(e, a1, sp*0.92, { dmg:N, w:5, tail:18, vis:'star' });
      const a2 = -i*Math.PI*2/n;
      if (!inGap(a2) && i%2===0)
        pushBossBullet(e, a2, sp*0.58, { dmg:N, w:4, tail:14, vis:'phase' });
    }
    const n2 = Math.round(6*nm);
    for (let i=0;i<n2;i++){
      const a3 = i*Math.PI*2/n2+e.phaseT*0.6;
      if (!inGap(a3))
        pushBossBullet(e, a3, sp*0.40, { dmg:N, w:3.2, tail:10, vis:'phase' });
    }
  } else if (mode===3){
    /* 阶段3：双螺旋 —— 只走两条臂，臂与臂之间是安全通道。
     * 原版四臂（每臂双发）几乎封满全场。 */
    const n = Math.round(6*nm);
    for (let i=0;i<n;i++){
      pushBossBullet(e, e.phaseT*1.35+i*Math.PI*2/n, sp*0.92,
        { dmg:N, w:5, tail:20, vis:'star' });
      pushBossBullet(e, -e.phaseT*1.35+i*Math.PI*2/n+Math.PI/n, sp*0.92,
        { dmg:N, w:5, tail:20, vis:'star' });
    }
    /* 追踪审判弹：限时追踪 0.9s 后转直线，给玩家「甩尾」机会。
     * 原为 2 颗 × 全程追踪 7 秒，无法规避。 */
    if ((e.volleyCount||0) % 2 === 0){
      pushBossBullet(e, base, sp*0.80,
        { dmg:3, kind:'tracer', turn:1.5, seek:0.9, tx:player.x, ty:player.y,
          w:8, tail:20, r:7, color:'#ff60b0', glow:'#ffb0e0', vis:'ball', life:4.0 });
    }
  } else {
    /* 阶段4：环形弹幕 + 核心重击 + 审判光柱。
     * 环留 2 个对称缺口；光柱改为「先预警后落地」，不再瞬间封路。 */
    const n = Math.round(12*nm);
    const gapA = e.phaseT*0.55;
    const gapW = 0.78;          // 缺口加宽：给玩家更明确的生路
    const inGap = (a)=>{ let d=Math.abs(normAngle(a-gapA)); return d < gapW*0.5 || d > Math.PI-gapW*0.5; };
    for (let i=0;i<n;i++){
      const a = i*Math.PI*2/n;
      if (!inGap(a))
        pushBossBullet(e, a, sp*0.92, { dmg:N, w:5, tail:20, vis:'star' });
    }
    // 核心重击：正对玩家，但明显更慢、体积更大，可读可躲
    pushBossBullet(e, base, sp*0.95, { dmg:3, w:10, tail:30, r:10,
      color:'#ff4090', glow:'#ffb0e0', vis:'heavy' });
    /* 审判光柱：只从「玩家两侧」落下，正上方留出安全区（原版 5 道直接盖住玩家）。 */
    if (player && (e.volleyCount||0) % 3 === 2){
      for (const dx of [-200, 200]){
        const tx = clamp(player.x + dx, 60, W-60);
        eBullets.push({ x:tx, y:H*0.55, px:tx, py:H*0.55, vx:0, vy:CFG.enemyBulletSpeed*2.2,
          life:2.4, dmg:3, r:11, color:'#ff70c0', glow:'#ffc0e8', vis:'laser', w:11, tail:52,
          kind:'laser', warnT:0.55 });
        G.stats.enemyShots++;
      }
      floatText(e.x, e.y-e.r-20, '审判光柱', '#ff80c8');
      G.shake = Math.max(G.shake,7);
      sfx('laser');
    }
  }
}

function bossVolley(e,df,sp,dmg){
  e.volleyCount = (e.volleyCount||0)+1;
  e.volleyGap = (e.volleyGap||1);
  // 预判基准角：指向型攻击瞄准玩家拦截点
  const base=predictAim(e.x,e.y,player,sp*0.85);
  const before = G.stats.enemyShots;

  if (e.type==='gunboat')        bossGunboat(e,df,sp,dmg,base);
  else if (e.type==='heavyboss') bossHeavyboss(e,df,sp,dmg,base);
  else if (e.type==='phantom')   bossPhantom(e,df,sp,dmg,base);
  else if (e.type==='fortress')  bossFortress(e,df,sp,dmg,base);
  else if (e.type==='citadel')   bossCitadel(e,df,sp,dmg,base);
  else {
    // 兜底：简单扇形
    for (let i=0;i<5;i++) pushBossBullet(e, base+(i-2)*0.18, sp*0.85, { vis:'star' });
  }
  if (G.stats.enemyShots===before && eBullets.length<(CFG.bossBulletCap||CFG.enemyBulletCap)){
    // 未成功发射时也给一点压力，避免完全停火
    pushBossBullet(e, base, sp*0.9, { vis:'star' });
  }
}

/* --- 战斗视觉特效：受击冲击环 / 击坠冲击波 + KILL 提示 ------------- */
function hitFx(x,y,color,r){
  fx.push({ kind:'hit', x, y, color:color||'#ffffff', r:r||18,
            life:0.26, max:0.26 });
  if (fx.length>60) fx.shift();
}
function killFx(e){
  const col=e.cfg.color||'#ffb066';
  fx.push({ kind:'boom', x:e.x, y:e.y, color:col, r:e.isBoss?e.r*1.4:e.r*1.1,
            life:e.isBoss?0.7:0.45, max:e.isBoss?0.7:0.45 });
  fx.push({ kind:'ring', x:e.x, y:e.y, color:'#ffffff', r:e.r*0.6,
            life:0.4, max:0.4 });
  if (fx.length>60) fx.splice(0,fx.length-60);
}

/* --- 伤害 / 击落 / 掉落 --------------------------------------------- */
function damageEnemy(e,dmg,big){
  if (!e || e.hp<=0 || e.dead) return;
  e.hp -= dmg;
  e.hitT = 0.12;
  sfx('hit');
  if (G.run) G.run.damageDealt += dmg;
  hitFx(e.x,e.y,e.cfg.edge||'#ffffff', e.r*0.7);   // 受击冲击环
  if (big || Math.random()<0.22)
    floatText(e.x+rand(-12,12), e.y-e.r, String(Math.round(dmg)), big?'#ffc07a':'#e8f4ff');
  if (e.hp<=0) killEnemy(e);
}

function killEnemy(e){
  if (e.dead) return;
  e.dead = true;
  if (G.run){ G.run.kills++; G.run.exp += e.cfg.exp; }
  G.save.exp += e.cfg.exp;
  explode(e.x,e.y,e.cfg.color||'#ffb066', e.isBoss?48:18);
  killFx(e);
  sfx(e.isBoss?'bigExplode':'explode');
  G.shake = Math.max(G.shake, e.isBoss?14:3);
  // 击坠大字：普通机「击坠」/ Boss「击坠 · 王牌代号」
  const killLabel = e.isBoss ? '★ 王牌击坠 ★' : '击坠 KILL';
  floatText(e.x, e.y-e.r-(e.isBoss?44:24), killLabel, e.isBoss?'#ffd76a':'#ff8a6a');
  floatText(e.x, e.y-e.r-10, '+'+e.cfg.exp+' EXP', '#ffe6a0');

  const drop = e.cfg.drop || [1,0,0,0];
  // 每种材料单次掉落上限：Boss 放宽到 12，普通机 6。
  // 原来统一卡 6，导致 Boss 配置写 26 晶体也只掉 6 个 —— 稀有材料实际产出被严重压缩。
  const dropCap = e.isBoss ? 15 : 7;
  for (let k=0;k<4;k++){
    const n = Math.min(drop[k]||0, dropCap);
    for (let j=0;j<n;j++) spawnPickup(e.x,e.y,MAT_KEYS[k]);
  }
  if (e.isBoss || Math.random()<CFG.supplyChance) spawnPickup(e.x,e.y,'supply');
  if (e.isBoss) toast(e.cfg.name + ' 已击坠！', 2.2);
  // 第 10 关 Boss：战斗结束确定性奖励 4 芯片（直接入账，不依赖拾取，供科技研发）
  if (e.isBoss && (e.type==='citadel' || G.levelIndex===LEVELS.length-1)){
    G.save.mat.chip = (G.save.mat.chip||0) + 4;
    try { saveGame(); } catch (err) {}
    floatText(e.x, e.y-e.r-30, '+4 芯片', '#c77dff');
    toast('终极要塞击坠 · 获得 4 芯片（可用于科技研发）', 3.0);
  }
}

function spawnPickup(x,y,kind){
  const a=rand(0,Math.PI*2), s=rand(30,95);
  pickups.push({ x:x+rand(-14,14), y:y+rand(-14,14),
    vx:Math.cos(a)*s, vy:Math.sin(a)*s, kind, life:15, t:rand(0,6) });
  if (pickups.length>90) pickups.shift();
}

function updatePickups(dt){
  const p = player;
  if (!p) return;
  for (let i=pickups.length-1;i>=0;i--){
    const q=pickups[i];
    q.life-=dt; q.t+=dt;
    if (q.life<=0){ pickups.splice(i,1); continue; }
    const d = dist(q.x,q.y,p.x,p.y);
    if (d<CFG.pickupMagnet){
      const a=Math.atan2(p.y-q.y,p.x-q.x), pull=520*(1-d/CFG.pickupMagnet)+120;
      q.vx = lerp(q.vx,Math.cos(a)*pull,1-Math.exp(-6*dt));
      q.vy = lerp(q.vy,Math.sin(a)*pull,1-Math.exp(-6*dt));
    } else {
      // 远处缓慢向战机漂移，避免击落点较远时材料一直堆积在上方
      const a=Math.atan2(p.y-q.y,p.x-q.x);
      q.vx = lerp(q.vx, Math.cos(a)*70, 1-Math.exp(-0.75*dt));
      q.vy = lerp(q.vy, Math.sin(a)*70, 1-Math.exp(-0.75*dt));
    }
    q.x+=q.vx*dt; q.y+=q.vy*dt;
    if (d<CFG.pickupRadius || dist(q.x,q.y,p.x,p.y)<CFG.pickupRadius){
      collectPickup(q); pickups.splice(i,1);
    }
  }
}

function collectPickup(q){
  if (q.kind==='supply'){
    const p=player;
    p.mag=p.magSize; p.reloading=false; p.reloadT=0;
    p.missiles=Math.min(p.missileMax, p.missiles+CFG.supplyMissiles);
    floatText(q.x,q.y,'弹药补给','#7dffb0');
    toast('弹药补给 · 弹匣装满 / 导弹 +'+CFG.supplyMissiles, 1.4);
    sfx('supply');
  } else {
    G.save.mat[q.kind] = (G.save.mat[q.kind]||0)+1;
    floatText(q.x,q.y,'+1 '+MAT_NAME[q.kind], MAT_COLOR[q.kind]);
    sfx('pickup');
  }
  sparks(q.x,q.y, q.kind==='supply'?'#7dffb0':MAT_COLOR[q.kind], 5);
}

function hurtPlayer(dmg){
  const p=player;
  if (!p || p.invuln>0 || G.god) return;
  p.invuln = CFG.invulnTime;
  p.shieldT = 0;
  let rest=dmg;
  if (p.shield>0){ const a=Math.min(p.shield,rest); p.shield-=a; rest-=a; }
  // 血量保持整数：小数伤害向上取整，保证「实际扣血」与「HUD 显示」完全一致
  if (rest>0) p.hp = Math.max(0, p.hp - Math.ceil(rest-1e-6));
  if (G.run) G.run.damageTaken += dmg;
  G.flash=0.35; G.shake=Math.max(G.shake,6);
  explode(p.x,p.y,'#ff8a6a',8);
  /* 受击时清空贴身敌弹（半径 96）。
   * 否则在密集弹幕里，无敌帧一结束，仍在贴身的那几发会立刻再命中，
   * 造成「1 秒连掉 2~3 点血」的窒息体验。这一下清弹给玩家一个喘息点。 */
  const clearR = 96;
  for (let i=eBullets.length-1;i>=0;i--){
    const b=eBullets[i];
    if (Math.hypot(b.x-p.x, b.y-p.y) < clearR) eBullets.splice(i,1);
  }
  if (p.hp<=0){ p.hp=0; updateHUD(); endLevel(false); }   // 先刷 HUD 再结算，避免残留上一帧血量
}

/* --- 粒子 / 飘字 ---------------------------------------------------- */
function explode(x,y,color,n){
  for (let i=0;i<n;i++){
    const a=rand(0,Math.PI*2), s=rand(40,240);
    particles.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s,
      life:rand(0.3,0.85), max:0.85, r:rand(1.5,4), color });
  }
  trimParticles();
}
function sparks(x,y,color,n){
  for (let i=0;i<n;i++){
    const a=rand(0,Math.PI*2), s=rand(30,140);
    particles.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s,
      life:rand(0.15,0.4), max:0.4, r:rand(1,2.5), color });
  }
  trimParticles();
}
function trimParticles(){
  if (particles.length>CFG.maxParticles) particles.splice(0,particles.length-CFG.maxParticles);
}
function updateParticles(dt){
  for (let i=particles.length-1;i>=0;i--){
    const q=particles[i];
    q.life-=dt;
    if (q.life<=0){ particles.splice(i,1); continue; }
    q.x+=q.vx*dt; q.y+=q.vy*dt;
    q.vx*=Math.exp(-2.2*dt); q.vy*=Math.exp(-2.2*dt);
  }
  for (let i=floaters.length-1;i>=0;i--){
    const f=floaters[i];
    f.life-=dt; f.y-=28*dt;
    if (f.life<=0) floaters.splice(i,1);
  }
  for (let i=fx.length-1;i>=0;i--){
    fx[i].life-=dt;
    if (fx[i].life<=0) fx.splice(i,1);
  }
}
