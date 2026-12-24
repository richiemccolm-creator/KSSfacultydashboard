// The fragment stays in the browser. Never include observation feedback in a link.
window.VisitLink = (function () {
  function valid(v) {
    return v && typeof v.teacher === 'string' && /^[\p{L} .’'-]{1,80}$/u.test(v.teacher) &&
      typeof v.code === 'string' && /^[\w .&/()-]{1,60}$/.test(v.code) &&
      /^\d{4}-\d{2}-\d{2}$/.test(v.date) && Number.isFinite(Date.parse(v.date)) &&
      /^[1-7]$/.test(v.period);
  }
  function href(event) {
    const v = event.visit;
    if (!v || event.source === 'shared' || !valid({...v, date:event.date})) return '';
    return 'class-visit-feedback.html#visit=' + new URLSearchParams({
      teacher:v.teacher, code:v.code, date:event.date, period:v.period
    });
  }
  function read() {
    if (!location.hash.startsWith('#visit=')) return null;
    const v = Object.fromEntries(new URLSearchParams(location.hash.slice(7)));
    if (!valid(v)) return null;
    return {...v, key:[v.date,v.period,v.teacher,v.code].join('|')};
  }
  return {href,read};
})();
