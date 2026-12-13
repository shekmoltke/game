/* =============================================================
 * Part 4 / 4 : 流程 · UI · 主循环 · 调试钩子
 * ============================================================= */

/* --- 画布自适应：固定 1280x760 逻辑坐标，等比缩放不拉伸 ------------- */
function resize(){
  const s = Math.min(window.innerWidth/W, window.innerHeight/H);
  dpr = Math.min(window.devicePixelRatio||1, 2);
  // 关键：后备存储必须 = 逻辑尺寸 × 实际显示缩放 × dpr，
  // 否则浏览器会把 1280 的位图拉伸到 1440+，导致所有文字发虚。
  viewScale = Math.min(s*dpr, 3);   // 上限 3x，避免超大屏渲染压力
  canvas.style.width  = Math.round(W*s)+'px';
  canvas.style.height = Math.round(H*s)+'px';
  canvas.width  = Math.round(W*viewScale);
  canvas.height = Math.round(H*viewScale);
  // 开场页画布同步使用相同后备分辨率，避免图片被二次放大导致只能看到局部
  const ic=document.getElementById('introScene');
  if (ic){
    ic.width  = Math.round(W*viewScale);
    ic.height = Math.round(H*viewScale);
  }
  const st=$('stage');
  if (st){ st.style.width=Math.round(W*s)+'px'; st.style.height=Math.round(H*s)+'px'; }
}

function setPhase(ph){
  G.phase = ph;
  const ids=['menu','pause','hangar','result','end','arsenal','intro','map'];
  for (const k of ids){
    const el=$('screen-'+k);
    if (el) el.classList.toggle('on', k===ph);
  }
  $('hud').classList.toggle('on', ph==='playing');
  if (ph!=='playing') $('screen-pause').classList.remove('on');
  if (ph==='menu' && typeof setMenuPage==='function') setMenuPage('cover');
}

function togglePause(){
  if (G.phase!=='playing') return;
  G.paused = !G.paused;
  $('screen-pause').classList.toggle('on', G.paused);
}

/* --- 开局 ---------------------------------------------------------- */
/* --- 每关开场（背景故事 + 场景插图）-------------------------------- */
let introCanvas=null, introCtx=null;

/* startRun 现在先展示开场（故事 + 场景图），玩家点击"出击"后才真正进入战斗 */
function startRun(idx){
  const i=clamp(idx|0, 0, LEVELS.length-1);
  G.levelIndex=i;
  G.introLv=i;
  showIntro(i);
}

function showIntro(idx){
  G.introLv=clamp(idx|0,0,LEVELS.length-1);
  const lv=LEVELS[G.introLv];
  $('introKick').textContent='MISSION '+String(lv.id).padStart(2,'0')+' / 10';
  $('introTitle').textContent=lv.name;
  $('introEnv').textContent=lv.env+'  ·  新要素：'+lv.new;
  $('introStory').textContent=lv.story||lv.brief;
  $('introBrief').textContent='▸ '+(lv.brief||'');
  // Boss 关在标题旁加角标：显示王牌代号，让对手有名字、有压迫感
  const tt=$('introTitle');
  const bossCfg=lv.boss?BOSSES[lv.boss]:null;
  const aceName=bossCfg?bossCfg.name.split(' · ')[0]:'';
  const bossTag=bossCfg?'<span class="introBoss">BOSS · '+aceName+'</span>':'';
  tt.innerHTML=lv.name+bossTag;
  document.querySelector('#screen-intro .introBox').style.setProperty('--ic', lv.accent);
  setPhase('intro');
  updateMusic();
}

/* 真正开始战斗（由开场界面的"出击"触发） */
function beginRun(idx){
  G.levelIndex = clamp(idx|0, 0, LEVELS.length-1);
  G.paused = false;
  // 进入战斗必须重置开火状态：否则菜单/开场残留的按住状态会导致自动开火
  fireHeld = false;
  for (const k in keys) keys[k] = false;
  player = makePlayer();
  enemies=[]; bullets=[]; eBullets=[]; missiles=[]; pickups=[]; particles=[]; floaters=[]; fx=[];
  G.shake=0; G.flash=0; G.mouse.inside=false;
  spawnObstacles();
  G.run = {
    waveIndex:0, waveT:0, bossSpawned:false,
    kills:0, exp:0, damageTaken:0, damageDealt:0,
    elapsed:0, result:null, surviveT:0, spawnT:7,
  };
  const lv=LEVELS[G.levelIndex];
  setPhase('playing');
  spawnWave();
  if (lv.story){
    toast('第 '+lv.id+' 关 · '+lv.name+' — '+lv.story, 6.5);
  } else {
    toast('第 '+lv.id+' 关 · '+lv.name+' — '+lv.brief, 5.5);
  }
  sfx('ui');
  updateHUD();
}

function spawnWave(){
  const lv=LEVELS[G.levelIndex], r=G.run;
  let wave;
  if (lv.mode==='survive') wave = lv.waves[r.waveIndex % lv.waves.length];
  else wave = lv.waves[r.waveIndex];
  if (!wave) return;
  // 按关卡缩放每波规模
  let scaled = wave.slice();
  if (lv.mode==='survive'){
    // 生存模式：用关卡专属 waveSize 扩大规模，让每一波都成群压上
    const target = Math.max(wave.length, (lv.survive && lv.survive.waveSize) || 6);
    while (scaled.length < target) scaled.push(wave[scaled.length % wave.length]);
  } else {
    const target = clamp(Math.round(wave.length*CFG.waveScale), CFG.waveMin, CFG.waveMax);
    while (scaled.length < target) scaled.push(wave[scaled.length % wave.length]);
    if (scaled.length > CFG.waveMax) scaled = scaled.slice(0, CFG.waveMax);
  }
  scaled.forEach((t,i)=>spawnEnemy(t,i,scaled.length));
  r.waveIndex++;
  if (lv.mode!=='survive') toast('第 '+r.waveIndex+' / '+lv.waves.length+' 波 · '+scaled.length+' 架敌机', 1.5);
  if (r.waveIndex===1) lastModeStr='';
  updateHUD();
}

function checkProgress(dt){
  const lv=LEVELS[G.levelIndex], r=G.run;
  if (!r || r.result) return;
  const alive = enemies.filter(e=>!e.dead && e.hp>0).length;

  if (lv.mode==='survive'){
    const sv = lv.survive || {};
    const gap = sv.spawnGap || 7.0;      // 波次间隔
    const cap = sv.aliveCap || 7;        // 同屏存活上限
    r.surviveT += dt;
    r.spawnT -= dt;
    // 越到后面刷得越快：间隔随进度最多压缩 40%
    const prog = clamp(r.surviveT/lv.duration, 0, 1);
    const effGap = gap * (1 - 0.4*prog);
    if (r.spawnT<=0 && alive<cap){
      spawnWave();
      r.spawnT = effGap;
    }
    if (r.surviveT>=lv.duration) endLevel(true);
    return;
  }

  if (alive===0){
    r.waveT += dt;
    if (r.waveT>1.3){
      r.waveT=0;
      if (r.waveIndex < lv.waves.length){
        spawnWave();
      } else if (lv.boss && !r.bossSpawned){
        r.bossSpawned=true;
        spawnBoss(lv.boss);
      } else if (!lv.boss || (r.bossSpawned && !enemies.some(e=>e.isBoss && !e.dead))){
        endLevel(true);
      }
    }
  } else {
    r.waveT=0;
  }
}

/* --- 结算 ---------------------------------------------------------- */
function endLevel(win){
  const r=G.run;
  if (!r || r.result) return;
  r.result = win?'win':'lose';
  const lv=LEVELS[G.levelIndex];
  let rank='C';
  if (win){
    const onTime = r.elapsed <= lv.targetTime;
    const hpRatio = player.hp/player.maxHp;
    const pts = (onTime?2:0) + (hpRatio>0.8?2:(hpRatio>0.5?1:0)) + (r.damageTaken<40?1:0);
    rank = pts>=5?'S':(pts>=3?'A':(pts>=1?'B':'C'));
    const bonus = rank==='S' ? Math.round(r.exp*0.5) : 0;
    const gain = 100 + bonus;
    r.exp += gain;
    G.save.exp += gain;
    G.save.best = Math.max(G.save.best, lv.id);
    const order={C:1,B:2,A:3,S:4};
    const old=G.save.ranks[lv.id];
    if (!old || order[rank]>order[old]) G.save.ranks[lv.id]=rank;
    saveGame();
  }
  renderResult(win,rank);
  if (win && G.levelIndex===LEVELS.length-1){
    renderEnd();
    setPhase('end');
  } else {
    setPhase('result');
  }
}

function renderResult(win,rank){
  const lv=LEVELS[G.levelIndex], r=G.run;
  $('resultTitle').textContent = win ? ('第 '+lv.id+' 关 · 任务完成') : ('第 '+lv.id+' 关 · 战机被击落');
  $('resultTitle').style.color = win ? '#7dffb0' : '#ff8a8a';
  $('rankLetter').textContent = win ? rank : '—';
  $('rankLetter').style.color = win ? ({S:'#ffd76a',A:'#7dffb0',B:'#7fc8ff',C:'#c9d4e4'})[rank] : '#ff8a8a';
  const rows = [
    ['关卡', lv.id+' · '+lv.name+'（'+lv.env+'）'],
    ['用时', fmtTime(r.elapsed) + '  /  目标 '+fmtTime(lv.targetTime)],
    ['击落敌机', r.kills+' 架'],
    ['承受伤害', Math.round(r.damageTaken)],
    ['剩余机体', Math.ceil(player.hp)+' / '+player.maxHp],
    ['获得经验', '+'+r.exp+' EXP' + (win&&rank==='S'?'（S 评价 +50%）':'')],
    ['驾驶员', 'Lv.'+playerLevel()],
  ];
  $('resultStats').innerHTML = rows.map(x=>'<div class="statRow"><span>'+x[0]+'</span><b>'+x[1]+'</b></div>').join('');
  $('btnToHangar').style.display = win ? '' : 'none';
  $('btnRetry').textContent = win ? '重打本关刷材料' : '重新出击';
}

function renderEnd(){
  const ranks=G.save.ranks;
  const list=LEVELS.map(l=>'<span class="endChip">' + String(l.id).padStart(2,'0') + ' ' + (ranks[l.id]||'—') + '</span>').join('');
  $('endStats').innerHTML =
    '<p class="endBig">十关全部通关</p>' +
    '<p>驾驶员 Lv.'+playerLevel()+' · 累计 '+G.save.exp+' EXP · 全 S 达成 '+
      Object.values(ranks).filter(v=>v==='S').length+' / 10</p>' +
    '<div class="endChips">'+list+'</div>';
  // 通关奖励：明确展示两项科技已解锁研发（此前只解锁但无任何提示）
  const eu=$('endUnlock');
  if (eu) eu.innerHTML =
    '<div class="euTitle">🎁 通关奖励 · 已解锁科技研发</div>'+
    '<div class="euRow">'+
      TECH_KEYS.map(k=>{
        const u=UP[k];
        const d = k==='missileFast' ? '导弹冷却 1.0s → 最短 0.35s · 连续快速发射'
                                    : '弹匣打空自动换弹 · 换弹速度最高 ×2.5';
        return '<div class="euItem"><div class="euName">'+u.tag+' '+u.label+'</div>'+
               '<div class="euDesc">'+d+'</div></div>';
      }).join('')+
    '</div>'+
    '<div class="euHint">前往机库使用芯片研发即可装备 · 重刷关卡更轻松</div>';
}

/* --- 机库 ---------------------------------------------------------- */
/* 飞机预览（SVG）：机身 + 武器挂点 + 关键属性条 */
function planePreviewHtml(){
  const up=G.save.up;
  const curW=up.weapon||'bullet';
  const maxHp = 3 + UP.engine.hp[up.engine-1] + Math.floor((playerLevel()-1)/3);
  const spd = UP.engine.speed[up.engine-1];
  const mslLv=up.missile;

  // 武器挂点：每个武器一个槽（与武器库一致：专属画布图标 + 色环 + 等级角标）
  const slots = UP.weaponOrder.map((key,i)=>{
    const u=UP.weapons[key], lv=up.weapons[key]||0, on=lv>0;
    const cls='pWSlot'+(on?' on':' off')+(curW===key?' cur':'');
    const feat = u.feat || '';
    return '<div class="'+cls+'" data-w="'+key+'" style="--wc:'+u.color+'">'+
        '<canvas class="pWIcon" width="138" height="138" data-w="'+key+'"></canvas>'+
        '<span class="pWTag">'+u.tag+'</span>'+
        '<span class="tip"><b style="color:'+u.color+'">'+u.label+'</b> · '+feat+
        '<br>'+(on?('Lv.'+lv+' / '+u.cost.length+' · '+(curW===key?'装备中':'已解锁')):'未解锁')+'</span></div>';
  }).join('');

  const statBar=(label,val,max,color)=>'<div class="pStatRow"><span class="pl">'+label+'</span>'+
    '<div class="pStatBar"><i style="width:'+Math.round(Math.min(1,val/max)*100)+'%;background:'+color+'"></i></div>'+
    '<span class="pv">'+val+'</span></div>';

  return '<div class="planeView">'+
    '<svg viewBox="0 0 120 130" style="width:100%;height:100%">'+
      '<defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1">'+
      '<stop offset="0" stop-color="#eaf7ff"/><stop offset="1" stop-color="#3aa4ff"/></linearGradient></defs>'+
      // 机翼
      '<path d="M60 30 L18 88 L60 70 L102 88 Z" fill="url(#pg)" stroke="#bff0ff" stroke-width="1.5" opacity="0.9"/>'+
      // 机身
      '<path d="M60 12 L72 74 L60 100 L48 74 Z" fill="#5fb8ff" stroke="#bff0ff" stroke-width="1.5"/>'+
      // 座舱
      '<ellipse cx="60" cy="44" rx="5" ry="10" fill="#dff4ff" opacity="0.85"/>'+
      // 尾焰
      '<path d="M52 100 L60 122 L68 100 Z" fill="rgba(180,235,255,0.7)"/>'+
      // 武器挂点小点
      '<circle cx="30" cy="78" r="3" fill="'+(up.weapons.shotgun>0?'#ffcf9a':'rgba(255,255,255,.12)')+'"/>'+
      '<circle cx="90" cy="78" r="3" fill="'+(up.weapons.shotgun>0?'#ffcf9a':'rgba(255,255,255,.12)')+'"/>'+
      '<circle cx="45" cy="70" r="3" fill="'+(up.weapons.ricochet>0?'#d9a8ff':'rgba(255,255,255,.12)')+'"/>'+
      '<circle cx="75" cy="70" r="3" fill="'+(up.weapons.ricochet>0?'#d9a8ff':'rgba(255,255,255,.12)')+'"/>'+
      '<circle cx="60" cy="60" r="4" fill="'+UP.weapons[curW].color+'" stroke="#fff" stroke-width="1"/>'+
    '</svg></div>'+
    '<div class="planeStats">'+
      statBar('血量', maxHp, 10, '#ff5f6d')+
      statBar('速度', '×'+spd.toFixed(2), 1.45, '#7fe8ff')+
      statBar('导弹', mslLv, 6, '#ffb066')+
      '<div style="margin-top:6px"><span style="font-size:10px;color:var(--dim);letter-spacing:.04em">武器挂点</span></div>'+
      '<div class="pWeaponRow">'+slots+'</div>'+
      '<div class="pLoreNote">鼠标悬停挂点查看武器特色 · 点击武器卡片升级 / 解锁 / 切换</div>'+
    '</div>';
}

