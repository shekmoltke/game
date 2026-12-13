/* =============================================================
 * Part 1b : Web Audio 程序化 BGM + 音效
 * 零外部文件：所有声音由振荡器 / 噪声缓冲实时合成，单文件仍可离线运行。
 * 浏览器 autoplay 策略：首次用户手势后才创建并 resume AudioContext。
 * 无音频设备 / API 不可用时整层静默降级，绝不影响游戏逻辑。
 * ============================================================= */

const MUTE_KEY = 'skywing2d.muted.v1';
const MUSIC_VOL_KEY = 'skywing2d.musicvol.v1';
const SFX_VOL_KEY = 'skywing2d.sfxvol.v1';

const AUDIO = {
  ctx:null, master:null, music:null, sfxBus:null, noise:null,
  ready:false, muted:false, track:'menu',
  bpm:88, step:0, bar:0, nextT:0, notes:0, timer:null,
  musicVol:0.30, sfxVol:0.42,
  last:{},
};
try { AUDIO.muted = localStorage.getItem(MUTE_KEY)==='1'; } catch (e) { /* file:// 可能禁用 */ }
try {
  const mv=parseFloat(localStorage.getItem(MUSIC_VOL_KEY)); if (!isNaN(mv)) AUDIO.musicVol=clamp(mv,0,1);
  const sv=parseFloat(localStorage.getItem(SFX_VOL_KEY));   if (!isNaN(sv)) AUDIO.sfxVol=clamp(sv,0,1);
} catch (e) {}

/* 各关卡独立编曲：root 为 MIDI 主音，scale 为半音音级，drums 控制节奏组
 * 10 关各有不同调式/根音/BPM，Boss 战专属低音紧张曲 */
const TRACKS = {
  menu:   { bpm:88,  root:48, scale:[0,3,5,7,10],      drums:false, lead:0.35, pad:0.95, bass:0.45, type:'triangle' },
  // 第1关 教学：C大调五声，轻快明朗
  lv1:    { bpm:100, root:48, scale:[0,2,4,7,9],       drums:false, lead:0.40, pad:0.85, bass:0.50, type:'triangle' },
  // 第2关 暮色：A小调，黄昏感
  lv2:    { bpm:96,  root:45, scale:[0,2,3,5,7,10],    drums:true,  lead:0.48, pad:0.75, bass:0.60, type:'square'   },
  // 第3关 峡谷：D小调，开阔
  lv3:    { bpm:108, root:50, scale:[0,2,3,5,7,10],    drums:true,  lead:0.52, pad:0.65, bass:0.70, type:'square'   },
  // 第4关 钢铁要塞：E小调，工业感
  lv4:    { bpm:112, root:52, scale:[0,2,3,5,7,8,10],  drums:true,  lead:0.55, pad:0.60, bass:0.80, type:'sawtooth' },
  // 第5关 雷暴：G小调，紧张
  lv5:    { bpm:116, root:55, scale:[0,1,3,5,6,8,10],  drums:true,  lead:0.60, pad:0.55, bass:0.85, type:'sawtooth' },
  // 第6关 轰炸拦截：F大调，厚重
  lv6:    { bpm:104, root:53, scale:[0,2,4,5,7,9],     drums:true,  lead:0.50, pad:0.70, bass:0.75, type:'square'   },
  // 第7关 暗夜猎杀：A小调，夜曲感
  lv7:    { bpm:98,  root:57, scale:[0,2,3,5,7,10],    drums:true,  lead:0.45, pad:0.80, bass:0.60, type:'triangle' },
  // 第8关 最终防线：G大调，壮阔
  lv8:    { bpm:110, root:55, scale:[0,2,4,7,9],       drums:true,  lead:0.55, pad:0.65, bass:0.70, type:'square'   },
  // 第9关 深入敌后：C小调，生存压迫
  lv9:    { bpm:120, root:48, scale:[0,2,3,5,7,10],    drums:true,  lead:0.62, pad:0.55, bass:0.90, type:'sawtooth' },
  // 第10关 苍穹之巅：B小调，史诗决战
  lv10:   { bpm:126, root:47, scale:[0,2,3,5,7,8,10],  drums:true,  lead:0.70, pad:0.50, bass:1.00, type:'sawtooth' },
  // Boss 战：专属紧张曲，低音鼓点更密
  boss:   { bpm:138, root:41, scale:[0,1,3,5,6,8,10],  drums:true,  lead:0.85, pad:0.42, bass:1.00, type:'sawtooth' },
  result: { bpm:80,  root:48, scale:[0,4,7,11],        drums:false, lead:0.25, pad:1.00, bass:0.30, type:'sine'     },
};
const CHORDS = [0,-2,-4,-3];   // 每 16 步换一次和声根音，避免循环听感单调
const BASS_STEPS = [0,3,6,8,11,14];

