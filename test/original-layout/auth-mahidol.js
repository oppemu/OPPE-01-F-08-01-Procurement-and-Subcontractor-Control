/* Form 8 Google profile only; does not send or authorize a submission. */
(() => {
  'use strict';
  const ROOT = '/';
  if (location.origin !== 'https://oppe-form8-test.mahidol-univ-1119.chatgpt.site' || !location.pathname.startsWith(ROOT)) return;
  const replyOrigin = 'https://n-dudir5msdjfr2thqzbkrx3vgwy5vgte5ujcfngy-0lu-script.googleusercontent.com';
  const pilot = false;
  let active = null;
  const byId = id => document.getElementById(id);
  function setup() {
    const button = byId('verifyEmailBtn');
    const emailField = byId('startEmail');
    if (!button || button.dataset.mahidolReady) return;
    const note = byId('signInNote') || document.createElement('p');
    if (!note.id) {
      note.id = 'signInNote';
      note.setAttribute('role','status');
      const box = byId('emailInputGroup');
      box.insertAdjacentElement('afterend',note);
    }
    const say = text => { note.textContent = text; };
    const setValue = (id,value) => { if(byId(id)) byId(id).value = value; };
    const finish = (attempt,text) => {
      if (attempt !== active) return false;
      window.clearTimeout(attempt.timer);
      active = null;
      button.disabled = false;
      try { attempt.popup.close(); } catch (_) {}
      say(text);
      return true;
    };
    if (emailField) emailField.hidden = true;
    if (byId('authSubtitle')) byId('authSubtitle').textContent = 'ใช้บัญชีมหิดลเพื่อเติมชื่อ ตำแหน่ง และหน่วยงานอัตโนมัติ';
    button.dataset.mahidolReady = '1';
    button.textContent = 'เข้าสู่ระบบ';
    button.setAttribute('aria-describedby',note.id);
    button.removeAttribute('onclick');
    const reset = document.querySelector('#verifiedUserGroup .edit-btn');
    if (reset) {
      reset.textContent = '[กลับหน้าเข้าสู่ระบบ]';
      reset.removeAttribute('onclick');
      reset.addEventListener('click', () => {
        for (const id of ['recorderName','position','departmentName','department','email','startEmail','hiddenEmail','displayEmailInput']) setValue(id,'');
        if (byId('displayEmail')) byId('displayEmail').textContent = '';
        if (typeof resetEmail === 'function') resetEmail();
        say('');
        button.focus();
      });
    }
    window.addEventListener('message', event => {
      const attempt = active;
      if (!attempt || event.origin !== replyOrigin || !event.source) return;
      let correctSource = event.source === attempt.popup;
      try { correctSource ||= event.source.top === attempt.popup; } catch (_) {}
      if (!correctSource) return;
      const message = event.data;
      if (!message || message.type !== 'oppe-procurement-profile' || message.state !== attempt.state) return;
      const result = message.result;
      if (!result || result.status !== 'success') {
        const messages = {not_found:'ยืนยันบัญชีแล้ว แต่ไม่พบชื่อในทะเบียนผู้กรอก',denied:'โปรดใช้บัญชีมหิดลที่มีสิทธิ์',unavailable:'ระบบอ่านทะเบียนไม่ได้ กรุณาลองใหม่'};
        finish(attempt,messages[result?.status] || 'ยืนยันบัญชีไม่สำเร็จ กรุณาลองใหม่');
        return;
      }
      const clean = value => typeof value === 'string' ? value.trim().slice(0,220) : '';
      const profile = result.data || {};
      const email = clean(result.email).toLowerCase(), name = clean(profile.name);
      const position = clean(profile.position), department = clean(profile.department), shortCode = clean(profile.shortCode);
      if (!/^[^@\s]+@mahidol\.ac\.th$/.test(email) || !name || !position || !department) {
        finish(attempt,'ทะเบียนผู้กรอกมีข้อมูลไม่ครบ กรุณาตรวจสอบชื่อ ตำแหน่ง และหน่วยงาน');
        return;
      }
      if (pilot) { finish(attempt,'ผ่าน: บัญชีมหิดลส่งชื่อ ตำแหน่ง และหน่วยงานกลับครบ'); return; }
      if (typeof expandForm !== 'function') { finish(attempt,'หน้าฟอร์มยังโหลดไม่ครบ กรุณารีเฟรชแล้วลองใหม่'); return; }
      const values = {recorderName:name,position,departmentName:department,department:shortCode,email,hiddenEmail:email,displayEmailInput:email,startEmail:email};
      for (const [id,value] of Object.entries(values)) setValue(id,value);
      if (byId('displayEmail')) byId('displayEmail').textContent = email;
      finish(attempt,'');
      expandForm();
    });
    button.addEventListener('click', () => {
      if (active) return;
      const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
      const url = new URL('https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbyJuP53UGM7ymM088diM09_OzQBBF7lRR7iXQMdh12A/dev');
      url.searchParams.set('state',state);
      url.searchParams.set('origin',location.origin);
      const popup = window.open(url.href,'_blank','popup,width=600,height=720');
      if (!popup) { say('เบราว์เซอร์ปิดกั้นป๊อปอัป กรุณาอนุญาตแล้วลองใหม่'); return; }
      const attempt = {popup,state};
      active = attempt;
      button.disabled = true;
      say('กำลังรอยืนยันบัญชีมหิดล…');
      attempt.timer = window.setTimeout(() => finish(attempt,'ยังไม่ได้รับผลจาก Google กรุณาลองใหม่'),90000);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',setup,{once:true});
  else setup();
})();
