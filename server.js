// Dastan: сервер магазина (без внешних зависимостей). Запуск: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=__dirname,DATA=path.join(ROOT,'data'),PORT=process.env.PORT||3000;
const PASS=process.env.ADMIN_PASSWORD||'dastan123';
fs.mkdirSync(DATA,{recursive:true});
const F={p:path.join(DATA,'products.json'),o:path.join(DATA,'orders.json')};
const load=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return d}};
const save=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,1));
if(!fs.existsSync(F.p)){ // первый запуск: берём каталог из index.html
  const s=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  const arr=eval('['+s.match(/(?:const|let) P=\[([\s\S]*?)\]\.map/)[1]+']');
  save(F.p,arr.map((p,i)=>({id:i,c:p[0],e:p[1],ru:p[2],kk:p[3],p:p[4],o:p[5],u:{ru:p[6],kk:p[7]},hidden:false})));
}
const tokens=new Set();
const MIME={'.html':'text/html;charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
const send=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json;charset=utf-8'});res.end(JSON.stringify(obj))};
const body=req=>new Promise((ok,no)=>{let b='';req.on('data',c=>{b+=c;if(b.length>6e6){req.destroy();no()}});req.on('end',()=>{try{ok(JSON.parse(b||'{}'))}catch{ok({})}})});
const num=v=>Math.max(0,Math.round(Number(v)||0));
const str=(v,n=200)=>String(v??'').slice(0,n);
const CATS=['veg','fruit','meat','dairy','bread','grocery','drink','sweet','home'];

http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://x'),p=url.pathname,m=req.method;
 if(p.startsWith('/api/')){
  const admin=tokens.has(req.headers['x-token']);
  if(p==='/api/login'&&m==='POST'){const b=await body(req);
    if(b.password===PASS){const t=crypto.randomBytes(24).toString('hex');tokens.add(t);return send(res,200,{token:t})}
    return send(res,401,{error:'bad password'})}
  if(p==='/api/products'&&m==='GET'){const all=load(F.p,[]);return send(res,200,admin&&url.searchParams.get('all')?all:all.filter(x=>!x.hidden))}
  if(p==='/api/orders'&&m==='POST'){ // заказ от покупателя
    const b=await body(req),prods=load(F.p,[]);
    const items=(Array.isArray(b.items)?b.items:[]).map(i=>{const pr=prods.find(x=>x.id==i.id);return pr&&num(i.qty)>0?{id:pr.id,name:pr.ru,qty:num(i.qty),price:pr.p}:null}).filter(Boolean);
    if(!items.length)return send(res,400,{error:'empty'});
    const orders=load(F.o,[]);
    const o={id:(orders.at(-1)?.id||0)+1,createdAt:new Date().toISOString(),status:'new',name:str(b.name,80),phone:str(b.phone,30),
      delivery:b.delivery==='p'?'pickup':'delivery',pay:['cash','kaspi','card'].includes(b.pay)?b.pay:'cash',address:str(b.address,200),comment:str(b.comment,300),
      items,total:items.reduce((s,i)=>s+i.price*i.qty,0)};
    orders.push(o);save(F.o,orders);return send(res,200,{id:o.id});
  }
  if(!admin)return send(res,401,{error:'auth'});
  if(p==='/api/orders'&&m==='GET')return send(res,200,load(F.o,[]).reverse());
  let mm;
  if((mm=p.match(/^\/api\/orders\/(\d+)$/))&&m==='PATCH'){const b=await body(req),os=load(F.o,[]),o=os.find(x=>x.id==mm[1]);
    if(!o)return send(res,404,{});if(['new','confirmed','delivered','cancelled'].includes(b.status))o.status=b.status;if('note' in b)o.note=str(b.note,300);
    save(F.o,os);return send(res,200,o)}
  if(p==='/api/products'&&m==='POST'){const b=await body(req),ps=load(F.p,[]);
    const x={id:(ps.reduce((a,c)=>Math.max(a,c.id),-1))+1,hidden:false};fill(x,b);ps.push(x);save(F.p,ps);return send(res,200,x)}
  if((mm=p.match(/^\/api\/products\/(\d+)$/))){const ps=load(F.p,[]),x=ps.find(q=>q.id==mm[1]);if(!x)return send(res,404,{});
    if(m==='PUT'){fill(x,await body(req));save(F.p,ps);return send(res,200,x)}
    if(m==='DELETE'){save(F.p,ps.filter(q=>q!==x));return send(res,200,{})}}
  if((mm=p.match(/^\/api\/products\/(\d+)\/image$/))&&m==='POST'){const b=await body(req);
    const d=String(b.data||'').match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);if(!d)return send(res,400,{});
    fs.writeFileSync(path.join(ROOT,'images',mm[1]+'.jpg'),Buffer.from(d[2],'base64'));return send(res,200,{})}
  return send(res,404,{});
 }
 // статические файлы
 let f=p==='/'?'/index.html':p==='/admin'?'/admin.html':decodeURIComponent(p);
 const full=path.normalize(path.join(ROOT,f));
 const ok=full.startsWith(ROOT+path.sep)&&(['index.html','admin.html'].includes(path.relative(ROOT,full))||path.relative(ROOT,full).startsWith('images'+path.sep));
 if(!ok||!fs.existsSync(full)||fs.statSync(full).isDirectory()){res.writeHead(404);return res.end('404')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(full).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});
 fs.createReadStream(full).pipe(res);
 }catch(e){try{send(res,500,{error:'server'})}catch{}}
}).listen(PORT,()=>console.log(`Dastan: http://localhost:${PORT}   Админка: http://localhost:${PORT}/admin   (пароль: ${PASS})`));
function fill(x,b){
 if('c' in b&&CATS.includes(b.c))x.c=b.c;if(!x.c)x.c='grocery';
 if('e' in b)x.e=str(b.e,8)||'🛒';if(!x.e)x.e='🛒';
 if('ru' in b)x.ru=str(b.ru,100);if('kk' in b)x.kk=str(b.kk,100);if(!x.kk)x.kk=x.ru;
 if('p' in b)x.p=num(b.p);if('o' in b)x.o=num(b.o);
 x.u={ru:str(b.u?.ru??x.u?.ru??'шт',20),kk:str(b.u?.kk??x.u?.kk??'дана',20)};
 if('hidden' in b)x.hidden=!!b.hidden;
}
