const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTaskApi } = require('../task-api');

test('CRUD, повторный POST и DELETE, сохранение в JSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-tracker-'));
  const file = path.join(dir, 'tasks.json');
  try {
    const api = createTaskApi(file);
    const task = { id: 'test-id', title: 'Проверка', priority: 'normal', done: false, updatedAt: '2026-12-10T10:00:00.000Z' };
    assert.deepEqual(api.list(), []);
    assert.equal(api.create(task).status, 201);
    assert.equal(api.create({ ...task, title: 'Дубликат' }).status, 200);
    assert.deepEqual(api.list(), [task]);
    assert.equal(api.update(task.id, { done: true }).status, 200);
    assert.equal(createTaskApi(file).list()[0].done, true);
    assert.equal(api.update('missing', { done: true }).status, 404);
    assert.equal(api.remove(task.id).status, 204);
    assert.equal(api.remove(task.id).status, 204);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