function renderHangar(){
  const lv=LEVELS[G.levelIndex];
  $('hangarTitle').textContent = '机库 · 第 '+lv.id+' 关已完成';
  $('hangarLevel').textContent = '驾驶员 Lv.'+playerLevel()+'    EXP '+G.save.exp;
  $('hangarMats').innerHTML = MAT_KEYS.map(k=>
    '<span class="mat"><i style="background:'+MAT_COLOR[k]+'"></i>'+MAT_NAME[k]+' <b>'+(G.save.mat[k]||0)+'</b></span>'
  ).join('');

  const pw = $('hangarPlaneWrap');
  if (pw){
    pw.innerHTML = planePreviewHtml();
    // 挂点画布统一用武器库同款专属图标
    pw.querySelectorAll('.pWIcon').forEach(cv=>{
      const k=cv.getAttribute('data-w');
      if (UP.weapons[k]) drawWeaponIcon(cv.getContext('2d'), k, UP.weapons[k].color);
    });
    // 点击挂点直接切换武器
    pw.querySelectorAll('.pWSlot').forEach(el=>{
      el.onclick=()=>{ const k=el.getAttribute('data-w'); if((G.save.up.weapons[k]||0)>0) equipWeapon(k); };
    });
  }

  // ---- 武器卡片组（4 种，可切换 + 各自升级） ----
  const curW = G.save.up.weapon;
  const wHtml = UP.weaponOrder.map(key=>{
    const u=UP.weapons[key], lv=G.save.up.weapons[key]||0, max=u.cost.length;
    const full = lv>=max;
    const active = curW===key;
    const unlocked = lv>0;
    const cost = unlocked ? Math.max(1,Math.round(u.cost[lv]*CFG.SCALE.upgradeCost))
                          : Math.max(1,Math.round(u.unlock*CFG.SCALE.upgradeCost));
    const afford = (G.save.mat[u.mat]||0)>=cost;
    let desc='';
    const curDmg=u.dmg[Math.max(0,lv-1)]||u.dmg[0];
    const nextDmg=full?'-':u.dmg[lv];
    if (key==='bullet')    desc='直射 · 高射速 ｜ 伤害 '+curDmg+' → '+nextDmg+' · 射速 '+(u.rate[Math.max(0,lv-1)]||11)+' → '+(full?'-':u.rate[lv])+' 发/秒';
    if (key==='shotgun')   desc='散射 · 近距覆盖 ｜ 散弹 '+(u.pellets||3)+' 发 · 伤害 '+curDmg+' → '+nextDmg;
    if (key==='ricochet')  desc='反弹 · 折线搜索 ｜ 反弹 '+(u.bounces||1)+' 次 · 伤害 '+curDmg+' → '+nextDmg;
    if (key==='homing')    desc='追踪 · 自动锁定 ｜ 伤害 '+curDmg+' → '+nextDmg+' · 拐弯追踪敌机';
    if (key==='minigun')   desc='机炮 · 弹雨压制 ｜ 双弹丸 · 伤害 '+curDmg+' → '+nextDmg+' · 高弹匣';
    if (key==='ion')       desc='离子炮 · 重型穿透 ｜ 伤害 '+curDmg+' → '+nextDmg+' · 穿透 '+(u.pen||3)+' 排';
    const btnLabel = full?'已满级' : unlocked ? (MAT_NAME[u.mat]+' '+cost) : (MAT_NAME[u.mat]+' '+cost+' · 解锁');
    const btnCls = 'upBtn'+(full||!afford?' off':'')+(active?' active':'');
    return '<div class="upCard'+(active?' active':'')+'" style="border-left:3px solid '+u.color+'">'+
      '<div class="upTag" style="background:'+u.color+'">'+u.tag+'</div>'+
      '<div class="upBody"><div class="upName">'+u.label+
        (active?' <em class="eq">使用中</em>':'')+
        (unlocked?' <em>Lv.'+lv+' / '+max+'</em>':' <em class="lk">未解锁</em>')+
      '</div><div class="upDesc">'+desc+'</div></div>'+
      '<button class="'+btnCls+'" data-wpn="'+key+'" '+(full?'disabled':'')+'>'+btnLabel+'</button>'+
    '</div>';
  }).join('');

  // ---- 通用升级卡片（导弹/引擎/护盾） ----
  const gHtml = ['missile','engine','shield'].map(key=>{
    const u=UP[key], cur=G.save.up[key], max=u.cost.length;
    const full = cur>=max;
    const cost = full?0:Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
    const afford = (G.save.mat[u.mat]||0)>=cost;
    let desc='';
    if (key==='missile') desc='伤害 '+u.dmg[cur-1]+' → '+(full?'-':u.dmg[cur])+' · 携带 '+u.ammo[cur-1]+' → '+(full?'-':u.ammo[cur]);
    if (key==='engine')  desc='速度 ×'+u.speed[cur-1].toFixed(2)+' → '+(full?'-':'×'+u.speed[cur].toFixed(2))+' · 血量 +'+u.hp[cur-1]+' 点';
    if (key==='shield')  desc='护盾 '+u.val[cur]+' 点 → '+(full?'-':u.val[cur+1]+' 点')+' · 回充 '+(full?'-':u.regen[cur+1]+'/s');
    return '<div class="upCard">'+
      '<div class="upTag">'+u.tag+'</div>'+
      '<div class="upBody"><div class="upName">'+u.label+' <em>Lv.'+cur+' / '+max+'</em></div>'+
      '<div class="upDesc">'+desc+'</div></div>'+
      '<button class="upBtn'+(full||!afford?' off':'')+'" data-up="'+key+'" '+(full?'disabled':'')+'>'+
        (full?'已满级':(MAT_NAME[u.mat]+' '+cost))+'</button>'+
    '</div>';
  }).join('');

  // ---- 科技研发卡片（通关最后一关后解锁） ----
  const tHtml = TECH_KEYS.map(key=>{
    const u=UP[key], cur=G.save.up[key]||0, max=u.cost.length;
    const open=techUnlocked(key), full=cur>=max;
    const cost = full?0:Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
    const afford = (G.save.mat[u.mat]||0)>=cost;
    let desc='';
    if (key==='missileFast') desc = full
      ? '导弹冷却 '+u.cd[1]+'s · 连续快速发射（已满级）'
      : '导弹冷却 '+u.cd[0]+'s → '+u.cd[1]+'s · 一次研发即满级';
    if (key==='autoLoad')    desc = full
      ? '弹匣打空自动换弹 · 换弹速度 ×'+(1/u.reload[1]).toFixed(2)+'（已满级）'
      : '弹匣打空自动换弹 · 换弹速度 ×1 → ×'+(1/u.reload[1]).toFixed(2)+' · 一次研发即满级';
    const btnLabel = !open ? '🔒 通关第10关解锁' : full?'已满级' : (MAT_NAME[u.mat]+' '+cost);
    const btnOff = !open || full || !afford;
    return '<div class="upCard techCard'+(open?'':' locked')+'" style="border-left:3px solid '+(open?'#c77dff':'#4a4a5a')+'">'+
      '<div class="upTag" style="background:'+(open?'#c77dff':'#4a4a5a')+'">'+u.tag+'</div>'+
      '<div class="upBody"><div class="upName">'+u.label+' <em>Lv.'+cur+' / '+max+'</em>'+
        (open?'':' <em class="lk">未解锁</em>')+'</div>'+
      '<div class="upDesc">'+desc+'</div></div>'+
      '<button class="upBtn'+(btnOff?' off':'')+'" data-up="'+key+'" '+((!open||full)?'disabled':'')+'>'+btnLabel+'</button>'+
    '</div>';
  }).join('');

  $('upGrid').innerHTML = wHtml + gHtml + tHtml;
  const btns=$('upGrid').querySelectorAll('[data-up]');
  for (const b of btns) b.onclick=()=>buyUpgrade(b.getAttribute('data-up'));
  const wbtns=$('upGrid').querySelectorAll('[data-wpn]');
  for (const b of wbtns) b.onclick=()=>buyWeapon(b.getAttribute('data-wpn'));
}

function buyWeapon(key){
  const u=UP.weapons[key];
  if (!u){ toast('未知武器',1.2); return; }
  const cur=G.save.up.weapons[key]||0, max=u.cost.length;
  const unlocked = cur>0;
  const curW = G.save.up.weapon;

  // 已解锁 → 若是当前武器则升级，否则切换
  if (unlocked){
    if (curW===key){
      if (cur>=max){ toast('已满级',1.2); return; }
      const cost=Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
      if ((G.save.mat[u.mat]||0)<cost){ toast(MAT_NAME[u.mat]+'不足 · 需要 '+cost,1.6); return; }
      G.save.mat[u.mat]-=cost;
      G.save.up.weapons[key]=cur+1;
      saveGame();
      toast(u.label+' 升级 → Lv.'+(cur+1),1.5);
    } else {
      G.save.up.weapon=key;
      saveGame();
      toast('已切换武器：'+u.label,1.5);
    }
  } else {
    // 未解锁 → 解锁并切换
    const cost=Math.max(1,Math.round(u.unlock*CFG.SCALE.upgradeCost));
    if ((G.save.mat[u.mat]||0)<cost){ toast(MAT_NAME[u.mat]+'不足 · 需要 '+cost,1.6); return; }
    G.save.mat[u.mat]-=cost;
    G.save.up.weapons[key]=1;
    G.save.up.weapon=key;
    saveGame();
    toast('解锁并装备：'+u.label,1.6);
  }
  renderHangar();
}

function buyUpgrade(key){
  const u=UP[key], cur=G.save.up[key]||0;
  if (TECH_KEYS.includes(key) && !techUnlocked(key)){ toast('通关最后一关（第 10 关）后解锁研发',1.8); return; }
  if (cur>=u.cost.length){ toast('已满级',1.2); return; }
  const cost=Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
  if ((G.save.mat[u.mat]||0)<cost){ toast(MAT_NAME[u.mat]+'不足 · 需要 '+cost,1.6); return; }
  G.save.mat[u.mat]-=cost;
  G.save.up[key]=cur+1;
  saveGame();
  toast(u.label+' 升级 → Lv.'+(cur+1),1.5);
  renderHangar();
}

/* --- 主菜单 -------------------------------------------------------- */
/* 主菜单 = 游戏名称 + 背景故事（不再放武器库 / 关卡路线图） */
const MENU_LORE = '破晓苍穹 · 公元 2147 年：代号「苍穹」的无人作战军团撕裂全球防空网，蜂群无人机如潮水席卷地球，联合空军几近覆灭。'+
  '在指挥部废墟的阴影里，残存工程师拼凑出人类最后的希望——试验战机「苍穹之翼」。年轻飞行员凯尔推开座舱盖，'+
  '面对的不仅是弹幕洪流，更有各怀杀意的王牌：裂谷伏击者「剃刀-01」、风暴猎手「雷鸣之锤」、极夜刺客「幽灵-零号」、'+
  '云海守门人「堡垒意志·赫拉」，以及悬于平流层边缘、冷眼俯瞰众生的「神谕之穹」。没有援军，没有退路——'+
  '从太平洋晴空到太空边缘，每一次拉升，都是为人类夺回一片天。';
/* 主菜单分页：cover 封面启动页 / guide 介绍页 */
let menuPage='cover';
function setMenuPage(p){
  menuPage = (p==='guide') ? 'guide' : 'cover';
  const cov=$('menuCover'), gui=$('menuGuide');
  if (cov) cov.classList.toggle('on', menuPage==='cover');
  if (gui) gui.classList.toggle('on', menuPage==='guide');
}
function renderGuideWeapons(){
  const box=$('guideWeapons');
  if (!box) return;
  if (box.childElementCount) return;   // 只渲染一次
  box.innerHTML = UP.weaponOrder.map(k=>{
    const u=UP.weapons[k];
    return '<div class="gwCard" style="--wc:'+u.color+'">'+
      '<canvas class="gwIcon" width="76" height="76" data-w="'+k+'"></canvas>'+
      '<div class="gwInfo"><div class="gwName">'+u.tag+' · '+u.label+'</div>'+
      '<div class="gwFeat">'+(u.feat||'')+'</div></div></div>';
  }).join('');
  box.querySelectorAll('.gwIcon').forEach(cv=>{
    drawWeaponIcon(cv.getContext('2d'), cv.getAttribute('data-w'), UP.weapons[cv.getAttribute('data-w')].color);
  });
}
function renderMenu(){
  // 主页 = 封面页 + 介绍页；背景故事与武器介绍在此填充
  const lore = $('menuLore');
  if (lore) lore.textContent = MENU_LORE;
  renderGuideWeapons();
  $('menuStats').innerHTML =
    '<span>驾驶员 <b>Lv.'+playerLevel()+'</b></span>'+
    '<span>EXP <b>'+G.save.exp+'</b></span>'+
    '<span>最高通关 <b>第 '+G.save.best+' / 10 关</b></span>'+
    '<span>S 评价 <b>'+Object.values(G.save.ranks).filter(v=>v==='S').length+'</b></span>';
  $('btnContinue').style.display = G.save.best>0 ? '' : 'none';
  const bcTxt=$('btnContinueTxt');
  if (bcTxt) bcTxt.textContent = '继续第 '+Math.min(G.save.best+1,10)+' 关';
}

