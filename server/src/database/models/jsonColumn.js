import { DataTypes } from 'sequelize';

/**
 * A JSON column that reads back as an object on both databases.
 * MySQL 8 returns JSON columns already parsed; MariaDB stores JSON as LONGTEXT and returns a string.
 * @param {string} name column/attribute name
 * @param {{ allowNull?: boolean }} [options]
 */
export function jsonColumn(name, { allowNull = true } = {}) {
  return {
    type: DataTypes.JSON,
    allowNull,
    get() {
      const value = this.getDataValue(name);
      return typeof value === 'string' ? JSON.parse(value) : value;
    },
  };
}