const mtof = m => 440*Math.pow(2,(m-69)/12);

function makeNoiseBuffer(c){
  const len = Math.floor(c.sampleRate*1.0);
  const buf = c.createBuffer(1,len,c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i=0;i<len;i++) d[i] = Math.random()*2-1;
  return buf;
}

/* 单个带包络的振荡器音；用完即断，节点不累积 */
function playTone(freq, type, dur, when, vol, bus, sweepTo){
  const c=AUDIO.ctx;
  if (!c || c.state!=='running') return;
  try {
    const o=c.createOscillator(), g=c.createGain();
    o.type=type||'sine';
    o.frequency.setValueAtTime(Math.max(20,freq), when);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(Math.max(20,sweepTo), when+dur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002,vol), when+Math.min(0.025,dur*0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, when+dur);
    o.connect(g); g.connect(bus||AUDIO.music);
    o.start(when); o.stop(when+dur+0.02);
    o.onended=()=>{ try { o.disconnect(); g.disconnect(); } catch (e) {} };
    AUDIO.notes++;
  } catch (e) { /* 单个音符失败不影响整体 */ }
}

function noiseBurst(dur, when, vol, filt, freq, bus){
  const c=AUDIO.ctx;
  if (!c || c.state!=='running' || !AUDIO.noise) return;
  try {
    const s=c.createBufferSource(), f=c.createBiquadFilter(), g=c.createGain();
    s.buffer=AUDIO.noise;
    f.type=filt||'lowpass'; f.frequency.value=freq||1000;
    g.gain.setValueAtTime(Math.max(0.0002,vol), when);
    g.gain.exponentialRampToValueAtTime(0.0001, when+dur);
    s.connect(f); f.connect(g); g.connect(bus||AUDIO.sfxBus);
    s.start(when, Math.random()*0.5); s.stop(when+dur+0.01);
    s.onended=()=>{ try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {} };
  } catch (e) {}
}

/* 16 分音符步进编曲：底鼓 / 踩镲 / 贝斯 / 琶音 / 铺底和弦 */
function scheduleStep(step, t){
  const T=TRACKS[AUDIO.track]||TRACKS.menu;
  const ch=CHORDS[AUDIO.bar%CHORDS.length];
  const sc=T.scale;
  const note=(deg,oct)=>mtof(T.root+ch+deg+12*(oct||0));

  if (T.drums){
    if (step%4===0){
      playTone(115,'sine',0.20,t,0.22*T.bass,AUDIO.music,42);       // kick
      noiseBurst(0.035,t,0.035,'lowpass',260,AUDIO.music);
    }
    if (step%2===1) noiseBurst(0.028,t,0.020,'highpass',6500,AUDIO.music); // hat
    if (step===4 || step===12) noiseBurst(0.10,t,0.055,'bandpass',1700,AUDIO.music); // snare
    // Boss 战额外加层：每 8 步一次强底鼓 + 持续紧张感
    if (AUDIO.track==='boss'){
      if (step%4===2) noiseBurst(0.022,t,0.014,'highpass',4000,AUDIO.music); // 加密踩镲
      if (step===8) playTone(70,'sine',0.30,t,0.16*T.bass,AUDIO.music,35);   // 额外底鼓
    }
  }
  if (BASS_STEPS.indexOf(step)>=0){
    const deg=sc[(step+AUDIO.bar)%sc.length];
    playTone(note(deg,-1),'triangle',0.24,t,0.10*T.bass,AUDIO.music);
  }
  if (step%2===0){
    const deg=sc[(step/2+AUDIO.bar*2)%sc.length];
    playTone(note(deg,1),T.type,0.13,t,0.045*T.lead,AUDIO.music);
  }
  if (step===0){
    // 缓慢铺底三和弦，2.7 秒结束前不重叠
    const d=[sc[0],sc[2%sc.length],sc[4%sc.length]];
    for (const deg of d) playTone(note(deg,0),'sine',2.7,t,0.030*T.pad,AUDIO.music);
  }
  if (AUDIO.track==='boss' && (step===6 || step===14)){
    playTone(note(sc[0],1),'square',0.16,t,0.055,AUDIO.music,note(sc[0],1)*0.72);
  }
}

