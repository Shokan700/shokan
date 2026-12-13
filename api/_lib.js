// Общие функции для Vercel: Upstash Redis (REST) + токены админа
const crypto=require('crypto'),fs=require('fs'),path=require('path');
const URL_=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
const TOK=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
const PASS=process.env.ADMIN_PASSWORD||'';
const SECRET=crypto.createHash('sha256').update('dastan|'+PASS+'|'+(TOK||'')).digest();
async function redis(...cmd){
  if(!URL_||!TOK)throw new Error('redis not configured');
  const r=await fetch(URL_,{method:'POST',headers:{Authorization:'Bearer '+TOK},body:JSON.stringify(cmd)});
  const j=await r.json();if(j.error)throw new Error(j.error);return j.result;
}
const sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('hex');
function makeToken(){const exp=Date.now()+12*3600e3;return exp+'.'+sign(String(exp))}
function checkToken(t){
  if(!PASS||typeof t!=='string')return false;const [exp,sig]=t.split('.');
  if(!exp||!sig||+exp<Date.now())return false;
  const a=Buffer.from(sig),b=Buffer.from(sign(exp));return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
async function getProducts(){
  const raw=await redis('GET','products');
  if(raw)return JSON.parse(raw);
  const seed=JSON.parse(fs.readFileSync(path.join(process.cwd(),'data','products.json'),'utf8'));
  await redis('SET','products',JSON.stringify(seed),'NX');
  return seed;
}
const saveProducts=ps=>redis('SET','products',JSON.stringify(ps));
module.exports={redis,PASS,makeToken,checkToken,getProducts,saveProducts};
