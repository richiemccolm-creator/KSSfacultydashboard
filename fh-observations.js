(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ft = window.FacultyTimetableData;
  const defaults = window.ACADEMIC_CALENDAR_DEFAULT_EVENTS;
  const end = '2027-06-25';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => [d.getUTCFullYear(), pad(d.getUTCMonth()+1), pad(d.getUTCDate())].join('-');
  function plus(day, n) {
    return iso(new Date(Date.parse(day) + n * 86400000));
  }
  function londonNow() {
    const parts = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London', year:'numeric', month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
    const p = Object.fromEntries(parts.map(x => [x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
  }
  function add(parent, tag, text, cls) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    parent.appendChild(el);
    return el;
  }
  const selected = new Map();
  const years = new Set([1,2,3,4,5]);
  let staff, head, closed, options;
  const dateLabel = date => new Date(date+'T12:00Z').toLocaleDateString('en-GB', {weekday:'short',day:'numeric',month:'short',timeZone:'Europe/London'});
  const slotLabel = v => dateLabel(v.date)+' · P'+v.period+' · '+v.start+'–'+v.end+' · '+v.code;
  const coverLabel = v => v.cover ? 'Cover needed for '+v.cover : 'Free on timetable';
  const ordered = () => Array.from(selected.values()).sort((a,b) => a.key.localeCompare(b.key));
  function generate() {
    const from = $('from').value, until = $('until').value;
    const now = londonNow();
    options = new Map(staff.map(t => [t, []]));
    let issue = '';
    if (!years.size) issue = 'Select at least one year group';
    else if (!from || !until || from > until || !$('from').validity.valid || !$('until').validity.valid)
      issue = 'Choose a valid date range within the 2026–27 timetable';
    if (!issue) {
      for (let date = from; date <= until; date = plus(date,1)) {
        const day = new Date(date).toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});
        if (!ft.DAY_PERIODS[day] || closed.has(date)) continue;
        const times = ft.periodTimesForDay(day);
        for (const [period, time] of Object.entries(times)) {
          if (date+'T'+time.start <= now) continue;
          const cover = ft.staffDayCodes(head,day)[period];
          if (ft.slotKind(cover) === 'meeting' || (cover && $('freeOnly').checked)) continue;
          for (const teacher of staff) {
            const code = ft.staffDayCodes(teacher,day)[period];
            if (ft.slotKind(code) !== 'teaching' || !years.has(Math.min(5, Number(code[0])))) continue;
            options.get(teacher).push({teacher,date,period,code,cover,key:date+'-'+period,...time});
          }
        }
      }
    }
    if (issue) {
      $('choices').replaceChildren();
      $('matches').textContent = issue;
      $('suggest').disabled = true;
      $('schedule').hidden = true;
      return;
    }
    $('schedule').hidden = false;
    for (const [teacher, list] of options) {
      list.sort((a,b) => Number(!!a.cover)-Number(!!b.cover));
      if (!list.some(v => v.key === selected.get(teacher)?.key)) selected.delete(teacher);
    }
    render();
  }
  function render() {
    const plan = ordered();
    const occupied = new Set(plan.map(v => v.key));
    const available = [...options.values()].filter(list => list.length);
    $('matches').textContent = available.length+' of '+staff.length+' teachers with matching classes';
    $('suggest').disabled = ![...options].some(([t,list]) => !selected.has(t) && list.some(v => !occupied.has(v.key)));
    $('choices').replaceChildren();
    for (const [teacher,list] of options) {
      const row = add($('choices'),'div','','teacher');
      const label = add(row,'label','');
      const check = add(label,'input','');
      check.type = 'checkbox';
      check.checked = selected.has(teacher);
      const best = list.find(v => !occupied.has(v.key));
      check.disabled = !best && !check.checked;
      check.onchange = () => {
        if (check.checked) selected.set(teacher,best);
        else selected.delete(teacher);
        render();
        $('choices').querySelectorAll('input')[staff.indexOf(teacher)].focus({preventScroll:true});
      };
      label.append(' '+teacher.name);
      const free = list.filter(v => !v.cover).length;
      add(label,'small',free+' free · '+(list.length-free)+' need cover');
      if (!list.length) { add(row,'p','No matching classes'); continue; }
      const select = add(row,'select','');
      select.id = 'visit-'+staff.indexOf(teacher);
      select.setAttribute('aria-label','Choose a class for '+teacher.name);
      const preview = best ? (best.cover ? 'Cover '+best.cover : 'Free')+' · '+slotLabel(best) : 'All periods taken';
      select.add(new Option(selected.has(teacher) ? 'Remove visit' : preview,''));
      select.className = selected.has(teacher) ? 'picked' : 'preview';
      for (const cover of [false,true]) {
        const group = document.createElement('optgroup');
        group.label = cover ? 'Cover needed' : 'Free on timetable';
        for (const v of list.filter(x => !!x.cover === cover)) {
          const busy = occupied.has(v.key) && selected.get(teacher)?.key !== v.key;
          const opt = new Option((busy ? 'Already selected · ' : '')+(cover ? 'Cover '+v.cover : 'Free')+' · '+slotLabel(v),v.key);
          opt.disabled = busy;
          group.appendChild(opt);
        }
        if (group.children.length) select.appendChild(group);
      }
      select.value = selected.get(teacher)?.key || '';
      if (!selected.has(teacher)) select.options[0].hidden = true;
      select.onchange = () => {
        if (select.value) selected.set(teacher,list.find(v => v.key === select.value));
        else selected.delete(teacher);
        render();
        $(select.id).focus({preventScroll:true});
      };
    }
    const covers = plan.filter(v => v.cover);
    $('count').textContent = plan.length+' selected · '+covers.length+' requiring cover';
    $('selected').replaceChildren();
    $('notice').textContent = '';
    $('hubResult').replaceChildren();
    $('manual').hidden = true;
    $('exports').hidden = $('clear').hidden = !plan.length;
    $('cover').hidden = !covers.length;
    if (!plan.length) add($('selected'),'p','Select visits above to prepare emails and calendar entries.');
    for (const v of plan) {
      const row = add($('selected'),'article','','v-row');
      const info = add(row,'div','');
      add(info,'strong',v.teacher.name+' · '+v.teacher.room);
      add(info,'p',slotLabel(v));
      add(info,'b',coverLabel(v),v.cover?'needs':'free');
      const actions = add(row,'div','','v-buttons');
      const form = add(actions,'a','Observation form');
      form.href = VisitLink.href(calendarEntry(v));
      form.target = '_blank';
      form.rel = 'noopener';
      add(actions,'button','Copy email').onclick = () => copy(message(v));
      const link = add(actions,'a','Open email');
      link.href = 'mailto:?subject='+encodeURIComponent(subject(v))+'&body='+encodeURIComponent(message(v));
      add(actions,'button','Remove').onclick = () => { selected.delete(v.teacher); render(); };
    }
    if (plan.length) $('notice').textContent = 'Email drafts have no recipients. Calendar entries are tentative. Confirm cover separately.';
  }

  // Match as many teachers as possible to distinct free periods before using cover.
  function suggest() {
    const reserved = new Set(ordered().map(v => v.key));
    for (const cover of [false,true]) {
      const matched = new Map();
      function place(t, seen) {
        for (const v of options.get(t)) {
          if (!!v.cover !== cover || reserved.has(v.key) || seen.has(v.key)) continue;
          seen.add(v.key);
          const other = matched.get(v.key);
          if (!other || place(other.teacher,seen)) { matched.set(v.key,v); return true; }
        }
        return false;
      }
      for (const t of staff) if (!selected.has(t)) place(t,new Set());
      for (const v of matched.values()) { selected.set(v.teacher,v); reserved.add(v.key); }
    }
    render();
    $('schedule').scrollIntoView({block:'nearest'});
  }
  const subject = v => 'Class visit proposal – '+v.code+' on '+dateLabel(v.date);
  function message(v) {
    return 'Hi,\n\nCould I visit your '+v.code+' class in '+v.teacher.room+' on '+dateLabel(v.date)+' during period '+v.period+' ('+v.start+'–'+v.end+')?'+
      (v.cover ? ' I’ll need to arrange cover before I can confirm.' : '')+'\n\nPlease let me know if that works for you.\n\nThanks,\n'+head.name;
  }
  const line = v => slotLabel(v)+' · '+v.teacher.name+' · '+v.teacher.room+' · '+coverLabel(v);
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      $('manual').hidden = true;
      $('notice').textContent = 'Copied to clipboard.';
    } catch {
      $('notice').textContent = 'Copy the selected text below.';
      $('manual').hidden = false;
      $('manual').value = text;
      $('manual').select();
    }
  }
  function download(name,type,text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href),60000);
  }
  function calendarEntry(v) {
    return {
      title: 'P'+v.period+' · Class visit · '+v.teacher.name+' · '+v.code+(v.cover?' · Cover needed':''),
      category:'meeting', date:v.date,
      description:v.start+'–'+v.end+' · '+v.teacher.room+' · '+coverLabel(v),
      visit:{teacher:v.teacher.name, code:v.code, period:v.period}
    };
  }
  // Save the selection in one version-checked update to the personal calendar.
  async function addVisits(entries, retry = true) {
    const key = 'academicCalendarEvents';
    const row = await DataService.getWithVersion(key);
    if (row.data != null && !Array.isArray(row.data)) throw new Error('Invalid calendar');
    const list = (row.data || []).slice();
    let added = 0, clashes = 0;
    for (const entry of entries) {
      const existing = list.find(e => e?.date === entry.date && e.visit?.period === entry.visit.period);
      if (existing) {
        if (existing.visit.teacher !== entry.visit.teacher || existing.visit.code !== entry.visit.code) clashes++;
        continue;
      }
      list.push(entry);
      added++;
    }
    if (added) {
      try { await DataService.setIfUnchanged(key,list,row.updatedAt); }
      catch (err) {
        if (retry && err.code === 'conflict') return addVisits(entries,false);
        throw err;
      }
    }
    return {added,clashes,local:row.local};
  }
  async function saveVisits() {
    const button = $('hubCalendar'), status = $('hubResult');
    const entries = ordered().map(calendarEntry);
    if (!entries.length || button.disabled) return;
    button.disabled = true;
    status.textContent = 'Saving selected visits…';
    try {
      const result = await addVisits(entries);
      status.textContent = result.added+' added · '+(entries.length-result.added-result.clashes)+' already saved'+
        (result.clashes?' · '+result.clashes+' skipped because another visit occupies the period':'')+
        (result.local?' · On this device only. ':' · Only you can see these visits. ');
      add(status,'a','View visits in Head Hub calendar').href = 'fh_calendar.html?visits=1';
    } catch {
      status.textContent = 'Could not confirm the calendar update. Check your connection and try again.';
    } finally { button.disabled = false; }
  }
  function calendar() {
    const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
    const escape = s => s.replace(/([\\,;])/g,'\\$1').replace(/\n/g,'\\n');
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//KSS//Class Visits//EN'];
    for (const v of ordered()) {
      // School periods are daytime UK times, away from the DST changeover hour.
      const at = time => {
        const instant = new Date(v.date+'T'+time+':00Z');
        const ukHour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',hourCycle:'h23'}).format(instant));
        instant.setUTCHours(instant.getUTCHours() - (ukHour - instant.getUTCHours()));
        return instant.toISOString().replace(/[-:]/g,'').replace(/\.000Z/,'Z');
      };
      lines.push('BEGIN:VEVENT','UID:visit-'+v.key+'-'+staff.indexOf(v.teacher)+'@kss-faculty',
        'DTSTAMP:'+stamp,'DTSTART:'+at(v.start),'DTEND:'+at(v.end),
        'SUMMARY:'+escape((v.cover?'Cover needed - ':'')+'Class visit - '+v.teacher.name+' '+v.code),
        'LOCATION:'+escape(v.teacher.room),'DESCRIPTION:'+escape('Period '+v.period+' - '+coverLabel(v)),
        'STATUS:TENTATIVE','END:VEVENT');
    }
    lines.push('END:VCALENDAR','');
    download('class-visits.ics','text/calendar',lines.join('\r\n'));
  }
  async function start() {
    if (!window.fhCanManage()) return;
    head = ft.getStaffByName(ft.FACULTY_HEAD_NAME);
    staff = ft.allStaff().filter(t => t.name !== head.name);
    const shared = await window.DataService.getSharedCalendarEvents().catch(() => []);
    closed = new Set(defaults.concat(shared).filter(e => ['holiday','inset'].includes(e.category) || /^School Closes/i.test(e.title)).map(e => e.date.slice(0,10)));
    $('source').textContent = head.name+' · 2026–27 faculty timetable · '+(shared.length?'School and shared':'School')+' calendar holidays, in-service days and school closing days excluded. Changing filters removes visits that no longer match.';
    const today = londonNow().slice(0,10);
    const min = today < '2026-08-12' ? '2026-08-12' : today;
    let first = min;
    while (first <= end && (closed.has(first) || [0,6].includes(new Date(first).getUTCDay()))) first = plus(first,1);
    $('visits').hidden = false;
    if (first > end) {
      $('visits').querySelectorAll('section').forEach(el => el.hidden = true);
      add($('visits'),'p','The 2026–27 timetable has ended. Update the faculty timetable and session dates to plan new visits.');
      return;
    }
    for (const field of [$('from'),$('until')]) {
      field.min = min;
      field.max = end;
      field.value = field.id === 'from' ? first : (plus(first,13)>end ? end : plus(first,13));
      field.onchange = generate;
    }
    for (const y of years) {
      const button = add($('years'),'button',y === 5 ? 'S5/6' : 'S'+y);
      button.setAttribute('aria-pressed','true');
      button.onclick = () => {
        if (years.has(y)) years.delete(y);
        else years.add(y);
        button.setAttribute('aria-pressed',years.has(y));
        generate();
      };
    }
    $('freeOnly').onchange = generate;
    $('clear').onclick = () => { selected.clear(); render(); };
    $('suggest').onclick = suggest;
    $('hubCalendar').onclick = saveVisits;
    $('calendar').onclick = calendar;
    $('copyPlan').onclick = () => copy(ordered().map(line).join('\n'));
    $('cover').onclick = () => copy('Hi,\n\nCould you arrange cover for the following periods so I can carry out class visits?\n\n'+ordered().filter(v => v.cover).map(v => dateLabel(v.date)+' · P'+v.period+' · '+v.start+'–'+v.end+' · '+v.cover).join('\n')+'\n\nThanks,\n'+head.name);
    $('emails').onclick = () => download('visit-emails.txt','text/plain',ordered().map(v => v.teacher.name+'\nSubject: '+subject(v)+'\n\n'+message(v)).join('\n\n----------\n\n'));
    generate();
  }
  if (window.__authReady) start();
  else window.addEventListener('auth-guard-ready',start,{once:true});
})();
