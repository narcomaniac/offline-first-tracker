import { getAllTasks, getOutbox, saveLocalChange } from './db.js';
import { syncOutbox } from './sync.js';

const $ = id => document.getElementById(id);
const priorities = { low: 'Низкий', normal: 'Обычный', high: 'Высокий' };
const form = $('task-form');
let editingId = null;
let actionChain = Promise.resolve();
let renderVersion = 0;
let isReady = false;

function log(message) {
  const row = document.createElement('li');
  row.textContent = `${new Date().toLocaleTimeString('ru-RU')} — ${message}`;
  $('log').prepend(row);
  while ($('log').children.length > 12) $('log').lastElementChild.remove();
}
function showNetwork() {
  $('network').textContent = navigator.onLine ? 'Онлайн' : 'Офлайн';
  $('network').className = `badge ${navigator.onLine ? 'online' : 'offline'}`;
  $('sync-now').disabled = !navigator.onLine || !isReady;
}
function resetForm() {
  editingId = null;
  form.reset();
  form.querySelector('button').textContent = 'Добавить';
}
async function render() {
  const version = ++renderVersion;
  const [tasks, outbox] = await Promise.all([getAllTasks(), getOutbox()]);
  if (version !== renderVersion) return;
  $('queue-count').textContent = outbox.length;
  $('task-count').textContent = tasks.length;
  $('empty').hidden = tasks.length !== 0;
  $('tasks').replaceChildren();
  tasks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const task of tasks) {
    const li = document.createElement('li');
    li.className = 'task';
    li.dataset.id = task.id;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = task.done;
    checkbox.setAttribute('aria-label', `Выполнено: ${task.title}`);
    checkbox.addEventListener('change', () => perform(async () => {
      const current = (await getAllTasks()).find(item => item.id === task.id);
      if (!current) return;
      await change({ ...current, done: !current.done }, 'UPDATE');
    }));
    const text = document.createElement('div');
    text.className = `task-text${task.done ? ' done' : ''}`;
    const title = document.createElement('strong');
    title.textContent = task.title;
    const priority = document.createElement('small');
    priority.textContent = `Приоритет: ${priorities[task.priority] || task.priority}`;
    text.append(title, priority);
    const badge = document.createElement('span');
    badge.className = `badge ${task.syncStatus}`;
    badge.textContent = task.syncStatus === 'pending' ? 'Ожидает отправки' : 'Синхронизировано';
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'secondary'; edit.textContent = 'Изменить';
    edit.addEventListener('click', () => {
      editingId = task.id;
      $('title').value = task.title;
      $('priority').value = task.priority;
      form.querySelector('button').textContent = 'Сохранить';
      $('title').focus();
    });
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'delete'; del.textContent = 'Удалить';
    del.addEventListener('click', () => perform(async () => {
      if (editingId === task.id) resetForm();
      await change(task, 'DELETE');
    }));
    li.append(checkbox, text, badge, edit, del);
    $('tasks').append(li);
  }
}
function attemptSync() {
  if (isReady && navigator.onLine) {
    syncOutbox(render, log).catch(error => log(`Ошибка: ${error.message}`));
  }
}
async function change(task, type) {
  const next = { ...task, updatedAt: new Date().toISOString(), syncStatus: 'pending' };
  await saveLocalChange(next, type);
  log(`${navigator.onLine ? 'Онлайн' : 'Офлайн'}: операция ${type} добавлена в очередь`);
  await render();
  attemptSync();
}
function perform(action) {
  actionChain = actionChain.then(action).catch(error => {
    $('form-error').textContent = error.message;
    $('form-error').hidden = false;
    log(`Ошибка: ${error.message}`);
  });
}
form.addEventListener('submit', event => {
  event.preventDefault();
  const title = $('title').value.trim();
  const priority = $('priority').value;
  const id = editingId;
  if (!title) return;
  $('form-error').hidden = true;
  resetForm();
  perform(async () => {
    if (id) {
      const current = (await getAllTasks()).find(task => task.id === id);
      if (current) await change({ ...current, title, priority }, 'UPDATE');
    } else await change({ id: crypto.randomUUID(), title, priority, done: false }, 'CREATE');
  });
});
$('sync-now').addEventListener('click', () => { log('Запуск синхронизации вручную'); attemptSync(); });
window.addEventListener('online', () => { showNetwork(); log('Сеть восстановлена'); attemptSync(); });
window.addEventListener('offline', () => { showNetwork(); log('Сеть отключена'); });

async function start() {
  showNetwork();
  await render();
  isReady = true;
  showNetwork();
  log(navigator.onLine ? 'Приложение запущено: онлайн' : 'Приложение запущено: офлайн');
  attemptSync();
  if ('serviceWorker' in navigator) {
    try {
      if (!navigator.serviceWorker.controller) {
        await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
      }
      $('shell-state').textContent = 'Офлайн-режим готов';
    } catch (error) {
      $('shell-state').textContent = 'Не удалось подготовить офлайн-режим';
      log(error.message);
    }
  } else $('shell-state').textContent = 'Service Worker недоступен';
}
start().catch(error => log(`Ошибка запуска: ${error.message}`));
