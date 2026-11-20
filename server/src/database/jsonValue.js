/**
 * Reading JSON columns on both databases.
 *
 * MariaDB stores JSON as text, so a value comes back as its JSON text: the cutoff time 09:00 arrives as '"09:00"'.
 * MySQL 8 has a real JSON type and the driver returns the value already decoded: '09:00'. Guessing from "is it
 * a string?" is wrong for values that are themselves strings — on MySQL 8 '09:00' would be decoded a second
 * time and fail. So each connection records which database it talks to (see database/index.js).
 */
let returnsJsonText;

/**
 * Called when a connection opens, with the answer of SELECT VERSION().
 * MariaDB 10.5 and newer send "this column is JSON" in the column metadata, and the mysql2 driver then decodes
 * the value itself, exactly as on MySQL 8 (XAMPP 8.2 ships MariaDB 10.11). Only MariaDB before 10.5 returns
 * the JSON text, which we must decode here.
 */
export function rememberServerVersion(version) {
  const match = /^(\d+)\.(\d+)/.exec(version);
  const [major, minor] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
  returnsJsonText = /mariadb/i.test(version) && (major < 10 || (major === 10 && minor < 5));
}

/** A JSON column's value as JavaScript: decoded here only where the driver hands us JSON text. */
export function readJsonValue(value) {
  if (typeof value !== 'string') return value;
  return returnsJsonText === false ? value : JSON.parse(value);
}
