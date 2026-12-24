import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, unfold } from '../test-support/board.mjs';

test('the office: one desk for each agent with a claim, which opens its task and empties when the claim ends', async () => {
  const { get, send, tick, office } = await board(), claim = { by: 'Worker', at: 95000, until: 130000, session: 'private-token' };
  send([]); assert.equal(office().cast.length, 0);
  send([...['a', 'b'].map(id => ({ id, status: 'in_progress', title: 'Task ' + id, claim })), { id: 'over', status: 'done', claim: { by: 'Late', until: 150000 } }, { id: 'mine', claim: { by: 'owner', until: 150000 } }, { id: 'odd', claim: { by: '__proto__', until: 130000 } }]);
  assert.deepEqual([...office().cast].map(a => [a.name, a.id, a.more].join(' ')).sort(), ['Worker a 1', '__proto__ odd 0']);
  assert.doesNotMatch(JSON.stringify(office()), /private-token/);
  office().open('b'); assert.equal(get('list').all.find(n => n.dataset.id === 'b').open, true);
  tick(); assert.equal(office().cast.length, 0);
});

test('tasks are grouped by what they need; a real section stays what a move changes', async () => {
  const { get, send, tick } = await board(), claim = by => ({ by, until: 120000 }), wait = { status: 'done', review: { state: 'waiting' } };
  send([
    { id: 'free', section: 'Alpha' }, { id: 'aside', section: 'Later', sectionOrder: 9 }, { id: 'stuck', section: 'Next', blockedBy: ['free'] }, { id: 'aside-stuck', section: 'Later', sectionOrder: 9, blockedBy: ['free'] },
    { id: 'b', section: 'UI', claim: claim('Beta') }, { id: 'c', section: 'UI', claim: claim('Ada'), sectionOrder: 2 }, { id: 'd', section: 'API', claim: claim('Ada'), sectionOrder: 1 },
    { id: 'asked', claim: claim('Kit'), decision: { question: 'Which?' } }, { id: 'yours', owner: 'you' }, { id: 'raw', source: 'owner' }, { id: 'in', section: 'Inbox' }, { id: 'check', ...wait }, { id: 'over', status: 'done' }
  ]);
  const sections = () => get('list').all.filter(n => n.tag === 'section'), groups = () => sections().map(s => [s.all.find(n => n.className === 'sec-name').textContent, s.all.filter(n => n.dataset.id).map(n => n.dataset.id).join(' ')]);
  assert.deepEqual(groups(), [['Needs you', 'asked'], ['At work', 'b d c'], ['Yours to do', 'yours'], ['Ready', 'free in'], ['Inbox', 'raw'], ['Blocked', 'stuck'], ['Not checked', 'check'], ['Later', 'aside aside-stuck']]);
  assert.deepEqual(sections().map(s => s.dataset.name).filter(Boolean), ['Later'], 'only a group that is one section takes a task below its last row');
  const node = id => get('list').all.find(n => n.dataset.id === id); assert.equal(node('d').dataset.section, 'API'); assert.match(node('d').children[0].text, /API.*Ada/); assert.match(node('free').children[0].text, /Alpha/);
  unfold(get, 'free'); assert.ok(get('list').all.some(n => n.placeholder === 'A note for the agent on this task'));
  tick(); assert.deepEqual(groups()[1], ['Yours to do', 'yours']); assert.deepEqual(groups()[2], ['Ready', 'b free in d c'], 'a claim that ran out leaves the task ready');
  get('filters').children.find(n => n.dataset.view === 'history').events.click(); assert.deepEqual(groups(), [['Not checked', 'check'], ['Done', 'over']]);
});

