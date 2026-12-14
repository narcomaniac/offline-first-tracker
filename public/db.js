const DB_NAME = 'offline-tracker-db';
const DB_VERSION = 1;

export function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('tasks')) {
        db.createObjectStore('tasks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('outbox')) {
        db.createObjectStore('outbox', { keyPath: 'opId', autoIncrement: true });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

async function transaction(names, mode, action) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Транзакция отменена')); };
    try {
      action(tx, value => { result = value; });
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export function runStore(storeName, mode, action) {
  return transaction([storeName], mode, (tx, setResult) => {
    const req = action(tx.objectStore(storeName));
    req.onsuccess = () => setResult(req.result);
  });
}

export const getAllTasks = () => runStore('tasks', 'readonly', store => store.getAll());
export const putTask = task => runStore('tasks', 'readwrite', store => store.put(task));
export const deleteTaskLocal = id => runStore('tasks', 'readwrite', store => store.delete(id));
export const enqueueOp = op => runStore('outbox', 'readwrite', store => store.add(op));
export const getOutbox = () => runStore('outbox', 'readonly', store => store.getAll());
export const removeOp = opId => runStore('outbox', 'readwrite', store => store.delete(opId));
export const updateOp = op => runStore('outbox', 'readwrite', store => store.put(op));

// Задача и операция записываются вместе: нельзя потерять изменение при сбое.
export function saveLocalChange(task, type) {
  const op = { type, taskId: task.id, payload: task, createdAt: Date.now(), retries: 0 };
  return transaction(['tasks', 'outbox'], 'readwrite', tx => {
    const tasks = tx.objectStore('tasks');
    if (type === 'DELETE') tasks.delete(task.id);
    else tasks.put({ ...task, syncStatus: 'pending' });
    tx.objectStore('outbox').add(op);
  });
}

// После отправки помечаем задачу как synced, только если нет более новых операций.
export function completeOp(op) {
  return transaction(['tasks', 'outbox'], 'readwrite', tx => {
    const outbox = tx.objectStore('outbox');
    const tasks = tx.objectStore('tasks');
    outbox.delete(op.opId);
    const request = outbox.getAll();
    request.onsuccess = () => {
      if (request.result.some(item => item.taskId === op.taskId)) return;
      const taskRequest = tasks.get(op.taskId);
      taskRequest.onsuccess = () => {
        const task = taskRequest.result;
        if (task) tasks.put({ ...task, syncStatus: 'synced' });
      };
    };
  });
}

// Обновляем только серверные данные, сохраняя pending и локальные удаления.
export function replaceAllSyncedTasks(serverTasks) {
  return transaction(['tasks', 'outbox'], 'readwrite', tx => {
    const tasks = tx.objectStore('tasks');
    const queueRequest = tx.objectStore('outbox').getAll();
    queueRequest.onsuccess = () => {
      const protectedIds = new Set(queueRequest.result.map(op => op.taskId));
      const localRequest = tasks.getAll();
      localRequest.onsuccess = () => {
        for (const task of localRequest.result) {
          if (task.syncStatus === 'pending') protectedIds.add(task.id);
          if (!protectedIds.has(task.id)) tasks.delete(task.id);
        }
        for (const task of serverTasks) {
          if (!protectedIds.has(task.id)) tasks.put({ ...task, syncStatus: 'synced' });
        }
      };
    };
  });
}
