import { getOutbox, updateOp, completeOp, replaceAllSyncedTasks } from './db.js';

let isSyncing = false;
let runAgain = false;

async function sendOperationToServer(op) {
  let url = '/api/tasks';
  const method = { CREATE: 'POST', UPDATE: 'PATCH', DELETE: 'DELETE' }[op.type];
  if (op.type !== 'CREATE') url += '/' + encodeURIComponent(op.taskId);
  const options = { method, cache: 'no-store' };
  if (op.type !== 'DELETE') {
    const { id, title, priority, done, updatedAt } = op.payload;
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify({ id, title, priority, done, updatedAt });
  }
  return fetch(url, options);
}

export async function syncOutbox(onProgress = () => {}, log = () => {}) {
  if (!navigator.onLine) return { skipped: true };
  if (isSyncing) {
    runAgain = true;
    return { skipped: true };
  }
  isSyncing = true;
  let sent = 0;
  let errors = 0;
  let blocked = false;
  try {
    do {
      runAgain = false;
      const queue = await getOutbox();
      for (const op of queue) {
        if (!navigator.onLine) { blocked = true; break; }
        let response;
        try {
          response = await sendOperationToServer(op);
        } catch {
          response = null;
        }
        if (!response || !response.ok) {
          errors++;
          const temporary = !response || response.status >= 500;
          await updateOp({ ...op, retries: op.retries + 1, lastAttemptAt: Date.now(),
            lastError: response ? `HTTP ${response.status}` : 'Сетевая ошибка' });
          log(temporary
            ? 'Нет связи с сервером. Очередь сохранена.'
            : `Ошибка данных HTTP ${response.status}. Очередь остановлена.`);
          blocked = true;
          break;
        }
        await completeOp(op);
        sent++;
        log(`${op.type}: отправлено (HTTP ${response.status})`);
        await onProgress();
      }
      if (blocked || !navigator.onLine) break;
      // Загрузка сервера не должна возвращать удалённые локально задачи.
      try {
        const response = await fetch('/api/tasks', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await replaceAllSyncedTasks(await response.json());
      } catch {
        log('Не удалось обновить список с сервера. Локальные данные сохранены.');
        errors++;
      }
      await onProgress();
    } while (runAgain && navigator.onLine);
  } finally {
    isSyncing = false;
    if (sent || errors) log(`Синхронизация: отправлено ${sent}, ошибок ${errors}`);
    await onProgress();
  }
  return { sent, errors };
}
