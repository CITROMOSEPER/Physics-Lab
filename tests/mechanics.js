// Mechanics against exact answers (run by tests/run.py). ok / BAD: got / wanted.
let n=0; const C=(type,x,y,o={})=>({id:'c'+(n++),type,x,y,rot:o.rot||0,...(o.q?{q:o.q}:TYPES[type].pts?{q:TYPES[type].pts}:{}),props:{...defaultProps(type),...o.p}});
const S=(components,settings={})=>buildWorld({components,settings});
const run=(N,T,f)=>{const w=N.world;while(w.t<T-1e-9){if(!w.step()){console.log('  FAIL '+w.error);break}f&&f(w)}return w};
const out=(name,got,want,tol)=>console.log((Math.abs(got-want)<=tol?'ok   ':'BAD  ')+name+': '+(+got.toPrecision(7))+' / '+(+want.toPrecision(7)));
const G=9.81;
{ // point pendulum, 60 degrees, L=1: exact period
 const th=Math.PI/3,x=10*Math.sin(th),y=10*Math.cos(th);const bar=C('bar',0,0,{q:[[x,y]],p:{m:1e-3}});
 const N=S([bar,C('anchor',0,0),C('wheel',x,y,{p:{m:1000,r:0.0101,hits:false}})]);const w=N.world,b=N.els.get(bar.id).body;
 let p=b.x>0,t=[],px=b.x;const E0=w.energy().total;run(N,10,()=>{if(px<0&&b.x>=0)t.push(w.t-w.dt*b.x/(b.x-px));px=b.x});
 let a=1,g=Math.cos(th/2);for(let i=0;i<20;i++)[a,g]=[(a+g)/2,Math.sqrt(a*g)];
 out('pendulum period 60°',(t[t.length-1]-t[0])/(t.length-1),2*Math.PI*Math.sqrt(1/G)/a,2e-5);out(' its energy drift',(w.energy().total-E0)/E0,0,1e-9);out(' DOF (wheel spins freely)',w.dof,2,0);
}
{ // double pendulum energy
 const N=S([C('bar',0,0,{q:[[5,0]]}),C('bar',5,0,{q:[[5,0]]}),C('anchor',0,0)]);const E=N.world.energy().total;N.world.v;run(N,30);console.log('double pendulum energy change in 30 s: '+(N.world.energy().total-E).toExponential(2)+' J');}
{ const m=C('block',0,8,{p:{m:2,hits:false}}),N=S([C('spring',0,0,{q:[[0,8]],p:{k:200}}),m]);const b=N.els.get(m.id).body,y0=b.y;let lo=0;run(N,Math.PI*Math.sqrt(2/200),()=>{lo=Math.min(lo,b.y-y0)});out('spring lowest point',lo,-2*2*G/200,1e-6);}
{ const m=C('block',0,8,{p:{m:2,hits:false}}),c=4,N=S([C('spring',0,0,{q:[[0,8]],p:{k:200,c}}),m],{g:0});const b=N.els.get(m.id).body,y0=b.y;b.vy=1;const z=c/(2*2),wd=Math.sqrt(100-z*z);run(N,1.234);out('damped oscillation',b.y-y0,Math.exp(-z*1.234)/wd*Math.sin(wd*1.234),1e-7);}
{ // slider crank r=.2 l=.6 at 60rpm
 const cr=C('bar',0,0,{q:[[2,0]]}),rod=C('bar',2,0,{q:[[6,0]]}),p=C('block',8,0,{p:{hits:false}});const N=S([cr,rod,p,C('rail',4,0,{q:[[8,0]]}),C('motor',0,0)]);run(N,1.3);const a=2*Math.PI*1.3;out('slider–crank piston',N.els.get(p.id).body.x,.2*Math.cos(a)+Math.sqrt(.36-.04*Math.sin(a)**2),1e-8);out(' DOF',N.world.dof,0,0);console.log(' errors '+JSON.stringify(N.errors));}
{ // ramp
 for(const mu of [0.6,0.3]){const deg=25*Math.PI/180,L=60;const gr=C('ground',0,0,{q:[[L*Math.cos(deg),L*Math.sin(deg)]],p:{mu,e:0}});const h=1.5;const X=10,cx=X*Math.cos(deg)+h*Math.sin(deg),cy=X*Math.sin(deg)-h*Math.cos(deg);const bl=C('block',cx,cy,{rot:25,p:{mu,e:0,w:.6,h:.3}});const N=S([gr,bl]);const b=N.els.get(bl.id).body,x0=b.x,y0=b.y;run(N,1);const d=Math.hypot(b.x-x0,b.y-y0);const a=Math.max(0,G*(Math.sin(deg)-mu*Math.cos(deg)));out('block on 25° ramp, friction '+mu,d,a/2,2e-3);}}
{ // rolling ball
 const deg=20*Math.PI/180;const gr=C('ground',0,0,{q:[[100*Math.cos(deg),100*Math.sin(deg)]]});const r=1.5,X=5;const b0=C('wheel',X*Math.cos(deg)+r*Math.sin(deg),X*Math.sin(deg)-r*Math.cos(deg),{p:{e:0}});const N=S([gr,b0]);const b=N.els.get(b0.id).body,x0=b.x,y0=b.y;run(N,1);out('disc rolling down 20°',Math.hypot(b.x-x0,b.y-y0),G*Math.sin(deg)*2/3/2,2e-3);}
{ const b0=C('wheel',5,-11.5,{p:{e:0.8}});const N=S([C('ground',0,0,{p:{e:0}}),b0]);const b=N.els.get(b0.id).body;let up=false,top=0;run(N,2.2,()=>{if(b.vy>0)up=true;if(up&&b.vy>0)top=Math.max(top,b.y);else if(top)up=false});out('ball, bounce 0.8, first height',top-.15,.64*1.0,6e-3);}
{ const b0=C('wheel',5,-11.5,{p:{e:1}});const N=S([C('ground',0,0,{p:{e:0}}),b0]);const E=N.world.energy().total;run(N,20);out('ball, bounce 1: energy after 20 s',N.world.energy().total/E,1,1e-3);}
{ const m1=C('block',-3,10,{p:{m:1,hits:false}}),m2=C('block',3,10,{p:{m:2,hits:false}});const r=C('rope',-3,10,{q:[[1,-10],[5,-10],[6,0]].map(([a,b],i)=>i==0?[0,-10]:i==1?[6,-10]:[6,0])});const N=S([m1,m2,r]);const b=N.els.get(m2.id).body,y0=b.y;run(N,.5);out('Atwood 1:2',y0-b.y,G/3*.125,1e-3);out(' rope pull',N.world.contacts[0].rows[0].F,4/3*G,.02);}
{ const a=C('gear',0,0,{p:{n:20}}),b=C('gear',6,0,{p:{n:40}});const N=S([a,b,C('motor',0,0),C('anchor',6,0)]);run(N,2);out('gears 20:40',N.els.get(b.id).body.a,-2*Math.PI,1e-8);}
{ const sun=C('gear',0,0,{p:{n:20}}),pl=C('gear',4,0,{p:{n:20}}),ring=C('ring',0,0,{p:{n:60,fixed:true}}),car=C('bar',0,0,{q:[[4,0]]});const N=S([sun,pl,ring,car,C('motor',0,0)]);run(N,1);out('planetary: carrier turn',N.els.get(car.id).body.a,2*Math.PI/4,1e-7);console.log(' dof '+N.world.dof+' '+JSON.stringify(N.errors));}
{ // stack of 8
 const bs=[];for(let i=0;i<8;i++)bs.push(C('block',7,-1.5-3*i,{p:{e:0}}));const N=S([C('ground',0,0,{p:{e:0}}),...bs]);const t0=performance.now();run(N,3);const b=N.els.get(bs[7].id).body;out('stack of 8 stays',b.x,.7,1e-3);out(' height',b.y,2.25,3e-3);console.log(' ms per simulated s '+((performance.now()-t0)/3).toFixed(0));let F=N.world.contacts.filter(c=>c.A===N.world.bodies[0]).reduce((s,c)=>s+c.rows[0].F,0);out(' floor carries',F,8*G,.5);}
{ const wh=C('wheel',0,0,{p:{m:2,r:.2,hits:false}});const N=S([wh,C('motor',0,0,{p:{rpm:600,max:.5}})]);const b=N.els.get(wh.id).body;run(N,1);out('motor that can stall: spin after 1 s',b.w,.5/.04,1e-3);}
{ // locked
 const N=S([C('bar',0,0,{q:[[4,0]]}),C('bar',4,0,{q:[[0,4]]}),C('bar',4,4,{q:[[-4,-4]]}),C('anchor',4,4),C('motor',0,0)]);const w=N.world;run(N,.5);console.log('truss + motor: '+w.error);}
{ // parallelogram with extra bar (redundant)
 const N=S([C('bar',0,0,{q:[[0,4]]}),C('bar',4,0,{q:[[0,4]]}),C('bar',8,0,{q:[[0,4]]}),C('bar',0,4,{q:[[8,0]]}),C('anchor',4,0),C('anchor',8,0),C('motor',0,0)]);run(N,3);console.log('redundant linkage: '+(N.world.error||'ok')+' dof '+N.world.dof);}
{ // chain of 30, speed
 const cs=[C('anchor',0,0)];for(let i=0;i<30;i++)cs.push(C('bar',i*2,0,{q:[[2,0]],p:{m:.1}}));const N=S(cs);const E=N.world.energy().total;const t0=performance.now();run(N,2);console.log('chain of 30: '+((performance.now()-t0)/2).toFixed(0)+' ms per s, energy change '+(N.world.energy().total-E).toExponential(2));}
{ const bs=[];for(let i=0;i<5;i++)bs.push(C('wheel',i*3.002,10,{p:{r:.15,e:1,mu:0}}),C('bar',i*3.002,0,{q:[[0,10]],p:{m:.001}}),C('anchor',i*3.002,0));bs[0].x-=8;bs[0].y=6;bs[1].q=[[-8,6]];const N=S(bs);const last=N.els.get(bs[12].id).body,first=N.els.get(bs[0].id).body,x4=last.x;let mx=0;run(N,1.1,()=>{mx=Math.max(mx,last.x-x4)});out("Newton's cradle: last ball swings out",mx,.8,.03);}
{ const w1=C('wheel',2,-1.5,{p:{e:0}}),w2=C('wheel',8,-1.5,{p:{e:0}}),b=C('block',5,-2.5,{p:{w:.9,h:.2,m:3,hits:false}});const N=S([C('ground',-5,0,{q:[[100,0]]}),b,w1,w2,C('motor',2,-1.5,{p:{mount:'part',rpm:-100}}),C('pin',8,-1.5)]);run(N,2);console.log('cart '+JSON.stringify(N.errors)+' dof '+N.world.dof);out(' speed',N.els.get(b.id).body.vx,.15*100*Math.PI/30,.05);}
return 'done';
