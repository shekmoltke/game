const path=require('path'),fs=require('fs');const{pathToFileURL}=require('url');
let pw=null;for(const c of ['C:/Users/zhou/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright','playwright','playwright-core']){try{pw=require(c);break}catch(e){}}
const CHROME=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p=>fs.existsSync(p));
const HTML=path.resolve(__dirname,'..','05-2D可玩Demo.html');
const fails=[];
const ok=(c,m,x)=>{ if(c)console.log('  ok    '+m+(x?'  '+JSON.stringify(x):'')); else{console.log('  FAIL  '+m);fails.push(m);} };
(async()=>{
  const b=await pw.chromium.launch({executablePath:CHROME,headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const page=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));
  await page.goto(pathToFileURL(HTML).href,{waitUntil:'load'});
  await page.waitForFunction(()=>!!window.SkyWing2D);
  const ev=(f,a)=>page.evaluate(f,a);

  console.log('\n[A] 机库布局：下一关按钮可见/可点');
  // 造一个已通关第1关的存档，进机库
  await ev(()=>{ SkyWing2D.reset(); SkyWing2D.setBest(1); });
  await ev(()=>{ SkyWing2D.start(0); SkyWing2D.god(true); SkyWing2D.killAll(); SkyWing2D.simulate(3); });
  // 进机库
  await ev(()=>{ const r=document.getElementById('btnToHangar'); if(r) r.click(); });
  await page.waitForTimeout(120);
  const hangar = await ev(()=>{
    const box=document.querySelector('#screen-hangar .box');
    const btn=document.getElementById('btnNext');
    if(!box||!btn) return null;
    const br=box.getBoundingClientRect(), nr=btn.getBoundingClientRect();
    const boxVisible=br.bottom<=window.innerHeight && br.top>=0;
    const btnVisible=nr.bottom<=br.bottom && nr.top>=br.top && nr.width>0 && nr.height>0;
    return { boxBottom:Math.round(br.bottom), btnBottom:Math.round(nr.bottom),
             btnTop:Math.round(nr.top), boxVisible, btnVisible,
             canScroll:document.getElementById('upGrid').scrollHeight>document.getElementById('upGrid').clientHeight };
  });
  ok(hangar && hangar.btnVisible, '机库"出击下一关"按钮完全可见', hangar);
  ok(hangar && hangar.boxVisible, '机库面板完整显示在视口内', hangar);

  console.log('\n[B] 主界面飞机背景可见性');
  await ev(()=>SkyWing2D.toMenu());
  await page.waitForTimeout(300);
  const bg = await ev(()=>{
    const cv=document.getElementById('game'); const c=cv.getContext('2d');
    const d=c.getImageData(0,0,cv.width,cv.height).data;
    // 统计菜单画布上"非背景色"像素占比（背景有飞机剪影 → 有色彩差异）
    let colorful=0, total=0;
    for(let i=0;i<d.length;i+=4*97){ total++; const r=d[i],g=d[i+1],b=d[i+2];
      if(Math.abs(r-13)>18||Math.abs(g-32)>18||Math.abs(b-48)>18) colorful++; }
    return { ratio:+(colorful/total).toFixed(3), total };
  });
  ok(bg.ratio>0.06, '主界面飞机背景剪影占画面比例>6%（明显可见）', bg);

  console.log('\n[C] 敌人强度回调（对比本轮与上轮）');
  const fire = await ev(()=>{
    function sim(lv){
      SkyWing2D.start(lv); SkyWing2D.god(true);
      const st0=SkyWing2D.stats().enemyShots;
      for(let i=0;i<600;i++) SkyWing2D.simulate(1/60);
      return SkyWing2D.stats().enemyShots-st0;
    }
    return { lv1:sim(0), lv5:sim(4) };
  });
  ok(fire.lv1>0, '第 1 关仍会开火', fire);
  // 预判角：移动 vs 静止差异仍存在（预判特性保留）
  const lead=await ev(()=>SkyWing2D.leadAngle(300,200));
  ok(Math.abs(lead.moving-lead.still)>1e-3, '预判射击特性保留', lead);

  ok(errs.length===0, '无运行时错误', { errors:errs.slice(0,5) });
  console.log('\n=== 结果: '+(fails.length?('FAILED '+fails.length):'ALL PASS')+' ===');
  await b.close(); process.exit(fails.length?1:0);
})().catch(e=>{console.error('CRASH',e.stack||e);process.exit(2);});
