/* Form 8 in the authenticated Apps Script web app. No identity or credentials in this file. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('mahidolForm'), save = $('form8DraftSave'), status = $('form8DraftStatus');
  if (!form || !save || !status || !window.google?.script?.run) return;
  const fields = ['location','category','pwiCode','subject','companyName','contractStart','contractEnd','contractDays','contractValue','contractVisits','currentVisit','accumulatedMoney','workStart','workEnd','workDays','expectedWorkers','actualWorkers','healthCheckType','healthCheckResult','coshem','criminalCheck','drugTest','workPermit','permitStatus','ppe','sdsStatus','sdsName','hazardType','changeTypeDetail','impactLevel','impactCharacter','reviewStatus','mitigationResult','jobStatus','jobDetail','jobDetails','meetingRequirement','remark','budgetYear','contractNumber','committeeChair','chiefSupervisor','supervisorsData','contractSigningDate','committeeChairPosition','chiefSupervisorPosition','supervisorsPeople','submissionInstallment','submissionDate','submissionLetterNo','submissionLetterDate'];
  const field = n => form.querySelector('[name="'+n+'"]');
  const hint = value => String(value ?? '').trim()==='ไม่มี'?'-':String(value ?? '').trim();
  const restore = $('form8DraftRestore'), discard = $('form8DraftDiscard');
  restore.hidden = true; discard.hidden = true;
  const panel = document.createElement('div');panel.hidden = true;panel.setAttribute('aria-label','ฉบับร่างที่บันทึกไว้');
  const select = document.createElement('select');select.setAttribute('aria-label','เลือกฉบับร่าง');
  const priorPhotos = document.createElement('div');priorPhotos.setAttribute('aria-label','รูปที่บันทึกไว้แล้ว');
  restore.before(panel);panel.append(select);restore.before(priorPhotos);
  const choices=document.createElement('details');const title=document.createElement('summary');
  title.textContent='ระบุช่องที่ไม่มีข้อมูล (-)';choices.append(title);save.before(choices);
  const nsel=document.createElement('select');nsel.setAttribute('aria-label','เลือกช่องที่ไม่มีข้อมูล');
  const no=document.createElement('button');no.type='button';no.textContent='ใส่ - ในช่องนี้';
  choices.append(nsel,no);
  const missingValue=el=>el?.dataset.form8Na==='1'?'-':hint(el?.value);
  function missingChoices(){
    const keep=nsel.value;nsel.replaceChildren();
    for(const n of fields){const el=field(n);if(!el||missingValue(el))continue;
      const option=document.createElement('option');option.value=n;
      const label=el.labels?.[0]?.textContent||el.parentElement?.querySelector('label')?.textContent||
        el.closest('.form-group')?.querySelector('label')?.textContent||el.getAttribute('placeholder')||n;
      option.textContent=label.trim();nsel.append(option);
    }
    if([...nsel.options].some(o=>o.value===keep))nsel.value=keep;
    no.disabled=!nsel.options.length;
  }
  choices.addEventListener('toggle',()=>{if(choices.open)missingChoices();});
  form.addEventListener('input',e=>{if(e.target?.dataset?.form8Na==='1'&&e.target.value!=='-')delete e.target.dataset.form8Na;});
  no.addEventListener('click',()=>{const el=field(nsel.value);if(!el)return;el.dataset.form8Na='1';el.value='-';el.removeAttribute('data-date');message('ใส่ - ในช่อง '+nsel.selectedOptions[0]?.textContent+' แล้ว');missingChoices();});
  let id = '', keep = [], lastEmail = '', saving = false, loaded = false;
  const message = s => {status.textContent=s;};
  const endpoint = (name,...args) => new Promise((resolve,reject)=>{
    const rpc = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
    rpc[name](...args);
  });
  function cacheKey(){return 'form8:pending:'+lastEmail;}
  function remember(value){try{if(value)sessionStorage.setItem(cacheKey(),value);else sessionStorage.removeItem(cacheKey());}catch(_){}}
  function photoList(){
    priorPhotos.replaceChildren();
    keep.forEach((url,i)=>{
      const a=document.createElement('a');a.href=url;a.textContent='รูปที่บันทึก '+(i+1);a.target='_blank';a.rel='noopener';
      const b=document.createElement('button');b.type='button';b.textContent='เอารูปนี้ออกจากรายการ';b.addEventListener('click',()=>{keep=keep.filter(x=>x!==url);photoList();});
      const row=document.createElement('div');row.append(a,' ',b);priorPhotos.append(row);
    });
  }
  function useFields(o){
    fields.forEach(n=>{
      const el=field(n);if(!el)return;delete el.dataset.form8Na;el.value=o[n]??'';if(o[n]==='-'&&el.value!=='-')el.dataset.form8Na='1';
      el.removeAttribute('data-date');
      if(/^\d{4}-\d{2}-\d{2}$/.test(el.value))el.setAttribute('data-date',el.value);
    });
    [['committeeChair','committeeChair'],['chiefSupervisor','chiefSupervisor'],['supervisorPopupTrigger','supervisorsData']].forEach(([display,key])=>{const e=$(display);if(e)e.value=o[key]==='-'?'':(o[key]||'');});
    if(typeof syncIncompleteJobDetail==='function')syncIncompleteJobDetail();
    if(o.jobDetail!=null&&field('jobDetail'))field('jobDetail').value=o.jobDetail;
    if(typeof updateFilledFieldBorders==='function')updateFilledFieldBorders(form);
  }
  async function loadDraftList(){
    if(!lastEmail)return;
    try{
      const ds=await endpoint('form8DraftList');
      select.replaceChildren();for(const d of ds){const o=document.createElement('option');o.value=d.id;o.textContent=d.name+(d.pending?' · รอยืนยันการส่ง':'');select.append(o);}
      panel.hidden=restore.hidden=ds.length===0;
      if(id && ds.some(d=>d.id===id))select.value=id;
    }catch(e){message('อ่านฉบับร่างไม่ได้: '+String(e?.message||e));}
  }
  const emailBox=$('displayEmail');
  function afterAuth(){
    const address=String(emailBox?.textContent||'').trim().toLowerCase();
    if(!address||address===lastEmail)return;
    lastEmail=address;try{id=sessionStorage.getItem(cacheKey())||'';}catch(_){}
    keep=[];loaded=false;photoList();loadDraftList();
  }
  if(emailBox)new MutationObserver(afterAuth).observe(emailBox,{childList:true,characterData:true,subtree:true});
  afterAuth();
  form.addEventListener('focusout',e=>{if(fields.includes(e.target.name)&&hint(e.target.value)==='-'&&e.target.value.trim()==='ไม่มี')e.target.value='-';});
  restore.addEventListener('click',async()=>{
    if(!select.value||saving)return;
    if(loaded && select.value!==id && !window.confirm('เปิดฉบับร่างอื่นแทนข้อมูลที่กำลังกรอกหรือไม่'))return;
    try{
      const d=await endpoint('form8OpenDraft',select.value);
      id=d.id;remember(id);keep=d.links||[];loaded=true;
      useFields(d.fields);window.form8PhotoEvidence?.restore([]);photoList();
      message(d.pending?'เปิดรายการที่รอยืนยันแล้ว กดบันทึกอีกครั้งเพื่อเช็กผลเดิม':'เปิดฉบับร่างแล้ว กรอกต่อได้เลย');
    }catch(e){message('เปิดฉบับร่างไม่ได้: '+String(e?.message||e));}
  });
  save.addEventListener('click',async()=>{
    if(saving||!lastEmail||window.form8PhotoEvidence?.busy())return;
    let localId=id;
    if(!localId){
      if(typeof crypto.randomUUID!=='function'){message('เบราว์เซอร์นี้ไม่รองรับการสร้างรหัสรายการ');return;}
      localId=crypto.randomUUID();id=localId;remember(id);
    }
    const data={};for(const n of fields){
      const el=field(n),v=missingValue(el);
      if(el&&String(el.value).trim()==='ไม่มี')el.value='-';
      data[n]=el?.getAttribute('data-date')&&v!=='-'?el.getAttribute('data-date'):v;
    }
    const photos=window.form8PhotoEvidence?.snapshot()||[];
    saving=true;save.disabled=true;message('กำลังตรวจข้อมูลและบันทึก…');
    try {
      const reply=await endpoint('form8SaveIntegrated',{id:localId,fields:data,photos,keep:loaded?keep:null});
      if(reply.status==='draft'){
        // Reload durable attachment state, not browser-only image bytes.
        const d=await endpoint('form8OpenDraft',localId);
        keep=d.links||[];loaded=true;window.form8PhotoEvidence?.restore([]);photoList();
        await loadDraftList();message('บันทึกลงฉบับร่างแล้ว กลับมากรอกต่อจากรายการนี้ได้');
      }else if(reply.status==='success'){
        id='';remember('');loaded=false;keep=[];photoList();window.form8PhotoEvidence?.restore([]);
        await loadDraftList();message('บันทึกลง OPPE แล้ว · '+reply.reqId+' · รายการออกจากฉบับร่างแล้ว');
        save.disabled=true;
      }else throw Error('ไม่พบผลยืนยันจากชีท กรุณากดซ้ำโดยไม่สร้างรายการใหม่');
    }catch(e){message(String(e?.message||e));}
    finally{saving=false;if(id)save.disabled=false;}
  });
})();