test('the arrow keys move a task past the next one in its group, never stop at one the group does not show', async () => {
  const sent = [], { get, send } = await board(async (jobs) => { sent.push(jobs.map(j => j.path + ' ' + j.body.order).join(', ')); });
  send([{ id: 'a', section: 'Next', order: 1 }, { id: 'b', section: 'Next', order: 2, claim: { by: 'Kit', until: 120000 } }, { id: 'c', section: 'Next', order: 3 }]);
  const press = (id, key) => get('list').all.find(n => n.dataset.id === id).all.find(n => n.className === 'grip').events.keydown({ key, preventDefault() {}, stopPropagation() {} });
  press('a', 'ArrowDown'); assert.deepEqual(sent, ['tasks/b 1, tasks/c 2, tasks/a 3']);
  press('c', 'ArrowDown'); press('a', 'ArrowUp'); press('b', 'ArrowUp'); assert.equal(sent.length, 1, 'nothing more to pass in the group');
});

test('Move up and Move down pass a task you see, or are off', async () => {
  const sent = [], { get, send } = await board(async (jobs) => { sent.push(jobs.map(j => j.path + ' ' + j.body.order).join(', ')); });
  send([{ id: 'a', section: 'Next', order: 1 }, { id: 'b', section: 'Next', order: 2, claim: { by: 'Kit', until: 120000 } }, { id: 'c', section: 'Next', order: 3 }]);
  const move = (id, text) => unfold(get, id).all.find(n => n.tag === 'button' && n.textContent === text);
  move('a', 'Move down').events.click(); assert.deepEqual(sent, ['tasks/b 1, tasks/c 2, tasks/a 3']);
  assert.deepEqual([move('a', 'Move up').disabled, move('b', 'Move up').disabled, move('b', 'Move down').disabled, move('c', 'Move down').disabled], [true, true, true, true]);
});

test('groups on the overview follow the systems; filters agree with the groups; Later keeps its sign', async () => {
  const { get, send, summary, typed } = await board(), claim = { by: 'Kit', until: 9e6, at: new Date(99000).toISOString() }, wait = { status: 'done', review: { state: 'waiting' } }; summary({ systems: ['Linux', 'Windows'] });
  send([{ id: 'live', systems: { Linux: { status: 'in_progress', claim }, Windows: { status: 'todo' } } }, { id: 'both', status: 'done', systems: { Linux: wait, Windows: wait } },
    { id: 'raw', source: 'owner', section: 'Next' }, { id: 'in', section: 'Inbox' }, { id: 'mine', owner: 'you', section: 'Later' }, { id: 'busy', section: 'Later', claim }, { id: 'told', status: 'waiting', decision: { question: 'Which?', blocking: true, answer: 'A' } }]);
  const need = id => get('list').all.find(n => n.dataset.id === id)?.dataset.need, view = name => { get('filters').children.find(n => n.dataset.view === name).events.click(); return get('list').all.filter(n => n.dataset.id).map(n => n.dataset.id).sort().join(' '); };
  assert.deepEqual(['raw', 'in', 'mine', 'busy', 'told'].map(need), ['inbox', 'ready', 'later', 'work', 'ready']); assert.match(get('list').all.find(n => n.dataset.id === 'busy').children[0].text, /Later/);
  assert.equal(view('inbox'), 'in raw'); assert.equal(view('ready'), 'in told'); assert.equal(view('you'), 'mine'); view('all');
  get('search').value = 'aurora'; send([{ id: 'live', title: 'Aurora one', systems: { Linux: { status: 'in_progress', claim }, Windows: { status: 'todo' } } }, { id: 'both', title: 'Aurora two', status: 'done', systems: { Linux: wait, Windows: wait } }]);
  get('search').events.input(); typed(); assert.deepEqual([need('live'), need('both')], ['work', 'review'], 'a search on the overview shows them, by what is most urgent');
});