/* 25ms lookahead 调度器，用 AudioContext 时钟而非帧时钟，节拍不受掉帧影响 */
function audioScheduler(){
  const c=AUDIO.ctx;
  if (!AUDIO.ready || !c || c.state!=='running' || AUDIO.muted) return;
  // ★ 有内嵌 MP3 背景音乐时，必须停掉程序化合成配乐，
  //   否则两层音乐同时播放，听感上会互相干扰（像"一卡一卡/糊成一团"）。
  if (!procMusicEnabled()) return;
  const now=c.currentTime;
  if (AUDIO.nextT < now-0.25) AUDIO.nextT=now+0.03;   // 后台标签页回来后重新对齐
  let guard=0;
  while (AUDIO.nextT < now+0.18 && guard++<32){
    scheduleStep(AUDIO.step,AUDIO.nextT);
    AUDIO.nextT += 60/AUDIO.bpm/4;
    AUDIO.step++;
    if (AUDIO.step>=16){ AUDIO.step=0; AUDIO.bar++; }
  }
}

function ensureAudio(){
  if (AUDIO.ready){
    if (AUDIO.ctx && AUDIO.ctx.state==='suspended') { try { AUDIO.ctx.resume(); } catch (e) {} }
    return;
  }
  try {
    const AC=window.AudioContext||window.webkitAudioContext;
    if (!AC) return;
    const c=new AC();
    AUDIO.ctx=c;
    AUDIO.master=c.createGain(); AUDIO.master.gain.value=AUDIO.muted?0:1;
    AUDIO.music=c.createGain();  AUDIO.music.gain.value=AUDIO.musicVol;
    AUDIO.sfxBus=c.createGain(); AUDIO.sfxBus.gain.value=AUDIO.sfxVol;
    AUDIO.music.connect(AUDIO.master);
    AUDIO.sfxBus.connect(AUDIO.master);
    AUDIO.master.connect(c.destination);
    AUDIO.noise=makeNoiseBuffer(c);
    AUDIO.ready=true;
    AUDIO.nextT=c.currentTime+0.06; AUDIO.step=0; AUDIO.bar=0;
    if (c.state==='suspended') c.resume().catch(()=>{});
    AUDIO.timer=setInterval(audioScheduler,25);
  } catch (e) { AUDIO.ready=false; }   // 无音频设备时静默降级
}

function bindAudioGesture(){
  const kick=()=>{ ensureAudio(); syncAudioButton(); };
  window.addEventListener('pointerdown',kick,{passive:true});
  window.addEventListener('keydown',kick);
}

function setMusicTrack(t){
  if (!TRACKS[t] || t===AUDIO.track) return;
  AUDIO.track=t; AUDIO.bpm=TRACKS[t].bpm;
  AUDIO.step=0; AUDIO.bar=0;
  if (AUDIO.ctx) AUDIO.nextT=AUDIO.ctx.currentTime+0.05;
}

/* --- 内嵌 mp3 背景音乐（两组播放列表） -------------------------------
 * menu   : 2 首，非战斗界面（主菜单/介绍/机库/武器库/选关/结算/通关）播放
 * battle : 3 首，战斗界面（G.phase==='playing'）播放
 * 同组内自动交替续播；切组时淡出淡入。
 * 音量 = AUDIO.musicVol（与音乐滑块联动），静音时整组暂停。
 * 若数据缺失则自动退回程序化配乐（TRACKS / scheduleStep）。          */
const BGM_GROUPS = {
  // 菜单组：单曲循环（Deep Space Ambience）
  menu:   { ids:['bgmMenu1'],                                els:[], idx:0, loop:true },
  // 普通战斗：三首交替
  battle: { ids:['bgmBattle1','bgmBattle2','bgmBattle3'],    els:[], idx:0, loop:false },
  // Boss 战：单曲循环（Iron Leviathan）
  boss:   { ids:['bgmBoss1'],                                els:[], idx:0, loop:true },
};
const ENV_BGM = {
  current:null,      // 当前播放的组名
  fadeTimers:{},     // 每个元素独立的淡入淡出定时器
  unlocked:false,
  gain:1.0,
  lastTick:0,        // updateEnvBgm 节流时间戳
  retryT:0,          // autoplay 拦截后的重试节流
};