/* --- 武器库（独立界面） -------------------------------------------- */
function renderArsenal(){
  syncScreenBackdrops();
  $('arsLevel').textContent = '驾驶员 Lv.'+playerLevel()+' · EXP '+G.save.exp+' · 击落敌机收集材料，解锁 / 升级武器';
  $('arsMats').innerHTML = MAT_KEYS.map(k=>
    '<span class="mat"><i style="background:'+MAT_COLOR[k]+'"></i>'+MAT_NAME[k]+' <b>'+(G.save.mat[k]||0)+'</b></span>'
  ).join('');

  const curW = G.save.up.weapon;
  $('arsGrid').innerHTML = UP.weaponOrder.map(key=>{
    const u=UP.weapons[key], lv=G.save.up.weapons[key]||0, max=u.cost.length;
    const unlocked=lv>0, cur=curW===key, full=lv>=max;
    const cost = unlocked ? Math.max(1,Math.round(u.cost[lv]*CFG.SCALE.upgradeCost))
                          : Math.max(1,Math.round(u.unlock*CFG.SCALE.upgradeCost));
    const afford=(G.save.mat[u.mat]||0)>=cost;
    // 三条属性条（归一化到各自最大值，跨武器可比）
    const maxDmg=196, maxRate=27, maxMag=108;
    const cd=u.dmg[Math.max(0,lv-1)]||u.dmg[0];
    const cr=u.rate[Math.max(0,lv-1)]||u.rate[0];
    const cm=u.mag[Math.max(0,lv-1)]||u.mag[0];
    const starN=Math.min(8,Math.max(1,Math.ceil(lv||1)));
    const stars='★'.repeat(unlocked?starN:0)+'<i>★</i>'.repeat(8-(unlocked?starN:0));
    const bar=(label,val,maxv)=>'<div class="arsBar"><span class="lbl">'+label+'</span>'+
      '<div class="bar"><i style="width:'+Math.round(Math.min(1,val/maxv)*100)+'%"></i></div>'+
      '<span class="val">'+val+'</span></div>';
    // 按钮组：已解锁未满级的武器必须能「升级」，同时也能「装备」（两者不再互斥）
    let btn='';
    if (!unlocked){
      btn='<button class="arsBtn" data-ars="'+key+'"'+(afford?'':' disabled')+'>'+
          MAT_NAME[u.mat]+' '+cost+' · 解锁</button>';
    } else {
      const eqTag = (curW===key)
        ? '<span class="arsEqTag">'+(full?'已满级 · 使用中':'装备中')+'</span>'
        : '<button class="arsBtn equip" data-arseq="'+key+'">装备</button>';
      const upBtn = full ? ''
        : '<button class="arsBtn" data-ars="'+key+'"'+(afford?'':' disabled')+'>'+
          (afford?'升级':'')+' '+MAT_NAME[u.mat]+' '+cost+'</button>';
      btn='<span class="arsBtnGroup">'+eqTag+upBtn+'</span>';
    }
    return '<div class="arsCard'+(cur?' cur':'')+(unlocked?'':' locked')+'" style="--wc:'+u.color+'">'+
      '<div class="arsHead">'+
        '<div class="arsIcon"><canvas width="76" height="76" data-w="'+key+'"></canvas><span class="arsTag">'+u.tag+'</span></div>'+
        '<div class="arsTitle"><div class="arsName">'+u.label+'</div><div class="arsFeat">'+(u.feat||'')+'</div></div>'+
      '</div>'+
      '<div class="arsStars">'+(unlocked?stars:'<i>★</i>'.repeat(8))+'</div>'+
      '<div class="arsBars">'+bar('伤害',cd,maxDmg)+bar('射速',cr,maxRate)+bar('弹匣',cm,maxMag)+'</div>'+
      '<div class="arsFoot"><span class="arsLv">Lv.'+lv+' / '+max+'</span>'+btn+'</div>'+
    '</div>';
  }).join('');

  // ---- 舰体升级：导弹 / 引擎 / 护盾（与机库同一套数值与逻辑）----
  const secHtml = (title, sub) =>
    '<div class="arsSection"><b>'+title+'</b><span>'+sub+'</span></div>';

  const gearHtml = ['missile','engine','shield'].map(key=>{
    const u=UP[key], cur=G.save.up[key], max=u.cost.length, full=cur>=max;
    const cost = full?0:Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
    const afford = (G.save.mat[u.mat]||0)>=cost;
    let desc='', val='';
    if (key==='missile'){
      desc='伤害 '+u.dmg[cur-1]+' → '+(full?'—':u.dmg[cur])+' · 携带 '+u.ammo[cur-1]+' → '+(full?'—':u.ammo[cur]);
      val='伤害 '+(u.dmg[Math.max(0,cur-1)]||u.dmg[0]);
    }
    if (key==='engine'){
      desc='速度 ×'+u.speed[cur-1].toFixed(2)+' → '+(full?'—':'×'+u.speed[cur].toFixed(2))+' · 血量 +'+u.hp[cur-1]+' 点';
      val='速度 ×'+u.speed[Math.max(0,cur-1)].toFixed(2);
    }
    if (key==='shield'){
      desc='护盾 '+u.val[cur]+' 点 → '+(full?'—':u.val[cur+1]+' 点')+' · 回充 '+(full?'—':u.regen[cur+1]+'/s');
      val='护盾 '+u.val[cur]+' 点';
    }
    let btn;
    if (full) btn='<button class="arsBtn" disabled>已满级</button>';
    else btn='<button class="arsBtn" data-arsup="'+key+'"'+(afford?'':' disabled')+'>升级 '+MAT_NAME[u.mat]+' '+cost+'</button>';
    return '<div class="arsCard gearCard" style="--wc:#7dffb0">'+
      '<div class="arsHead">'+
        '<div class="arsIcon" style="--wc:#7dffb0"><span class="gearTag">'+u.tag+'</span></div>'+
        '<div class="arsTitle"><div class="arsName">'+u.label+'</div>'+
          '<div class="arsFeat">'+val+'</div></div>'+
      '</div>'+
      '<div class="arsFeat" style="white-space:normal;line-height:1.55;font-size:10px">'+desc+'</div>'+
      '<div class="arsFoot"><span class="arsLv">Lv.'+cur+' / '+max+'</span>'+btn+'</div>'+
    '</div>';
  }).join('');

  // ---- 科技研发（通关第 10 关后解锁）----
  const techHtml = TECH_KEYS.map(key=>{
    const u=UP[key], cur=G.save.up[key]||0, max=u.cost.length;
    const open=techUnlocked(key), full=cur>=max;
    const cost = full?0:Math.max(1,Math.round(u.cost[cur]*CFG.SCALE.upgradeCost));
    const afford=(G.save.mat[u.mat]||0)>=cost;
    let desc='';
    if (key==='missileFast') desc = full
      ? '导弹冷却 '+u.cd[1]+'s · 连续快速发射'
      : '导弹冷却 '+u.cd[0]+'s → '+u.cd[1]+'s · 一次研发即满级';
    if (key==='autoLoad') desc = full
      ? '弹匣打空自动换弹 · 换弹速度 ×'+(1/u.reload[1]).toFixed(2)
      : '弹匣打空自动换弹 · 换弹速度 ×1 → ×'+(1/u.reload[1]).toFixed(2);
    let btn;
    if (!open) btn='<button class="arsBtn" disabled>🔒 通关第10关解锁</button>';
    else if (full) btn='<button class="arsBtn" disabled>已满级</button>';
    else btn='<button class="arsBtn" data-arsup="'+key+'"'+(afford?'':' disabled')+'>'+MAT_NAME[u.mat]+' '+cost+'</button>';
    return '<div class="arsCard techCard2'+(open?'':' locked')+'" style="--wc:#c77dff">'+
      '<div class="arsHead">'+
        '<div class="arsIcon" style="--wc:#c77dff"><span class="gearTag">'+u.tag+'</span></div>'+
        '<div class="arsTitle"><div class="arsName">'+u.label+
          (open?'':' <em style="font:600 9px var(--mono);color:#ffb066;font-style:normal">未解锁</em>')+
        '</div><div class="arsFeat">Lv.'+cur+' / '+max+'</div></div>'+
      '</div>'+
      '<div class="arsFeat" style="white-space:normal;line-height:1.55;font-size:10px">'+desc+'</div>'+
      '<div class="arsFoot"><span class="arsLv">'+(open?'可研发':'未解锁')+'</span>'+btn+'</div>'+
    '</div>';
  }).join('');

  $('arsGrid').innerHTML += secHtml('舰体升级', '导弹 / 引擎 / 护盾 · 永久生效')
    + gearHtml + secHtml('科技研发', '通关第 10 关后解锁') + techHtml;

  // 绘制各武器专属图标，与战斗 HUD 徽章 / 介绍页保持同一套视觉
  $('arsGrid').querySelectorAll('.arsIcon canvas').forEach(cv=>{
    const k=cv.getAttribute('data-w');
    drawWeaponIcon(cv.getContext('2d'), k, UP.weapons[k].color);
  });
  $('arsGrid').querySelectorAll('[data-ars]').forEach(b=>b.onclick=()=>{
    buyWeapon(b.getAttribute('data-ars')); renderArsenal(); });
  $('arsGrid').querySelectorAll('[data-arseq]').forEach(b=>b.onclick=()=>{
    const k=b.getAttribute('data-arseq');
    G.save.up.weapon=k; saveGame(); toast('已装备：'+UP.weapons[k].label,1.3); renderArsenal(); });
  $('arsGrid').querySelectorAll('[data-arsup]').forEach(b=>b.onclick=()=>{
    buyUpgrade(b.getAttribute('data-arsup')); renderArsenal(); });
}

/* 统计某关的主要掉落材料：累加该关所有波次敌机的 drop，再加 Boss 掉落
 * drop 数组顺序 = [alloy, crystal, core, chip] */
function levelDrops(lv){
  const sum=[0,0,0,0];
  const add=(d)=>{ if(!d) return; for(let i=0;i<4;i++) sum[i]+=(d[i]||0); };
  for (const wave of (lv.waves||[])) for (const t of wave) add(ENEMY[t] && ENEMY[t].drop);
  if (lv.boss && BOSSES[lv.boss]) add(BOSSES[lv.boss].drop);
  // 生存模式会反复刷同样的波次，按 1.6 倍估算总产出
  if (lv.mode==='survive') for(let i=0;i<4;i++) sum[i]=Math.round(sum[i]*1.6);
  return sum;
}

/* 返回该关「特色掉落」1~2 种（带颜色），用于选关卡片提示。
 * 合金是所有敌机的通用产出，提示它没有区分度 —— 优先展示稀有材料
 * （晶体/核心/芯片）；该关确实没有稀有产出时才回退到合金。 */
function levelMainDrops(lv){
  const sum=levelDrops(lv);
  const rare=[1,2,3].filter(i=>sum[i]>0).sort((a,b)=>sum[b]-sum[a]);
  const picks = rare.length ? rare.slice(0,2) : [0];
  return picks.map(i=>({ key:MAT_KEYS[i], name:MAT_NAME[MAT_KEYS[i]],
                        color:MAT_COLOR[MAT_KEYS[i]], amount:sum[i] }));
}

function renderMap(){
  syncScreenBackdrops();
  const best=G.save.best;
  // 选关界面：仅已通关关卡可进入重刷材料；未通关关卡锁定
  const clearedCount = LEVELS.filter(l=>best>=l.id).length;
  $('mapProgress').textContent = '已通关 '+clearedCount+' / '+LEVELS.length+' 关 · 点击已通关关卡重刷';
  $('levelMap').innerHTML = LEVELS.map((lv,i)=>{
    const unlocked = best>=lv.id;           // 只开放已胜利的场景
    const rank=G.save.ranks[lv.id];
    const cleared = best>=lv.id;
    const isBoss = !!lv.boss;
    // 故事简介（截断到约 30 字，卡片下方展示）
    const storyShort = lv.story ? lv.story.length>34 ? lv.story.slice(0,34)+'…' : lv.story : '';
    // 敌人强度星级：第1关★ → 第10关★★★★★（随关卡递增）
    const stars = Math.min(5, 1 + Math.floor((lv.id-1)/2));
    const starHtml = '★'.repeat(stars) + '<span style="opacity:.25">'+'★'.repeat(5-stars)+'</span>';
    const diffLabel = lv.id<=2?'易':(lv.id<=4?'普通':(lv.id<=6?'较难':(lv.id<=8?'困难':'极难')));
    const diffColor = lv.id<=2?'#7dffb0':(lv.id<=4?'#ffd76a':(lv.id<=6?'#ffb066':(lv.id<=8?'#ff8a6a':'#ff5f7a')));
    return '<button class="lvCard'+(unlocked?'':' locked')+(cleared?' cleared':'')+(isBoss?' bossCard':'')+'" data-lv="'+i+'" '+
      (unlocked?'':'disabled')+' style="--accent:'+lv.accent+'">'+
      '<span class="lvNo">'+String(lv.id).padStart(2,'0')+'</span>'+
      '<span class="lvName">'+lv.name+'</span>'+
      '<span class="lvMeta">'+(lv.boss?'BOSS · ':'')+(rank?'评级 '+rank:lv.new)+'</span>'+
      '<span class="lvStars" style="color:'+diffColor+'">'+starHtml+
        ' <em style="font-style:normal;font-size:8.5px;color:'+diffColor+';opacity:.85">'+diffLabel+'</em></span>'+
      '<span class="lvDrops"><i>主要掉落</i>'+levelMainDrops(lv).map(d=>
        '<em style="--mc:'+d.color+'">'+d.name+'</em>').join('')+'</span>'+
      (storyShort?'<span class="lvStory">'+storyShort+'</span>':'')+
      (isBoss?'<span class="lvBossTag">BOSS</span>':'')+
      (cleared?'<span class="lvTick">✓</span>':'')+
    '</button>';
  }).join('');
  const cards=$('levelMap').querySelectorAll('[data-lv]');
  for (const c of cards) c.onclick=()=>startRun(parseInt(c.getAttribute('data-lv'),10));
}

