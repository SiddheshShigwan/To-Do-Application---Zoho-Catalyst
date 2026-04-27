const express = require('express');
const catalystSDK = require('zcatalyst-sdk-node');
const app = express();
app.use(express.json());

// Initialize Catalyst SDK per request
app.use((req, res, next) => {
  const catalyst = catalystSDK.initialize(req);
  res.locals.catalyst = catalyst;
  next();
});

// ─────────────────────────────────────────────
// LOGGER HELPERS
// ─────────────────────────────────────────────
function logRequest(route, req) {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📥 REQUEST  —', route);
  console.log('   Method      :', req.method);
  console.log('   URL         :', req.url);
  console.log('   Query Params:', JSON.stringify(req.query));
  console.log('   Body        :', JSON.stringify(req.body));
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

function logResponse(route, status, data) {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📤 RESPONSE —', route);
  console.log('   Status      :', status);
  console.log('   Data        :', JSON.stringify(data));
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

function logError(route, err) {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('❌ ERROR     —', route);
  console.log('   Message     :', err.message);
  console.log('   Stack       :', err.stack);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

// ─────────────────────────────────────────────
// GET /all  —  Fetch paginated todo items
// ─────────────────────────────────────────────
app.get('/all', async (req, res) => {
  const ROUTE = 'GET /all';
  logRequest(ROUTE, req);

  try {
    const { catalyst } = res.locals;
    const page    = parseInt(req.query.page)    || 1;
    const perPage = parseInt(req.query.perPage) || 20;
    const zcql    = catalyst.zcql();

    console.log('   [1] Parsed page:', page, '| perPage:', perPage);

    // Total count
    const countRows = await zcql.executeZCQLQuery(
      `SELECT COUNT(ROWID) FROM TodoItems`
    );
    console.log('   [2] COUNT result:', JSON.stringify(countRows));

    const totalCount = parseInt(
      countRows[0]?.TodoItems?.['COUNT(ROWID)'] ||
      countRows[0]?.TodoItems?.ROWID ||
      0
    );
    console.log('   [3] Total count:', totalCount);

    const hasMore = totalCount > page * perPage;
    console.log('   [4] hasMore:', hasMore);

    // Fetch rows
    const rows = await zcql.executeZCQLQuery(
      `SELECT ROWID, Title, Notes FROM TodoItems LIMIT ${(page - 1) * perPage + 1}, ${perPage}`
    );
    console.log('   [5] Raw rows from DB:', JSON.stringify(rows));

    const todoItems = rows.map((row) => ({
      id:    row.TodoItems.ROWID,
      title: row.TodoItems.Title || '',
      notes: row.TodoItems.Notes || ''
    }));
    console.log('   [6] Mapped todoItems:', JSON.stringify(todoItems));

    const responseData = { todoItems, hasMore };
    logResponse(ROUTE, 200, responseData);

    res.status(200).send({ status: 'success', data: responseData });

  } catch (err) {
    logError(ROUTE, err);
    res.status(500).send({
      status: 'failure',
      message: "We're unable to process the request."
    });
  }
});

// ─────────────────────────────────────────────
// POST /add  —  Create a new todo item
// ─────────────────────────────────────────────
app.post('/add', async (req, res) => {
  const ROUTE = 'POST /add';
  logRequest(ROUTE, req);

  try {
    const { title = '', notes = '' } = req.body;
    console.log('   [1] Extracted — title:', title, '| notes:', notes);

    // Validation
    if (!title.trim()) {
      const errData = { status: 'failure', message: 'Title is required.' };
      logResponse(ROUTE, 400, errData);
      return res.status(400).send(errData);
    }
    console.log('   [2] Validation passed');

    const { catalyst } = res.locals;
    const table = catalyst.datastore().table('TodoItems');
    console.log('   [3] Inserting row into TodoItems...');

    const insertedRow = await table.insertRow({
      Title: title.trim(),
      Notes: notes.trim()
    });
    console.log('   [4] Inserted row:', JSON.stringify(insertedRow));

    const id = insertedRow.ROWID;
    console.log('   [5] New ROWID:', id);

    const responseData = {
      todoItem: { id, title: title.trim(), notes: notes.trim() }
    };
    logResponse(ROUTE, 200, responseData);

    res.status(200).send({ status: 'success', data: responseData });

  } catch (err) {
    logError(ROUTE, err);
    res.status(500).send({
      status: 'failure',
      message: "We're unable to process the request."
    });
  }
});

// ─────────────────────────────────────────────
// DELETE /:ROWID  —  Delete a todo item by ID
// ─────────────────────────────────────────────
app.delete('/:ROWID', async (req, res) => {
  const ROUTE = 'DELETE /:ROWID';
  logRequest(ROUTE, req);

  try {
    const { ROWID } = req.params;
    console.log('   [1] ROWID to delete:', ROWID);

    const { catalyst } = res.locals;
    const table = catalyst.datastore().table('TodoItems');
    console.log('   [2] Deleting row from TodoItems...');

    await table.deleteRow(ROWID);
    console.log('   [3] Row deleted successfully');

    const responseData = { todoItem: { id: ROWID } };
    logResponse(ROUTE, 200, responseData);

    res.status(200).send({ status: 'success', data: responseData });

  } catch (err) {
    logError(ROUTE, err);
    res.status(500).send({
      status: 'failure',
      message: "We're unable to process the request."
    });
  }
});

module.exports = app;