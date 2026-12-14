const express = require('express');
const path = require('node:path');
const { createTaskApi } = require('./task-api');

const app = express();
const port = process.env.PORT || 3000;
const api = createTaskApi(process.env.TASKS_FILE || path.join(__dirname, 'data', 'tasks.json'));

app.use(express.json());
app.get('/api/tasks', (req, res) => res.json(api.list()));
app.post('/api/tasks', (req, res) => {
  const result = api.create(req.body);
  res.status(result.status).json(result.body);
});
app.patch('/api/tasks/:id', (req, res) => {
  const result = api.update(req.params.id, req.body);
  res.status(result.status).json(result.body);
});
app.delete('/api/tasks/:id', (req, res) => {
  api.remove(req.params.id);
  res.sendStatus(204);
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера' });
});

if (require.main === module) {
  app.listen(port, () => console.log(`http://localhost:${port}`));
}
module.exports = app;
