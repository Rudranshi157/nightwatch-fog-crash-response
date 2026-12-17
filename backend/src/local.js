// Local dev server: in-memory storage, in-process queue, no AWS needed.
const app = require("./app");
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`NightWatch backend (local) on http://localhost:${port}  keys: operator-key / simulator-key`));
