// Load analysis against statics tables (run by tests/run.py). ok / BAD: got / wanted.
const says=(name,got,want)=>console.log((String(got).includes(want)?'ok   ':'BAD  ')+name+': '+got);
let n=0; const C=(type,x,y,o={})=>({id:'c'+(n++),type,x,y,rot:o.rot||0,...(o.q?{q:o.q}:TYPES[type].pts?{q:TYPES[type].pts}:{}),props:{...defaultProps(type),...o.p}});
const A=(components,own=false)=>{const s={components,settings:{}};return new Loads(s,buildWorld(s),own)};
const out=(name,got,want,tol=1e-4)=>console.log((Math.abs(got-want)<=tol*Math.max(1,Math.abs(want))?'ok   ':'BAD  ')+name+': '+(+got.toPrecision(6))+' / '+(+want.toPrecision(6)));
const mx=(b,k)=>b.s.reduce((a,p)=>Math.abs(p[k])>Math.abs(a)?p[k]:a,0);
const bar=(x,y,L,p)=>C('bar',x,y,{q:[[L,0]],p});
{const b=bar(0,0,60);const r=A([b,C('anchor',0,0),C('roller',60,0),C('force',20,0,{q:[[0,4]],p:{F:90}})]);const q=r.bar(b.id);out('point load, left support',r.supports[0].fy,60);out(' right',r.supports[1].fy,30);out(' largest moment Pab/L',mx(q,'M'),90*2*4/6);out(' shear left',q.s[0].V,60);out(' shear right',q.s[q.s.length-1].V,-30);out(' bending under it Pa²b²/3EIL',q.s.find(p=>Math.abs(p.t-2)<1e-9).w,-90*4*16/(3*1000*6));}
{const b=bar(0,0,40);const r=A([b,C('anchor',0,0),C('roller',40,0),C('spread',0,0,{q:[[40,0]],p:{q1:50,q2:50}})]);const q=r.bar(b.id);out('spread load qL²/8',mx(q,'M'),50*16/8);out(' bending 5qL⁴/384EI',mx(q,'w'),-5*50*256/(384*1000));}
{const b=bar(0,0,40);const r=A([b,C('anchor',0,0),C('roller',40,0),C('spread',0,0,{q:[[40,0]],p:{q1:0,q2:60}})]);const q=r.bar(b.id);out('triangle load: right support qL/3',r.supports[1].fy,80);out(' moment qL²/9√3',mx(q,'M'),60*16/(9*Math.sqrt(3)));out(' bending .00652qL⁴/EI',mx(q,'w'),-.00652*60*256/1000,3e-3);}
{const b=bar(0,0,30);const r=A([b,C('clamp',0,0),C('force',30,0,{q:[[0,4]],p:{F:20}})]);const q=r.bar(b.id);out('cantilever moment',q.s[0].M,-60);out(' end PL³/3EI',q.s[q.s.length-1].w,-20*27/3000);out(' wall turns it back',r.supports[0].m,60);}
{const b=bar(0,0,30);const r=A([b,C('clamp',0,0),C('clamp',30,0,{rot:180}),C('spread',0,0,{q:[[30,0]],p:{q1:40,q2:40}})]);const q=r.bar(b.id);out('built in at both ends qL²/12',q.s[0].M,-30);out(' middle qL²/24',q.s.reduce((a,p)=>Math.max(a,p.M),0),15);}
{const b=bar(0,0,80);const r=A([b,C('anchor',0,0),C('roller',40,0),C('roller',80,0),C('spread',0,0,{q:[[80,0]],p:{q1:10,q2:10}})]);const q=r.bar(b.id);out('three supports: middle 10qL/8',r.supports.find(s=>s.c.x===40).fy,1.25*10*4);out(' over it −qL²/8',q.s.find(p=>Math.abs(p.t-4)<1e-9).M,-20);}
{const b=bar(0,0,60);const r=A([b,C('anchor',10,0),C('roller',50,0),C('force',60,0,{q:[[0,3]],p:{F:12}}),C('moment',30,0,{p:{T:8}})]);out('overhang and moment: right',r.supports.find(s=>s.c.type==='roller').fy,(12*5-8)/4);out(' left',r.supports.find(s=>s.c.type==='anchor').fy,12-13);}
{// plank laid on two fixed blocks with masses standing on it, one on the other
 const b=bar(0,0,40);const s1=C('block',5,1.86,{p:{w:.02,h:.3,fixed:true}}),s2=C('block',35,1.86,{p:{w:.02,h:.3,fixed:true}});const m1=C('block',15,-1.36,{p:{w:.4,h:.2,m:4}}),m2=C('wheel',15,-3.36,{p:{r:.1,m:1}}),m3=C('block',30,-1.5,{p:{w:.4,h:.2,m:2}});const r=A([b,s1,s2,m1,m2,m3]);const L=r.supports.filter(s=>s.c===s1).reduce((a,s)=>a+s.fy,0);out('laid on two blocks, 5 kg and 2 kg: left',L,9.81*(5*2+2*.5)/3,5e-3);}
{const b=bar(0,0,40);const r=A([b,C('block',5,1.86,{p:{w:.02,h:.3,fixed:true}}),C('block',25,1.86,{p:{w:.02,h:.3,fixed:true}}),C('block',38,-1.36,{p:{m:5,h:.2}})]);says('a plank that tips over',r.error,'lift off');}
{const b=bar(0,0,40);says('one support',A([b,C('anchor',0,0)]).error,'still move');says('two rollers',A([b,C('roller',0,0),C('roller',40,0)]).error,'still move');}
{// triangle truss 2 m wide, 1 m high, 100 N on top
 const h=10;const a=C('bar',0,0,{q:[[10,-h]]}),c=C('bar',10,-h,{q:[[10,h]]}),d=C('bar',0,0,{q:[[20,0]]});const r=A([a,c,d,C('anchor',0,0),C('roller',20,0),C('force',10,-h,{q:[[0,-4]],p:{F:-100}})]);out('truss: sloping bars pressed',mx(r.bar(a.id),'N'),-50*Math.SQRT2,2e-3);out(' lower bar pulled',mx(r.bar(d.id),'N'),50,2e-3);}
{const b=bar(0,0,40);const r=A([b,C('anchor',0,0),C('rope',40,0,{q:[[-40,-30]]}),C('rope',20,0,{q:[[0,6]]}),C('block',20,6,{p:{m:3}})]);out('beam on a rope, 3 kg hung in the middle: pull',r.sticks[0].F,3*9.81/2/.6);out(' normal force',mx(r.bar(b.id),'N'),-3*9.81/2/.6*.8);}
{const b=bar(0,0,40,{m:4});const r=A([b,C('anchor',0,0),C('roller',40,0)],true);out('own weight',r.supports[0].fy,2*9.81);}
{// Gerber: two beams hinged
 const a=bar(0,0,30),c=bar(30,0,30);const r=A([a,c,C('clamp',0,0),C('roller',60,0),C('force',45,0,{q:[[0,3]],p:{F:10}})]);out('hinged beams: wall moment',r.supports[0].m,15);out(' hinge moment',r.bar(a.id).s.slice(-1)[0].M,0,1e-6);}
