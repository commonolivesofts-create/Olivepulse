import { sequelize } from '../index.js';
import { Employee, initEmployee } from './Employee.js';
import { User, initUser } from './User.js';
import { Role, UserRole, AccessModule, Resource, Permission, RolePermission, initAccessModels } from './access.js';
import { AuthSession, PasswordResetToken, EmailVerificationToken, initAuthModels } from './auth.js';
import { AuditLog, SystemSetting, initSystemModels } from './system.js';

initEmployee(sequelize);
initUser(sequelize);
initAccessModels(sequelize);
initAuthModels(sequelize);
initSystemModels(sequelize);

// Reporting tree
Employee.belongsTo(Employee, { as: 'manager', foreignKey: 'managerEmployeeId' });
Employee.hasMany(Employee, { as: 'directReports', foreignKey: 'managerEmployeeId' });

// Employee ↔ login identity (1–1)
Employee.hasOne(User, { as: 'user', foreignKey: 'employeeId' });
User.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });

// Roles and permissions
User.belongsToMany(Role, { through: UserRole, as: 'roles', foreignKey: 'userId', otherKey: 'roleId' });
Role.belongsToMany(User, { through: UserRole, as: 'users', foreignKey: 'roleId', otherKey: 'userId' });
Role.belongsToMany(Permission, {
  through: RolePermission,
  as: 'permissions',
  foreignKey: 'roleId',
  otherKey: 'permissionId',
});
Permission.belongsToMany(Role, {
  through: RolePermission,
  as: 'roles',
  foreignKey: 'permissionId',
  otherKey: 'roleId',
});
AccessModule.hasMany(Resource, { as: 'resources', foreignKey: 'moduleId' });
Resource.belongsTo(AccessModule, { as: 'module', foreignKey: 'moduleId' });
Resource.hasMany(Permission, { as: 'permissions', foreignKey: 'resourceId' });
Permission.belongsTo(Resource, { as: 'resource', foreignKey: 'resourceId' });

// Sessions and tokens
User.hasMany(AuthSession, { as: 'sessions', foreignKey: 'userId' });
AuthSession.belongsTo(User, { as: 'user', foreignKey: 'userId' });
EmailVerificationToken.belongsTo(User, { as: 'user', foreignKey: 'userId' });
PasswordResetToken.belongsTo(User, { as: 'user', foreignKey: 'userId' });

export {
  sequelize,
  Employee,
  User,
  Role,
  UserRole,
  AccessModule,
  Resource,
  Permission,
  RolePermission,
  AuthSession,
  PasswordResetToken,
  EmailVerificationToken,
  AuditLog,
  SystemSetting,
};
