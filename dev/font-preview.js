// Temporary preview renderer: capture identical, real launcher views with each font.
const fs = require('fs'), path = require('path'), { start, wait } = require('./browser');
const home = { v: 7, slots: { 1: 'ps5', 2: 'switch', 3: 'steamdeck', 4: 'appletv' }, set: { 1: true, 2: true, 3: true, 4: true }, order: [4, 2, 3, 1], last: 4, glass: true };
(async () => {
  const browser = await start(), shots = [];
  try {
    for (const [label, family, note] of [['Current system', '"SamsungOne", "Segoe UI", sans-serif', 'Native fallback in the PC simulation'], ['Geist', 'Geist, sans-serif', 'Recommended · precise, compact'], ['Inter', 'InterPreview, sans-serif', 'Alternative · wider, open shapes']]) {
      const page = await browser.open('localStorage.setItem("launcher",' + JSON.stringify(JSON.stringify(home)) + ')');
      await page.run(async (family) => {
        const face = new FontFace('InterPreview', 'url("fonts/Inter-Preview.woff2")', { weight: '100 900' });
        document.fonts.add(face);
        document.body.style.setProperty('--ui-font', family);
        if (family.startsWith('InterPreview')) await face.load();
        if (family.startsWith('Geist')) await document.fonts.load('400 26px Geist');
        await document.fonts.ready;
        const clock = document.getElementById('clock');
        const fixClock = () => { if (clock.textContent !== '7:41 PM') clock.textContent = '7:41 PM'; };
        new MutationObserver(fixClock).observe(clock, { childList: true, subtree: true, characterData: true });
        fixClock();
      }, family);
      await wait(1100);
      const r = await page.send('Page.captureScreenshot', { format:'png', clip:{ x:1336, y:64, width:528, height:836, scale:1 } });
      shots.push({ label, note, data:r.data });
      await page.close();
    }
    const page=await browser.open('');
    await page.run(async shots => {
      const board=document.createElement('section');
      Object.assign(board.style,{position:'fixed',inset:'0',zIndex:'999999',width:'1920px',height:'1080px',background:'#11151b',color:'#f2f4f8',padding:'32px 90px',font:'400 28px/1.25 Geist, sans-serif',boxSizing:'border-box'});
      const heading=document.createElement('h1'); heading.textContent='Launcher typography'; heading.style.cssText='font-size:44px;font-weight:550;letter-spacing:-1.4px;margin:0 0 8px'; board.append(heading);
      const sub=document.createElement('p'); sub.textContent='Three actual renders of the same Glass Tray screen at the same scale.'; sub.style.cssText='font-size:24px;color:#adb9c9;margin:0 0 22px'; board.append(sub);
      const grid=document.createElement('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:48px'; board.append(grid);
      for(const shot of shots) {
        const column=document.createElement('div');
        const label=document.createElement('h2');label.textContent=shot.label;label.style.cssText='font-size:27px;font-weight:550;margin:0;color:'+(shot.label==='Geist'?'#a9e0c3':'#f2f4f8');column.append(label);
        const note=document.createElement('p');note.textContent=shot.note;note.style.cssText='font-size:18px;color:#adb9c9;margin:6px 0 12px';column.append(note);
        const image=document.createElement('img');image.src='data:image/png;base64,'+shot.data;image.style.cssText='display:block;width:528px;height:836px;border-radius:16px;border:1px solid #344052;box-sizing:border-box';column.append(image);grid.append(column);
      }
      document.body.append(board);
      await Promise.all(Array.from(board.querySelectorAll('img'), i=>i.decode()));
      await document.fonts.ready;
    }, shots);
    const r=await page.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(__dirname,'..','docs','font-comparison.png'),Buffer.from(r.data,'base64'));
  } finally { await browser.stop(); }
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
