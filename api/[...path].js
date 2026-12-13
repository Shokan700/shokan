// Dastan: API для Vercel (аналог server.js)
const L=require('./_lib');
const CATS=['veg','fruit','meat','dairy','bread','grocery','drink','sweet','home'];
const num=v=>Math.max(0,Math.round(Number(v)||0));
const str=(v,n=200)=>String(v??'').slice(0,n);
function fill(x,b){
 if('c' in b&&CATS.includes(b.c))x.c=b.c;if(!x.c)x.c='grocery';
 if('e' in b)x.e=str(b.e,8)||'🛒';if(!x.e)x.e='🛒';
 if('ru' in b)x.ru=str(b.ru,100);if('kk' in b)x.kk=str(b.kk,100);if(!x.kk)x.kk=x.ru;
 if('p' in b)x.p=num(b.p);if('o' in b)x.o=num(b.o);
 x.u={ru:str(b.u?.ru??x.u?.ru??'шт',20),kk:str(b.u?.kk??x.u?.kk??'дана',20)};
 if('hidden' in b)x.hidden=!!b.hidden;
}
module.exports=async(req,res)=>{
 const send=(c,o)=>res.status(c).setHeader('Cache-Control','no-store').json(o);
 try{
  const url=new URL(req.url,'http://x'),p=url.pathname.replace(/\/+$/,''),m=req.method;
  const b=(req.body&&typeof req.body==='object')?req.body:{};
  const admin=L.checkToken(req.headers['x-token']);
  let mm;
  // фото товара (из Redis)
  if((mm=p.match(/^\/api\/img\/(\d+)$/))&&m==='GET'){
    const d=await L.redis('GET','img:'+mm[1]);
    if(!d)return res.status(404).end();
    res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','public,max-age=0,must-revalidate');
    return res.status(200).send(Buffer.from(d,'base64'));
  }
  if(p==='/api/login'&&m==='POST'){
    if(L.PASS&&b.password===L.PASS)return send(200,{token:L.makeToken()});
    return send(401,{error:'bad password'});
  }
  if(p==='/api/products'&&m==='GET'){const all=await L.getProducts();return send(200,admin&&url.searchParams.get('all')?all:all.filter(x=>!x.hidden))}
  if(p==='/api/orders'&&m==='POST'){
    const prods=await L.getProducts();
    const items=(Array.isArray(b.items)?b.items:[]).map(i=>{const pr=prods.find(x=>x.id==i.id);return pr&&num(i.qty)>0?{id:pr.id,name:pr.ru,qty:num(i.qty),price:pr.p}:null}).filter(Boolean);
    if(!items.length)return send(400,{error:'empty'});
    const id=await L.redis('INCR','order_seq');
    const o={id,createdAt:new Date().toISOString(),status:'new',name:str(b.name,80),phone:str(b.phone,30),
      delivery:b.delivery==='p'?'pickup':'delivery',pay:['cash','kaspi','card'].includes(b.pay)?b.pay:'cash',address:str(b.address,200),comment:str(b.comment,300),
      items,total:items.reduce((s,i)=>s+i.price*i.qty,0)};
    await L.redis('HSET','orders',String(id),JSON.stringify(o));
    return send(200,{id});
  }
  if(!admin)return send(401,{error:'auth'});
  if(p==='/api/orders'&&m==='GET'){
    const h=await L.redis('HGETALL','orders')||[];const os=[];
    for(let i=1;i<h.length;i+=2)os.push(JSON.parse(h[i]));
    return send(200,os.sort((a,c)=>c.id-a.id));
  }
  if((mm=p.match(/^\/api\/orders\/(\d+)$/))&&m==='PATCH'){
    const raw=await L.redis('HGET','orders',mm[1]);if(!raw)return send(404,{});
    const o=JSON.parse(raw);
    if(['new','confirmed','delivered','cancelled'].includes(b.status))o.status=b.status;if('note' in b)o.note=str(b.note,300);
    await L.redis('HSET','orders',mm[1],JSON.stringify(o));return send(200,o);
  }
  if(p==='/api/products'&&m==='POST'){const ps=await L.getProducts();
    const x={id:ps.reduce((a,c)=>Math.max(a,c.id),-1)+1,hidden:false};fill(x,b);ps.push(x);await L.saveProducts(ps);return send(200,x)}
  if((mm=p.match(/^\/api\/products\/(\d+)\/image$/))&&m==='POST'){
    const d=String(b.data||'').match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);if(!d)return send(400,{});
    await L.redis('SET','img:'+mm[1],d[2]);return send(200,{});
  }
  if((mm=p.match(/^\/api\/products\/(\d+)$/))){const ps=await L.getProducts(),x=ps.find(q=>q.id==mm[1]);if(!x)return send(404,{});
    if(m==='PUT'){fill(x,b);await L.saveProducts(ps);return send(200,x)}
    if(m==='DELETE'){await L.saveProducts(ps.filter(q=>q!==x));await L.redis('DEL','img:'+mm[1]);return send(200,{})}}
  return send(404,{});
 }catch(e){console.error(e);send(500,{error:'server'})}
};
