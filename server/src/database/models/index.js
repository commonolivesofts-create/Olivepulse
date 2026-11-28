import { sequelize } from '../index.js';
import { Employee, initEmployee } from './Employee.js';
import { User, initUser } from './User.js';
import { Role, UserRole, AccessModule, Resource, Permission, RolePermission, initAccessModels } from './access.js';
import { AuthSession, PasswordResetToken, EmailVerificationToken, UserMfa, initAuthModels } from './auth.js';
import { AuditLog, SystemSetting, initSystemModels } from './system.js';
import { Project, ProjectMember, initProjectModels } from './projects.js';
import { Task, TaskStatusHistory, TaskAssignmentHistory, TaskComment, initTaskModels } from './tasks.js';
import {
  WorkCalendar,
  WorkCalendarDay,
  CalendarHoliday,
  DailyReport,
  DailyReportEntry,
  DailyReportRevision,
  DailyReportException,
  DailyComplianceDay,
  initDailyReportModels,
} from './dailyReports.js';
import {
  NotificationRule,
  Notification,
  NotificationOutbox,
  JobExecution,
  EmailSettings,
  NotificationDelivery,
  NotificationPreference,
  initNotificationModels,
} from './notifications.js';
import { TaskAttachment, DailyReportAttachment, initAttachmentModels } from './attachments.js';
import {
  Entity,
  EmployeeEntityAssignment,
  EmployeeModuleAccess,
  Shift,
  ShiftWeekday,
  EmployeeShiftAssignment,
  EntityHoliday,
  AttendanceStatus,
  AttendancePolicy,
  AttendanceDay,
  AttendancePunch,
  AttendanceDayRevision,
  AttendanceImportBatch,
  AttendanceImportRow,
  AttendanceMonthLock,
  initHrmsModels,
} from './hrms.js';
import {
  LeaveType,
  LeavePolicy,
  LeaveLedgerEntry,
  LeaveRequest,
  LeaveRequestDay,
  LeaveRequestHistory,
  LeaveRequestAttachment,
  initLeaveModels,
} from './leave.js';
import {
  BiometricCollector,
  BiometricDevice,
  BiometricDeviceEntity,
  EmployeeBiometricId,
  BiometricUploadBatch,
  BiometricRawPunch,
  BiometricRecoveryRequest,
  initBiometricModels,
} from './biometric.js';
import {
  SalaryComponent,
  SalaryStructure,
  SalaryStructureComponent,
  EmployeeSalaryAssignment,
  SalaryHold,
  EmployeePayrollProfile,
  PayrollSetting,
  StatutoryRule,
  StatutorySlab,
  PayrollPenaltyRule,
  PayrollAdjustmentType,
  PayrollRun,
  PayrollEmployee,
  PayrollLine,
  EmployeePenalty,
  EmployeePenaltyAttachment,
  PayrollAdjustment,
  EmployeeLoan,
  Payslip,
  SalaryPayment,
  PayrollQuery,
  PayrollQueryAttachment,
  BankPaymentExport,
  FinalSettlement,
  initPayrollModels,
} from './payroll.js';
import {
  OrgLocation,
  Department,
  Designation,
  EmployeeType,
  Grade,
  CostCenter,
  EmploymentStatus,
  DocumentType,
  EmployeePersonalProfile,
  EmployeeEmploymentRecord,
  EmployeeDocument,
  GroupProfile,
  EntityStatutoryProfile,
  EntityFinancialYear,
  initOrgModels,
} from './org.js';
import {
  RequestType,
  ApprovalStep,
  ApprovalDelegation,
  HrRequest,
  HrRequestAction,
  HrRequestAttachment,
  initRequestModels,
} from './requests.js';
import { OperationalAlert, initAlertModels } from './alerts.js';

initEmployee(sequelize);
initUser(sequelize);
initAccessModels(sequelize);
initAuthModels(sequelize);
initSystemModels(sequelize);
initProjectModels(sequelize);
initTaskModels(sequelize);
initDailyReportModels(sequelize);
initNotificationModels(sequelize);
initAttachmentModels(sequelize);
initHrmsModels(sequelize);
initLeaveModels(sequelize);
initBiometricModels(sequelize);
initPayrollModels(sequelize);
initOrgModels(sequelize);
initRequestModels(sequelize);
initAlertModels(sequelize);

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
User.hasOne(UserMfa, { as: 'mfa', foreignKey: 'userId' });