function bgmEls(group){
  const g=BGM_GROUPS[group];
  if (!g) return [];
  if (g.els.length) return g.els;
  for (const id of g.ids){
    const el=document.getElementById(id);
    if (!el) continue;
    const src=el.getAttribute('src')||'';
    if (!src || src.indexOf('data:audio')!==0) continue;   // 数据缺失则不纳入
    // 单曲组用原生 loop 实现无缝循环；多曲组用 ended 事件切下一首
    el.loop = !!g.loop;
    el.volume=0;
    el.addEventListener('ended',()=>{
      if (ENV_BGM.current!==group) return;
      if (g.loop){ try { el.currentTime=0; el.play().catch(()=>{}); } catch(e){} return; }
      bgmNext(group);
    });
    g.els.push(el);
  }
  return g.els;
}

function bgmAvailable(){
  const all=['menu','battle','boss'];
  return all.some(n=>bgmEls(n).length>0);
}

function bgmTargetVolume(){ return clamp(AUDIO.musicVol,0,1)*ENV_BGM.gain; }

function bgmFade(el, to, ms){
  if (!el) return;
  const key=el.id||('e'+Math.random());
  if (ENV_BGM.fadeTimers[key]) clearInterval(ENV_BGM.fadeTimers[key]);
  const from=el.volume, t0=performance.now(), dur=Math.max(1,ms);
  ENV_BGM.fadeTimers[key]=setInterval(()=>{
    const k=Math.min(1,(performance.now()-t0)/dur);
    try { el.volume=clamp(from+(to-from)*k,0,1); } catch (e) {}
    if (k>=1){
      clearInterval(ENV_BGM.fadeTimers[key]);
      delete ENV_BGM.fadeTimers[key];
    }
  },40);
}

function bgmClearFade(el){
  const key=el && (el.id||'');
  if (key && ENV_BGM.fadeTimers[key]){
    clearInterval(ENV_BGM.fadeTimers[key]);
    delete ENV_BGM.fadeTimers[key];
  }
}

/* 停止某一组（淡出后暂停，保留播放进度便于下次续播） */
function bgmStopGroup(group, fadeMs){
  const g=BGM_GROUPS[group];
  if (!g) return;
  for (const el of g.els){
    if (!el.paused){
      bgmFade(el, 0, fadeMs||420);
      setTimeout(()=>{
        if (ENV_BGM.current!==group && el.volume<0.02){ try { el.pause(); } catch (e) {} }
      }, (fadeMs||420)+60);
    }
  }
}

/* 播放指定组：先让其它组淡出，再从当前进度淡入 */
function bgmPlayGroup(group){
  const els=bgmEls(group);
  if (!els.length) return false;
  ENV_BGM.current=group;
  const g=BGM_GROUPS[group];
  const el=els[g.idx]||els[0];
  if (!el) return false;
  // 其它组淡出
  for (const name of Object.keys(BGM_GROUPS)){
    if (name!==group) bgmStopGroup(name, 380);
  }
  if (!el.paused && el.volume>0.02){           // 已在播：只跟随音量
    bgmFade(el, bgmTargetVolume(), 260);
    return true;
  }
  try { el.volume=0; } catch (e) {}
  const p=el.play();
  if (p && p.catch) p.catch(()=>{});
  bgmFade(el, bgmTargetVolume(), 900);
  return true;
}

/* 同组内切下一首（首尾相接） */
function bgmNext(group){
  const els=bgmEls(group);
  if (els.length<1) return;
  const g=BGM_GROUPS[group];
  const cur=els[g.idx];
  if (cur){
    bgmClearFade(cur);
    try { cur.volume=0; cur.pause(); cur.currentTime=0; } catch (e) {}
  }
  g.idx=(g.idx+1)%els.length;
  if (ENV_BGM.current!==group) return;
  const el=els[g.idx];
  if (!el) return;
  try { el.currentTime=0; } catch (e) {}
  const p=el.play(); if (p && p.catch) p.catch(()=>{});
  bgmFade(el, bgmTargetVolume(), 800);
}

