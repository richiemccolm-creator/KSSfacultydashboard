/* Quill 2.0.3, bundled locally. Keep note bodies plain for line picking and search.
   Only formatted ranges travel alongside the task/announcement entries in used. */
window.createMeetingEditor = function (box, tools, onEdit, toast) {
  'use strict';
  const tag = 'note-format-v1';
  const yellow = '#ffe175';
  const Delta = Quill.import('delta');
  let range = {index: 0, length: 0};
  let painting = false, stroke = null, lastStyle;
  const q = new Quill(box, {
    formats: ['header','bold','italic','underline','strike','background'],
    placeholder: 'Write your notes here. They save as you go.',
    modules: {
      history: {userOnly:false, delay:600},
      keyboard: {bindings: {
        continueBullet: {key:'Enter', shiftKey:false, collapsed:true, prefix:/^\s*[-•*] .*/, handler(r, ctx) {
          const m = /^(\s*[-•*] )(.*)$/.exec(ctx.prefix);
          if (!m || ctx.offset !== ctx.prefix.length) return true;
          if (!m[2].trim()) q.deleteText(r.index-m[1].length,m[1].length,'user');
          else {
            q.insertText(r.index,'\n'+m[1],'user');
            q.setSelection(r.index+1+m[1].length,0);
          }
        }}
      }}
    }
  });
  const root = q.root;
  root.setAttribute('role','textbox');
  root.setAttribute('aria-multiline','true');
  root.setAttribute('aria-label','Notes');
  function attrs(a) {
    const clean = {};
    for (const key of ['bold','italic','underline','strike']) if (a[key] === true) clean[key] = true;
    if (a.header === 1 || a.header === 2) clean.header = a.header;
    if (a.background) clean.background = yellow;
    return clean;
  }
  function load(n) {
    const style = n.used.find(u => u.as === tag);
    q.enable(!n.deletedAt && !painting);
    tools.hidden = !!n.deletedAt;
    if (q.getText() === n.body+'\n' && JSON.stringify(style) === lastStyle) return;
    const text = n.body+'\n';
    const data = new Delta();
    let pos = 0;
    if (style && style.size === text.length && Array.isArray(style.runs)) {
      for (const [i,length,a] of style.runs) {
        if (!Number.isInteger(i) || !Number.isInteger(length) || i<pos || length<1 || i+length>text.length || !a) continue;
        data.insert(text.slice(pos,i)).insert(text.slice(i,i+length),attrs(a));
        pos = i+length;
      }
    }
    data.insert(text.slice(pos));
    q.setContents(data,'silent');
    lastStyle = JSON.stringify(style);
    q.history.clear();
    range = {index:0,length:0};
  }
  q.on('text-change', (delta,old) => {
    if (q.getLength()>100001) {
      q.setContents(old,'silent');
      q.history.clear();
      toast('Notes can contain up to 100,000 characters. Start another note for more.');
      return;
    }
    let pos = 0;
    const runs = [];
    for (const op of q.getContents().ops) {
      if (op.attributes) runs.push([pos,op.insert.length,attrs(op.attributes)]);
      pos += op.insert.length;
    }
    const style = runs.length ? {as:tag,size:pos,runs} : undefined;
    lastStyle = JSON.stringify(style);
    onEdit(q.getText().slice(0,-1), used => {
      const rest = used.filter(u => u.as !== tag);
      return style ? rest.concat(style) : rest;
    });
  });
  function selection() { return q.getSelection() || range; }
  function mark(text) {
    if (!q.isEnabled()) return;
    const at = selection().index;
    const start = q.getText(0,at).lastIndexOf('\n')+1;
    const had = /^(?:- |Action: )/.exec(q.getText(start,8));
    const remove = had ? had[0].length : 0;
    const insert = had && had[0] === text ? '' : text;
    q.updateContents(new Delta().retain(start).delete(remove).insert(insert),'user');
    q.setSelection(Math.max(start+insert.length,at+insert.length-remove),0);
  }
  const buttons = {};
  function sync() {
    const fmt = q.getFormat(range.index,range.length);
    for (const key of ['bold','italic','underline','strike','background','h1','h2','pen']) {
      const on = key === 'pen' ? painting : key[0]==='h' ? fmt.header === Number(key[1]) : !!fmt[key];
      buttons[key].setAttribute('aria-pressed',String(on));
    }
  }
  function mode(active) {
    painting = active;
    stroke = null;
    box.classList.toggle('mn-paint',active);
    q.enable(!active);
    if (active) q.blur();
    buttons.pen.textContent = active ? 'Done' : 'Pencil';
    buttons.pen.setAttribute('aria-label',active ? 'Done highlighting' : 'Pencil highlighter');
    tools.querySelector('small').hidden = !active;
    tools.parentElement.querySelectorAll('[data-mark]').forEach(b => b.disabled = active);
    sync();
  }
  function command(key) {
    if (key === 'pen') return mode(!painting);
    if (painting) mode(false);
    if (key === 'undo' || key === 'redo') { q.history[key](); return; }
    const r = selection();
    q.setSelection(r.index,r.length,'silent');
    const fmt = q.getFormat(r);
    q.history.cutoff();
    if (key === 'clear') q.removeFormat(r.index,r.length,'user');
    else if (key === 'h1' || key === 'h2') {
      const level = Number(key[1]);
      q.formatLine(r.index,r.length,'header',fmt.header === level ? false : level,'user');
    } else if (key === 'background' && !r.length) return mode(true);
    else q.format(key,fmt[key] ? false : key === 'background' ? yellow : true,'user');
    q.history.cutoff();
    sync();
  }
  for (const [key,label,title] of [
    ['h1','H1','Heading'],['h2','H2','Subheading'],['bold','B','Bold'],['italic','I','Italic'],
    ['underline','U','Underline'],['strike','S','Strikethrough'],['background','Highlight','Highlight selection'],
    ['pen','Pencil','Pencil highlighter'],['clear','Clear','Clear formatting'],['undo','↶','Undo'],['redo','↷','Redo']
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.style = key;
    b.title = title;
    b.setAttribute('aria-label',title);
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => command(key);
    buttons[key] = b;
    tools.appendChild(b);
  }
  const hint = document.createElement('small');
  hint.hidden = true;
  hint.textContent = 'Drag across words to highlight. Trace a highlight to remove it. Tap Done to type.';
  tools.appendChild(hint);
  q.on('selection-change', r => { if (r) { range = r; sync(); } });
  sync();

  // Convert the Pencil tip to a text offset, so marks follow edits and reflow.
  function indexAt(e) {
    const x = e.clientX, y = e.clientY;
    const caret = document.caretPositionFromPoint?.(x,y) || document.caretRangeFromPoint?.(x,y);
    if (!caret) return null;
    const node = caret.offsetNode || caret.startContainer;
    if (!root.contains(node) || node.nodeType !== Node.TEXT_NODE) return null;
    const blot = Quill.find(node);
    return blot ? q.getIndex(blot) + (caret.offset ?? caret.startOffset) : null;
  }
  root.addEventListener('pointerdown', e => {
    if (!painting || stroke || e.button !== 0) return;
    e.preventDefault();
    const start = indexAt(e);
    if (start === null) return;
    root.setPointerCapture(e.pointerId);
    stroke = {id:e.pointerId,start,end:start};
  });
  function move(e) {
    if (!stroke || stroke.id !== e.pointerId) return;
    stroke.end = indexAt(e) ?? stroke.end;
    const index = Math.min(stroke.start,stroke.end);
    const length = Math.abs(stroke.start-stroke.end);
    if (length) q.setSelection(index,length,'silent');
    return {index,length};
  }
  root.addEventListener('pointermove',move);
  root.addEventListener('pointerup', e => {
    const r = move(e);
    if (!r) return;
    stroke = null;
    if (r.length) {
      const remove = q.getContents(r.index,r.length).ops.every(op => op.attributes?.background || !op.insert.trim());
      q.history.cutoff();
      q.formatText(r.index,r.length,'background',remove ? false : yellow,'api');
      q.history.cutoff();
    }
    q.blur();
  });
  root.addEventListener('lostpointercapture', () => { stroke = null; });
  return {load,mark,selection,focus:()=>q.focus(),html:()=>q.getSemanticHTML()};
};
