(() => {
  'use strict';

  /* ── 저장소 ── */
  const KEY = { quotes: 'uq.quotes', settings: 'uq.settings', draft: 'uq.draft' };
  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
      catch { return fallback; }
    },
    set(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); return true; }
      catch { toast('저장 실패: 브라우저 저장 공간이 부족합니다.'); return false; }
    },
  };

  const settings = Object.assign({
    company: '', ceo: '', bizNo: '', phone: '', address: '', account: '',
    stamp: '', staffDefault: '', validDaysDefault: 7,
  }, store.get(KEY.settings, {}));

  let quotes = store.get(KEY.quotes, []);
  let current;

  /* ── 유틸 ── */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const digits = (v) => String(v ?? '').replace(/\D/g, '');
  const comma = (v) => { const d = digits(v).replace(/^0+(?=\d)/, ''); return d.replace(/\B(?=(\d{3})+(?!\d))/g, ','); };

  function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
  function setPath(obj, path, val) {
    const ks = path.split('.'); const last = ks.pop();
    const target = ks.reduce((o, k) => (o[k] ??= {}), obj);
    target[last] = val;
  }

  function fmtPhone(v) {
    const d = digits(v).slice(0, 11);
    if (d.length < 4) return d;
    const area = d.startsWith('02') ? 2 : 3;
    const a = d.slice(0, area), rest = d.slice(area);
    if (rest.length <= 3) return `${a}-${rest}`;
    if (rest.length <= 7) return `${a}-${rest.slice(0, 3)}-${rest.slice(3)}`;
    return `${a}-${rest.slice(0, 4)}-${rest.slice(4, 8)}`;
  }
  function fmtBizNo(v) {
    const d = digits(v).slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
  }
  const FORMATS = { number: comma, phone: fmtPhone, bizno: fmtBizNo };

  // 커서 앞 숫자 개수를 유지하며 서식 적용
  function applyFormat(input, fmt) {
    const before = digits(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
    const out = fmt(input.value);
    input.value = out;
    let pos = 0, seen = 0;
    while (pos < out.length && seen < before) { if (/\d/.test(out[pos])) seen++; pos++; }
    try { input.setSelectionRange(pos, pos); } catch { /* type=number 등 */ }
  }

  function toKoreanAmount(n) {
    const num = Number(digits(n));
    if (!num) return '';
    const d = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
    const small = ['', '십', '백', '천'];
    const big = ['', '만', '억', '조'];
    let out = '', k = 0, rest = num;
    while (rest > 0) {
      const g = rest % 10000;
      if (g) {
        let s = '';
        const gs = String(g).padStart(4, '0');
        for (let i = 0; i < 4; i++) { const v = +gs[i]; if (v) s += d[v] + small[3 - i]; }
        out = s + big[k] + out;
      }
      rest = Math.floor(rest / 10000); k++;
    }
    return out;
  }

  function fmtDate(iso, style = 'long') {
    if (!iso) return '';
    const [y, m, dd] = iso.split('-').map(Number);
    if (!y) return '';
    return style === 'long' ? `${y}년 ${m}월 ${dd}일` : `${y}.${pad(m)}.${pad(dd)}`;
  }
  function addDays(iso, n) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + (Number(n) || 0));
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  }

  function genNo(dateISO, excludeId) {
    const prefix = (dateISO || todayISO()).replaceAll('-', '').slice(2) + '-';
    const used = quotes.filter((q) => q.id !== excludeId && q.no?.startsWith(prefix))
      .map((q) => Number(q.no.slice(prefix.length)) || 0);
    return prefix + pad((used.length ? Math.max(...used) : 0) + 1, 2);
  }

  function newQuote() {
    const date = todayISO();
    return {
      id: uid(), no: genNo(date), date, validDays: Number(settings.validDaysDefault) || 7,
      customer: { name: '', phone: '', address: '' },
      vehicle: { plate: '', maker: '', model: '', trim: '', year: '', firstReg: '', mileage: '', fuel: '', transmission: '', color: '', accident: '', options: '' },
      price: '', staff: settings.staffDefault || '', memo: '',
    };
  }

  /* ── 토스트 ── */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* ── 저장 상태 ── */
  const isSaved = () => quotes.some((q) => q.id === current.id);
  const snapshot = (q) => { const { updatedAt, ...rest } = q; return JSON.stringify(rest); };
  function isDirty() {
    const saved = quotes.find((q) => q.id === current.id);
    if (!saved) return hasContent(current);
    return snapshot(saved) !== snapshot(current);
  }
  function hasContent(q) {
    return !!(q.customer.name || q.customer.phone || q.vehicle.plate || q.vehicle.model || q.price);
  }
  function updateSaveState() {
    const el = $('#saveState');
    if (isDirty()) { el.textContent = isSaved() ? '수정됨 · 저장 전' : '새 견적 · 저장 전'; el.classList.add('dirty'); }
    else if (isSaved()) { el.textContent = '저장됨'; el.classList.remove('dirty'); }
    else { el.textContent = ''; el.classList.remove('dirty'); }
  }

  /* ── 폼 ── */
  const form = $('#quoteForm');

  function fillForm() {
    $$('[data-field]', form).forEach((el) => {
      const v = getPath(current, el.dataset.field) ?? '';
      if (el.type === 'radio') el.checked = el.value === v;
      else {
        const f = FORMATS[el.dataset.format];
        el.value = f ? f(v) : v;
      }
    });
  }

  form.addEventListener('input', (e) => {
    const el = e.target;
    const path = el.dataset.field;
    if (!path) return;
    if (el.closest('label')?.dataset.error) setFieldError(el, '');
    const f = FORMATS[el.dataset.format];
    if (f) applyFormat(el, f);
    let val = el.value;
    if (el.dataset.format === 'number') val = digits(val);
    if (path === 'vehicle.year') { val = digits(val).slice(0, 4); el.value = val; }
    if (path === 'validDays') val = Number(val) || '';
    setPath(current, path, val);
    if (path === 'date' && !isSaved()) { current.no = genNo(current.date, current.id); $('[data-field="no"]').value = current.no; }
    onChange();
  });
  form.addEventListener('change', (e) => { if (e.target.type === 'radio') { setPath(current, e.target.dataset.field, e.target.value); onChange(); } });
  form.addEventListener('submit', (e) => e.preventDefault());

  function onChange() {
    store.set(KEY.draft, current);
    renderSheet();
    updateSaveState();
  }

  /* ── 견적서 렌더 ── */
  const cell = (v, suffix = '') => (v ? esc(v) + suffix : '<span class="blank">—</span>');

  function renderSheet() {
    const q = current, v = q.vehicle, c = q.customer, s = settings;
    const priceNum = digits(q.price);
    const words = toKoreanAmount(priceNum);
    $('#priceWords').textContent = words ? `금 ${words}원정` : '';
    const validUntil = addDays(q.date, q.validDays);
    const modelLine = [v.maker, v.model, v.trim].filter(Boolean).join(' ');
    const companyMissing = !s.company;
    $('#setupBanner').hidden = !companyMissing;

    $('#sheet').innerHTML = `
      <header class="sh-head">
        <h2 class="sh-title">매입 견적서</h2>
        <dl class="sh-meta">
          <div><dt>견적번호</dt><dd>${esc(q.no)}</dd></div>
          <div><dt>견적일</dt><dd>${esc(fmtDate(q.date, 'short'))}</dd></div>
          <div><dt>유효기간</dt><dd>${validUntil ? esc(fmtDate(validUntil, 'short')) + '까지' : '—'}</dd></div>
        </dl>
      </header>

      <section class="sh-parties">
        <div class="sh-to">
          <div class="name"><span>${c.name ? esc(c.name) : '&nbsp;'}</span><small>귀하</small></div>
          ${c.phone ? `<p>연락처 ${esc(c.phone)}</p>` : ''}
          ${c.address ? `<p>주소 ${esc(c.address)}</p>` : ''}
          <p class="lead">아래 차량을 다음과 같이 매입 견적합니다.</p>
        </div>
        <table class="sh-from">
          <tr><th class="side" rowspan="5">매입자</th><th>상호</th><td>${cell(s.company)}</td></tr>
          <tr><th>대표자</th><td class="ceo-cell">${esc(s.ceo)}<span class="seal-mark">(인)</span>${s.stamp ? `<img class="stamp" src="${s.stamp}" alt="">` : ''}</td></tr>
          <tr><th>사업자번호</th><td>${cell(s.bizNo)}</td></tr>
          <tr><th>주소</th><td>${cell(s.address)}</td></tr>
          <tr><th>연락처</th><td>${cell(s.phone)}</td></tr>
        </table>
      </section>
      ${companyMissing ? '<p class="sh-setup-hint">※ 매입자 정보 미등록: [업체 정보] 탭에서 등록 시 매입자란에 반영되며 인쇄물에 포함됩니다. (본 안내 문구는 인쇄되지 않음)</p>' : ''}

      <section class="sh-amount">
        <div class="lbl">매입 금액</div>
        <div class="val">
          ${priceNum
            ? `<span class="words">금 ${esc(words)}원정</span><span class="num">₩ ${esc(comma(priceNum))}</span>`
            : '<span class="empty">매입 금액 미입력</span>'}
        </div>
      </section>

      <section class="sh-sec">
        <h3>차량 정보</h3>
        <table class="sh-tbl">
          <tr><th>차량번호</th><td>${cell(v.plate)}</td><th>연식</th><td>${cell(v.year, v.year ? '년식' : '')}</td></tr>
          <tr><th>차명</th><td colspan="3">${cell(modelLine)}</td></tr>
          <tr><th>최초 등록일</th><td>${cell(fmtDate(v.firstReg, 'short'))}</td><th>주행거리</th><td>${cell(v.mileage ? comma(v.mileage) : '', ' km')}</td></tr>
          <tr><th>연료</th><td>${cell(v.fuel)}</td><th>변속기</th><td>${cell(v.transmission)}</td></tr>
          <tr><th>색상</th><td>${cell(v.color)}</td><th>사고 이력</th><td>${cell(v.accident)}</td></tr>
          <tr><th>옵션 · 상태</th><td colspan="3" style="white-space:pre-wrap">${cell(v.options)}</td></tr>
        </table>
      </section>

      ${q.memo ? `<section class="sh-sec"><h3>특이사항</h3><div class="sh-note">${esc(q.memo)}</div></section>` : ''}


      <footer class="sh-foot">
        <div class="staff">${q.staff ? `담당자 <b>${esc(q.staff)}</b>` : ''}${q.staff && s.phone ? ' · ' : ''}${s.phone ? esc(s.phone) : ''}</div>
        <div class="date">${esc(fmtDate(q.date))}</div>
      </footer>`;
    fitPreview();
  }

  /* ── 미리보기 크기 맞춤 ── */
  const scaler = $('#previewScaler');
  function fitPreview() {
    const pane = $('.preview-pane');
    const sheet = $('#sheet');
    if (!pane.offsetParent) return;
    const cs = getComputedStyle(pane);
    const avail = pane.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const w = sheet.offsetWidth, h = sheet.offsetHeight;
    const scale = Math.min(1, avail / w);
    scaler.style.transformOrigin = 'top left';
    scaler.style.transform = `scale(${scale})`;
    scaler.style.width = `${w * scale}px`;
    scaler.style.height = `${h * scale}px`;
  }
  new ResizeObserver(fitPreview).observe($('.preview-pane'));

  /* ── 동작 ── */
  function saveQuote(silent) {
    if (!hasContent(current)) { if (!silent) toast('저장 불가: 고객명, 차량번호, 매입 금액 중 1개 이상 입력하십시오.'); return false; }
    current.updatedAt = Date.now();
    const i = quotes.findIndex((q) => q.id === current.id);
    if (i >= 0) quotes[i] = clone(current); else quotes.unshift(clone(current));
    quotes.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!store.set(KEY.quotes, quotes)) return false;
    store.set(KEY.draft, current);
    updateSaveState(); updateCount();
    if (!silent) toast(`견적 ${current.no} 저장 완료`);
    return true;
  }

  function loadQuote(q) {
    current = clone(q);
    current.customer ??= {}; current.vehicle ??= {};
    store.set(KEY.draft, current);
    fillForm(); renderSheet(); updateSaveState();
  }

  function confirmDiscard() {
    return !isDirty() || confirm('저장되지 않은 변경 사항이 있습니다.\n계속 진행하면 작성 중인 내용이 삭제됩니다. 진행하시겠습니까?');
  }

  /* ── 인쇄 전 필수 항목 검사 ── */
  const REQUIRED = [
    ['customer.name', '고객명'],
    ['vehicle.plate', '차량번호'],
    ['price', '매입 금액'],
  ];
  function setFieldError(input, msg) {
    const label = input.closest('label');
    if (!label) return;
    if (msg) { label.dataset.error = msg; input.setAttribute('aria-invalid', 'true'); }
    else { delete label.dataset.error; input.removeAttribute('aria-invalid'); }
  }
  function clearErrors() {
    REQUIRED.forEach(([path]) => setFieldError($(`[data-field="${path}"]`, form), ''));
  }
  function validateForPrint() {
    const missing = [];
    REQUIRED.forEach(([path, name]) => {
      const input = $(`[data-field="${path}"]`, form);
      const ok = path === 'price' ? Number(digits(current.price)) > 0 : String(getPath(current, path) || '').trim() !== '';
      if (ok) setFieldError(input, '');
      else { missing.push([input, name]); setFieldError(input, `${name} 미입력`); }
    });
    if (!missing.length) return true;
    setPane('form');
    const first = missing[0][0];
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    first.focus({ preventScroll: true });
    toast(`인쇄 불가: ${missing.map((m) => m[1]).join(', ')} 미입력`);
    return false;
  }

  /* ── PDF 파일 이름 ── */
  const baseTitle = document.title;
  function printTitle() {
    const clean = (t) => String(t || '').replace(/[\s\\/:*?"<>|]+/g, '');
    return ['매입견적서', current.no, current.customer.name, current.vehicle.plate].map(clean).filter(Boolean).join('_');
  }
  window.addEventListener('beforeprint', () => { document.title = printTitle(); });
  window.addEventListener('afterprint', () => { document.title = baseTitle; });

  const actions = {
    save: () => saveQuote(false),
    new: () => {
      if (!confirmDiscard()) return;
      loadQuote(newQuote());
      clearErrors();
      setPane('form');
      $('[data-field="customer.name"]').focus();
    },
    print: () => {
      if (!validateForPrint()) return;
      saveQuote(true);
      document.title = printTitle();
      window.print();
    },
  };
  $$('[data-action]').forEach((b) => b.addEventListener('click', () => actions[b.dataset.action]()));
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) showView(g.dataset.go); });

  /* ── 화면 전환 ── */
  function showView(name) {
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === name)));
    $$('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
    $('.topbar-actions').hidden = name !== 'edit';
    $('#mobileActions').hidden = name !== 'edit';
    if (name === 'history') renderHistory();
    if (name === 'settings') fillSettings();
    if (name === 'edit') requestAnimationFrame(fitPreview);
    window.scrollTo(0, 0);
  }
  $$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

  function setPane(pane) {
    $$('.mobile-switch button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.pane === pane)));
    $('#view-edit').dataset.pane = pane;
    requestAnimationFrame(fitPreview);
  }
  $$('.mobile-switch button').forEach((b) => b.addEventListener('click', () => setPane(b.dataset.pane)));

  /* ── 이력 ── */
  function updateCount() { $('#historyCount').textContent = quotes.length; }

  function renderHistory() {
    const term = $('#historySearch').value.trim().toLowerCase().replace(/\s/g, '');
    const list = $('#historyList');
    const rows = quotes.filter((q) => {
      if (!term) return true;
      const hay = [q.no, q.customer?.name, q.customer?.phone, q.vehicle?.plate, q.vehicle?.maker, q.vehicle?.model].join(' ').toLowerCase().replace(/\s/g, '');
      return hay.includes(term);
    });
    if (!quotes.length) {
      list.innerHTML = `<div class="empty-state"><b>저장된 견적 없음</b><p>작성 화면에서 견적서를 저장하면 이력에 등록됩니다.</p><button class="btn primary" data-go-edit><svg><use href="#i-plus"/></svg>견적 작성</button></div>`;
      return;
    }
    if (!rows.length) { list.innerHTML = `<div class="empty-state"><b>‘${esc(term)}’ 검색 결과 없음</b><p>고객명, 차량번호, 모델명으로 검색하십시오.</p></div>`; return; }
    list.innerHTML = rows.map((q) => {
      const v = q.vehicle || {};
      const car = [v.maker, v.model].filter(Boolean).join(' ') || '차명 미입력';
      return `<div class="h-row" data-id="${esc(q.id)}">
        <div class="h-no"><b>${esc(fmtDate(q.date, 'short'))}</b>${esc(q.no)}</div>
        <div class="h-main"><b>${esc(q.customer?.name || '고객명 미입력')} · ${esc(v.plate || '번호 미입력')}</b><span>${esc(car)}${v.year ? ' · ' + esc(v.year) + '년식' : ''}</span></div>
        <div class="h-price">${q.price ? esc(comma(q.price)) + '원' : '<span class="muted">금액 없음</span>'}</div>
        <div class="h-actions">
          <button class="btn sm" data-act="open">열기</button>
          <button class="btn sm ghost icon-btn" data-act="dup" aria-label="복제해서 새 견적 만들기" title="복제"><svg><use href="#i-copy"/></svg></button>
          <button class="btn sm ghost icon-btn danger" data-act="del" aria-label="삭제" title="삭제"><svg><use href="#i-trash"/></svg></button>
        </div>
      </div>`;
    }).join('');
  }
  $('#historySearch').addEventListener('input', renderHistory);
  $('#historyList').addEventListener('click', (e) => {
    if (e.target.closest('[data-go-edit]')) { showView('edit'); return; }
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const id = btn.closest('.h-row').dataset.id;
    const q = quotes.find((x) => x.id === id); if (!q) return;
    if (btn.dataset.act === 'open') {
      if (q.id !== current.id && !confirmDiscard()) return;
      loadQuote(q); showView('edit');
    } else if (btn.dataset.act === 'dup') {
      if (!confirmDiscard()) return;
      const date = todayISO();
      loadQuote({ ...clone(q), id: uid(), date, no: genNo(date), updatedAt: undefined });
      showView('edit'); toast('복제 완료: 신규 견적으로 작성 중입니다. 저장 시 이력에 등록됩니다.');
    } else if (btn.dataset.act === 'del') {
      const label = `${q.no} (${q.customer?.name || '고객명 없음'})`;
      if (!confirm(`견적 ${label}을(를) 삭제하시겠습니까?\n삭제 후에는 복구할 수 없습니다.`)) return;
      quotes = quotes.filter((x) => x.id !== id);
      store.set(KEY.quotes, quotes);
      updateCount(); renderHistory(); updateSaveState();
      toast('견적 삭제 완료');
    }
  });

  /* ── 업체 정보 ── */
  const sForm = $('#settingsForm');
  function fillSettings() {
    $$('[data-setting]', sForm).forEach((el) => { el.value = settings[el.dataset.setting] ?? ''; });
    const p = $('#stampPreview');
    p.innerHTML = settings.stamp ? `<img src="${settings.stamp}" alt="등록된 직인">` : '<span class="muted">없음</span>';
  }
  sForm.addEventListener('input', (e) => {
    const el = e.target; const k = el.dataset.setting; if (!k) return;
    const f = FORMATS[el.dataset.format]; if (f) applyFormat(el, f);
    settings[k] = el.type === 'number' ? (Number(el.value) || '') : el.value;
    store.set(KEY.settings, settings);
    renderSheet();
  });
  sForm.addEventListener('submit', (e) => e.preventDefault());

  $('#stampInput').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 320, r = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        settings.stamp = cv.toDataURL('image/png');
        if (store.set(KEY.settings, settings)) { fillSettings(); renderSheet(); toast('직인 등록 완료'); }
      };
      img.onerror = () => toast('이미지를 불러올 수 없습니다. PNG 또는 JPG 파일을 선택하십시오.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });
  $('#stampRemove').addEventListener('click', () => {
    settings.stamp = ''; store.set(KEY.settings, settings); fillSettings(); renderSheet();
  });

  /* ── 시작 ── */
  const draft = store.get(KEY.draft, null);
  current = draft && draft.id ? draft : newQuote();
  current.customer ??= {}; current.vehicle ??= {};
  fillForm(); renderSheet(); updateSaveState(); updateCount();
  if (document.fonts?.ready) document.fonts.ready.then(fitPreview);
})();