/* 每帧调用：根据阶段选择播放组，并同步音量 / 静音 */
function updateEnvBgm(){
  if (!bgmAvailable()) return;                 // 无内嵌音乐 → 用程序化配乐
  // 节流：音频状态无需每帧更新（每帧 some() + volume 赋值会打扰音频线程）
  const nowT = performance.now();
  if (ENV_BGM.lastTick && nowT - ENV_BGM.lastTick < 120) return;
  ENV_BGM.lastTick = nowT;
  // 分组规则：战斗中有 Boss → boss 专属曲；普通战斗 → battle 组；其余 → menu
  let want='menu';
  if (G.phase==='playing'){
    const hasBoss = enemies.some(e=>e.isBoss && !e.dead && e.hp>0);
    want = hasBoss ? 'boss' : 'battle';
  }
  if (AUDIO.muted){
    if (ENV_BGM.current){ bgmStopGroup(ENV_BGM.current, 300); ENV_BGM.current=null; }
    return;
  }
  if (ENV_BGM.current!==want){ bgmPlayGroup(want); return; }
  // 已在正确的组：
  const g=BGM_GROUPS[want];
  const el=g.els[g.idx];
  if (!el) return;
  // ★ 关键：若被浏览器 autoplay 策略拦下（current 已设但实际 paused），
  //   需在用户手势后重试 play()。用 400ms 节流，避免每帧都调。
  if (el.paused){
    const now=performance.now();
    if (!ENV_BGM.retryT || now-ENV_BGM.retryT>400){
      ENV_BGM.retryT=now;
      const p=el.play();
      if (p && p.catch) p.catch(()=>{});
      if (!ENV_BGM.fadeTimers[el.id]) bgmFade(el, bgmTargetVolume(), 700);
    }
    return;
  }
  // 仅在无淡入动画时同步音量（避免每帧重启淡入导致音量卡在 0）
  const tgt=bgmTargetVolume();
  if (!ENV_BGM.fadeTimers[el.id] && Math.abs(el.volume-tgt)>0.05){
    try { el.volume=tgt; } catch (e) {}
  }
}

/* 首次用户手势：解锁内嵌音频播放权限 */
function bindEnvBgmGesture(){
  let loaded=false;
  const kick=()=>{
    if (!loaded){
      loaded=true;
      for (const name of Object.keys(BGM_GROUPS)){
        for (const el of bgmEls(name)){
          if (el.getAttribute('src')){ try { el.load(); } catch (e) {} }
        }
      }
    }
    ENV_BGM.retryT=0;
    updateEnvBgm();
    // 手势是浏览器解锁音频的唯一可靠时机：若当前组元素仍是暂停，强制起播
    const g=BGM_GROUPS[ENV_BGM.current];
    const el=g && g.els[g.idx];
    if (el && el.paused && !AUDIO.muted){
      const p=el.play();
      if (p && p.catch) p.catch(()=>{});
      bgmFade(el, bgmTargetVolume(), 700);
    }
  };
  window.addEventListener('pointerdown',kick,{passive:true});
  window.addEventListener('keydown',kick);
}

/* 程序化配乐仅在没有任何内嵌音乐时才启用 */
function procMusicEnabled(){ return !bgmAvailable(); }

/* 每帧根据阶段 / 关卡 / 是否有 Boss 自动切换配乐；暂停时回到轻氛围 */
function updateMusic(){
  // 有内嵌 mp3 时，背景音乐完全交给两组播放列表（menu / battle），
  // 程序化配乐不再参与，避免两层音乐叠在一起。
  if (bgmAvailable()){
    updateEnvBgm();
    return;
  }
  let want='menu';
  if (G.phase==='playing'){
    // Boss 存在 → 专属 Boss 战曲；否则按关卡独立调式
    if (enemies.some(e=>e.isBoss && !e.dead && e.hp>0)){
      want='boss';
    } else {
      want = 'lv' + (LEVELS[G.levelIndex].id || 1);
      if (!TRACKS[want]) want = 'lv1';
    }
    if (G.paused) want='menu';
  } else if (G.phase==='result' || G.phase==='end' || G.phase==='hangar'){
    want='result';
  }
  setMusicTrack(want);
}

function setMuted(v){
  AUDIO.muted=!!v;
  try { localStorage.setItem(MUTE_KEY,AUDIO.muted?'1':'0'); } catch (e) {}
  if (AUDIO.ready && AUDIO.master && AUDIO.ctx){
    const t=AUDIO.ctx.currentTime;
    try {
      AUDIO.master.gain.cancelScheduledValues(t);
      AUDIO.master.gain.setTargetAtTime(AUDIO.muted?0:1,t,0.05);
      if (!AUDIO.muted){ AUDIO.ctx.resume().catch(()=>{}); AUDIO.nextT=Math.max(AUDIO.nextT,t+0.05); }
    } catch (e) {}
  }
  syncAudioButton();
  // 静音时暂停环境音乐，取消静音时恢复
  updateEnvBgm();
}
function toggleMute(){ setMuted(!AUDIO.muted); }

