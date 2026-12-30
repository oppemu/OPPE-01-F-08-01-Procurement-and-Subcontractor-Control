/**
 * Apps Script adapters for form8-draft-core.js.
 * Install in the existing Form 8 writer project, NOT in a separate Apps Script
 * project. Its doPost function must support durable-idempotency-v1.
 * Set FORM8_EVIDENCE_FOLDER_ID in Script Properties. Do not grant public sharing.
 * Set FORM8_STAGE_EMAIL for a single-account, draft-only staging smoke test.
 */
function getContractorOwnProfile() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!/^[^\s@]+@mahidol\.ac\.th$/.test(email)) return {status:'denied'};
  const staff = SpreadsheetApp.openById(CONFIG.USER_DB_ID).getSheetByName('ชื่อ');
  if (!staff || staff.getLastRow() < 2) return {status:'not_found'};
  const matches = staff.getRange(2, 11, staff.getLastRow()-1, 1).createTextFinder(email)
    .matchEntireCell(true).matchCase(false).useRegularExpression(false).findAll();
  if (matches.length !== 1) return {status:'not_found'};
  const v = staff.getRange(matches[0].getRow(),3,1,15).getDisplayValues()[0];
  const at = k => String(v[k] || '').trim();
  if (at(8).toLowerCase() !== email || at(11) === 'ออก' || !at(10)) return {status:'denied'};
  const name = [at(0),at(1)].filter(Boolean).join(' ');
  if (!name) return {status:'denied'};
  return {status:'success',email,data:{name,position:at(9),department:at(10),shortCode:at(14)}};
}

function form8ProductionActor_() {
  const profile=getContractorOwnProfile();
  if (profile.status!=='success') throw Error('กรุณาเข้าสู่ระบบด้วยบัญชีมหิดลที่มีสิทธิ์ใช้ฟอร์ม');
  const props=PropertiesService.getScriptProperties();
  const stage=String(props.getProperty('FORM8_STAGE_EMAIL')||'').trim().toLowerCase();
  const live=props.getProperty('FORM8_INTEGRATED_LIVE')==='1';
  if (!live && (!stage || stage!==profile.email)) throw Error('ระบบฉบับร่างยังไม่เปิดให้ใช้งานจริง');
  return {email:profile.email,name:profile.data.name,department:profile.data.department,live};
}

function form8ProductionSheets_() {
  const ss=SpreadsheetApp.openById(CONFIG.REPORT_DB_ID);
  const main=ss.getSheetByName(CONFIG.MAIN_SHEET_NAME);
  const draft=ss.getSheetByName('ฉบับร่าง')||ss.getSheetByName('ฉบับร่าง (ทดสอบฟอร์ม 8)');
  if (!main||!draft||main.getSheetId()===draft.getSheetId()) throw Error('ไม่พบแท็บ OPPE หรือฉบับร่าง');
  const head=main.getRange(1,1,1,59).getDisplayValues()[0];
  if (head[57]!=='__clientSubmissionJournal_v1'||head[58]!=='ลิงก์รูปการควบคุมงาน'||
      JSON.stringify(head)!==JSON.stringify(draft.getRange(1,1,1,59).getDisplayValues()[0])) {
    throw Error('หัวคอลัมน์ฉบับร่างกับ OPPE ไม่ตรงกัน');
  }
  return {main,draft,head};
}

function form8DraftLocked_(fn) {
  const lock=LockService.getScriptLock();lock.waitLock(25000);
  try {return fn();} finally {lock.releaseLock();}
}

function form8FindDraft_(sheet,owner,id) {
  const n=sheet.getLastRow();
  if(n<2)return null;
  const matches=sheet.getRange(2,58,n-1,1).createTextFinder(String(id))
    .matchCase(true).useRegularExpression(false).findAll();
  let found=null;
  for(const cell of matches){
    let p;
    try {p=JSON.parse(String(cell.getValue()));} catch(_) {continue;}
    if(p?.mode!=='form8-draft-v2'||p.snapshot?.id!==id)continue;
    if(p.snapshot.owner!==owner)throw Error('คุณไม่มีสิทธิ์เปิดฉบับร่างนี้');
    if(found)throw Error('พบฉบับร่างซ้ำ กรุณาติดต่อผู้ดูแล');
    found={row:cell.getRow(),snapshot:p.snapshot};
  }
  return found;
}