/* --- HUD ----------------------------------------------------------- */
let lastModeStr='';
function updateHUD(){
  if (G.phase!=='playing' || !player || !G.run) return;
  const lv=LEVELS[G.levelIndex], r=G.run, p=player;
  $('hudLevel').textContent='第 '+lv.id+' 关 · '+lv.name;
  $('hudEnv').textContent=lv.env+'  |  新要素：'+lv.new;
  $('hudWave').textContent = lv.mode==='survive'
    ? '生存剩余 '+Math.max(0,Math.ceil(lv.duration-r.surviveT))+' 秒'
    : '波次 '+Math.min(r.waveIndex,lv.waves.length)+' / '+lv.waves.length+(lv.boss?' + BOSS':'');
  $('hudKills').textContent='击落 '+r.kills;
  $('hudTime').textContent=fmtTime(r.elapsed);
  $('hudMats').textContent='合金 '+(G.save.mat.alloy||0)+' · 晶体 '+(G.save.mat.crystal||0)+' · 核心 '+(G.save.mat.core||0);

  // 点数制 HP：文字 / 血条 / 心形必须用同一个整数值，
  // 否则出现「文字 2/3 但血条 41.7%」这类互相矛盾的显示 bug。
  const shownHp = clamp(Math.ceil(p.hp - 1e-6), 0, p.maxHp);
  $('hpFill').style.width=(100*shownHp/p.maxHp)+'%';
  $('hpText').textContent=shownHp+' / '+p.maxHp;
  const hearts = '♥'.repeat(shownHp) + '♡'.repeat(Math.max(0,p.maxHp-shownHp));
  const he=$('hpHearts');
  if (he && he.textContent!==hearts) he.textContent=hearts;
  $('shRow').style.display=p.maxShield>0?'':'none';
  if (p.maxShield>0) $('shFill').style.width=(100*clamp(p.shield/p.maxShield,0,1))+'%';

  $('ammoText').textContent=p.mag+' / '+p.magSize;
  $('ammoFill').style.width=(100*p.mag/p.magSize)+'%';
  $('ammoReload').style.display=p.reloading?'flex':'none';
  if (p.reloading){
    const total=Math.max(0.6,CFG.baseReload-0.05*(p.weaponLv-1));
    $('reloadFill').style.width=clamp(100*(1-p.reloadT/total),0,100)+'%';
  }
  $('mslText').textContent=p.missiles+' / '+p.missileMax;
  $('mslFill').style.width=(100*(1-clamp(p.missileCd/CFG.missileCd,0,1)))+'%';
  $('mslRow').classList.toggle('empty',p.missiles<=0);

  const wcfg = UP.weapons[p.weapon] || UP.weapons.bullet;
  const wpnName = wcfg.label;
  const wpnColor = wcfg.color || '#cdefff';
  const wpnFeat = wcfg.feat || '';
  const wpnLv = p.weaponLv || 1;
  // 武器专属徽章：标签字 + 名称 + 等级 + 图标，颜色随武器切换
  const badge=$('wpBadge');
  if (badge){
    badge.style.setProperty('--wc', wpnColor);
    $('wpTag').textContent = wcfg.tag || '·';
    $('wpName').textContent = wpnName;
    $('wpLv').textContent = 'Lv.'+wpnLv;
    $('wpFeat').textContent = wpnFeat;
    const icon=$('wpIcon');
    if (icon && icon._drawnWeapon!==p.weapon){
      drawWeaponIcon(icon.getContext('2d'), p.weapon, wpnColor);
      icon._drawnWeapon=p.weapon;
    }
  }
  $('ammoFill').style.background='linear-gradient(90deg,'+wpnColor+',#ffffff)';
  const ms='<b>'+(G.aimMode==='auto'?'自动锁定':'鼠标瞄准')+'</b>'+
    '<i class="sep"></i>'+
    '<span class="hk">[1-9/Q]<em>切武器</em></span>'+
    '<span class="hk">[T]<em>切瞄准</em></span>'+
    '<span class="hk">[左键]<em>射击</em></span>'+
    '<span class="hk">[右键]<em>导弹</em></span>'+
    '<span class="hk">[R]<em>换弹</em></span>';
  if (ms!==lastModeStr){ $('hudMode').innerHTML=ms; lastModeStr=ms; }
}

function updateToast(dt){
  if (G.toastT>0){
    G.toastT-=dt;
    const el=$('toast');
    if (el.textContent!==G.toastMsg) el.textContent=G.toastMsg;
    el.classList.add('on');
    el.style.opacity=String(clamp(G.toastT*2,0,1));
  } else {
    $('toast').classList.remove('on');
  }
}

/* --- 主循环 -------------------------------------------------------- */
function stepLogic(dt){
  G.t += dt;
  G.shake = Math.max(0,G.shake-dt*22);
  G.flash = Math.max(0,G.flash-dt*1.4);
  updateBackdrop(dt);
  if (G.phase==='playing' && !G.paused){
    G.run.elapsed += dt;
    updatePlayer(dt);
    updateEnemies(dt);
    updateObstacles(dt);
    updateMineProximity();
    updateBullets(dt);
    updateEnemyBullets(dt);
    updateMissiles(dt);
    updatePickups(dt);
    updateParticles(dt);
    checkProgress(dt);
    updateHUD();
    updateMusic();
  } else {
    updateParticles(dt*0.4);
    updateMusic();
  }
  updateToast(dt);
}

function tick(dt){
  stepLogic(dt);
  render();
  if (G.phase==='menu') drawMenuHero();      // 主菜单 SW-X1 战机资料卡大图
  if (G.phase==='intro') drawIntroScene();   // 开场界面播放关卡场景插图
}

function loop(ts){
  rafId = requestAnimationFrame(loop);
  if (G.chartHold) return;      // 对照表截图模式下冻结画面
  if (!lastTs) lastTs=ts;
  const dt = Math.min(0.033, (ts-lastTs)/1000);
  lastTs=ts;
  tick(dt);
}

/* --- UI 绑定 ------------------------------------------------------- */
function bindUI(){
  $('btnStart').onclick    = ()=>startRun(0);
  $('btnContinue').onclick = ()=>startRun(Math.min(G.save.best,LEVELS.length-1));
  // 主菜单分页切换
  const bGuide=$('btnToGuide'), bGuideBack=$('btnGuideBack');
  if (bGuide) bGuide.onclick=()=>{ sfx('ui'); setMenuPage('guide'); };
  if (bGuideBack) bGuideBack.onclick =()=>{ sfx('ui'); setMenuPage('cover'); };
  const bGStart=$('btnGuideStart');
  if (bGStart) bGStart.onclick=()=>startRun(0);
  const bGArs=$('btnGuideArsenal');
  if (bGArs) bGArs.onclick=()=>{ sfx('ui'); setMenuPage('cover'); $('btnArsenal').click(); };
  // 开场界面：出击 / 返回；点击任意处或按 Enter 也可出击
  const bGo=$('btnIntroGo');
  if (bGo) bGo.onclick=(e)=>{ e.stopPropagation(); beginRun(G.introLv); };
  const bBack=$('btnIntroBack');
  if (bBack) bBack.onclick=(e)=>{ e.stopPropagation(); sfx('ui'); setPhase('menu'); renderMenu(); };
  const scrIntro=$('screen-intro');
  if (scrIntro) scrIntro.onclick=()=>{ if (G.phase==='intro') beginRun(G.introLv); };
  // 武器库：可从主菜单或开场界面进入（开场可挑默认武器）
  function openArsenal(from){
    ensureAudio(); sfx('ui');
    G.arsenalFrom = from||'menu';
    const back=$('btnArsenalMenu');
    if (back) back.textContent = G.arsenalFrom==='intro' ? '← 返回关卡准备' : '返回主菜单';
    setPhase('arsenal'); renderArsenal();
  }
  const bAr=$('btnArsenal');
  if (bAr) bAr.onclick=()=>openArsenal('menu');
  const bIA=$('btnIntroArsenal');
  if (bIA) bIA.onclick=(e)=>{ e.stopPropagation(); openArsenal('intro'); };
  const bArm=$('btnArsenalMenu');
  if (bArm) bArm.onclick=()=>{
    sfx('ui');
    if (G.arsenalFrom==='intro'){ showIntro(G.introLv); }
    else { setPhase('menu'); renderMenu(); }
  };
  $('btnReset').onclick    = ()=>{
    if (window.confirm('确定重置存档？等级、材料、升级与通关记录都会清空。')){
      try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
      G.save=defaultSave(); saveGame(); renderMenu(); toast('存档已重置',1.5);
    }
  };
  $('btnResume').onclick   = ()=>togglePause();
  $('btnRestart').onclick  = ()=>startRun(G.levelIndex);
  $('btnQuit').onclick     = ()=>{ G.paused=false; setPhase('menu'); renderMenu(); };

  $('btnToHangar').onclick = ()=>{ setPhase('hangar'); renderHangar(); };
  $('btnRetry').onclick    = ()=>startRun(G.levelIndex);
  // 选关：主菜单 / 失败结算均可进入，只列出已通关关卡供重刷材料
  function openMap(){ sfx('ui'); setPhase('map'); renderMap(); }
  const bm=$('btnMap');       if (bm) bm.onclick=openMap;
  const brm=$('btnResultMap'); if (brm) brm.onclick=openMap;
  const bmb=$('btnMapBack');  if (bmb) bmb.onclick=()=>{ sfx('ui'); setPhase('menu'); renderMenu(); };
  $('btnResultMenu').onclick = ()=>{ setPhase('menu'); renderMenu(); };

  $('btnNext').onclick     = ()=>{
    if (G.levelIndex+1>=LEVELS.length){ renderEnd(); setPhase('end'); }
    else startRun(G.levelIndex+1);
  };
  $('btnReplay').onclick   = ()=>startRun(G.levelIndex);
  $('btnHangarMenu').onclick=()=>{ setPhase('menu'); renderMenu(); };
  const beEndH=$('btnEndHangar');
  if (beEndH) beEndH.onclick=()=>{ sfx('ui'); setPhase('hangar'); renderHangar(); };
  $('btnEndMenu').onclick  = ()=>{ setPhase('menu'); renderMenu(); };

  const ba=$('btnAudio');
  if (ba) ba.onclick=()=>{ toggleMute(); toast(AUDIO.muted?'音乐与音效已关闭':'音乐与音效已开启',1.3); sfx('ui'); };

  // 音量滑块：实时调整背景音乐 / 音效并持久化
  const mv=$('musicVol');
  if (mv) mv.oninput=()=>setMusicVol(mv.value/100);
  const sv=$('sfxVol');
  if (sv) sv.oninput=()=>setSfxVol(sv.value/100);
  syncAudioUI();
}