// Projects (Stage 3A)
Project.belongsTo(Employee, { as: 'owner', foreignKey: 'ownerEmployeeId' });
Project.hasMany(ProjectMember, { as: 'members', foreignKey: 'projectId' });
ProjectMember.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
ProjectMember.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
// Sub-projects (D-98)
Project.belongsTo(Project, { as: 'parent', foreignKey: 'parentProjectId' });
Project.hasMany(Project, { as: 'subProjects', foreignKey: 'parentProjectId' });

// Tasks (Stage 3B)
Task.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
Task.belongsTo(Employee, { as: 'assignee', foreignKey: 'assigneeEmployeeId' });
Task.belongsTo(User, { as: 'creator', foreignKey: 'creatorUserId' });
Task.belongsTo(Employee, { as: 'approver', foreignKey: 'approverEmployeeId' });
Task.belongsTo(User, { as: 'approvedBy', foreignKey: 'approvedByUserId' });
Task.hasMany(TaskStatusHistory, { as: 'statusHistory', foreignKey: 'taskId' });
Task.hasMany(TaskAssignmentHistory, { as: 'assignmentHistory', foreignKey: 'taskId' });
Task.hasMany(TaskComment, { as: 'comments', foreignKey: 'taskId' });
TaskComment.belongsTo(User, { as: 'author', foreignKey: 'authorUserId' });

// Work calendar and daily reports (Stage 4A)
WorkCalendar.hasMany(WorkCalendarDay, { as: 'days', foreignKey: 'calendarId' });
WorkCalendar.hasMany(CalendarHoliday, { as: 'holidays', foreignKey: 'calendarId' });
DailyReport.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
DailyReport.hasMany(DailyReportEntry, { as: 'entries', foreignKey: 'dailyReportId' });
DailyReport.hasMany(DailyReportRevision, { as: 'revisions', foreignKey: 'dailyReportId' });
DailyReportEntry.belongsTo(Task, { as: 'task', foreignKey: 'taskId' });
DailyReportEntry.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
DailyReportRevision.belongsTo(User, { as: 'actor', foreignKey: 'actorUserId' });
DailyReportException.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
DailyReportException.belongsTo(User, { as: 'approvedBy', foreignKey: 'approvedByUserId' });
DailyComplianceDay.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });

// Attachments (D-103)
Task.hasMany(TaskAttachment, { as: 'attachments', foreignKey: 'taskId' });
TaskAttachment.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });
DailyReport.hasMany(DailyReportAttachment, { as: 'attachments', foreignKey: 'dailyReportId' });
DailyReportAttachment.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });

// Notifications (Stage 4C)
Notification.belongsTo(User, { as: 'recipient', foreignKey: 'recipientUserId' });
Notification.hasMany(NotificationDelivery, { as: 'deliveries', foreignKey: 'notificationId' });
NotificationDelivery.belongsTo(Notification, { as: 'notification', foreignKey: 'notificationId' });

// HRMS foundation (Stage 7A)
EmployeeEntityAssignment.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
EmployeeEntityAssignment.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
Entity.hasMany(EmployeeEntityAssignment, { as: 'assignments', foreignKey: 'entityId' });
Employee.hasMany(EmployeeEntityAssignment, { as: 'entityAssignments', foreignKey: 'employeeId' });
Employee.hasOne(EmployeeModuleAccess, { as: 'moduleAccess', foreignKey: 'employeeId' });

// Shifts and holidays (Stage 7B)
Shift.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
Shift.hasMany(ShiftWeekday, { as: 'weekdays', foreignKey: 'shiftId' });
Entity.belongsTo(Shift, { as: 'defaultShift', foreignKey: 'defaultShiftId', constraints: false });
EmployeeShiftAssignment.belongsTo(Shift, { as: 'shift', foreignKey: 'shiftId' });
EmployeeShiftAssignment.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeeShiftAssignment.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
EntityHoliday.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });

// Attendance (Stage 7C)
AttendancePolicy.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
AttendancePolicy.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
AttendanceDay.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
AttendanceDay.belongsTo(Shift, { as: 'shift', foreignKey: 'shiftId' });
AttendancePunch.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
AttendancePunch.belongsTo(User, { as: 'voidedBy', foreignKey: 'voidedByUserId' });
AttendanceDay.hasMany(AttendanceDayRevision, { as: 'revisions', foreignKey: 'attendanceDayId' });
AttendanceDayRevision.belongsTo(User, { as: 'actor', foreignKey: 'actorUserId' });
AttendanceDayRevision.belongsTo(AttendanceDay, { as: 'day', foreignKey: 'attendanceDayId' });
AttendanceImportBatch.hasMany(AttendanceImportRow, { as: 'rows', foreignKey: 'batchId' });
AttendanceImportBatch.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });
AttendanceImportBatch.belongsTo(User, { as: 'decidedBy', foreignKey: 'decidedByUserId' });
AttendanceImportRow.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
for (const as of ['approvedBy', 'lockedBy', 'reopenedBy']) {
  AttendanceMonthLock.belongsTo(User, { as, foreignKey: `${as}UserId` });
}

