/* Shared data layer (localStorage stands in for the MySQL database), session handling & navigation */
const K='rto_';
const get=(k,d)=>{try{const v=localStorage.getItem(K+k);return v===null?d:JSON.parse(v)}catch(e){return d}};
const set=(k,v)=>{try{localStorage.setItem(K+k,JSON.stringify(v))}catch(e){}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>{let x=5381;for(const c of s)x=((x*33)^c.charCodeAt(0))>>>0;return 'h'+x.toString(16)}; // demo only - use bcrypt on a real server
const nid=a=>a.reduce((m,x)=>Math.max(m,x.id),0)+1;
const $=(s,r=document)=>r.querySelector(s);
const fmt=t=>new Date(t).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short'});
const isPeak=()=>{const h=new Date().getHours();return (h>=6&&h<9)||(h>=16&&h<20)};
const stageName=id=>(get('stages',[]).find(s=>s.id===id)||{}).name||'?';
const routeOf=id=>get('routes',[]).find(r=>r.id===id);
const userOf=id=>(get('users',[]).find(u=>u.id===id)||{}).full_name||'Unknown';

function seed(){
  if(get('seeded'))return;
  const names=[['CBD','Nairobi CBD'],['Westlands','Westlands'],['Kangemi','Westlands'],['Ngong Road','Dagoretti'],['Kawangware','Dagoretti'],['Karen','Karen'],['Madaraka','Lang\'ata'],['Rongai','Kajiado North'],['Roysambu','Thika Road'],['Githurai 45','Thika Road'],['Kasarani','Kasarani'],['Eastleigh','Eastleigh'],['Embakasi','Embakasi']];
  set('stages',names.map((n,i)=>({id:i+1,name:n[0],area:n[1]})));
  const R=[['111','CBD – Karen','Metro Trans',45,[1,4,6],100,70],['125','CBD – Rongai','Super Metro',60,[1,7,8],120,80],['23','CBD – Kangemi','Kangemi Shuttles',35,[1,2,3],80,50],['44','CBD – Githurai 45','Thika Road Sacco',50,[1,9,10],100,70],['237','CBD – Kasarani','Kasarani Sacco',55,[1,9,11],100,70],['34','CBD – Embakasi','Embakasi Sacco',45,[1,12,13],80,60],['46','CBD – Kawangware','Kawangware Sacco',35,[1,4,5],70,50],['102','Westlands – Kawangware','Dagoretti Link',25,[2,5],60,40]];
  set('routes',R.map((r,i)=>({id:i+1,number:r[0],name:r[1],operator:r[2],time:r[3],stops:r[4],active:true})));
  set('fares',R.map((r,i)=>({id:i+1,route_id:i+1,peak:r[5],off:r[6]})));
  set('users',[{id:1,full_name:'System Administrator',email:'admin@routeoptimizer.co.ke',phone:'',pw:hash('Admin@123'),role:'admin'},{id:2,full_name:'Demo Commuter',email:'demo@example.com',phone:'0712345678',pw:hash('Demo@123'),role:'commuter'}]);
  const d=Date.now();
  set('feedback',[{id:1,user_id:2,route_id:1,rating:4,comment:'Reliable but crowded in the evening.',at:d-864e5},{id:2,user_id:2,route_id:3,rating:5,comment:'Quick and cheap.',at:d-432e5}]);
  set('searches',[{id:1,user_id:2,origin:'Kangemi',destination:'Karen',pref:'fastest',at:d-3e6}]);
  set('seeded',1);
}
seed();

const session=()=>get('session',null);
function logout(){try{localStorage.removeItem(K+'session')}catch(e){}location.href='login.html'}

/* Builds the header (public/commuter) or sidebar (admin) and protects pages by role. */
function layout(type,active){
  const s=session();
  if(type==='commuter'&&(!s||s.role!=='commuter')){location.href='login.html';return false}
  if(type==='admin'&&(!s||s.role!=='admin')){location.href='login.html';return false}
  const L=(h,t,k)=>`<a href="${h}" class="${k===active?'on':''}">${t}</a>`;
  if(type==='admin'){
    $('#side').innerHTML=`<h2>ADMIN PANEL</h2>`+L('admin.html','Dashboard','dash')+L('admin-routes.html','Routes','routes')+L('admin-stages.html','Stages','stages')+L('admin-fares.html','Fares','fares')+L('admin-reports.html','Reports','reports')+L('admin-feedback.html','Feedback','feedback')+`<a href="#" onclick="logout();return false">Logout</a>`;
    return true;
  }
  const links=type==='commuter'?L('dashboard.html','Search','search')+L('my-searches.html','My Searches','mine')+L('feedback.html','Feedback','feedback')+`<a href="#" onclick="logout();return false">Logout</a>`
    :L('index.html','Home','home')+L('login.html','Login','login')+L('login.html#register','Register','register');
  $('#nav').innerHTML=`<a class="brand" href="${type==='commuter'?'dashboard.html':'index.html'}"><span class="logo">RO</span>Route Optimizer</a><nav>${links}</nav>`;
  return true;
}

/* Route optimisation: finds itineraries with up to 2 transfers and ranks them by preference. */
function findRoutes(o,d,pref){
  const routes=get('routes',[]).filter(r=>r.active),fares=get('fares',[]),peak=isPeak(),found=[];
  (function go(cur,legs,seen){
    for(const r of routes){
      const i=r.stops.indexOf(cur);
      if(i<0||legs.some(l=>l.route.id===r.id))continue;
      r.stops.forEach((sid,j)=>{
        if(j===i||seen.has(sid))return;
        const f=fares.find(x=>x.route_id===r.id);
        const leg={route:r,from:cur,to:sid,time:Math.max(5,Math.round(r.time*Math.abs(j-i)/(r.stops.length-1))),fare:f?(peak?f.peak:f.off):0};
        const nl=[...legs,leg];
        if(sid===d)found.push(nl);else if(nl.length<3)go(sid,nl,new Set([...seen,sid]));
      });
    }
  })(o,[],new Set([o]));
  const opts=found.map(l=>({legs:l,transfers:l.length-1,time:l.reduce((a,x)=>a+x.time,0)+(l.length-1)*10,fare:l.reduce((a,x)=>a+x.fare,0)}));
  const cmp={fastest:(a,b)=>a.time-b.time||a.fare-b.fare,cheapest:(a,b)=>a.fare-b.fare||a.time-b.time,transfers:(a,b)=>a.transfers-b.transfers||a.time-b.time};
  return opts.sort(cmp[pref]||cmp.fastest).slice(0,4);
}
const stageByName=n=>get('stages',[]).find(s=>s.name.toLowerCase()===String(n).trim().toLowerCase());
const PREF={fastest:'Fastest',cheapest:'Cheapest',transfers:'Fewest transfers'};

function csv(name,rows){
  const t=rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download=name;a.click();
}
