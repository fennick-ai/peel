const c=require("../countries.json");
const out=[];
for(const f of c.features){
  const p=f.properties; let polys=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates;
  const rings=[];
  for(const poly of polys){ // outer ring only (holes rare: Lesotho in SA - handle as outer-ring list w/ holes flagged skip)
    const r=poly[0].map(q=>[Math.round(q[0]*20)/20,Math.round(q[1]*20)/20]);
    const d=[];for(const q of r){const l=d[d.length-1];if(!l||l[0]!==q[0]||l[1]!==q[1])d.push(q)}
    if(d.length>3)rings.push(d.flat());
  }
  out.push({n:p.NAME,a:p.ISO_A3,c:p.CONTINENT,p:p.POP_EST,r:rings});
}
require("fs").writeFileSync("../../site/sites/peel/data.js","window.COUNTRIES="+JSON.stringify(out)+";\n");
console.log(out.length, require("fs").statSync("../../site/sites/peel/data.js").size);