// Leave (Stage 8A)
LeaveType.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
LeavePolicy.belongsTo(LeaveType, { as: 'leaveType', foreignKey: 'leaveTypeId' });
LeavePolicy.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
LeaveLedgerEntry.belongsTo(LeaveType, { as: 'leaveType', foreignKey: 'leaveTypeId' });
LeaveLedgerEntry.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
LeaveLedgerEntry.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
LeaveRequest.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
LeaveRequest.belongsTo(LeaveType, { as: 'leaveType', foreignKey: 'leaveTypeId' });
LeaveRequest.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
LeaveRequest.belongsTo(User, { as: 'approver', foreignKey: 'approverUserId' });
LeaveRequest.hasMany(LeaveRequestDay, { as: 'days', foreignKey: 'leaveRequestId' });
LeaveRequestDay.belongsTo(LeaveRequest, { as: 'request', foreignKey: 'leaveRequestId' });
LeaveRequest.hasMany(LeaveRequestHistory, { as: 'history', foreignKey: 'leaveRequestId' });
LeaveRequest.hasMany(LeaveRequestAttachment, { as: 'attachments', foreignKey: 'leaveRequestId' });
LeaveRequestHistory.belongsTo(User, { as: 'actor', foreignKey: 'actorUserId' });
LeaveRequestAttachment.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });

// Biometric (Stage 9A)
BiometricDevice.belongsTo(BiometricCollector, { as: 'collector', foreignKey: 'collectorId' });
BiometricDevice.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
BiometricDevice.hasMany(BiometricDeviceEntity, { as: 'entityLinks', foreignKey: 'deviceId' });
BiometricDeviceEntity.belongsTo(BiometricDevice, { as: 'device', foreignKey: 'deviceId' });
BiometricDeviceEntity.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
BiometricCollector.hasMany(BiometricDevice, { as: 'devices', foreignKey: 'collectorId' });
EmployeeBiometricId.belongsTo(BiometricDevice, { as: 'device', foreignKey: 'deviceId' });
EmployeeBiometricId.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
BiometricRawPunch.belongsTo(BiometricDevice, { as: 'device', foreignKey: 'deviceId' });
BiometricRawPunch.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
BiometricUploadBatch.belongsTo(BiometricCollector, { as: 'collector', foreignKey: 'collectorId' });
BiometricRecoveryRequest.belongsTo(BiometricDevice, { as: 'device', foreignKey: 'deviceId' });
BiometricRecoveryRequest.belongsTo(User, { as: 'requestedBy', foreignKey: 'requestedByUserId' });

