export const ENTITY_TYPES = [
  { value: 'SCHOOL', label: 'School' },
  { value: 'COMPANY', label: 'Company' },
  { value: 'OTHER', label: 'Other' },
];
export const ENTITY_STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

export const entityTypeLabel = (value) => ENTITY_TYPES.find((t) => t.value === value)?.label ?? value;

/** Today as 'YYYY-MM-DD' in the browser's time zone (a default for date fields only; the server decides). */
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
