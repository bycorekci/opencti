import { isCustomFieldAttribute } from '../../../utils/customFields';

// The extra columns of a list are the attributes of its entities that its own query does not fetch.
// They are loaded by the table, only when displayed, with a second query on the visible rows
// (see useDataTableExtraColumns). That query is made on the domain objects, so these are the
// attributes they all share: a column that is not here cannot be loaded and must not be offered.

/** Field of the rows each extra column reads, by column id. */
export const EXTRA_COLUMN_FIELDS: Readonly<Record<string, string>> = {
  created: 'created',
  modified: 'modified',
  created_at: 'created_at',
  updated_at: 'updated_at',
  confidence: 'confidence',
  creator: 'creators',
  createdBy: 'createdBy',
  objectLabel: 'objectLabel',
  objectMarking: 'objectMarking',
  objectAssignee: 'objectAssignee',
  objectParticipant: 'objectParticipant',
};

/** Field holding the values of every custom field: all of them are loaded together. */
export const CUSTOM_FIELDS_FIELD = 'customFieldValues';

/** Field of the rows an extra column reads, undefined when the column cannot be loaded on demand. */
export const getExtraColumnField = (columnId: string): string | undefined => {
  if (isCustomFieldAttribute(columnId)) return CUSTOM_FIELDS_FIELD;
  return EXTRA_COLUMN_FIELDS[columnId];
};

export const isExtraColumnSupported = (columnId: string): boolean => getExtraColumnField(columnId) !== undefined;

/** The distinct fields to load for these columns, sorted so that the same columns always give the same request. */
export const getExtraColumnFields = (columnIds: readonly string[]): string[] => {
  const fields = new Set<string>();
  columnIds.forEach((id) => {
    const field = getExtraColumnField(id);
    if (field) fields.add(field);
  });
  return [...fields].sort();
};

/** Splits the ids in groups of the given size: a group is loaded by one request and kept once loaded. */
export const chunkIds = (ids: readonly string[], size: number): string[][] => {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    chunks.push(ids.slice(index, index + size));
  }
  return chunks;
};
