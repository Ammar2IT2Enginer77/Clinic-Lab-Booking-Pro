import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const sha=async(s:string)=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")};
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:cors});
 try{
  const {code,pin}=await req.json();
  const c=String(code||"").trim().toUpperCase(), p=String(pin||"").trim();
  if(!/^[A-Z0-9-]{4,40}$/.test(c)||p.length<8||p.length>80) throw new Error("invalid");
  const sb=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await sb.from("lab_results").select("code,status,lookup_pin_hash").eq("code",c).maybeSingle();
  if(error||!data?.lookup_pin_hash) throw new Error("invalid");
  const a=await sha(p), x=a, y=data.lookup_pin_hash;
  if(x.length!==y.length) throw new Error("invalid");
  let diff=0; for(let i=0;i<x.length;i++) diff |= x.charCodeAt(i)^y.charCodeAt(i);
  if(diff!==0) throw new Error("invalid");
  return new Response(JSON.stringify({found:true,status:data.status}),{status:200,headers:cors});
 }catch{
  return new Response(JSON.stringify({found:false,error:"تعذّر التحقق من بيانات الوصل."}),{status:200,headers:cors});
 }
});
