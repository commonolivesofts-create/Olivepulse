/**
 * Reading JSON columns on both databases.
 *
 * MariaDB stores JSON as text, so a value comes back as its JSON text: the cutoff time 09:00 arrives as '"09:00"'.
 * MySQL 8 has a real JSON type and the driver returns the value already decoded: '09:00'. Guessing from "is it
 * a string?" is wrong for values that are themselves strings — on MySQL 8 '09:00' would be decoded a second
 * time and fail. So each connection records which database it talks to (see database/index.js).
 */
let isMariaDB;

/** Called when a connection opens, with the answer of SELECT VERSION(). */
export function rememberServerVersion(version) {
  isMariaDB = /mariadb/i.test(version);
}

/** A JSON column's value as JavaScript: decoded on MariaDB, as given on MySQL 8. */
export function readJsonValue(value) {
  if (typeof value !== 'string') return value;
  return isMariaDB === false ? value : JSON.parse(value);
}
