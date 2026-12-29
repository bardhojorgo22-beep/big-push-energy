import { db } from './db.js';

export async function getUser(id) {
  return db.users.find(id);
}

export async function contactFor(id) {
  const user = await getUser(id);
  if (!user) return null;
  return user.phone || user.backup_email || user.email;
}
