import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseRecipientText } from '../src/utils/recipient-utils.js';
import { composeRecipientError } from '../src/enhancements/send-options.js';

test('composer validates the combined To, Cc and Bcc list', () => {
  const form = { receiveEmail: [], cc: [], bcc: [] };
  assert.equal(composeRecipientError(form), 'emptyRecipientMsg');
  assert.equal(composeRecipientError({ ...form, cc: ['copy@example.com'] }), null);
  assert.equal(composeRecipientError({ ...form, bcc: ['hidden@example.com'] }), null);
  assert.equal(composeRecipientError({ ...form, bcc: ['invalid'] }), 'invalidRecipientMsg');
  assert.equal(composeRecipientError({
    ...form, cc: Array.from({ length: 100 }, (_, index) => `copy${index}@example.com`), bcc: ['hidden@example.com'],
  }), 'invalidRecipientMsg');
});

test('submit allows a blank subject with only a CC or BCC recipient', async () => {
  const source = readFileSync(new URL('../src/layout/write/index.vue', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('async function sendEmail()'), source.indexOf('function addRecipientRecord('));
  const form = { receiveEmail: [], cc: [], bcc: [], subject: '' };
  const validationMessages = [];
  let readyToSend = 0;
  const submit = new Function('form', 'composeRecipientError', 'ElMessage', 't', 'editor', 'sending', 'saveSenderName',
    `${handler}; return sendEmail;`)(
    form, composeRecipientError, message => validationMessages.push(message), key => key,
    { value: { getContent: () => '<p>Example</p>' } }, false, async () => { readyToSend++; return false; },
  );

  form.cc = ['copy@example.com'];
  await submit();
  form.cc = [];
  form.bcc = ['hidden@example.com'];
  await submit();
  assert.equal(readyToSend, 2);
  assert.deepEqual(validationMessages, []);
});

test('batch recipients support copied lists without accepting malformed addresses', () => {
  assert.deepEqual(parseRecipientText(
    'a@example.com，b@example.com;c@example.com；d@example.com\ne@example.com\tf@example.com g@example.com'
  ).emails, 'abcdefg'.split('').map(letter => `${letter}@example.com`));
  assert.deepEqual(parseRecipientText(
    'a@example.com 张三 <b@example.com>; "Doe, Jane" <jane@example.com>\nmailto:c@example.com; B@EXAMPLE.COM',
    ['a@example.com']
  ), { emails: ['b@example.com', 'jane@example.com', 'c@example.com'], invalid: [] });
  assert.deepEqual(parseRecipientText('bad@@example.com, a@example.com.invalid!, missing-at, a@example.com'), {
    emails: ['a@example.com'], invalid: ['bad@@example.com', 'a@example.com.invalid!', 'missing-at']
  });
  assert.deepEqual(parseRecipientText(''), { emails: [], invalid: [] });
});

test('actual paste handler adds recipients, preserves invalid input and honours text selection', () => {
  const source = readFileSync(new URL('../src/layout/write/index.vue', import.meta.url), 'utf8');
  const handlers = source.slice(source.indexOf('function addRecipients('), source.indexOf('function clearContent('));
  const form = { receiveEmail: ['existing@example.com'] };
  const warnings = [];
  const paste = new Function('parseRecipientText', 'form', 'ElMessage', 't', 'selectStatus', 'openSelect',
    `${handlers}; return pasteRecipients;`)(parseRecipientText, form, options => warnings.push(options), key => key, false, () => {});
  let prevented = false;
  let synced = false;
  const input = { value: 'old value', selectionStart: 0, selectionEnd: 9,
    dispatchEvent(event) { synced = event.type === 'input' && event.bubbles; } };
  paste({ target: input, clipboardData: { getData: () => 'existing@example.com; new@example.com\nbad@@example.com' },
    preventDefault() { prevented = true; } });
  assert.deepEqual(form.receiveEmail, ['existing@example.com', 'new@example.com']);
  assert.equal(input.value, 'bad@@example.com');
  assert.equal(warnings.length, 1);
  assert.ok(prevented && synced);
  input.value = 'part';
  input.selectionStart = input.selectionEnd = 4;
  paste({ target: input, clipboardData: { getData: () => '@example.com' }, preventDefault() {} });
  assert.deepEqual(form.receiveEmail, ['existing@example.com', 'new@example.com', 'part@example.com']);
  assert.equal(input.value, '');
});

test('actual CC paste and tag handlers separate lists and deduplicate across To and CC', () => {
  const source = readFileSync(new URL('../src/layout/write/index.vue', import.meta.url), 'utf8');
  const handlers = source.slice(source.indexOf('function addRecipients('), source.indexOf('function clearContent('));
  const form = {receiveEmail: ['to@example.com'], cc: []};
  const {paste, addTag, add} = new Function('parseRecipientText', 'form', 'ElMessage', 't', 'selectStatus', 'openSelect',
    `${handlers}; return {paste:pasteRecipients, addTag:addTagChange, add:addRecipients};`)(
      parseRecipientText, form, () => {}, key => key, false, () => {});
  const input = {value: '', selectionStart: 0, selectionEnd: 0, dispatchEvent() {}};
  paste({target:input, clipboardData:{getData:()=>'TO@example.com; Copy <copy@example.com>\nsecond@example.com; COPY@example.com'}, preventDefault(){}}, 'cc');
  assert.deepEqual(form.receiveEmail, ['to@example.com']);
  assert.deepEqual(form.cc, ['copy@example.com', 'second@example.com']);
  form.cc.push('third@example.com;fourth@example.com');
  addTag('third@example.com;fourth@example.com', 'cc');
  assert.deepEqual(form.cc, ['copy@example.com', 'second@example.com', 'third@example.com', 'fourth@example.com']);
  add('COPY@example.com');
  assert.deepEqual(form.receiveEmail, ['to@example.com', 'COPY@example.com']);
  assert.deepEqual(form.cc, ['second@example.com', 'third@example.com', 'fourth@example.com']);
});
