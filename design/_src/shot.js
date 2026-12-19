const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
const p=await b.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});
await p.goto('file:///home/user/shelf/design/reference.html');await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
const dir=process.argv[2]||'/home/user/shelf/design/shots';require('fs').mkdirSync(dir,{recursive:true});
const shots=await p.$$('figure.shot');let i=0;
for(const s of shots){const cap=await s.$eval('figcaption',e=>e.textContent.trim());const pre=/^\d+ ·/.test(cap)?cap.match(/^\d+/)[0].padStart(2,'0')+'-':'x'+String(++i).padStart(2,'0')+'-';const name=pre+cap.replace(/^\d+ · /,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/-$/,'');await s.screenshot({path:`${dir}/${name}.png`});}
const comps=await p.$$('section.comp');let j=0;for(const c of comps){await c.screenshot({path:`${dir}/comp-${++j}.png`});}
await p.screenshot({path:`${dir}/full.png`,fullPage:true});
const fonts=await p.evaluate(()=>[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family+' '+f.weight+' '+f.style));console.log(fonts.join(', '));
await b.close()})();
