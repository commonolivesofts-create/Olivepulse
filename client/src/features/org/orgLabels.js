/** The organisation lists (Stage 11A): their tab, columns and form fields. */
const code = { name: 'code', label: 'Code', max: 20, hint: 'Short and unique, saved in capitals.' };
const name = { name: 'name', label: 'Name' };

export const ORG_KINDS = [
  {
    kind: 'locations',
    title: 'Locations',
    singular: 'location',
    perEntity: true,
    description: 'Branches, campuses and offices of the entity.',
    empty: 'Add the places people work, e.g. Main campus.',
    fields: [code, name, { name: 'address', label: 'Address (optional)', max: 500 }],
    columns: [{ label: 'Address', value: (r) => r.address }],
  },
  {
    kind: 'departments',
    title: 'Departments',
    singular: 'department',
    perEntity: true,
    needsDepartments: true,
    description: 'Departments can sit under another department and have a manager. Both are optional.',
    empty: 'Add departments, e.g. Academics, Administration.',
    fields: [
      code,
      name,
      { name: 'parentDepartmentId', label: 'Under department (optional)', type: 'ref' },
      { name: 'managerEmployeeId', label: 'Manager (optional)', type: 'person' },
    ],
    columns: [
      { label: 'Under', value: (r) => r.parent?.name },
      { label: 'Manager', value: (r) => r.manager?.displayName },
    ],
  },
  {
    kind: 'designations',
    title: 'Designations',
    singular: 'designation',
    perEntity: true,
    needsDepartments: true,
    description: 'Job titles. A designation set on an employee becomes their job title.',
    empty: 'Add designations, e.g. Teacher, Accountant.',
    fields: [code, name, { name: 'departmentId', label: 'Department (optional)', type: 'ref' }],
    columns: [{ label: 'Department', value: (r) => r.department?.name }],
  },
  {
    kind: 'employee-types',
    title: 'Employee types',
    singular: 'employee type',
    perEntity: true,
    description: 'Permanent, contract, temporary and so on.',
    empty: 'Add the kinds of employment you use.',
    fields: [code, name],
    columns: [],
  },
  {
    kind: 'grades',
    title: 'Grades',
    singular: 'grade',
    perEntity: true,
    description: 'Used for reports and policies. Changing a grade never changes a salary.',
    empty: 'Add grades if you use them.',
    fields: [code, name, { name: 'description', label: 'Description (optional)', max: 500 }],
    columns: [{ label: 'Description', value: (r) => r.description }],
  },
  {
    kind: 'cost-centers',
    title: 'Cost centres',
    singular: 'cost centre',
    perEntity: true,
    description: 'Optional groups of staff for payroll accounting.',
    empty: 'Add cost centres only if your accounts need them.',
    fields: [code, name],
    columns: [],
  },
  {
    kind: 'employment-statuses',
    title: 'Employment statuses',
    singular: 'employment status',
    perEntity: false,
    nameLabel: 'Status',
    description:
      'Company-wide. A status that does not count as active makes the person inactive on their relieving date.',
    fields: [
      code,
      { name: 'label', label: 'Name' },
      { name: 'countsAsActive', label: 'Counts as an active employee', type: 'flag', default: true },
    ],
    columns: [{ label: 'Counts as active', value: (r, h) => h.yesNo(r.countsAsActive) }],
  },
  {
    kind: 'document-types',
    title: 'Document types',
    singular: 'document type',
    perEntity: false,
    description: 'Company-wide kinds of employee documents and who may see them.',
    empty: 'Add document types, e.g. PAN card, Offer letter, Degree certificate.',
    fields: [
      code,
      name,
      { name: 'hrOnly', label: 'HR only (the employee does not see it)', type: 'flag', default: true },
      { name: 'required', label: 'Required for every employee', type: 'flag' },
      { name: 'hasExpiry', label: 'Has an expiry date', type: 'flag' },
      { name: 'employeeCanUpload', label: 'The employee may upload it', type: 'flag' },
    ],
    columns: [
      { label: 'HR only', value: (r, h) => h.yesNo(r.hrOnly) },
      { label: 'Required', value: (r, h) => h.yesNo(r.required) },
      { label: 'Expiry', value: (r, h) => h.yesNo(r.hasExpiry) },
    ],
  },
];

/* Stage 11B */
export const CHANGE_LABELS = {
  JOINING: 'Joining',
  CONFIRMATION: 'Confirmation',
  PROMOTION: 'Promotion',
  DEMOTION: 'Demotion',
  TRANSFER: 'Transfer',
  CHANGE: 'Other change',
  SEPARATION: 'Separation',
};
export const PERSONAL_FIELDS = [
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  { name: 'gender', label: 'Gender', max: 20 },
  { name: 'personalEmail', label: 'Personal email', type: 'email', max: 254 },
  { name: 'personalPhone', label: 'Personal phone', type: 'tel', max: 30 },
  { name: 'address', label: 'Address', max: 500 },
  { name: 'emergencyName', label: 'Emergency contact', max: 150 },
  { name: 'emergencyRelation', label: 'Relation', max: 50 },
  { name: 'emergencyPhone', label: 'Emergency phone', type: 'tel', max: 30 },
];

/* Stage 11C */
export const REVIEW_LABELS = { APPROVED: 'Current', PENDING: 'Waiting for review', REJECTED: 'Rejected' };
export const REVIEW_TONES = { APPROVED: 'success', PENDING: 'warning', REJECTED: 'danger' };
export const EXPIRY_LABELS = { EXPIRED: 'Expired', EXPIRING: 'Expiring soon', VALID: 'Valid' };
export const EXPIRY_TONES = { EXPIRED: 'danger', EXPIRING: 'warning', VALID: 'success' };

/* Stage 11D */
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const STATUTORY_FIELDS = [
  { name: 'legalName', label: 'Legal name', max: 200 },
  { name: 'registeredAddress', label: 'Registered address', max: 500 },
  { name: 'jurisdiction', label: 'Jurisdiction (state / country)', max: 100 },
  { name: 'registrationNo', label: 'Registration number', max: 50 },
  { name: 'pan', label: 'PAN', max: 10, hint: 'e.g. ABCDE1234F' },
  { name: 'tan', label: 'TAN', max: 10, hint: 'e.g. ABCD12345E' },
  { name: 'gstin', label: 'GSTIN', max: 15, hint: 'e.g. 27ABCDE1234F1Z5' },
  { name: 'pfCode', label: 'PF establishment code', max: 30 },
  { name: 'esiCode', label: 'ESI code', max: 30 },
  { name: 'ptRegistration', label: 'Professional tax registration', max: 30 },
];
export const IMPORT_KINDS = [
  { type: 'locations', label: 'Locations' },
  { type: 'departments', label: 'Departments' },
  { type: 'designations', label: 'Designations' },
  { type: 'employee-types', label: 'Employee types' },
  { type: 'grades', label: 'Grades' },
  { type: 'cost-centers', label: 'Cost centres' },
  { type: 'employees', label: 'Employees' },
];
