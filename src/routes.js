import express from 'express';
import { requireLogin } from './auth.js';
import { showAccount, exportAccount, closeAccount } from './account.js';

const app = express();

app.get('/account', requireLogin, showAccount);
app.get('/account/export', requireLogin, exportAccount);
app.post('/account/close', requireLogin, closeAccount);

app.listen(process.env.PORT || 3000);