/* --- 背景音乐 / 音效音量（0~1，实时生效并持久化） -------------------- */
function setMusicVol(v){
  AUDIO.musicVol = clamp(v,0,1);
  try { localStorage.setItem(MUSIC_VOL_KEY, String(AUDIO.musicVol)); } catch (e) {}
  if (AUDIO.ready && AUDIO.music && AUDIO.ctx){
    const t=AUDIO.ctx.currentTime;
    try { AUDIO.music.gain.setTargetAtTime(AUDIO.musicVol, t, 0.04); } catch (e) {}
  }
  // 环境音乐音量即时跟随；音量为 0 时暂停，恢复时继续
  updateEnvBgm();
  syncAudioUI();
}
function setSfxVol(v){
  AUDIO.sfxVol = clamp(v,0,1);
  try { localStorage.setItem(SFX_VOL_KEY, String(AUDIO.sfxVol)); } catch (e) {}
  if (AUDIO.ready && AUDIO.sfxBus && AUDIO.ctx){
    const t=AUDIO.ctx.currentTime;
    try { AUDIO.sfxBus.gain.setTargetAtTime(AUDIO.sfxVol, t, 0.04); } catch (e) {}
  }
  syncAudioUI();
}
/* 同步主菜单 / 暂停面板上的音量滑块与百分比文字 */
function syncAudioUI(){
  const m=$('musicVol');   if (m) m.value=String(Math.round(AUDIO.musicVol*100));
  const s=$('sfxVol');     if (s) s.value=String(Math.round(AUDIO.sfxVol*100));
  const mt=$('musicVolVal'); if (mt) mt.textContent=Math.round(AUDIO.musicVol*100)+'%';
  const st=$('sfxVolVal');   if (st) st.textContent=Math.round(AUDIO.sfxVol*100)+'%';
}

function syncAudioButton(){
  const b=document.getElementById('btnAudio');
  if (b){
    b.textContent = AUDIO.muted ? '♪ OFF' : '♪ ON';
    b.classList.toggle('off',AUDIO.muted);
  }
}

function audioInfo(){
  const menus=bgmEls('menu'), battles=bgmEls('battle'), bosses=bgmEls('boss');
  const g=ENV_BGM.current?BGM_GROUPS[ENV_BGM.current]:null;
  const cur=g?g.els[g.idx]:null;
  return {
    ready:AUDIO.ready, state:AUDIO.ctx?AUDIO.ctx.state:'none',
    track:AUDIO.track, bpm:AUDIO.bpm, notes:AUDIO.notes, muted:AUDIO.muted,
    musicVol:AUDIO.musicVol, sfxVol:AUDIO.sfxVol,
    bgm:{
      menuCount:menus.length, battleCount:battles.length, bossCount:bosses.length,
      group:ENV_BGM.current,
      idx:g?g.idx:0,
      loop:g?!!g.loop:false,
      playing:cur?(!cur.paused):false,
      volume:cur?+cur.volume.toFixed(3):0,
      target:+bgmTargetVolume().toFixed(3),
      src:cur?(cur.getAttribute('src')||'').slice(0,22):'',
      /* 兼容旧断言：env 视为当前组的快照 */
      env:{ count:(g?g.els.length:0), idx:(g?g.idx:0),
            active:!!ENV_BGM.current,
            wanted:!!ENV_BGM.current,
            playing:cur?(!cur.paused):false,
            volume:cur?+cur.volume.toFixed(3):0,
            target:+bgmTargetVolume().toFixed(3),
            src:cur?(cur.getAttribute('src')||'').slice(0,22):'' },
    },
  };
}

