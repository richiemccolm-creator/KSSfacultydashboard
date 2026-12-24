// Both planners use the same August–June cycle as the Quality Calendar.
window.renderPliQuality = function (meetings, jump) {
  var strip = document.getElementById('pliMonths');
  var months = window.QualityCalendarQiFocus;
  if (!months) {
    strip.textContent = 'QA activities could not be loaded.';
    return;
  }
  var left = strip.scrollLeft;
  var top = strip.scrollTop;
  function add(parent, tag, text) {
    var node = document.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  strip.replaceChildren();
  months.forEach(function (month, index) {
    var column = add(strip, 'section', '');
    var header = add(column, 'header', '');
    add(header, 'strong', month.month);
    var dates = meetings.filter(function (m) {
      return Number(String(m.date).slice(5, 7)) === (index + 7) % 12 + 1;
    });
    dates.forEach(function (m) {
      var button = add(header, 'button', m.date.slice(8, 10) + ' · ' + (m.code || (m.type === 'MOD' ? 'MOD' : 'PLI')));
      button.type = 'button';
      button.title = m.title || m.date;
      button.onclick = function () { jump(m.id); };
    });
    if (!dates.some(function (m) { return m.type !== 'MOD'; })) add(header, 'em', 'No PLI planned');
    if (!month.categories.length) add(column, 'p', 'No QA activities listed');
    month.categories.forEach(function (category) {
      add(column, 'b', category.name);
      var list = add(column, 'ul', '');
      category.items.forEach(function (item) { add(list, 'li', item); });
    });
  });
  strip.scrollLeft = left;
  strip.scrollTop = top;
};
