// Both planners use the same August–June cycle as the Quality Calendar.
window.renderPliQuality = function (meetings, jump) {
  var strip = document.getElementById('pliMonths');
  var months = window.QualityCalendarQiFocus;
  if (!months) {
    strip.textContent = 'QA activities could not be loaded.';
    return;
  }
  var current = (new Date().getMonth() + 5) % 12;
  var selected = Number(strip.dataset.month ?? current);
  if (!months[selected]) selected = 0;
  function add(parent, tag, text) {
    var node = document.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  strip.replaceChildren();
  var picker = add(strip, 'div', '');
  picker.className = 'qa-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Choose a QA month');
  function selectMonth(index) {
    strip.dataset.month = index;
    Array.from(picker.children).forEach(function (button, i) {
      button.setAttribute('aria-pressed', i === index);
    });
    strip.querySelectorAll('section').forEach(function (section, i) {
      section.hidden = i !== index;
    });
  }
  months.forEach(function (month, index) {
    var choice = add(picker, 'button', month.month);
    choice.type = 'button';
    choice.onclick = function () { selectMonth(index); };
    var column = add(strip, 'section', '');
    var header = add(column, 'div', '');
    header.className = 'qa-dates';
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
    var activities = add(column, 'div', '');
    activities.className = 'qa-activities';
    month.categories.forEach(function (category) {
      var group = add(activities, 'div', '');
      add(group, 'b', category.name);
      var list = add(group, 'ul', '');
      category.items.forEach(function (item) { add(list, 'li', item); });
    });
  });
  selectMonth(selected);
};
