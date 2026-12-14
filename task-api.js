const fs = require('node:fs');
const path = require('node:path');
const priorities = ['low', 'normal', 'high'];

function createTaskApi(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, '[]\n');

  function list() {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  function save(tasks) {
    // Сначала записываем во временный файл, затем заменяем основной.
    fs.writeFileSync(file + '.tmp', JSON.stringify(tasks, null, 2) + '\n');
    fs.renameSync(file + '.tmp', file);
  }
  function create(body = {}) {
    if (!body || typeof body.id !== 'string' || !body.id.trim()) {
      return { status: 400, body: { error: 'Нужен id' } };
    }
    const tasks = list();
    const existing = tasks.find(task => task.id === body.id);
    if (existing) return { status: 200, body: existing };
    if (typeof body.title !== 'string' || !body.title.trim() ||
        !priorities.includes(body.priority) || typeof body.done !== 'boolean') {
      return { status: 400, body: { error: 'Некорректные данные задачи' } };
    }
    const task = {
      id: body.id, title: body.title.trim(), priority: body.priority,
      done: body.done, updatedAt: body.updatedAt || new Date().toISOString()
    };
    tasks.push(task);
    save(tasks);
    return { status: 201, body: task };
  }
  function update(id, body = {}) {
    const tasks = list();
    const task = tasks.find(item => item.id === id);
    if (!task) return { status: 404, body: { error: 'Задача не найдена' } };
    if (!body || (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim())) ||
        (body.priority !== undefined && !priorities.includes(body.priority)) ||
        (body.done !== undefined && typeof body.done !== 'boolean')) {
      return { status: 400, body: { error: 'Некорректные данные задачи' } };
    }
    if (body.title !== undefined) task.title = body.title.trim();
    if (body.priority !== undefined) task.priority = body.priority;
    if (body.done !== undefined) task.done = body.done;
    task.updatedAt = body.updatedAt || new Date().toISOString();
    save(tasks);
    return { status: 200, body: task };
  }
  function remove(id) {
    const tasks = list();
    const remaining = tasks.filter(task => task.id !== id);
    if (remaining.length !== tasks.length) save(remaining);
    return { status: 204 };
  }
  return { list, create, update, remove };
}
module.exports = { createTaskApi };
