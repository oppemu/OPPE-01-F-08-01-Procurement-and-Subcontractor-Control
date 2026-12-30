// Form 8 same-tab sign-in test builder. No deployment or credentials.
// Run at the repository root: node apps-script/build-full-form-signin.mjs > FullFormSignIn.gs
// In the existing private login Apps Script, add the generated function, then route
// mode=full-form-signin to serveFullFormLoginTest_() from its existing doGet.
// The server must provide getContractorOwnProfile() using the authenticated session;
// never accept a claimed email from the browser. This preview cannot submit to the Sheet.
import { readFileSync } from 'node:fs';

const adapter = "<script>\n(()=>{\n const get = id => document.getElementById(id);\n const button=get('verifyEmailBtn'), status=get('sessionStatus');\n const fail = text=>{status.textContent=text;button.disabled=false;};\n button.addEventListener('click',()=>{\n  if(button.disabled)return;\n  button.disabled=true;status.textContent='กำลังตรวจสอบบัญชีมหิดล…';\n  if(!window.google?.script?.run || typeof expandForm!=='function'){fail('ระบบยังไม่พร้อม กรุณาลองใหม่');return;}\n  google.script.run.withFailureHandler(()=>fail('ตรวจสอบบัญชีไม่ได้ กรุณาลองใหม่')).withSuccessHandler(r=>{\n   const d=r?.data;\n   if(r?.status!=='success'||!d?.name||!d?.position||!d?.department){fail(r?.status==='not_found'?'ไม่พบชื่อในทะเบียนผู้กรอก':'กรุณาใช้บัญชีมหิดลที่มีสิทธิ์และมีข้อมูลในทะเบียน');return;}\n   const vals={startEmail:r.email,hiddenEmail:r.email,email:r.email,recorderName:d.name,position:d.position,departmentName:d.department,department:d.shortCode||''};\n   for(const [id,value] of Object.entries(vals))get(id).value=value;\n   get('displayEmail').textContent=r.email;\n   expandForm();\n   status.textContent='';button.disabled=false;\n  }).getContractorOwnProfile();\n });\n get('mahidolForm').addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);\n})();\n</script>";

function render(baseForm, adapter){
 const origin8='https://oppemu.github.io/OPPE-01-F-08-01-Procurement-and-Subcontractor-Control/';
 // Normalize the production launcher back to the original login markup.
 // This guarantees the test never navigates to the production web app.
 baseForm=baseForm.replace(/onclick="window\.location\.assign\('https:\/\/script\.google\.com\/a\/macros\/mahidol\.ac\.th\/s\/[A-Za-z0-9_-]+\/exec\?mode=form8'\)">เข้าสู่ระบบ/g,
   'onclick="checkEmailAndProceed()">ดึงข้อมูลและดำเนินการต่อ')
   .replace('ใช้บัญชีมหิดลเพื่อเติมข้อมูลอัตโนมัติ','กรุณากรอก E-Mail ของท่านเพื่อดึงข้อมูลอัตโนมัติ')
   .replace('autocomplete="email" hidden style="display:none"','autocomplete="email"');
 const replacements=[
 ['กรุณากรอก E-Mail ของท่านเพื่อดึงข้อมูลอัตโนมัติ','ใช้บัญชีมหิดลเพื่อเติมข้อมูลอัตโนมัติ'],
 ['autocomplete="email"','autocomplete="email" style="display:none"'],
 [' onclick="checkEmailAndProceed()">ดึงข้อมูลและดำเนินการต่อ','>เข้าสู่ระบบ'],
 ['<!-- แสดงเมื่อตรวจสอบผ่านแล้ว -->','<p id="sessionStatus" role="status" aria-live="polite"></p>'],
 ['<span class="edit-btn" onclick="resetEmail()">[เปลี่ยนอีเมล]</span>',''],
 [' onclick="submitForm()">บันทึกข้อมูล',' disabled aria-describedby="previewNotice">บันทึกข้อมูล'],
 ['</form>','<p id="previewNotice">หน้าทดสอบ ไม่บันทึกข้อมูลลงชีท</p>\n</form>'],
 ['</body>',adapter+'\n</body>']
 ];
 let page=baseForm.replace(/(src|href)="(style\.css|LOGO\.png|config\.js|script\.js)"/g,(_,attr,asset)=>attr+'="'+origin8+asset+'"');
 for(const [from,to] of replacements){
   if(page.split(from).length!==2)throw Error('Original Form 8 markup changed: '+from);
   page=page.replace(from,to);
 }
 return page;
}

const baseForm = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const page = render(baseForm, adapter);
process.stdout.write('function serveFullFormLoginTest_() {\n  return HtmlService.createHtmlOutput('
  + JSON.stringify(page)
  + ').setTitle("OPPE-01-F-08-01 - มหาวิทยาลัยมหิดล")'
  + '.addMetaTag("viewport", "width=device-width, initial-scale=1");\n}\n');
