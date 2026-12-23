'use strict';

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Files live only in this array and are gone when the page closes.
let items = [];
let nextId = 1;
let busy = false;

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

async function check(item) {
  try {
    const doc = await PdfMerger.open(item.bytes, item.password);
    item.pages = doc.getPageCount();
    item.state = 'ready';
  } catch (error) {
    if (error instanceof PdfMerger.PasswordNeeded) {
      item.wrongPassword = Boolean(item.password);
      item.state = 'locked';
    } else {
      item.state = 'bad';
    }
  }
}

async function addFiles(files) {
  if (busy) return;
  setStatus('');
  const added = [...files].map((file) => ({ id: nextId++, name: file.name, file, state: 'reading' }));
  items.push(...added);
  render();
  for (const item of added) {
    try {
      item.bytes = new Uint8Array(await item.file.arrayBuffer());
      await check(item);
    } catch {
      item.state = 'bad';
    }
    render();
  }
}

function button(text, label, action, disabled = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = text;
  el.setAttribute('aria-label', label);
  el.title = label;
  el.disabled = disabled || busy;
  el.addEventListener('click', action);
  return el;
}

function move(item, step) {
  const from = items.indexOf(item);
  items.splice(from, 1);
  items.splice(from + step, 0, item);
  render();
  const row = document.querySelector(`[data-id="${item.id}"]`);
  const preferred = row.querySelector(step < 0 ? '.up' : '.down');
  (preferred.disabled ? row.querySelector(step < 0 ? '.down' : '.up') : preferred).focus();
}

function passwordForm(item) {
  const form = document.createElement('form');
  form.className = 'password';
  const input = document.createElement('input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.placeholder = 'Password';
  input.setAttribute('aria-label', `Password for ${item.name}`);
  const submit = document.createElement('button');
  submit.textContent = 'Unlock';
  submit.disabled = busy;
  form.append(input, submit);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    item.password = input.value;
    submit.disabled = true;
    await check(item);
    render();
  });
  return form;
}

function describe(item) {
  if (item.state === 'reading') return 'Reading…';
  if (item.state === 'bad') return 'This file is damaged or is not a PDF. Remove it to continue.';
  if (item.state === 'locked') {
    return item.wrongPassword ? 'That password did not work. Try again.' : 'This file needs a password.';
  }
  return plural(item.pages, 'page');
}

function render() {
  const allReady = items.every((item) => item.state === 'ready');
  const counts = items.map((item) => item.pages);
  const separate = $('separate').checked;

  // Keep a half-typed password when another row changes.
  const typed = new Map();
  document.querySelectorAll('.password input').forEach((input) => {
    typed.set(input.closest('li').dataset.id, { value: input.value, focused: input === document.activeElement });
  });

  $('list').replaceChildren(...items.map((item, index) => {
    const row = document.createElement('li');
    row.dataset.id = item.id;
    row.className = item.state;
    const text = document.createElement('div');
    text.className = 'file';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = item.name;
    const detail = document.createElement('span');
    detail.className = 'detail';
    detail.textContent = describe(item);
    if (allReady && separate && PdfMerger.needsBlank(item.pages, index === items.length - 1)) detail.textContent += ' + 1 blank';
    text.append(name, detail);
    if (item.state === 'locked') {
      const form = passwordForm(item);
      text.append(form);
      const previous = typed.get(String(item.id));
      if (previous && !item.wrongPassword) form.querySelector('input').value = previous.value;
    }
    const up = button('↑', `Move ${item.name} up`, () => move(item, -1), index === 0);
    up.classList.add('up');
    const down = button('↓', `Move ${item.name} down`, () => move(item, 1), index === items.length - 1);
    down.classList.add('down');
    const remove = button('✕', `Remove ${item.name}`, () => {
      items = items.filter((other) => other !== item);
      render();
      $('drop').focus();
    });
    row.append(text, up, down, remove);
    return row;
  }));

  typed.forEach((previous, id) => {
    if (previous.focused) document.querySelector(`[data-id="${id}"] .password input`)?.focus();
  });

  $('controls').hidden = items.length === 0;
  $('drop').disabled = busy;
  $('separate').disabled = busy;
  $('clear').disabled = busy;
  $('merge').disabled = busy || !allReady || items.length < 2;

  if (!allReady) {
    $('summary').textContent = items.some((item) => item.state === 'reading')
      ? 'Reading files…'
      : 'Unlock or remove the marked files to continue.';
  } else if (items.length === 1) {
    $('summary').textContent = 'Add at least one more PDF to merge.';
  } else {
    const blanks = separate ? counts.filter((n, i) => PdfMerger.needsBlank(n, i === counts.length - 1)).length : 0;
    const total = counts.reduce((sum, n) => sum + n, 0) + blanks;
    $('summary').textContent = `${plural(items.length, 'file')}, ${plural(total, 'page')}`
      + (blanks ? ` including ${plural(blanks, 'blank page')}` : '');
  }
}

function download(bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'merged.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function mergeAll() {
  busy = true;
  render();
  setStatus('Merging…');
  await new Promise((resolve) => setTimeout(resolve, 50)); // let the message appear
  try {
    const { bytes, formWarnings } = await PdfMerger.merge(items, $('separate').checked);
    download(bytes);
    setStatus(formWarnings.length
      ? `merged.pdf is downloading. Check the filled-in form fields in: ${formWarnings.join(', ')}.`
      : 'merged.pdf is downloading.');
  } catch (error) {
    console.error(error);
    setStatus('The files could not be merged. Try removing one file at a time to find the cause.', true);
  } finally {
    busy = false;
    render();
  }
}

$('drop').addEventListener('click', () => $('picker').click());
$('picker').addEventListener('change', (event) => {
  addFiles(event.target.files);
  event.target.value = '';
});
$('separate').addEventListener('change', render);
$('merge').addEventListener('click', mergeAll);
$('clear').addEventListener('click', () => {
  items = [];
  setStatus('');
  render();
});

document.addEventListener('dragover', (event) => {
  event.preventDefault();
  $('drop').classList.add('over');
});
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) $('drop').classList.remove('over');
});
document.addEventListener('drop', (event) => {
  event.preventDefault();
  $('drop').classList.remove('over');
  addFiles(event.dataTransfer.files);
});