/* --- 音效：按类型节流，自动开火时不会糊成一片噪音 -------------------- */
function sfx(type){
  if (!AUDIO.ready || AUDIO.muted || !AUDIO.ctx || AUDIO.ctx.state!=='running') return;
  const c=AUDIO.ctx, t=c.currentTime, bus=AUDIO.sfxBus;
  const gap={ gun:0.075, hit:0.045, warn:0.35, efire:0.12, rock:0.10,
              pickup:0.06, missile:0.18, explode:0.07, laser:0.16, shotgun:0.18, ricochet:0.12,
              minigun:0.045, ion:0.20 };
  const g=gap[type]||0.02;
  if (AUDIO.last[type]!==undefined && t-AUDIO.last[type]<g) return;
  AUDIO.last[type]=t;

  switch(type){
    case 'gun':
      noiseBurst(0.045,t,0.085,'highpass',1700,bus);
      playTone(210,'square',0.05,t,0.030,bus,120); break;
    case 'laser':
      // 激光：高频能量音，清亮穿透感
      playTone(980,'sawtooth',0.20,t,0.085,bus,380);
      playTone(1450,'square',0.14,t+0.02,0.05,bus,480);
      playTone(1960,'sine',0.10,t+0.04,0.03,bus,1200); break;
    case 'shotgun':
      // 散弹：低沉爆炸感 + 多弹丸迸发
      noiseBurst(0.14,t,0.16,'bandpass',650,bus);
      playTone(150,'square',0.12,t,0.08,bus,75);
      noiseBurst(0.06,t+0.03,0.06,'highpass',2200,bus); break;
    case 'ricochet':
      // 反弹弹：弹跳金属感 + 二次回响
      playTone(1300,'triangle',0.10,t,0.065,bus,850);
      playTone(880,'sine',0.07,t+0.035,0.04,bus,620);
      playTone(560,'triangle',0.06,t+0.07,0.028,bus,480); break;
    case 'minigun':
      noiseBurst(0.035,t,0.075,'highpass',1900,bus);
      playTone(260,'square',0.035,t,0.028,bus,140); break;
    case 'ion':
      playTone(700,'sawtooth',0.28,t,0.09,bus,240);
      playTone(1400,'sine',0.18,t+0.02,0.045,bus,600);
      noiseBurst(0.12,t,0.05,'highpass',3200,bus); break;
    case 'missile':
      playTone(760,'sawtooth',0.42,t,0.13,bus,150);
      noiseBurst(0.30,t,0.075,'bandpass',900,bus); break;
    case 'explode':
      noiseBurst(0.40,t,0.20,'lowpass',1100,bus);
      playTone(115,'sine',0.38,t,0.16,bus,42); break;
    case 'bigExplode':
      noiseBurst(0.72,t,0.30,'lowpass',850,bus);
      playTone(90,'sine',0.70,t,0.22,bus,32);
      playTone(180,'sawtooth',0.30,t,0.07,bus,60); break;
    case 'efire':
      playTone(340,'square',0.075,t,0.038,bus,190);
      noiseBurst(0.05,t,0.045,'highpass',1400,bus); break;
    case 'hit':
      playTone(520,'triangle',0.055,t,0.045,bus,310); break;
    case 'pickup':
      playTone(680,'sine',0.11,t,0.075,bus,1040); break;
    case 'supply':
      playTone(620,'sine',0.13,t,0.085,bus,940);
      playTone(940,'sine',0.16,t+0.10,0.075,bus,1240); break;
    case 'hurt':
      playTone(210,'square',0.30,t,0.15,bus,80);
      noiseBurst(0.22,t,0.10,'lowpass',700,bus); break;
    case 'warn':
      playTone(880,'square',0.08,t,0.032,bus,760); break;
    case 'boss':
      playTone(150,'sawtooth',0.85,t,0.14,bus,95);
      playTone(225,'square',0.60,t+0.16,0.07,bus,160); break;
    case 'rock':
      noiseBurst(0.24,t,0.13,'bandpass',480,bus);
      playTone(140,'triangle',0.20,t,0.09,bus,55); break;
    case 'break':
      noiseBurst(0.48,t,0.20,'lowpass',1500,bus);
      playTone(180,'triangle',0.34,t,0.12,bus,60); break;
    case 'ui':
      playTone(720,'sine',0.07,t,0.055,bus,900); break;
    case 'win':
      playTone(523,'triangle',0.22,t,0.10,bus);
      playTone(659,'triangle',0.22,t+0.16,0.10,bus);
      playTone(784,'triangle',0.42,t+0.32,0.11,bus); break;
    case 'lose':
      playTone(330,'sine',0.35,t,0.11,bus,220);
      playTone(220,'sine',0.55,t+0.24,0.10,bus,130); break;
  }
}
