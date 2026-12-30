// Preview harness only. Calls are simulated in memory. No spreadsheet credentials or connection.
const CONFIG=Object.freeze({GOOGLE_SCRIPT_URL:'/form8-mock'});
const form8Scratch=new Map();
const form8TestCache={getItem:k=>form8Scratch.get(k)??null,setItem:(k,v)=>form8Scratch.set(k,String(v)),removeItem:k=>form8Scratch.delete(k)};
async function form8MockFetch(url,options={}){
 const parsed=new URL(url,'https://preview.invalid');
 if(parsed.pathname!=='/form8-mock'||parsed.origin!=='https://preview.invalid')throw new Error('Mock endpoint only');
 const {action,email,...lookup}=Object.fromEntries(parsed.searchParams);
 let result={status:'error',message:'ทดสอบได้เฉพาะข้อมูลตัวอย่าง'};
 if(options.method==='POST'){
  const payload=JSON.parse(options.body);
  if(payload.email==='tester@example.invalid')result={status:'success',message:'ทดสอบในเบราว์เซอร์เท่านั้น'};
 } else if(action==='getUser'&&email==='tester@example.invalid'){
  result={status:'success',data:{name:'ผู้กรอก ตัวอย่าง',position:'เจ้าหน้าที่ควบคุมงาน (ตัวอย่าง)',department:'กองกายภาพและสิ่งแวดล้อม (ตัวอย่าง)',shortCode:'TEST'}};
 } else if(action==='getVisitCount'){result={status:'success',lookup,count:1};}
 else if(action==='getContractDetails'){result={status:'success',lookup,data:{contractNumber:'TEST-2569-001',purchaseOrderNumber:'PO-TEST-01',purchaseOrderDate:'2026-12-01',contractSigningDate:'2026-12-06',companyName:'บริษัทตัวอย่าง',contractStart:'2026-12-07',contractEnd:'2027-01-30',contractValue:'90000',contractVisits:'4',expectedWorkers:'3'}};}
 return {json:async()=>result};
}