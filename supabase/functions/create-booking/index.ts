import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:cors});
 try{
  const b=await req.json();
  if(!b||typeof b!=="object") throw new Error("invalid_request");
  const url=Deno.env.get("SUPABASE_URL")!, key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await sb.rpc("book_public_appointment",{p_doctor_id:Number(b.doctor_id),p_visit_date:String(b.visit_date||""),p_period:String(b.period||""),p_patient_name:String(b.patient_name||""),p_patient_phone:String(b.patient_phone||""),p_notes:String(b.notes||"")});
  if(error) throw error;
  return new Response(JSON.stringify({ok:true,ticket_num:data}),{status:200,headers:cors});
 }catch(e){
  const message=String(e?.message||e);
  const publicMessage=/capacity_full|slot_taken|doctor_unavailable|doctor_on_leave|invalid_/.test(message)?"تعذّر الحجز: تحقق من البيانات أو اختر موعدًا آخر.":"تعذّر إكمال الحجز الآن. حاول لاحقًا.";
  return new Response(JSON.stringify({error:publicMessage}),{status:400,headers:cors});
 }
});