// Payroll (Stage 10A)
SalaryComponent.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
SalaryStructure.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
SalaryStructure.hasMany(SalaryStructureComponent, { as: 'lines', foreignKey: 'structureId' });
SalaryStructureComponent.belongsTo(SalaryStructure, { as: 'structure', foreignKey: 'structureId' });
SalaryStructureComponent.belongsTo(SalaryComponent, { as: 'component', foreignKey: 'componentId' });
SalaryStructureComponent.belongsTo(SalaryComponent, { as: 'percentOf', foreignKey: 'percentOfComponentId' });
EmployeeSalaryAssignment.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeeSalaryAssignment.belongsTo(SalaryStructure, { as: 'structure', foreignKey: 'structureId' });
EmployeeSalaryAssignment.belongsTo(User, { as: 'approvedBy', foreignKey: 'approvedByUserId' });
EmployeeSalaryAssignment.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
SalaryHold.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeePayrollProfile.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
// Payroll rules (Stage 10B)
StatutoryRule.hasMany(StatutorySlab, { as: 'slabs', foreignKey: 'ruleId' });
StatutoryRule.belongsTo(SalaryComponent, { as: 'deductionComponent', foreignKey: 'deductionComponentId' });
StatutoryRule.belongsTo(SalaryComponent, { as: 'employerComponent', foreignKey: 'employerComponentId' });
PayrollPenaltyRule.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
PayrollAdjustmentType.belongsTo(SalaryComponent, { as: 'component', foreignKey: 'componentId' });
// Payroll runs (Stage 10C)
PayrollRun.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
PayrollRun.hasMany(PayrollEmployee, { as: 'employees', foreignKey: 'runId' });
PayrollEmployee.belongsTo(PayrollRun, { as: 'run', foreignKey: 'runId' });
PayrollEmployee.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
PayrollEmployee.hasMany(PayrollLine, { as: 'lines', foreignKey: 'payrollEmployeeId' });
PayrollLine.belongsTo(SalaryComponent, { as: 'component', foreignKey: 'componentId' });
PayrollLine.belongsTo(PayrollEmployee, { as: 'payrollEmployee', foreignKey: 'payrollEmployeeId' });
// Penalties, adjustments, loans (Stage 10D)
EmployeePenalty.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeePenalty.belongsTo(User, { as: 'proposedBy', foreignKey: 'proposedByUserId' });
EmployeePenalty.belongsTo(User, { as: 'decidedBy', foreignKey: 'decidedByUserId' });
EmployeePenalty.belongsTo(EmployeePenalty, { as: 'replaces', foreignKey: 'reversesPenaltyId' });
EmployeePenalty.hasMany(EmployeePenaltyAttachment, { as: 'attachments', foreignKey: 'penaltyId' });
PayrollAdjustment.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
PayrollAdjustment.belongsTo(PayrollAdjustmentType, { as: 'adjustmentType', foreignKey: 'adjustmentTypeId' });
PayrollAdjustment.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
EmployeeLoan.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
// Payslips and payments (Stage 10F)
PayrollEmployee.hasMany(Payslip, { as: 'payslips', foreignKey: 'payrollEmployeeId' });
Payslip.belongsTo(PayrollEmployee, { as: 'payrollEmployee', foreignKey: 'payrollEmployeeId' });
PayrollEmployee.hasOne(SalaryPayment, { as: 'payment', foreignKey: 'payrollEmployeeId' });
SalaryPayment.belongsTo(PayrollEmployee, { as: 'payrollEmployee', foreignKey: 'payrollEmployeeId' });
// Payroll add-ons (Stage 10G)
PayrollQuery.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
PayrollQuery.belongsTo(PayrollEmployee, { as: 'payrollEmployee', foreignKey: 'payrollEmployeeId' });
PayrollQuery.belongsTo(User, { as: 'respondedBy', foreignKey: 'respondedByUserId' });
PayrollQuery.hasMany(PayrollQueryAttachment, { as: 'attachments', foreignKey: 'queryId' });
BankPaymentExport.belongsTo(PayrollRun, { as: 'run', foreignKey: 'runId' });
BankPaymentExport.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
FinalSettlement.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });

// Organisation masters (Stage 11A)
Department.belongsTo(Department, { as: 'parent', foreignKey: 'parentDepartmentId' });
Department.belongsTo(Employee, { as: 'manager', foreignKey: 'managerEmployeeId' });
Designation.belongsTo(Department, { as: 'department', foreignKey: 'departmentId' });
// Employee HR profile (Stage 11B)
EmployeePersonalProfile.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeeEmploymentRecord.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeeEmploymentRecord.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
EmployeeEmploymentRecord.belongsTo(OrgLocation, { as: 'location', foreignKey: 'locationId' });
EmployeeEmploymentRecord.belongsTo(Department, { as: 'department', foreignKey: 'departmentId' });
EmployeeEmploymentRecord.belongsTo(Designation, { as: 'designation', foreignKey: 'designationId' });
EmployeeEmploymentRecord.belongsTo(EmployeeType, { as: 'employeeType', foreignKey: 'employeeTypeId' });
EmployeeEmploymentRecord.belongsTo(Grade, { as: 'grade', foreignKey: 'gradeId' });
EmployeeEmploymentRecord.belongsTo(CostCenter, { as: 'costCenter', foreignKey: 'costCenterId' });
EmployeeEmploymentRecord.belongsTo(EmploymentStatus, { as: 'employmentStatus', foreignKey: 'employmentStatusId' });
EmployeeEmploymentRecord.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
// Operational alerts (Stage 13B)
OperationalAlert.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
OperationalAlert.belongsTo(User, { as: 'acknowledgedBy', foreignKey: 'acknowledgedByUserId' });
// Requests and approvals (Stage 12)
ApprovalStep.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
ApprovalStep.belongsTo(RequestType, { as: 'requestType', foreignKey: 'requestTypeId' });
ApprovalStep.belongsTo(Employee, { as: 'approverEmployee', foreignKey: 'approverEmployeeId' });
ApprovalDelegation.belongsTo(Employee, { as: 'delegator', foreignKey: 'delegatorEmployeeId' });
ApprovalDelegation.belongsTo(Employee, { as: 'delegate', foreignKey: 'delegateEmployeeId' });
ApprovalDelegation.belongsTo(RequestType, { as: 'requestType', foreignKey: 'requestTypeId' });
HrRequest.belongsTo(Entity, { as: 'entity', foreignKey: 'entityId' });
HrRequest.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
HrRequest.belongsTo(RequestType, { as: 'requestType', foreignKey: 'requestTypeId' });
HrRequest.hasMany(HrRequestAction, { as: 'actions', foreignKey: 'requestId' });
HrRequest.hasMany(HrRequestAttachment, { as: 'attachments', foreignKey: 'requestId' });
HrRequestAction.belongsTo(User, { as: 'actor', foreignKey: 'actorUserId' });
HrRequestAction.belongsTo(Employee, { as: 'onBehalfOf', foreignKey: 'onBehalfOfEmployeeId' });
HrRequestAttachment.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });
// Group and entity profile (Stage 11D)
GroupProfile.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedByUserId' });
EntityStatutoryProfile.belongsTo(User, { as: 'updatedBy', foreignKey: 'updatedByUserId' });
EntityFinancialYear.belongsTo(User, { as: 'createdBy', foreignKey: 'createdByUserId' });
// Employee documents (Stage 11C)
EmployeeDocument.belongsTo(Employee, { as: 'employee', foreignKey: 'employeeId' });
EmployeeDocument.belongsTo(DocumentType, { as: 'documentType', foreignKey: 'documentTypeId' });
EmployeeDocument.belongsTo(EmployeeDocument, { as: 'replaces', foreignKey: 'replacesDocumentId' });
EmployeeDocument.belongsTo(User, { as: 'uploadedBy', foreignKey: 'uploadedByUserId' });