/* --- 调试钩子（自动化验证用，不影响正常游玩） ------------------------ */
function exposeDebug(){
  window.SkyWing2D = {
    /* 美术导出钩子：把某个单位的贴图按真实渲染管线画到任意 context 上。
     * 敌机贴图是矢量绘制（drawPlane + drawEnemyDetail），不是图片资源，
     * 外部工具（图鉴/贴图导出脚本）需要通过这里拿到绘制能力。
     *   opt: { g, shape, edge, boss, bossType, alpha, glow } */
    drawPlane(x,y,angle,r,color,opt){ return drawPlane(x,y,angle,r,color,opt); },
    /* 类型表快照（只读用途），方便外部脚本枚举全部敌机 */
    catalog(){
      const e={}; for (const k of Object.keys(ENEMY)) e[k]=Object.assign({},ENEMY[k],{isBoss:false});
      const b={}; for (const k of Object.keys(BOSSES)) b[k]=Object.assign({},BOSSES[k],{isBoss:true,shape:'boss'});
      return { enemies:e, bosses:b };
    },
    state(){
      const p=player, r=G.run;
      return {
        phase:G.phase, paused:G.paused,
        level:G.levelIndex+1, levelName:LEVELS[G.levelIndex].name,
        hp:p?Math.round(p.hp):0, maxHp:p?p.maxHp:0,
        mag:p?p.mag:0, magSize:p?p.magSize:0, reloading:p?p.reloading:false,
        missiles:p?p.missiles:0, missileCd:p?+p.missileCd.toFixed(2):0,
        enemies:enemies.filter(e=>!e.dead&&e.hp>0).length,
        bullets:bullets.length, eBullets:eBullets.length, missilesInAir:missiles.length,
        pickups:pickups.length,
        kills:r?r.kills:0, elapsed:r?+r.elapsed.toFixed(1):0,
        wave:r?r.waveIndex:0, bossSpawned:r?r.bossSpawned:false,
        result:r?r.result:null,
        exp:G.save.exp, mat:Object.assign({},G.save.mat), up:Object.assign({},G.save.up),
        weapon:p?p.weapon:(G.save.up.weapon||'bullet'), weaponLv:p?p.weaponLv:(G.save.up.weapons[G.save.up.weapon]||1),
        best:G.save.best, ranks:Object.assign({},G.save.ranks),
        aimMode:G.aimMode, autoFire:G.autoFire,
      };
    },
    levels(){ return LEVELS.map(l=>({ id:l.id, name:l.name, boss:l.boss, mode:l.mode, waves:l.waves.length, obs:l.obs })); },
    intro(i){ startRun(i===undefined?0:i); },   // 自动化验证：直接进入指定关卡开场准备
    visualInfo(){ return { hero:false,               // 主界面资料卡已按需求移除
      combatLevels:Object.keys(INTRO_COMBAT).length,
      menuCover:!!document.getElementById('menuCover') }; },  // 自动化验证：科幻视觉组件
    menuUI(){ return { page:(typeof menuPage!=='undefined'?menuPage:'cover'),
      cover:!!document.getElementById('menuCover'),
      guide:!!document.getElementById('menuGuide'),
      guideWeapons:document.querySelectorAll('#guideWeapons .gwCard').length }; },
    /* 自动化验证：敌机/障碍物美术增强是否加载（覆盖基础版） */
    artInfo(){
      const eSrc=drawEnemyDetail.toString(), oSrc=drawObstacles.toString();
      return {
        enemyArt: eSrc.includes('artGlow') && eSrc.includes('artHexPath'),
        obstacleArt: oSrc.includes('蜂窝网格') && oSrc.includes('漩涡旋臂'),
        enemyShapes:['arrow','diamond','twin','block','dart','bomber','hex','shark','ghost','boss']
          .filter(s=>eSrc.includes("'"+s+"'")).length,
        obstacleKinds:['rock','debris','tower','crystal','mine','barrier','satellite','nebula','bunker']
          .filter(k=>oSrc.includes("'"+k+"'")).length
      };
    },
    fxData(){ return fx.map(f=>({ kind:f.kind, x:+f.x.toFixed(0), y:+f.y.toFixed(0) })); },
    /* 自动化验证：玩家护盾状态 + 护盾环是否应绘制 */
    shieldUI(){
      const p=player;
      if (!p) return { alive:false };
      // 采样前强制重绘一次「无抖动」画面：
      // render() 在 G.shake>0 时会整体平移画面，而这里按未偏移的 p.x/p.y 采样，
      // 不先归零就会读到空像素（表现为金色环"消失"的假失败）。
      G.shake=0; G.flash=0;
      try { render(); } catch(e) {}
      // 采样玩家外圈(p.r+9)像素，判断是否有金色护盾环
      const cv=document.getElementById('game'), g=cv.getContext('2d');
      const R=(p.r+9)*(viewScale||1), px=p.x*(viewScale||1), py=p.y*(viewScale||1);
      let gold=0;
      for (let i=0;i<72;i++){
        const a=i/72*Math.PI*2;
        const x=Math.round(px+Math.cos(a)*R), y=Math.round(py+Math.sin(a)*R);
        if (x<0||y<0||x>=cv.width||y>=cv.height) continue;
        const d=g.getImageData(x,y,1,1).data;
        if (d[0]>150 && d[1]>110 && d[2]<130) gold++;   // 金色像素
      }
      return { alive:true, shield:p.shield, maxShield:p.maxShield, goldPixels:gold,
               ringShouldShow:p.shield>0 };
    },
    /* 测试用：直接对玩家造成伤害（验证血量显示一致性） */
    hurt(v){ if(player) player.invuln=0; hurtPlayer(v); updateHUD();
             return player?{hp:player.hp,maxHp:player.maxHp}:null; },
    /* 测试用：读取当前血量与 HUD 文案 */
    hpUI(){
      if (!player) return null;
      return { hp:player.hp, maxHp:player.maxHp,
               hudText:document.getElementById('hpText').textContent,
               hudWidth:document.getElementById('hpFill').style.width,
               hearts:(document.getElementById('hpHearts')||{}).textContent||null };
    },
    setShield(v){
      if (player){ player.shield=v; player.maxShield=Math.max(player.maxShield||0,v); updateHUD(); }
      return player?player.shield:0;
    },
    /* 自动化验证：5 个 Boss 是否各有专属 UI 绘制分支 */
    bossUI(){
      const src=drawEnemyDetail.toString();
      const types=['gunboat','heavyboss','phantom','fortress','citadel'];
      return { total:types.length,
               distinct:types.filter(t=>src.includes("bossType==='"+t+"'")).length,
               keys:types };
    },
    damageTest(){ // 自动化验证：生成一个敌机并造成伤害，返回特效数量
      spawnEnemy('light',0,1);
      const e=enemies[enemies.length-1]; e.spawnT=0; e.hp=9999; e.maxHp=9999;
      const before=fx.length;
      damageEnemy(e, 5, false);
      spawnEnemy('scout',0,1);
      const e2=enemies[enemies.length-1]; e2.spawnT=0; e2.hp=1;
      damageEnemy(e2, 50, true);
      return { after:fx.length, added:fx.length-before,
               kinds:fx.map(f=>f.kind) };
    },
    weaponUI(){
      // 自动化验证：当前武器徽章的标签/名称/等级/颜色/弹匣条色
      const badge=$('wpBadge');
      if (!badge) return null;
      return { tag:$('wpTag').textContent, name:$('wpName').textContent,
        lv:$('wpLv').textContent, feat:$('wpFeat').textContent,
        color:badge.style.getPropertyValue('--wc'),
        ammoBg:$('ammoFill').style.background,
        drawn:document.getElementById('wpIcon')._drawnWeapon||null };
    },
    start(i){ beginRun(i===undefined?0:i); },   // 自动化验证：跳过开场直接进战斗
    setLevel(i){ beginRun(i); },
    toMenu(){ G.chartHold=false; setPhase('menu'); renderMenu(); },  // 自动化验证：回到主菜单（并解除图鉴冻结）
    setBest(n){ G.save.best=n; saveGame(); },          // 自动化验证：设置通关进度
    leadAngle(ey,vx){                                   // 自动化验证：预判角 vs 直线角
      const fake={ x:640, y:200, vx:vx||0, vy:0 };
      const e={ x:640, y:ey, r:24 };
      return { moving:+predictAim(e.x,e.y,fake,250).toFixed(4),
               still:+predictAim(e.x,e.y,Object.assign({},fake,{vx:0,vy:0}),250).toFixed(4) };
    },
    killAll(){ for (const e of enemies) if (!e.dead && e.hp>0) killEnemy(e); },
    killBoss(type){                         // 测试用：生成并击坠指定 Boss
      const b = spawnBoss(type || (LEVELS[G.levelIndex]||{}).boss || 'citadel');
      b.spawnT = 0;
      killEnemy(b);
      return (G.save.mat.chip)||0;
    },
    give(kind,n){ G.save.mat[kind]=(G.save.mat[kind]||0)+n; saveGame(); },
    god(v){ G.god = v!==false; },
    setAim(m){ G.aimMode=m; updateHUD(); },
    setAutoFire(v){ fireHeld = !!v; },   // 兼容验证脚本：等效于按住/松开左键
    setWeapon(w){
      // 测试用：直接切换武器（不校验材料），并同步弹匣
      if (UP.weapons[w]){
        G.save.up.weapon=w;
        if (player){
          const wcfg=UP.weapons[w], lv=G.save.up.weapons[w]||1;
          player.weapon=w; player.weaponLv=lv;
          player.magSize=wcfg.mag?wcfg.mag[clamp(lv-1,0,wcfg.mag.length-1)]:CFG.baseMag;
          player.mag=player.magSize; player.reloading=false; player.reloadT=0;
        }
        saveGame();
      }
    },
    reload(){ startReload(); },   // 测试用：手动换弹
    buy(key){ buyUpgrade(key); }, // 测试用：购买/研发升级
    emptyMag(){ if (player){ player.mag=0; player._emptyToast=false; } },  // 测试用：清空弹匣
    weaponKeys(){ return UP.weaponOrder.slice(); },  // 测试用：当前武器列表
    openMap(){ setPhase('map'); renderMap(); },      // 测试用：打开选关界面
    renderArsenal(){ renderArsenal(); },            // 测试用：刷新武器库 UI
    renderEnd(){ renderEnd(); setPhase('end'); },   // 测试用：展示全通关界面
    arsenalFrom(){ return G.arsenalFrom; },         // 测试用：武器库来源
    weaponCfg(){ return Object.keys(UP.weapons).reduce((m,k)=>{ const u=UP.weapons[k];
      m[k]={ maxLv:u.cost.length, dmg:u.dmg.slice(), rate:u.rate.slice(), mag:u.mag.slice() }; return m; },{}); },
    cycleWeapon(){ cycleWeapon(1); },   // 测试用：Q 循环切换
    selectWeaponByIndex(i){ selectWeaponByIndex(i); },   // 测试用：数字键
    giveWeapon(w,n){
      // 测试用：解锁武器并设等级
      if (UP.weapons[w]){ G.save.up.weapons[w]=(n||1); saveGame(); }
    },
    bullets(){ return bullets.map(b=>({ kind:b.kind||'bullet', x:+b.x.toFixed(0), y:+b.y.toFixed(0), pen:b.pen, w:b.w||0, bounces:b.bounces, bounced:b.bounced||0 })); },
    /* 测试用：返回敌弹原始对象的关键标记（含穿透/追踪等） */
    /* 测试用：检测是否只有一层音乐（内嵌 MP3 在播、合成器停止） */
    /* 测试用：返回当前 Boss 的关键状态（阶段/弹数/配置） */
    bossInfo(){
      const b=enemies.find(e=>e.isBoss && !e.dead);
      if (!b) return null;
      return { type:b.type, phase:b.phase, hp:Math.round(b.hp), maxHp:b.maxHp,
               fire:b.cfg.fire, dmg:b.cfg.dmg, enraged:b.enraged,
               volleyCount:b.volleyCount||0 };
    },
    /* 测试用：简易闪避 AI —— 评估「会躲的玩家」能活多久。
     * 思路：把周围威胁（子弹/激光/敌机）按「危险度 = 1/距离」累加，
     * 在 16 个方向 × 3 档力度里选危险度最低的一档，模拟人类走位。 */
    botStep(dt){
      const p=player; if (!p) return;
      const dirs=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
      let best=null, bestScore=-1e18;
      const R=260;
      for (let di=0; di<dirs.length; di++){
        for (const pow of [1, 0.6]){
          const nx = clamp(p.x + dirs[di][0]*CFG.playerSpeed*pow*dt*12, 34, W-34);
          const ny = clamp(p.y + dirs[di][1]*CFG.playerSpeed*pow*dt*12, 44, H-34);
          let danger=0;
          for (const b of eBullets){
            if (b.warnT>0) continue;                 // 预警态不危险
            // 预测 0.45 秒后的位置，看是否逼近该点
            const fx=b.x+(b.vx||0)*0.45, fy=b.y+(b.vy||0)*0.45;
            const d1=Math.hypot(b.x-nx,b.y-ny), d2=Math.hypot(fx-nx,fy-ny);
            const d=Math.min(d1,d2);
            if (d<R) danger += (R-d)/R * (d<R*0.45?3.2:1);
          }
          // 远离屏幕下边缘（避免被压迫）
          danger += Math.abs(ny-H*0.62)/H*0.7;
          // 轻微回到下方中部，防止被逼到角落
          danger += Math.hypot(nx-W/2, ny-H*0.72)/W*0.35;
          const score = -danger;
          if (score>bestScore){ bestScore=score; best={nx,ny}; }
        }
      }
      if (best){
        p.x=best.nx; p.y=best.ny;
        p.vx=(best.nx-p.x)/Math.max(dt,1e-6);
      }
    },
    /* 测试用：设置 Boss 阶段 */
    setBossPhase(p){
      const b=enemies.find(e=>e.isBoss && !e.dead);
      if (!b) return false;
      b.phase=p; return true;
    },
    /* 测试用：锁定 Boss 血量到指定比例（便于单独测试某个阶段） */
    setBossHpFrac(f){
      const b=enemies.find(e=>e.isBoss && !e.dead);
      if (!b) return false;
      b.hp = Math.max(1, b.maxHp*f); return true;
    },
    /* 测试用：返回舰体升级的实际显示成本曲线（已按 SCALE 缩放） */
    upgradeCosts(){
      const S=CFG.SCALE.upgradeCost, out={};
      for (const k of ['missile','engine','shield']){
        const u=UP[k];
        const start = (k==='shield')?0:1;   // 导弹/引擎初始 Lv.1，护盾初始 Lv.0
        const shown=[];
        for (let cur=start; cur<u.cost.length; cur++)
          shown.push(Math.max(1,Math.round(u.cost[cur]*S)));
        out[k]=shown;
      }
      return out;
    },
    /* 测试用：测单帧 HUD 更新耗时（DOM 写入开销） */
    measureHUD(times){
      const n=times||120;
      updateHUD();
      const t0=performance.now();
      for (let i=0;i<n;i++) updateHUD();
      return { perHUD:+((performance.now()-t0)/n).toFixed(3), samples:n };
    },
    /* 测试用：测单帧逻辑更新耗时 */
    measureStep(times){
      const n=times||120;
      stepLogic(1/60);                 // 预热
      const t0=performance.now();
      for (let i=0;i<n;i++) stepLogic(1/60);
      return { perStep:+((performance.now()-t0)/n).toFixed(3), samples:n };
    },
    /* 测试用：直接测单帧 render 耗时（绕开 rAF 时序噪声） */
    measureRender(times){
      const n=times||120;
      render();                       // 预热一次（首次含样式/字体解析）
      const t0=performance.now();
      for (let i=0;i<n;i++) render();
      const per=(performance.now()-t0)/n;
      return { perFrame:+per.toFixed(3), samples:n };
    },
    /* 测试用：连续生成多个同类敌机（不清场），返回其位置，用于检查重叠 */
    spawnMany(type, count){
      const n=count||1;
      const before=enemies.length;
      for (let i=0;i<n;i++) spawnEnemy(type, i, n);
      return enemies.slice(before).map(e=>({ type:e.type, x:Math.round(e.x), y:Math.round(e.y), r:e.r }));
    },
    /* 测试用：当前所有存活敌机的位置 */
    enemyPositions(){
      return enemies.filter(e=>!e.dead&&e.hp>0)
        .map(e=>({ type:e.type, x:Math.round(e.x), y:Math.round(e.y), r:e.r }));
    },
    /* 测试用：把玩家钉在指定坐标（模拟「躲在角落」逼敌机贴边），每帧步进前调用 */
    pinPlayer(x,y){ _pinForTest = { x: x===undefined?W*0.5:x, y: y===undefined?H*0.7:y }; return true; },
    unpinPlayer(){ _pinForTest = null; setDbg(null,null); return true; },
    /* 测试用：逐帧记录「撞边事件」明细，用于定位是哪个力把敌机顶回边缘。
     * 每帧 step 后对比每只敌机的 bounceN，新增即记一条。
     * 记录内容：撞边前位置/速度/离边距离、撞边后速度、当前 AI 阶段（离场期剩余/
     * 离玩家距离/是否在角落区间），便于判断是"追踪把机体顶回去"还是"掩体推回去"。 */
    traceBounces(seconds){
      const secs = seconds||8, dt=1/60, out=[];
      const last = new Map();
      for (let k=0;k<secs*60;k++){
        // 记录撞边前的状态
        const pre = new Map();
        for (const e of enemies){
          if (e.dead||e.isBoss||e.hp<=0) continue;
          if (e.cfg.ai==='bomber') continue;
          pre.set(e, {x:e.x, y:e.y, vx:e.vx, vy:e.vy, bn:e.bounceN||0, bt:e.bounceT||0,
                      ang:e.angle, nearP:player?Math.hypot(e.x-player.x,e.y-player.y):-1});
        }
        stepLogic(dt);
        for (const [e,s] of pre){
          if (e.dead||e.hp<=0) continue;
          const bn = e.bounceN||0;
          if (bn > s.bn){
            out.push({
              type:e.type, ai:e.cfg.ai, atk:e.cfg.atk,
              f:k,
              preX:+s.x.toFixed(1), preY:+s.y.toFixed(1),
              preVx:+s.vx.toFixed(1), preVy:+s.vy.toFixed(1),
              postVx:+e.vx.toFixed(1), postVy:+e.vy.toFixed(1),
              preBounceT:+s.bt.toFixed(2),
              preNearP:+s.nearP.toFixed(0),
              // 撞边前的离边距离（越小说明越贴着边）
              preEdge: +Math.min(s.x-e.r, W-s.x-e.r, s.y-e.r, H-s.y-e.r).toFixed(1),
              bounceT: +(e.bounceT||0).toFixed(2),
            });
          }
        }
      }
      return out;
    },
    /* 测试用：只步进逻辑（不渲染），用于逐帧采样 */
    step(dt){ stepLogic(dt===undefined?1/60:dt); },
    /* 测试用：返回存活敌机的真实对象引用（保留个体身份，便于轨迹跟踪） */
    enemyList(){ return enemies.filter(e=>!e.dead && e.hp>0); },
    /* 测试用：返回某个体（按类型+最近坐标匹配）的转向诊断量 */
    dbgOf(type,x,y){
      let best=null,bd=1e9;
      for (const e of enemies){
        if (e.dead||e.hp<=0) continue;
        const d=Math.hypot(e.x-x,e.y-y);
        if (d<bd){bd=d;best=e;}
      }
      if (!best) return null;
      const tx=player?player.x:W/2, ty=player?player.y:H/2;
      const d=Math.hypot(tx-best.x,ty-best.y)||1;
      let mx=(tx-best.x)/d, my=(ty-best.y)/d;
      const before=[mx,my];
      const st=steerAroundObstacles(best,mx,my);
      const want=Math.atan2(st[1],st[0]);
      return { type:best.type, x:+best.x.toFixed(1), y:+best.y.toFixed(1),
        vx:+best.vx.toFixed(2), vy:+best.vy.toFixed(2),
        speed:+Math.hypot(best.vx,best.vy).toFixed(2),
        angle:+best.angle.toFixed(3),
        bounceT:+(best.bounceT||0).toFixed(2),
        bounceN:best.bounceN||0,
        spawnT:+best.spawnT.toFixed(2), stagePause:+(best.stagePause||0).toFixed(2),
        ai:best.cfg&&best.cfg.ai, atk:best.cfg&&best.cfg.atk,
        cfgSpeed:best.cfg&&best.cfg.speed,
        // 期望方向（含边界力→归一化→绕掩体），以及角度差
        want:+want.toFixed(3),
        dAng:+Math.abs(normAngle(want-best.angle)).toFixed(3),
        turnRate:+((best.cfg?best.cfg.turn:1)*(1+(G.levelIndex||0)*0.02)).toFixed(2),
        dirBefore:[+before[0].toFixed(2),+before[1].toFixed(2)],
        stVec:[+st[0].toFixed(2),+st[1].toFixed(2)],
      };
    },
    /* 测试用：逐帧记录所有敌机轨迹（含未贴边/已贴边），用于分析运动质量。
     * 实现：每帧 stepLogic 后直接从 enemies 数组采集，不依赖引擎内部钩子。 */
    traceEnemies(seconds){
      const secs=seconds||6, dt=1/60, frames=[];
      for (let k=0;k<secs*60;k++){
        stepLogic(dt);
        for (const e of enemies){
          if (e.dead || e.isBoss || e.hp<=0) continue;
          frames.push({ type:e.type,
            x:+e.x.toFixed(1), y:+e.y.toFixed(1), vx:+e.vx.toFixed(1), vy:+e.vy.toFixed(1), r:e.r });
        }
      }
      return frames;
    },
    /* 测试用：采样敌机位置若干秒，统计「贴边反复横跳」指标。
     * 判定：敌机在某一边界附近（距边界 < 60px）连续出现，
     * 且水平/垂直速度方向反复翻转 → 视为 jitter。 */
    edgeJitterTest(seconds, pinFn){
      const secs = seconds||6;
      const dt = 1/60;
      /* 每帧对「同屏所有敌机」做一次位置散布检查：
       * jitter 的定义是「同一个体在贴边处原地来回」，所以这里统计
       * 个体在一段窗口内的路径自相交次数 / 平均位移，跨敌机可复用。
       * 另外统计「贴边比例」与「贴边时的位移量」。 */
      const tracks = new Map();        // e -> array of {x,y}
      for (let k=0;k<secs*60;k++){
        stepLogic(dt);
        for (const e of enemies){
          if (e.dead || e.isBoss || e.hp<=0) continue;
          let arr = tracks.get(e);
          if (!arr){ arr=[]; tracks.set(e,arr); }
          const nearL = e.x-e.r<60, nearR = W-e.x-e.r<60, nearT = e.y-e.r<60, nearB = H-e.y-e.r<60;
          arr.push({ x:e.x, y:e.y, near:(nearL||nearR||nearT||nearB), vx:e.vx, vy:e.vy, type:e.type });
        }
      }
      let maxFlips=0, worst=null, totalNear=0, totalFrames=0, trapped=0;
      for (const [e,arr] of tracks){
        if (arr.length<20) continue;
        totalFrames += arr.length;
        let signX=0, signY=0, flips=0, near=0;
        for (const f of arr){
          if (!f.near) { signX=0; signY=0; continue; }
          near++;
          const sx = f.vx>6 ? 1 : (f.vx<-6 ? -1 : 0);
          const sy = f.vy>6 ? 1 : (f.vy<-6 ? -1 : 0);
          if (signX && sx && sx!==signX) flips++;
          if (signY && sy && sy!==signY) flips++;
          if (sx) signX=sx;
          if (sy) signY=sy;
        }
        totalNear += near;
        // 「卡死」= 贴边时长占比高 且 抖动次数多
        if (near/arr.length > 0.5 && flips > 8) trapped++;
        if (flips>maxFlips){ maxFlips=flips; worst={ type:e.type, frames:arr.length, near, flips }; }
      }
      return { tracked:tracks.size, totalFrames, totalNearSamples:totalNear,
               maxNearFlips:maxFlips, trapped, worst };
    },
    /* 测试用：读取某类敌机当前速度方向（用于验证边界转向） */
    enemyVel(){
      return enemies.filter(e=>!e.dead&&e.hp>0).map(e=>({
        type:e.type, x:Math.round(e.x), y:Math.round(e.y),
        vx:Math.round(e.vx), vy:Math.round(e.vy), r:e.r }));
    },
    /* 测试用：每关的材料产出汇总（用于平衡性核查） */
    levelDropTable(){
      return LEVELS.map(lv=>{
        const sum=[0,0,0,0];
        const add=d=>{ if(!d) return; for(let k=0;k<4;k++) sum[k]+=(d[k]||0); };
        for (const w of (lv.waves||[])) for (const t of w) add(ENEMY[t] && ENEMY[t].drop);
        if (lv.boss && BOSSES[lv.boss]) add(BOSSES[lv.boss].drop);
        return { id:lv.id, name:lv.name, mode:lv.mode,
                 alloy:sum[0], crystal:sum[1], core:sum[2], chip:sum[3],
                 types:[...new Set((lv.waves||[]).flat())] };
      });
    },
    /* 测试用：击坠指定敌机后统计生成的拾取物（验证掉落量） */
    dropTest(type, count){
      enemies.length=0; pickups.length=0;   // 清空上一轮残留，避免累积计数
      const n=count||1;
      if (BOSSES[type]){                     // Boss 走独立生成路径
        spawnBoss(type);
      } else {
        for (let i=0;i<n;i++) spawnEnemy(type, i, n);
      }
      // 立即击杀全部
      for (const e of enemies){ if(!e.dead){ e.hp=0; killEnemy(e); } }
      const tally={};
      for (const q of pickups) tally[q.kind]=(tally[q.kind]||0)+1;
      return { total:pickups.length, tally };
    },
    /* 测试用：清空敌弹 */
    clearEnemyBullets(){ eBullets.length=0; return true; },
    /* 测试用：让指定 Boss 立刻齐射一次 */
    bossVolleyOnce(key){
      const b=enemies.find(e=>e.isBoss && e.type===key);
      if (!b) return false;
      bossVolley(b, LEVELS[G.levelIndex].diff, CFG.enemyBulletSpeed, b.cfg.dmg);
      return true;
    },
    musicLayers(){
      const a=AUDIO;
      const n0=a.notes;
      return new Promise(res=>{
        setTimeout(()=>{
          const n1=a.notes;
          const els=['bgmMenu1','bgmBattle1','bgmBattle2','bgmBattle3','bgmBoss1']
            .map(id=>document.getElementById(id)).filter(Boolean);
          res({
            proceduralNotesDelta: n1-n0,        // >0 表示合成配乐仍在跑
            proceduralActive: n1>n0,
            mp3PlayingCount: els.filter(e=>!e.paused).length,
            bgmGroup: (typeof ENV_BGM!=='undefined') ? ENV_BGM.current : null,
          });
        }, 700);
      });
    },
    eBulletFlags(){ return eBullets.map(b=>({ vis:b.vis||'', kind:b.kind||'bullet', dmg:b.dmg||0,
      pierceObstacle:!!b.pierceObstacle, turn:b.turn||0,
      x:b.x, y:b.y, vx:b.vx, vy:b.vy })); },
    /* 测试用：当前玩家坐标 */
    pos(){ return player?{ x:player.x, y:player.y, r:player.r }:null; },
    /* 测试用：在指定位置放置一个障碍物，验证激光穿透 */
    spawnObstacleAt(x,y,kind){
      const key=kind||'bunker';
      const K=(typeof OBSTACLE_KINDS!=='undefined' && OBSTACLE_KINDS[key]) || null;
      if (!K) return false;
      const r = Array.isArray(K.r) ? (K.r[0]+K.r[1])/2 : (K.r||42);
      const n=7, verts=[];
      for (let i=0;i<n;i++) verts.push({ a:i/n*Math.PI*2, k:1 });
      const maxHp=(CFG.obstacleHP||60)*(K.hp||1);
      obstacles.push({
        kind:key, cfg:K, x, y, r, hp:maxHp, maxHp, dead:false,
        rot:0, spin:0, verts, bob:0, hitT:0, bumped:false, lastBump:-9,
        armT:0.8, regenT:0,
      });
      return true;
    },
    eBulletData(){ return eBullets.map(b=>({ kind:b.kind||'bullet', vis:b.vis, color:b.color, glow:b.glow,
      w:b.w||0, dmg:b.dmg||0,
      x:+b.x.toFixed(1), y:+b.y.toFixed(1), vx:+b.vx.toFixed(1), vy:+b.vy.toFixed(1) })); },
    /* 自动化验证/调试：在指定位置生成指定类型敌机并立刻开火，返回其子弹外观 */
    spawnShooter(type, x, y){
      enemies.length=0; eBullets.length=0;
      spawnEnemy(type, 0, 1);
      const e=enemies[enemies.length-1];
      if (!e) return null;
      e.x = x===undefined?W*0.5:x; e.y = y===undefined?H*0.32:y; e.warnT=0; e.fireT=0;
      if (player){ player.x=W*0.5; player.y=H*0.82; }
      enemyShoot(e, e.cfg);
      const b=eBullets[0];
      return b ? { type, kind:b.kind||'bullet', vis:b.vis, color:b.color, glow:b.glow, w:b.w||0, count:eBullets.length } : { type, none:true };
    },
    /* 自动化验证/调试：生成指定 Boss 并发射一轮弹幕，返回其子弹视觉 */
    spawnBossShooter(type){
      enemies.length=0; eBullets.length=0;
      const cfg=BOSSES[type]; if(!cfg) return null;
      spawnBoss(type);
      const e=enemies[enemies.length-1]; if(!e) return null;
      e.x=W*0.5; e.y=H*0.30; e.warnT=0; e.fireT=0; e.phaseT=0.6;
      if (player){ player.x=W*0.5; player.y=H*0.82; }
      enemyShoot(e,cfg);
      const b=eBullets[0];
      return b ? { type, kind:b.kind||'bullet', vis:b.vis, color:b.color, glow:b.glow,
                   w:b.w||0, count:eBullets.length } : { type, none:true };
    },
    /* 自动化验证/调试：把 9 敌机 + 5 Boss 的弹道画成图鉴，导出 PNG */
    bulletShowcase(){
      const cv=document.createElement('canvas'); cv.width=1400; cv.height=760;
      const g=cv.getContext('2d');
      g.fillStyle='#060b14'; g.fillRect(0,0,cv.width,cv.height);
      g.strokeStyle='rgba(120,180,255,0.05)';
      for(let x=0;x<cv.width;x+=46){g.beginPath();g.moveTo(x,0);g.lineTo(x,cv.height);g.stroke();}
      for(let y=0;y<cv.height;y+=46){g.beginPath();g.moveTo(0,y);g.lineTo(cv.width,y);g.stroke();}
      g.textAlign='center';
      g.fillStyle='#e2f2ff'; g.font='700 22px "Microsoft YaHei",sans-serif';
      g.fillText('破晓苍穹 · 敌机弹道图鉴（每种敌人独立弹道）',700,36);

      const EK=['scout','light','medium','heavy','elite','bomber','turret','rammer','stealth'];
      const ENAME={scout:'蜂鸟·侦察机',light:'海燕·截击机',medium:'中型战机',heavy:'重锤·追踪机',
        elite:'精英战机',bomber:'夜枭·轰炸机',turret:'铁壁·激光炮台',rammer:'狂徒·自爆机',stealth:'白雾·隐形机'};
      const BK=['gunboat','heavyboss','phantom','fortress','citadel'];

      // 保存现场
      const oldEnemies=enemies.slice(), oldEB=eBullets.slice();
      enemies.length=0; eBullets.length=0;

      const drawRow=(key,label,cx,cy,isBoss)=>{
        g.fillStyle='rgba(255,255,255,0.03)'; g.fillRect(cx-118,cy-62,236,132);
        g.strokeStyle='rgba(120,180,255,0.14)'; g.strokeRect(cx-118,cy-62,236,132);
        g.fillStyle='#bcd8f0'; g.font='700 13px "Microsoft YaHei",sans-serif';
        g.fillText(label,cx,cy-40);
        // 发射点
        const ox=cx-70, oy=cy+18;
        // 用真实绘制逻辑画子弹
        let bs=[];
        if (!isBoss){
          const r=window.SkyWing2D.spawnShooter(key, ox, oy);
          bs=eBullets.slice();
        } else {
          const r=window.SkyWing2D.spawnBossShooter(key);
          bs=eBullets.slice();
        }
        // 让子弹朝右飞：把每颗弹放到扇形位置
        bs=bs.slice(0,5);
        g.save();
        bs.forEach((b,i)=>{
          const ang=(i-(bs.length-1)/2)*0.30;
          const dist=54+ (i%2)*16;
          const nx=ox+Math.cos(ang)*dist, ny=oy+Math.sin(ang)*dist;
          b.px=ox+Math.cos(ang)*(dist-26); b.py=oy+Math.sin(ang)*(dist-26);
          b.x=nx; b.y=ny;
        });
        eBullets.length=0;
        for (const b of bs) eBullets.push(b);
        drawBulletsOn(g);
        g.restore();
        eBullets.length=0;
      };

      // 9 敌机 3 行 + Boss 1 行
      EK.forEach((k,i)=>{ const col=i%3,row=Math.floor(i/3);
        drawRow(k,ENAME[k],240+col*470,110+row*150,false); });
      BK.forEach((k,i)=>{ drawRow(k,BOSSES[k].name.split(' · ')[0],240+i*230,590,true); });

      // 还原现场
      enemies.length=0; oldEnemies.forEach(e=>enemies.push(e));
      eBullets.length=0; oldEB.forEach(b=>eBullets.push(b));
      return cv.toDataURL('image/png');
    },
    /* 调试/验证：返回 5 个 Boss 的攻击机制档案（机制名 + 弹幕数 + 伤害档位） */
    bossAttacks(){
      const info={};
      const meta={
        gunboat:  { mech:'镰刀扫射 + 蓄力冲撞', tags:['sweep','heavy','charge'] },
        heavyboss:{ mech:'环形雷球 + 追踪雷 + 落雷柱', tags:['ring','tracer','thunder'] },
        phantom:  { mech:'螺旋相位针 + 瞬移背刺', tags:['spiral','blink'] },
        fortress: { mech:'八向炮塔 + 十字主炮 + 护盾脉冲', tags:['turret','cross','pulse'] },
        citadel:  { mech:'四阶段复合弹幕 + 审判光柱', tags:['stages','judgement'] },
      };
      const probe={};
      for (const k of Object.keys(meta)){
        enemies.length=0; eBullets.length=0;
        spawnBoss(k);
        const e=enemies[enemies.length-1];
        if (e){
          e.x=W*0.5; e.y=H*0.28; e.warnT=0; e.fireT=0;
          if (player){ player.x=W*0.5; player.y=H*0.82; }
          // 连续跑 8 轮，覆盖特殊攻击轮次（背刺在第 0/5 轮、脉冲在第 3/7 轮）
          const maxDmgByKind={};
          const dmgHistogram={};   // 伤害值 → 出现次数
          let special=0, total=0;
          for (let i=0;i<12;i++){     // 12 轮：覆盖落雷（奇数轮）与 4 阶段循环
            // 神谕按阶段切换攻击，探测覆盖全部 4 阶段
            if (k==='citadel') e.phase=(i%4)+1;
            e.x=W*0.5; e.y=H*0.28;         // 复位，避免被瞬移推离战场
            const pre=eBullets.length;
            enemyShoot(e, e.cfg);
            for (let j=pre;j<eBullets.length;j++){
              const b=eBullets[j];
              const kk=(b.vis||b.kind||'bolt');
              maxDmgByKind[kk]=Math.max(maxDmgByKind[kk]||0, b.dmg||0);
              if ((b.dmg||0)>=(e.cfg.dmg||1)+1) special++;
              const dv=b.dmg||0;
              dmgHistogram[dv]=(dmgHistogram[dv]||0)+1;
              total++;
            }
            eBullets.length=0;
          }
          probe[k]={ total, special, dmgByKind:maxDmgByKind,
                     dmgHistogram,
                     maxDmg:Math.max(0,...Object.keys(dmgHistogram).map(Number)),
                     minDmg:Math.min(...Object.keys(dmgHistogram).map(Number)) };
        }
        enemies.length=0; eBullets.length=0;
      }
      for (const k of Object.keys(meta)) info[k]={ ...meta[k], ...(probe[k]||{}) };
      return info;
    },
    /* 调试/展示：把 5 个 Boss 的弹幕各画一个面板，直观对比攻击机制差异 */
    bossAttackShowcase(){
      const W2=1400, H2=1000;
      const cv=document.createElement('canvas'); cv.width=W2; cv.height=H2;
      const g=cv.getContext('2d');
      g.fillStyle='#060b14'; g.fillRect(0,0,W2,H2);
      g.textAlign='center';
      g.fillStyle='#e2f2ff'; g.font='700 22px "Microsoft YaHei",sans-serif';
      g.fillText('破晓苍穹 · 五个 Boss 专属攻击机制',W2/2,34);

      const keys=['gunboat','heavyboss','phantom','fortress','citadel'];
      const labels=['镰刀扫射 + 冲撞','环雷 + 追踪雷 + 落雷','螺旋针 + 瞬移背刺','八向炮塔 + 主炮 + 脉冲','四阶段 + 审判光柱'];

      const savedEnemies=enemies.slice(), savedBullets=eBullets.slice(), savedPlayer=player;
      const savedW=player?player.x:0;

      keys.forEach((k,idx)=>{
        const col=idx%3, row=Math.floor(idx/3);
        const pw=Math.floor((W2-40)/3), ph=420;
        const ox=20+col*(pw+10), oy=56+row*(ph+14);
        // 面板
        g.fillStyle='rgba(255,255,255,0.025)'; g.fillRect(ox,oy,pw,ph);
        g.strokeStyle='rgba(120,180,255,0.18)'; g.lineWidth=1; g.strokeRect(ox,oy,pw,ph);
        g.textAlign='left';
        g.fillStyle='#bcd8f0'; g.font='700 14px "Microsoft YaHei",sans-serif';
        g.fillText(BOSSES[k].name.split(' · ')[0], ox+12, oy+22);
        g.fillStyle='#7fa8c8'; g.font='11px "Microsoft YaHei",sans-serif';
        g.fillText(labels[idx], ox+12, oy+40);
        g.textAlign='center';

        // 生成一轮弹幕
        enemies.length=0; eBullets.length=0;
        spawnBoss(k);
        const e=enemies[enemies.length-1];
        if (!e) return;
        const cx=ox+pw/2, cy=oy+ph*0.34;
        e.x=cx; e.y=cy; e.phaseT=1.2; e.warnT=0;
        if (k==='citadel') e.phase=4;
        if (player){ player.x=cx; player.y=oy+ph-60; }
        for (let i=0;i<3;i++){ e.volleyCount=i; e.x=cx; e.y=cy; enemyShoot(e,e.cfg); }
        // 让子弹先飞行一段，避免全部挤在炮口（纯展示用，不影响实战）
        for (const b of eBullets){
          const steps=26;
          b.px=b.x; b.py=b.y;
          b.x+=b.vx*steps/60; b.y+=b.vy*steps/60;
        }
        // 过滤掉飞出面板的
        for (let i=eBullets.length-1;i>=0;i--){
          const b=eBullets[i];
          if (b.x<ox-30||b.x>ox+pw+30||b.y<oy-30||b.y>oy+ph+30) eBullets.splice(i,1);
        }

        // 先画子弹（在 Boss 后面）
        g.save();
        g.beginPath(); g.rect(ox,oy+46,pw,ph-46); g.clip();
        drawBulletsOn(g);
        g.restore();

        // 画 Boss
        drawPlane(cx, cy, Math.PI/2, Math.min(38, BOSSES[k].r*0.42), BOSSES[k].color,
          { g:g, shape:'boss', edge:BOSSES[k].edge, boss:true, bossType:k });

        // 玩家示意点
        g.fillStyle='rgba(120,220,255,0.85)';
        g.beginPath(); g.arc(cx, oy+ph-60, 5, 0, Math.PI*2); g.fill();
        g.fillStyle='#6f95b0'; g.font='10px "Microsoft YaHei",sans-serif';
        g.fillText('▲ 玩家', cx, oy+ph-42);
      });

      enemies.length=0; savedEnemies.forEach(x=>enemies.push(x));
      eBullets.length=0; savedBullets.forEach(x=>eBullets.push(x));
      if (player) player.x=savedW;
      return cv.toDataURL('image/png');
    },
    bulletKinds(){ /* 遍历全部敌机 + Boss，返回每种子弹的视觉配置 */
      const out=[];
      for (const k of Object.keys(ENEMY)){
        const c=ENEMY[k]; const V={scout:['bolt','#7fd8ff'],light:['fork','#ff7060'],medium:['ball','#ff4a30'],
          heavy:['tracer','#ff5060'],elite:['needle','#d060ff'],bomber:['bomb','#ffaa30'],
          turret:['laser','#ffe640'],rammer:['spike','#ff6030'],stealth:['phase','#40f0d0']};
        out.push({ side:'enemy', key:k, atk:c.atk, vis:V[k]?V[k][0]:'bolt' });
      }
      for (const k of Object.keys(BOSSES)){
        const B={gunboat:'bolt',heavyboss:'ball',phantom:'phase',fortress:'needle',citadel:'star'};
        out.push({ side:'boss', key:k, pattern:BOSSES[k].pattern, vis:B[k]||'bolt' });
      }
      return out;
    },
    aimAt(x,y){ G.mouse.x=x; G.mouse.y=y; G.mouse.inside=true; },
    press(k){ keys[k]=true; },
    release(k){ keys[k]=false; },
    pos(){ return player ? { x:+player.x.toFixed(1), y:+player.y.toFixed(1),
      vx:+player.vx.toFixed(1), vy:+player.vy.toFixed(1), angle:+player.angle.toFixed(3) } : null; },
    enemyHP(){ return enemies.filter(e=>!e.dead&&e.hp>0).map(e=>+e.hp.toFixed(1)); },
    fireMissile(){ fireMissile(); },
    obstacles(){ return obstacles.filter(o=>!o.dead).map(o=>({ kind:o.kind, hp:+o.hp.toFixed(1), maxHp:o.maxHp, x:+o.x.toFixed(0), y:+o.y.toFixed(0), r:o.r, regen:!!o.cfg.regen })); },
    obstacleKinds(){ return Object.keys(OBSTACLE_KINDS); },   // 自动化验证：障碍物种类
    // 测试用：直接对指定障碍物造成伤害（走与子弹相同的 damageObstacle 路径，确定性）
    hitObstacle(index,dmg){
      const live=obstacles.filter(o=>!o.dead);
      const o=live[index|0];
      if (!o) return false;
      damageObstacle(o, dmg===undefined?9999:dmg, o.x, o.y);
      return true;
    },
    stats(){ return Object.assign({}, G.stats); },
    enemyData(){
      // 返回当前关卡的敌机配置（含 shape/atk/edge 字段），供验证脚本检查辨识度
      const lv = LEVELS[G.levelIndex] || LEVELS[0];
      const out = [];
      if (lv.waves) lv.waves.forEach(w => {
        if (Array.isArray(w)) w.forEach(type => {
          const cfg = ENEMY[type];
          if (cfg) out.push({ type, shape:cfg.shape||null, atk:cfg.atk||null, edge:cfg.edge||null, name:cfg.name });
        });
      });
      return out;
    },
    audio(){ return audioInfo(); },
    aircraftChart(){
      /* 开发辅助：在 canvas 上绘制「敌我辨识度对照表」——玩家 + 全部敌机 + 全部 Boss，
       * 每行标注名称 / 外形 shape / 攻击类型，用于人工检查模型细致程度与敌我区分度。 */
      const cvs = canvas, c = ctx;
      const w = cvs.width, h = cvs.height;
      const s = viewScale || 1;                 // cvs.width 已是设备像素，按 viewScale 换算回逻辑坐标
      c.save();
      c.fillStyle = '#070d18'; c.fillRect(0,0,w,h);
      c.strokeStyle = 'rgba(120,180,255,0.06)'; c.lineWidth = 1;
      for (let x=0;x<w;x+=50*s){ c.beginPath(); c.moveTo(x,0); c.lineTo(x,h); c.stroke(); }
      for (let y=0;y<h;y+=50*s){ c.beginPath(); c.moveTo(0,y); c.lineTo(w,y); c.stroke(); }

      c.textAlign='left'; c.textBaseline='alphabetic';
      c.fillStyle='#e2f2ff'; c.font=`700 ${20*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('破晓苍穹 · 敌我辨识度对照表', 24*s, 32*s);
      c.fillStyle='#8fb8d8'; c.font=`${11.5*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('玩家 = 蓝色流线三角翼（全局唯一蓝）；敌机靠外形区分：箭簇 / 四瓣菱 / 双翼 / 方钝宽体 / 三叉箭矢 / 矩形轰炸机 / 六边炮台 / 鲨鱼突刺 / 幽灵虚线', 24*s, 50*s);

      const ATK_CN = { single:'单发直射', spread:'三发散射', tracer:'追踪弹', laser:'激光预警', ram:'自爆冲撞', bomb:'区域炸弹' };
      const SHAPE_CN = { player:'玩家三角翼', arrow:'箭簇', diamond:'四瓣菱', twin:'双翼', block:'方钝宽体',
                         dart:'三叉箭矢', bomber:'矩形轰炸机', hex:'六边炮台', shark:'鲨鱼突刺', ghost:'幽灵虚线', boss:'多层 Boss' };

      // ---- 玩家行 ----
      let y = 92*s;
      drawPlane(80*s, y, 0, 28*s, '#5fb8ff', { shape:'player', edge:'#bff0ff', glow:true });
      c.fillStyle='#8fe8ff'; c.font=`600 ${14*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('玩家 · 苍穹一号', 120*s, y-2*s);
      c.fillStyle='#5f9ab8'; c.font=`${11*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('玩家 / 玩家三角翼 / 全向导弹 + 机枪', 120*s, y+14*s);

      // ---- 敌机 9 种（2 行 × 5 列，机头朝上便于看轮廓） ----
      const keys = Object.keys(ENEMY);
      const cols = 5, cellW = (w - 40*s) / cols, rowH = 104*s;
      const top = 142*s;
      keys.forEach((k, i) => {
        const cfg = ENEMY[k];
        const col = i % cols, row = Math.floor(i / cols);
        const cx = 20*s + cellW*col, cy = top + row*rowH;
        c.fillStyle='rgba(255,255,255,0.028)';
        c.fillRect(cx+4*s, cy-34*s, cellW-8*s, 84*s);
        drawPlane(cx+38*s, cy, -Math.PI/2, 24*s, cfg.color, { shape:cfg.shape, edge:cfg.edge });
        c.fillStyle = cfg.edge; c.font=`600 ${12.5*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(cfg.name, cx+74*s, cy-2*s);
        c.fillStyle = '#6f95b0'; c.font=`${10.5*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(`${SHAPE_CN[cfg.shape]||cfg.shape} · ${ATK_CN[cfg.atk]||cfg.atk}`, cx+74*s, cy+14*s);
        c.fillText(`HP ${cfg.hp}`, cx+74*s, cy+28*s);
      });

      // ---- Boss 5 种（一行排开） ----
      const bY = top + Math.ceil(keys.length/cols)*rowH + 10*s;
      c.fillStyle='#c8d8e8'; c.font=`600 ${13*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('BOSS 机体（多层结构 + 虚线锁定圈，规模与普通敌机明显区分）', 24*s, bY);
      const bkeys = Object.keys(BOSSES);
      bkeys.forEach((k, i) => {
        const cfg = BOSSES[k];
        const col = i % cols, row = Math.floor(i / cols);
        const cx = 20*s + cellW*col, cy = bY + 46*s;
        drawPlane(cx+38*s, cy, -Math.PI/2, 20*s, cfg.color, { shape:'boss', edge:cfg.edge, boss:true, bossType:k });
        c.strokeStyle=cfg.color; c.lineWidth=2*s; c.setLineDash([5*s,7*s]);
        c.beginPath(); c.arc(cx+38*s, cy, 29*s, 0, Math.PI*2); c.stroke(); c.setLineDash([]);
        c.fillStyle = cfg.edge; c.font=`600 ${12*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(cfg.name, cx+74*s, cy-2*s);
        c.fillStyle = '#6f95b0'; c.font=`${10.5*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(`HP ${cfg.hp} · ${cfg.pattern} 弹幕`, cx+74*s, cy+14*s);
      });

      // ---- 障碍物 / 掩体 10 种（复用游戏内 drawObstacles，保证 UI 完全一致）----
      const oY = bY + 46*s + 92*s;
      c.fillStyle='#c8d8e8'; c.font=`600 ${13*s}px system-ui,"Microsoft YaHei",sans-serif`;
      c.fillText('障碍物 / 掩体 10 种（各有外观 + 行为差异，可击碎掉落材料）', 24*s, oY);
      const OBST_CN = { poly:'多边形岩体', cloud:'云团', mine:'近炸浮空雷', barrier:'能量护盾',
                        satellite:'残骸卫星', nebula:'离子云', bunker:'重甲堡垒' };
      const okeys = Object.keys(OBSTACLE_KINDS);
      okeys.forEach((k, i) => {
        const cfg = OBSTACLE_KINDS[k];
        const col = i % cols, row = Math.floor(i / cols);
        const cx = 20*s + cellW*col, cy = oY + 50*s + row*112*s;
        c.fillStyle='rgba(255,255,255,0.028)';
        c.fillRect(cx+4*s, cy-42*s, cellW-8*s, 90*s);
        const verts=[];
        for (let v=0; v<9; v++) verts.push({ a:v/9*Math.PI*2, k:0.82+((v*7)%5)*0.07 });
        // 构造与 spawnObstacles 同结构的临时对象，直接交给游戏内绘制函数
        const tmp={ kind:k, cfg:cfg, x:cx+38*s, y:cy, r:24*s, rot:0.28,
                    bob:0, verts:verts, hp:100, maxHp:100, hitT:0, dead:false };
        drawObstacles(c, [tmp]);
        c.fillStyle = cfg.edge; c.font=`600 ${12*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(cfg.name, cx+74*s, cy-2*s);
        c.fillStyle = '#6f95b0'; c.font=`${10.5*s}px system-ui,"Microsoft YaHei",sans-serif`;
        c.fillText(OBST_CN[cfg.shape]||cfg.shape, cx+74*s, cy+14*s);
        c.fillText((cfg.desc?cfg.desc+' · ':'')+'HP×'+cfg.hp, cx+74*s, cy+28*s);
      });
      c.restore();
      G.chartHold = true;   // 冻结主循环，避免下一帧覆盖对照表
      return { types:keys, bosses:bkeys, obstacles:okeys };
    },
    /* 导出大尺寸敌机/障碍物美术展示图（复用游戏内绘制函数，内部作用域） */
    artShowcase(){
      const cv=document.createElement('canvas'); cv.width=1400; cv.height=1120;
      const g=cv.getContext('2d');
      g.fillStyle='#070d18'; g.fillRect(0,0,cv.width,cv.height);
      g.strokeStyle='rgba(120,180,255,0.06)';
      for(let x=0;x<cv.width;x+=46){g.beginPath();g.moveTo(x,0);g.lineTo(x,cv.height);g.stroke();}
      for(let y=0;y<cv.height;y+=46){g.beginPath();g.moveTo(0,y);g.lineTo(cv.width,y);g.stroke();}
      g.textAlign='center';
      g.fillStyle='#e2f2ff'; g.font='700 22px "Microsoft YaHei",sans-serif';
      g.fillText('破晓苍穹 · 敌机与障碍物美术图鉴（重绘版）',700,36);
      // 敌机 9 种
      const eKeys=Object.keys(ENEMY);
      eKeys.forEach((k,i)=>{
        const cfg=ENEMY[k],col=i%5,row=Math.floor(i/5);
        const cx=140+col*280,cy=110+row*200;
        g.strokeStyle='rgba(120,180,255,0.14)';g.strokeRect(cx-118,cy-58,236,160);
        drawPlane(cx,cy-6,0,52,cfg.color,{g:g,shape:cfg.shape,edge:cfg.edge,glow:true});
        g.fillStyle=cfg.edge;g.font='700 15px "Microsoft YaHei",sans-serif';g.fillText(cfg.name,cx,cy+72);
        g.fillStyle='#8fb8d8';g.font='12px "Microsoft YaHei",sans-serif';g.fillText('HP '+cfg.hp,cx,cy+92);
      });
      // Boss 5 种（体型按配置半径等比放大，体现"大小不同"）
      const bk=Object.keys(BOSSES);
      g.fillStyle='#e2f2ff';g.font='700 17px "Microsoft YaHei",sans-serif';g.fillText('BOSS 王牌机群',700,540);
      const rMax=Math.max(...bk.map(k=>BOSSES[k].r));
      bk.forEach((k,i)=>{
        const cfg=BOSSES[k],cx=140+i*280,cy=618;
        const rShow=Math.round(78*cfg.r/rMax);   // 最大 Boss 78，其余等比更小
        g.strokeStyle='rgba(255,140,140,0.16)';g.strokeRect(cx-118,cy-92,236,196);
        // 体型对比参考圈
        g.strokeStyle='rgba(255,255,255,0.10)'; g.lineWidth=1; g.setLineDash([4,6]);
        g.beginPath(); g.arc(cx,cy-6,78,0,Math.PI*2); g.stroke(); g.setLineDash([]);
        drawPlane(cx,cy-6,0,rShow,cfg.color,{g:g,shape:'boss',edge:cfg.edge,boss:true,bossType:k});
        g.fillStyle=cfg.edge;g.font='700 13px "Microsoft YaHei",sans-serif';
        g.fillText(cfg.name.split(' · ')[0],cx,cy+96);
        g.fillStyle='#8fb8d8';g.font='11px "Microsoft YaHei",sans-serif';
        g.fillText('HP '+cfg.hp+' · 体型 '+rShow,cx,cy+112);
      });
      // 障碍 10 种
      g.fillStyle='#e2f2ff';g.font='700 17px "Microsoft YaHei",sans-serif';g.fillText('障碍物 / 掩体 10 种',700,770);
      const ok=Object.keys(OBSTACLE_KINDS);
      ok.forEach((k,i)=>{
        const cfg=OBSTACLE_KINDS[k],col=i%5,row=Math.floor(i/5);
        const cx=140+col*280,cy=840+row*135;
        g.strokeStyle='rgba(120,180,255,0.14)';g.strokeRect(cx-118,cy-46,236,124);
        const verts=[];for(let v=0;v<9;v++)verts.push({a:v/9*Math.PI*2,k:0.82+((v*7)%5)*0.07});
        const o={kind:k,cfg,x:cx,y:cy-4,r:34,rot:0.28,bob:0,verts,hp:100,maxHp:100,hitT:0,dead:false};
        drawObstacles(g,[o]);
        g.fillStyle=cfg.edge;g.font='700 14px "Microsoft YaHei",sans-serif';g.fillText(cfg.name,cx,cy+58);
      });
      return cv.toDataURL('image/png');
    },
    simulate(seconds){
      const dt=1/60, n=Math.ceil(seconds/dt);
      for (let i=0;i<n;i++) stepLogic(dt);
      render();
    },
    reset(){ try { localStorage.removeItem(SAVE_KEY); } catch(e){} G.save=defaultSave(); G.chartHold=false; renderMenu(); },
    renderHangar(){ renderHangar(); },   // 测试用：刷新机库 UI
    showIntro(n){ showIntro(n); },       // 测试用：进入指定关卡开场页（0 基索引）
    /* 测试用：返回开场页画布与插画的几何信息，检查是否"完整展示不裁切" */
    introArtFit(n){
      const lv=LEVELS[clamp(n|0,0,LEVELS.length-1)];
      const el=document.getElementById('introArt'+lv.id);
      const ic=document.getElementById('introScene');
      if (!el || !ic) return null;
      const sw=el.naturalWidth, sh=el.naturalHeight;
      const sc=Math.min(W/sw,H/sh);      // contain
      return {
        lv:lv.id, sw, sh,
        scaleMode:'contain',
        dw:+(sw*sc).toFixed(1), dh:+(sh*sc).toFixed(1),
        fullyVisible: (sw*sc)<=W+0.5 && (sh*sc)<=H+0.5,   // 整图落入画布
        canvasW:ic.width, canvasH:ic.height,
        viewScale:+(viewScale||1).toFixed(3),
        /* 画布后备分辨率应与 viewScale 一致，否则会被二次放大 */
        scaleOK: Math.abs(ic.width - Math.round(W*(viewScale||1)))<=1,
      };
    },
    introArtState(){                     // 测试用：返回 10 关插画加载状态
      const out=[];
      for (let i=1;i<=10;i++){
        const el=document.getElementById('introArt'+i);
        out.push({ id:i, exists:!!el, ready:!!(el&&el.complete&&el.naturalWidth>0),
                   w:el?el.naturalWidth:0, h:el?el.naturalHeight:0 });
      }
      return out;
    },
  };
}

/* --- 启动 ---------------------------------------------------------- */
/* 武器库 / 选关界面复用主菜单海报作为背景。
 * 注意：构建时 __POSTER_B64__ 会被替换成完整图片数据，
 * 若在多个 <img> 里各写一次占位符会让单文件体积翻好几倍，
 * 因此这里运行时读取 menuPoster 的 src 赋给背景层，全站共用同一张图。 */
function syncScreenBackdrops(){
  const poster=document.getElementById('menuPoster');
  if (!poster || !poster.getAttribute('src')) return;
  const src=poster.getAttribute('src');
  // 只接受已内联的 data URI。
  // 注意：这里绝不能写构建占位符的字面量——build.py 会全局替换它，
  // 把判断条件本身替换成一大段图片数据，导致永远命中 return。
  if (!src || src.indexOf('data:')!==0) return;
  document.querySelectorAll('.screenBg').forEach(el=>{
    if (el.style.backgroundImage) return;                   // 已设置过，避免重复赋值
    el.style.backgroundImage='url("'+src+'")';
  });
}

function init(){
  canvas=$('game');
  ctx=canvas.getContext('2d', { alpha:false });
  introCanvas=$('introScene');
  if (introCanvas) introCtx=introCanvas.getContext('2d');
  initBackdrop();
  resize();
  window.addEventListener('resize', resize);
  bindInput();
  bindUI();
  bindAudioGesture();
  bindEnvBgmGesture();    // 首次手势解锁内嵌环境音乐（非战斗界面 BGM）
  syncAudioUI();          // 用持久化音量初始化滑块
  syncScreenBackdrops();  // 武器库/选关复用主界面海报背景
  renderMenu();
  setPhase('menu');
  updateEnvBgm();         // 主菜单立即开始播放环境音乐（若已被浏览器允许）
  exposeDebug();
  lastTs=0;
  rafId=requestAnimationFrame(loop);
}

if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', init);
else init();