test('closed tasks show in History, and as news, only there; and agent links follow tasks into History', async () => {
  const { get, send, office } = await board();
  const rows = [
    { id: 'a', section: 'Inbox', title: 'Open' },
    { id: 'b', section: 'Inbox', status: 'done', title: 'Closed', doneBy: 'Worker', doneAt: 90000 },
    { id: 'c', status: 'dropped', title: 'Dropped' }
  ];
  send(rows);
  const ids = () => get('list').all.filter(n => n.dataset.id).map(n => n.dataset.id);
  const tabs = () => get('filters').children;
  assert.deepEqual(ids(), ['a']);
  assert.equal(tabs().at(-1).text, 'History 2');
  for (const tab of tabs().slice(0,-1)) {
    tab.events.click();
    assert.ok(ids().every(id => id === 'a' || (id === 'b' && tab.dataset.view === 'yesterday')), tab.dataset.view); // a fresh finish is news
  }
  office().open('b');
  assert.deepEqual(ids(), ['b', 'c']);
  assert.equal(get('list').all.find(n => n.dataset.id === 'b').open, true);
  send([{ ...rows[1], status: 'todo' }, rows[2]]);
  assert.deepEqual(ids(), ['c']);
});

test('built-in names are safe as agents and sections', async () => {
  const { get, send } = await board();
  send([{ id: 'a', section: '__proto__' }, { id: 'b', section: 'constructor' },
    { id: 'c', section: 'constructor', claim: { by: '__proto__', until: 120000 } }]);
  assert.deepEqual(get('list').all.filter(n => n.dataset.id).map(n => n.dataset.id), ['c', 'a', 'b']);
});

test('the bar counts completed, in-progress and other open steps separately', async () => {
  const { get, send } = await board();
  send(['done','waiting','todo','in_progress','dropped'].map(status => ({ id: status, status, claim: status === 'in_progress' ? { by: 'Kit', until: 120000 } : undefined })));
  assert.equal(get('bar-d').style.width, '25%');
  assert.equal(get('bar-p').style.width, '25%');
  assert.equal(get('bar-open').style.width, '50%');
  send([{ id: 'skip', status: 'dropped', subtasks: [{ status: 'done' }] }]);
  for (const id of ['bar-d', 'bar-p', 'bar-open']) assert.equal(get(id).style.width, '0');
});

test('search shortcut respects typing, Escape keeps a draft and filter focus survives updates', async () => {
  const { get, events, document, send } = await board();
  send([{ id: 'a', title: 'Example' }]);
  const press = (key, target) => events.keydown({ key, target, preventDefault() {} });
  const toggle = get('add-toggle'), title = get('add-title'), search = get('search');
  get('add-box').hidden = true;
  get('add-box').appendChild(title);
  title.tagName = 'INPUT';
  toggle.events.click();
  assert.equal(document.activeElement, title);
  title.value = 'Draft';
  press('/', title);
  assert.equal(document.activeElement, title);
  press('Escape', title);
  assert.equal(toggle['aria-expanded'], 'false');
  assert.equal(document.activeElement, toggle);
  assert.equal(title.value, 'Draft');
  press('/', toggle);
  assert.equal(document.activeElement, search);
  search.value = 'word';
  press('Escape', search);
  assert.equal(search.value, '');
  const history = get('filters').children.at(-1);
  history.focus();
  send([{ id: 'b', status: 'done' }]);
  assert.equal(document.activeElement, get('filters').children.at(-1), 'kept when the board changes');
  document.activeElement.events.click();
  assert.equal(document.activeElement, get('filters-toggle'), 'a choice closes the filters'); assert.equal(get('filters').hidden, true);
  assert.equal(get('filters').children.at(-1)['aria-pressed'], 'true');
});

test('pending Inbox writes cannot erase the next draft or submit twice', async () => {
  let finish, requests = 0;
  const { get, send } = await board(() => new Promise(resolve => { requests++; finish = resolve; }));
  send([]);
  for (const id of ['add-kind', 'add-priority', 'add-note', 'add-owner']) get(id).value = '';
  const submit = () => get('add-form').events.submit({ preventDefault() {} });
  get('add-title').value = 'First';
  submit();
  get('add-title').value = 'Second';
  submit();
  assert.equal(requests, 1);
  finish();
  await Promise.resolve();
  assert.equal(get('add-title').value, 'Second');
  assert.equal(get('add-send').disabled, false);
  assert.match(get('add-msg').text, /First/);
});
