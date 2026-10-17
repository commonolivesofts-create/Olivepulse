import { DataTypes } from 'sequelize';
import { readJsonValue } from '../jsonValue.js';

/**
 * A JSON column that reads back as JavaScript on both databases.
 * MySQL 8 returns JSON columns already decoded; MariaDB stores JSON as LONGTEXT and returns its text
 * (see database/jsonValue.js — a value that is itself a string must not be decoded twice).
 * @param {string} name column/attribute name
 * @param {{ allowNull?: boolean }} [options]
 */
export function jsonColumn(name, { allowNull = true } = {}) {
  return {
    type: DataTypes.JSON,
    allowNull,
    get() {
      const value = readJsonValue(this.getDataValue(name));
      // Always a fresh copy, as MariaDB gives (it decodes the text on every read). On MySQL 8 this would
      // otherwise be the model's own stored object: changing it in place also changes the "before" value, so
      // Sequelize sees no change and silently skips the save (a used recovery code stayed unused — 5D-3 fix).
      return value !== null && typeof value === 'object' ? structuredClone(value) : value;
    },
  };
}