export {
  sequelize,
  OperationalAlert,
  HrRequest,
  HrRequestAction,
  HrRequestAttachment,
  RequestType,
  ApprovalStep,
  ApprovalDelegation,
  GroupProfile,
  EntityStatutoryProfile,
  EntityFinancialYear,
  EmployeeDocument,
  EmployeePersonalProfile,
  EmployeeEmploymentRecord,
  OrgLocation,
  Department,
  Designation,
  EmployeeType,
  Grade,
  CostCenter,
  EmploymentStatus,
  DocumentType,
  PayrollQuery,
  PayrollQueryAttachment,
  BankPaymentExport,
  FinalSettlement,
  Payslip,
  SalaryPayment,
  EmployeePenalty,
  EmployeePenaltyAttachment,
  PayrollAdjustment,
  EmployeeLoan,
  PayrollRun,
  PayrollEmployee,
  PayrollLine,
  PayrollSetting,
  StatutoryRule,
  StatutorySlab,
  PayrollPenaltyRule,
  PayrollAdjustmentType,
  SalaryComponent,
  SalaryStructure,
  SalaryStructureComponent,
  EmployeeSalaryAssignment,
  SalaryHold,
  EmployeePayrollProfile,
  BiometricRecoveryRequest,
  BiometricUploadBatch,
  BiometricRawPunch,
  BiometricCollector,
  BiometricDevice,
  BiometricDeviceEntity,
  EmployeeBiometricId,
  LeaveRequest,
  LeaveRequestDay,
  LeaveRequestHistory,
  LeaveRequestAttachment,
  LeaveType,
  LeavePolicy,
  LeaveLedgerEntry,
  AttendanceMonthLock,
  AttendanceImportBatch,
  AttendanceImportRow,
  AttendancePunch,
  AttendanceDayRevision,
  AttendanceStatus,
  AttendancePolicy,
  AttendanceDay,
  Shift,
  ShiftWeekday,
  EmployeeShiftAssignment,
  EntityHoliday,
  Entity,
  EmployeeEntityAssignment,
  EmployeeModuleAccess,
  Project,
  ProjectMember,
  Task,
  TaskStatusHistory,
  TaskAssignmentHistory,
  TaskComment,
  TaskAttachment,
  DailyReportAttachment,
  WorkCalendar,
  WorkCalendarDay,
  CalendarHoliday,
  DailyReport,
  DailyReportEntry,
  DailyReportRevision,
  DailyReportException,
  DailyComplianceDay,
  NotificationRule,
  Notification,
  NotificationOutbox,
  JobExecution,
  EmailSettings,
  NotificationDelivery,
  NotificationPreference,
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
  UserMfa,
  AuditLog,
  SystemSetting,
};
