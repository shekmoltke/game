/* 角落卡死回归测试：测量「敌机在角落区域内是否真的动不了」
 * 用法: node test-corner.js [html路径]
 *
 * 【口径修正】旧版有两个会让读数失真的地方：
 *   1) 用最近邻(bd<140)重建个体轨迹 —— 同类型多机交汇时互相串线，
 *      把不同个体的位移接在一起，低速/高速被平均掉。
 *   2) 低位移阈值 LOW=0.55 对所有机种都用同一个绝对值，
 *      但重型机 cfgSpeed 只有 72、轻型 104，慢机即使正常飞也常年"低位移"。
 * 现在改为：
 *   · 逐帧按敌机对象引用（Map 键）跟踪，个体身份绝对可靠；
 *   · 低位移按「该机种巡航速度」归一化：位移 < 巡航速度×1/60×0.55 才算低位移；
 *   · 卡死 = 盒内帧数>=120 且 低位移占比>55% 且 路径长度/最远跨度<2.5（原地打转）。
 */
const path=require('path'),fs=require('fs');const{pathToFileURL}=require('url');
let pw=null;for(const c of ['C:/Users/zhou/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright','playwright','playwright-core']){try{pw=require(c);break}catch(e){}}
const CHROME=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p=>fs.existsSync(p));
const HTML = process.argv[2] || path.resolve(__dirname,"..","05-2D可玩Demo.html");

(async()=>{
  const b=await pw.chromium.launch({executablePath:CHROME,headless:true,args:['--no-sandbox']});
  const page=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  page.on('pageerror',e=>console.error('PAGE ERROR:',e.message));
  await page.goto(pathToFileURL(HTML).href,{waitUntil:'load',timeout:180000});
  await page.waitForFunction(()=>!!window.SkyWing2D,null,{timeout:90000});
  // 满级存档，避免玩家被秒导致 pin 失效
  await page.evaluate(()=>{
    const s={up:{missile:3,engine:6,shield:3,weapon:'bullet',
            weapons:{bullet:6,shotgun:0,ricochet:0,homing:0,minigun:0,ion:0},
            missileFast:1,autoLoad:0},
      exp:16000,mat:{alloy:999,crystal:999,core:999,chip:9},best:10};
    localStorage.setItem('skywing2d.save.v1',JSON.stringify(s));
  });
  await page.reload({waitUntil:'load'});
  await page.waitForFunction(()=>!!window.SkyWing2D,null,{timeout:90000});

  const res=await page.evaluate(()=>{
    const S=window.SkyWing2D;
    const cv=document.querySelector('canvas');
    const W=cv.width/(window.devicePixelRatio||1);
    const H=cv.height/(window.devicePixelRatio||1);
    const BOX=240, SECS=10;
    const corners=[[BOX*0.3,BOX*0.3],[W-BOX*0.3,BOX*0.3],[BOX*0.3,H-BOX*0.3],[W-BOX*0.3,H-BOX*0.3]];
    const cname=['左上','右上','左下','右下'];
    const stuck=[]; const summary=[];
    let allBox=0, allLow=0;            // 全场角落盒内的「低位移帧」占比（核心指标）
    for (const lv of [2,4,7,9]){
      for (let ci=0;ci<4;ci++){
        const q=corners[ci];
        S.start(lv); S.god(true); S.pinPlayer(q[0],q[1]);
        /* 按对象引用跟踪：Map 的键就是敌机对象本身，绝不会串线 */
        const tracks=new Map();
        const dt=1/60;
        for (let k=0;k<SECS*60;k++){
          S.step(dt);
          for (const e of S.enemyList()){
            if (e.isBoss) continue;
            let tr=tracks.get(e);
            if (!tr){ tr={type:e.type,x:e.x,y:e.y,r:e.r,pts:[],sp:e.cfg.speed}; tracks.set(e,tr); }
            tr.x=e.x; tr.y=e.y;
            tr.pts.push({x:e.x,y:e.y});
          }
        }
        let boxF=0, lowF=0;
        for (const t of tracks.values()){
          if (t.pts.length<120) continue;
          const inBox=[];
          for (const p of t.pts){
            const dx=Math.min(p.x-t.r, W-p.x-t.r);
            const dy=Math.min(p.y-t.r, H-p.y-t.r);
            if (dx<BOX && dy<BOX) inBox.push(p);
          }
          if (inBox.length<120) continue;
          /* 低位移阈值按该机种巡航速度归一化（每秒位移 = cfg.speed，
           * 60fps 下单帧满速位移 = sp/60；低于其 55% 视为"没在飞"） */
          const perFrameFull = t.sp/60;
          const thresh = Math.max(0.35, perFrameFull*0.55);
          let low=0, len=0;
          for (let i=1;i<inBox.length;i++){
            const d=Math.hypot(inBox[i].x-inBox[i-1].x, inBox[i].y-inBox[i-1].y);
            len+=d;
            if (d < thresh) low++;
          }
          const xs=inBox.map(p=>p.x), ys=inBox.map(p=>p.y);
          const span=Math.hypot(Math.max(...xs)-Math.min(...xs), Math.max(...ys)-Math.min(...ys));
          const lowPct=low/inBox.length;
          const eff = len/Math.max(span,1);
          boxF+=inBox.length; lowF+=low;
          const rec={lv,corner:cname[ci],type:t.type,frames:t.pts.length,
            boxFrames:inBox.length,lowPct:+(lowPct*100).toFixed(1),
            span:+span.toFixed(1),pathLen:+len.toFixed(1),eff:+eff.toFixed(2),
            x:Math.round(inBox[inBox.length-1].x),y:Math.round(inBox[inBox.length-1].y)};
          if (lowPct>0.55 && eff<2.5) stuck.push(rec);
        }
        allBox+=boxF; allLow+=lowF;
        summary.push({lv,corner:cname[ci],tracks:tracks.size,boxPct:boxF?+(100*lowF/boxF).toFixed(1):0});
      }
    }
    return {W,H,stuckCount:stuck.length,stuck,summary,
      lowPctAll:+(100*allLow/Math.max(allBox,1)).toFixed(2)};
  });

  console.log('canvas',res.W,res.H,'cornerLowMotion%',res.lowPctAll);
  console.log('summary:',JSON.stringify(res.summary));
  console.log('STUCK',res.stuckCount);
  for (const s of res.stuck) console.log(JSON.stringify(s));
  // 闸门：角落盒内「低位移帧」占比 > 45% 视为敌机在角落里磨蹭（用户可感知）
  const FAIL = res.lowPctAll > 45;
  console.log(FAIL ? 'FAIL cornerLowMotion' : 'PASS cornerLowMotion');
  await b.close();
  if (FAIL) process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