function form8DraftList() {
  const a=form8ProductionActor_(), s=form8ProductionSheets_().draft,n=s.getLastRow();
  if(n<2)return [];
  // Read only matching account rows; do not return workbook-wide draft contents.
  const matches=s.getRange(2,5,n-1,1).createTextFinder(a.email).matchEntireCell(true).matchCase(false).findAll();
  return matches.flatMap(cell=>{
    try{
      const j=JSON.parse(String(s.getRange(cell.getRow(),58).getValue()));
      const d=j.snapshot;
      return j.mode==='form8-draft-v2'&&d.owner===a.email?[{id:d.id,name:d.fields.subject||d.fields.companyName||'ฉบับร่าง',updatedAt:d.updatedAt,pending:d.pending}]:[];
    }catch(_){return [];}
  }).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function form8OpenDraft(id) {
  const actor=form8ProductionActor_();
  if(!/^[a-f0-9-]{36}$/i.test(String(id||'')))throw Error('รหัสฉบับร่างไม่ถูกต้อง');
  const d=form8FindDraft_(form8ProductionSheets_().draft,actor.email,String(id).toLowerCase());
  if(!d)throw Error('ไม่พบฉบับร่างนี้');
  return d.snapshot;
}

function form8WriteLinks_(cell,links) {
  const p=Form8DraftCore.photoLinks(links);
  const value=SpreadsheetApp.newRichTextValue().setText(p.text);
  p.runs.forEach((r,i)=>value.setLinkUrl(r.startIndex,r.startIndex+('รูป '+(i+1)).length,r.format.link.uri));
  cell.setRichTextValue(value.build());
}

function form8UploadEvidence_(id,photos,keep,prior) {
  const source=photos==null?[]:photos, old=prior?.links||[];
  if(!Array.isArray(source)||source.length>4)throw Error('แนบได้ไม่เกิน 4 รูป');
  if(keep!=null&&!Array.isArray(keep))throw Error('ข้อมูลรูปที่เก็บไว้ไม่ถูกต้อง');
  const retained=keep==null?old:[...new Set(keep)];
  if(!Array.isArray(retained)||retained.some(link=>!old.includes(link))||retained.length+source.length>4)throw Error('แนบได้ไม่เกิน 4 รูป และต้องเป็นรูปของรายการนี้');
  const prepared=source.map(p=>{
    const data=p?.data;
    if(typeof data!=='string'||data.length>1400000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('ไฟล์รูปไม่ถูกต้อง');
    const bytes=Utilities.base64Decode(data.split(',')[1]);
    if(bytes.length>1000000||bytes.length<4||(bytes[0]&255)!==255||(bytes[1]&255)!==216)throw Error('ไฟล์รูปต้องเป็น JPEG ไม่เกิน 1 MB หลังบีบ');
    const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(v=>('0'+(v&255).toString(16)).slice(-2)).join('');
    return {name:'Form8-'+id+'-'+hash+'.jpg',bytes};
  });
  if(!prepared.length)return retained;
  const folderId=PropertiesService.getScriptProperties().getProperty('FORM8_EVIDENCE_FOLDER_ID');
  if(!folderId)throw Error('ยังไม่ได้ตั้งค่าโฟลเดอร์รูปการควบคุมงาน');
  const folder=DriveApp.getFolderById(folderId);
  const created=prepared.map(({bytes,name})=>{
    const already=folder.getFilesByName(name);
    const file=already.hasNext()?already.next():folder.createFile(Utilities.newBlob(bytes,'image/jpeg',name));
    return 'https://drive.google.com/file/d/'+file.getId()+'/view';
  });
  return [...new Set([...retained,...created])];
}

function form8SaveIntegrated(input) {
  const actor=form8ProductionActor_(),dest=form8ProductionSheets_();
  if(!actor.live && !Form8DraftCore.normalize(input?.fields).missing.length)throw Error('หน้าตรวจสอบนี้เก็บฉบับร่างเท่านั้น ไม่ส่งเข้า OPPE');
  function getReceipt(owner,id){
    const j=inspectSubmissionJournals(dest.main,dest.head,id).match;
    if(!j)return null;
    if(String(dest.main.getRange(j.row,5).getDisplayValue()).trim().toLowerCase()!==owner)throw Error('คุณไม่มีสิทธิ์เข้าถึงรายการนี้');
    return j;
  }
  return Form8DraftCore.save({
    authenticate:()=>actor,
    withLock:form8DraftLocked_,
    findReceipt:(owner,id)=>{
      const r=getReceipt(owner,id);
      return r&&r.entry.state==='complete'&&!form8FindDraft_(dest.draft,owner,id)?{status:'success',finalized:true,reqId:r.entry.reqId}:null;
    },
    readDraft:(owner,id)=>form8FindDraft_(dest.draft,owner,id)?.snapshot||null,
    photoUploads:(owner,id,photos)=>form8UploadEvidence_(id,photos,input.keep,form8FindDraft_(dest.draft,owner,id)?.snapshot),
    saveDraft:(draft,owner)=>{
      const old=form8FindDraft_(dest.draft,owner.email,draft.id);
      const r=old?.row||Math.max(2,dest.draft.getLastRow()+1);
      const journal=JSON.stringify({mode:'form8-draft-v2',snapshot:draft});
      if(journal.length>48000)throw Error('ฉบับร่างมีข้อมูลยาวเกินไป');
      if(r>dest.draft.getMaxRows())dest.draft.insertRowsAfter(dest.draft.getMaxRows(),r-dest.draft.getMaxRows());
      const row=Form8DraftCore.outputRow(draft,owner,{journal}).map(v=>typeof v==='string'&&v[0]==='='?"'"+v:v);
      dest.draft.getRange(r,1,1,row.length).setValues([row]);
      form8WriteLinks_(dest.draft.getRange(r,59),draft.links);
      SpreadsheetApp.flush();
    },
    now:()=>{const d=new Date();return {date:Utilities.formatDate(d,'Asia/Bangkok','yyyy-MM-dd'),timestamp:d.toISOString()};},
    legacySubmit:p=>{
      if(!actor.live)throw Error('หน้าตรวจสอบนี้เก็บฉบับร่างเท่านั้น ไม่ส่งเข้า OPPE');
      // Same original writer, same sequence lock, same durable request journal.
      return JSON.parse(doPost({postData:{contents:JSON.stringify(p)}}).getContent());
    },
    finalize:(owner,id,result,a,snapshot,photo)=>{
      const receipt=getReceipt(owner,id);
      if(!receipt||receipt.entry.state!=='complete'||receipt.entry.reqId!==result.reqId)throw Error('ยังยืนยันรายการใน OPPE ไม่ได้');
      const row=receipt.row;
      const omittedDashes={contractSigningDate:50,supervisorsPeople:53,submissionInstallment:54,submissionDate:55,submissionLetterDate:57};
      Object.entries(omittedDashes).forEach(([key,col])=>{
        if(snapshot.fields[key]==='-'&&!dest.main.getRange(row,col).getDisplayValue())dest.main.getRange(row,col).setValue('-');
      });
      form8WriteLinks_(dest.main.getRange(row,59),snapshot.links);
      SpreadsheetApp.flush();
      const old=form8FindDraft_(dest.draft,owner,id);
      if(old)dest.draft.getRange(old.row,1,1,59).clearContent();
      SpreadsheetApp.flush();
      return {status:'success',finalized:true,reqId:result.reqId};
    }
  },input);
}
