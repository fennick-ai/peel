const fs=require('fs');
const P=require('../../site/sites/peel/proj.js');
const B=require('../../site/sites/peel/briefs.js');
global.window={};eval(fs.readFileSync('../../site/sites/peel/data.js','utf8'));
const C=window.COUNTRIES;
let seed=12345;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
let CS=null;function ok(b,cfg,S){const r=B.evalBrief(b,cfg,S,CS);return r}
function centroidOf(S){let x=0,y=0,z=0;for(const s of S){x+=s.v[0];y+=s.v[1];z+=s.v[2]}const m=Math.hypot(x,y,z);return m<1e-6?[0,0]:P.toLL([x/m,y/m,z/m])}
const only=process.argv[2];
const out={};
for(const b of B.BRIEFS){
  if(only&&b.id!==only)continue;
  const S=P.regionSamples(b.region,C,b.region.world?400:260);
  CS=b.cutSet?P.regionSamples(b.cutSet,C,300):null;
  const cen=centroidOf(S);
  const res=[];
  for(const id of P.ORDER){
    const t=P.T[id]; if(t.fam==='gore')continue;
    const score=(cfg)=>{const r=ok(b,cfg,S);if(!r.ok)return 1e9+(isFinite(r.cost)?r.cost:1e6)+r.bad*1e5;return r.cost};
    const mk=(lon,lat,roll,p1,p2)=>({id,lon,lat,roll,phi1:p1,phi2:p2});
    let best=null,bs=Infinity;
    const trials=[];
    const nT=t.fam==='az'?120:t.par?500:300;
    for(let i=0;i<nT;i++){
      const lon=i<20?cen[0]+(rnd()-.5)*40:rnd()*360-180, lat=i<20?cen[1]+(rnd()-.5)*40:Math.asin(rnd()*2-1)*180/Math.PI;
      const roll=t.fam==='az'?0:(rnd()<.5?0:rnd()<.5?90:rnd()*360-180);
      let p1=0,p2=60;
      if(t.par==='two'){p1=(rnd()-.5)*140;p2=p1+10+rnd()*60;if(p2>85)p2=85} else if(t.par==='phi1')p1=rnd()*60;
      const c=mk(lon,lat,roll,p1,p2); trials.push([score(c),c]);
    }
    trials.push([score(mk(cen[0],0,0,0,60)),mk(cen[0],0,0,0,60)]);
    trials.sort((a,b)=>a[0]-b[0]);
    for(const [s0,c0] of trials.slice(0,4)){
      let c={...c0},s=s0,step=12;
      for(let it=0;it<60&&step>0.05;it++){
        let imp=false;
        for(const k of ['lon','lat','roll','phi1','phi2']){
          if(k==='roll'&&t.fam==='az')continue; if(k==='phi1'&&!t.par)continue;if(k==='phi2'&&t.par!=='two')continue;
          for(const sg of [1,-1]){const c2={...c};c2[k]+=sg*step; if(k==='lat')c2.lat=Math.max(-90,Math.min(90,c2.lat)); if(k==='phi1'||k==='phi2'){c2[k]=Math.max(-85,Math.min(85,c2[k]))} const s2=score(c2); if(s2<s-1e-9){c=c2;s=s2;imp=true}}
        }
        if(!imp)step/=2;
      }
      if(s<bs){bs=s;best=c}
    }
    res.push({id,cost:bs,cfg:best});
  }
  res.sort((a,b)=>a.cost-b.cost);
  console.log(b.id, res.slice(0,5).map(r=>r.id+':'+r.cost.toFixed(2)).join('  '), '| ok count',res.filter(r=>r.cost<1e8).length);
  out[b.id]=res.filter(r=>r.cost<1e8).map(r=>({id:r.id,cost:+r.cost.toFixed(3),cfg:Object.fromEntries(Object.entries(r.cfg).map(([k,v])=>[k,typeof v==='number'?+v.toFixed(1):v]))}));
}
fs.writeFileSync(only?'baked_'+only+'.json':'baked.json',JSON.stringify(out));
