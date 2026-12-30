/**
 * Form 8 draft and promotion core. Pure ES2019; runtime adapters are injected.
 *
 * Install the Apps Script adapters in the SAME project as the existing doPost writer.
 * Legacy writer owns numbering and deduplication. The draft lock must be released
 * before calling it. No workbook IDs, accounts, or credentials belong in this file.
 */
var Form8DraftCore = (function () {
  'use strict';

  // A:BG order, matching the existing Form 8 workbook; @ fields are server-owned.
  const columns = Object.freeze([
    '@id','@date','@name','@department','@email',
    'location','category','pwiCode','subject','companyName',
    'contractStart','contractEnd','contractDays','contractValue','contractVisits',
    'currentVisit','accumulatedMoney','workStart','workEnd','workDays',
    'expectedWorkers','actualWorkers','healthCheckType','healthCheckResult','coshem',
    'criminalCheck','drugTest','workPermit','permitStatus','ppe','sdsStatus','sdsName',
    'hazardType','changeTypeDetail','impactLevel','impactCharacter','reviewStatus',
    'mitigationResult','jobStatus','jobDetail','jobDetails','meetingRequirement','remark',
    '@timestamp','budgetYear','contractNumber','committeeChair','chiefSupervisor',
    'supervisorsData','contractSigningDate','committeeChairPosition','chiefSupervisorPosition',
    'supervisorsPeople','submissionInstallment','submissionDate','submissionLetterNo',
    'submissionLetterDate','@journal','@photos'
  ]);
  const fields = Object.freeze(columns.filter(k => k[0] !== '@'));
  const numeric = new Set(['contractDays','contractValue','contractVisits','accumulatedMoney',
    'workDays','expectedWorkers','actualWorkers','submissionInstallment']);
  const positiveInteger = new Set(['contractVisits','submissionInstallment']);
  const explicitDates = new Set(['contractSigningDate','submissionDate','submissionLetterDate']);
  const draftIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

  function checkId(raw) {
    const id = String(raw || '').toLowerCase();
    if (!draftIdPattern.test(id)) throw Error('รหัสฉบับร่างไม่ถูกต้อง');
    return id;
  }

  function normalize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const values = {};
    for (const k of fields) {
      const item = source[k];
      let value = typeof item === 'number' && Number.isFinite(item) ? String(item) :
        typeof item === 'string' ? item.trim() : '';
      if (value === 'ไม่มี') value = '-';
      if (value.length > 1800 || (value[0] === '=')) throw Error('รูปแบบข้อความไม่ถูกต้อง: ' + k);
      if (value && value !== '-' && numeric.has(k)) {
        value = value.replace(/,/g, '');
        const expression = positiveInteger.has(k) ? /^[1-9][0-9]*$/ : /^[0-9]+(?:\.[0-9]+)?$/;
        if (!expression.test(value) || !Number.isFinite(Number(value))) throw Error('จำนวนไม่ถูกต้อง: ' + k);
      }
      values[k] = value;
    }
    if (JSON.stringify(values).length > 38000) throw Error('ข้อมูลยาวเกินกว่าจะเก็บเป็นฉบับร่าง');
    return {values, missing: fields.filter(k => values[k] === '')};
  }

  // Rich links are metadata, never spreadsheet formulas. File authorization and
  // compressed-byte validation belong to the Drive adapter, not to callers.
  function photoLinks(links) {
    if (!Array.isArray(links) || links.length > 4 ||
      links.some(x => typeof x !== 'string' || !/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view(?:\?[^\s]*)?$/.test(x))) {
      throw Error('ลิงก์รูปการควบคุมงานไม่ถูกต้อง');
    }
    let index = 0;
    const labels = links.map((_, i) => 'รูป ' + (i + 1));
    return {
      text: labels.join(' • ') || '-',
      runs: links.map((uri, i) => {
        const startIndex = index;
        index += labels[i].length + 3;
        return {startIndex, format: {link: {uri}}};
      })
    };
  }

  function outputRow(snapshot, actor, options) {
    const s = options || {};
    const sys = {
      '@id': s.reqId || '', '@date': snapshot.entryDate,
      '@name': actor.name, '@department': actor.department, '@email': actor.email,
      '@timestamp': snapshot.updatedAt, '@journal': s.journal || '',
      '@photos': photoLinks(snapshot.links || []).text
    };
    return columns.map(k => k[0] === '@' ? sys[k] : snapshot.fields[k]);
  }

  function legacyPayload(snapshot, actor) {
    const payload = {};
    for (const k of fields) {
      const value = snapshot.fields[k];
      // The old date parser rejects a dash on some optional dates. The finalizer
      // writes the explicit dash back only after the old writer confirms success.
      if (value === '-' && explicitDates.has(k)) continue;
      if (k === 'submissionInstallment' && value === '-') continue;
      if (k === 'supervisorsPeople' && value === '-') continue;
      payload[k] = value;
    }
    return Object.assign(payload, {
      clientSubmissionId: snapshot.id,
      entryDate: snapshot.entryDate,
      email: actor.email,
      recorderName: actor.name,
      department: actor.department
    });
  }

  /**
   * Adapter contract (synchronous, as in Apps Script):
   * authenticate(): actual session identity from the verified staff directory.
   * withLock(fn): shared script lock, released on every exit.
   * readDraft(owner,id), saveDraft(snapshot,actor), findReceipt(owner,id).
   * photoUploads(owner,id,images): validates JPEG bytes and size server-side,
   *   writes only to the configured restricted folder, and returns durable URLs.
   * legacySubmit(payload): the original same-project doPost writer.
   *   Must verify durable-idempotency-v1; never emulate a receipt.
   * finalize(owner,id,result,actor,snapshot,photoLinks): under the same lock,
   *   verifies the original receipt, writes BG and applicable explicit dashes,
   *   and clears ONLY the matching draft. Must be retryable after a timeout.
   * now(): {date: canonical entry date, timestamp: server timestamp}.
   */
  function save(adapter, input) {
    const actor = adapter.authenticate();
    if (!actor || !actor.name || !actor.department ||
      !/^[^\s@]+@mahidol\.ac\.th$/i.test(actor.email || '')) throw Error('กรุณาเข้าสู่ระบบด้วยบัญชีมหิดล');
    const id = checkId(input && input.id);
    const state = adapter.withLock(() => {
      const receipt = adapter.findReceipt(actor.email, id);
      if (receipt && receipt.finalized) return {done: receipt};
      const prior = adapter.readDraft(actor.email, id);
      // A pending payload is immutable after the legacy request can have run.
      if (prior && prior.pending) {
        return {snapshot: prior};
      }
      const {values, missing} = normalize(input && input.fields);
      if (!fields.some(k => k !== 'submissionInstallment' && values[k] && values[k] !== '-')) {
        throw Error('กรุณากรอกข้อมูลอย่างน้อยหนึ่งช่อง');
      }
      const now = adapter.now();
      const links = adapter.photoUploads(actor.email, id, input.photos);
      photoLinks(links);
      const snapshot = {
        id, owner: actor.email, fields: values, links,
        entryDate: prior ? prior.entryDate : now.date,
        updatedAt: now.timestamp, pending: missing.length === 0
      };
      adapter.saveDraft(snapshot, actor);
      return missing.length ? {draft: {status:'draft', draftId:id, missing}} : {snapshot};
    });
    if (state.done) return state.done;
    if (state.draft) return state.draft;
    // Do not acquire the draft lock around the original writer's own script lock.
    const result = adapter.legacySubmit(legacyPayload(state.snapshot, actor));
    if (!result || result.status !== 'success' ||
      result.submissionProtocol !== 'durable-idempotency-v1' ||
      result.clientSubmissionId !== id ||
      !/^OPPE01F0801-[0-9]+$/.test(result.reqId || '')) {
      throw Error(result && result.message || 'ยังยืนยันไม่ได้ว่าบันทึกลง OPPE ฉบับร่างยังอยู่');
    }
    return adapter.withLock(() => adapter.finalize(
      actor.email, id, result, actor, state.snapshot, photoLinks(state.snapshot.links)
    ));
  }

  return Object.freeze({columns, fields, normalize, photoLinks, outputRow, legacyPayload, save});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Form8DraftCore;
