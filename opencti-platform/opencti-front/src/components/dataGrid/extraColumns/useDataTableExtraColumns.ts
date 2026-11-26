import { graphql } from 'react-relay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchQuery } from '../../../relay/environment';
import { chunkIds, getExtraColumnFields } from './extraColumnsConfig';
import type { useDataTableExtraColumnsQuery, useDataTableExtraColumnsQuery$data } from './__generated__/useDataTableExtraColumnsQuery.graphql';

// The domain objects share these attributes, so one query loads them for the rows of any list of entities.
// Each one is requested only when a displayed column needs it.
const extraColumnsQuery = graphql`
  query useDataTableExtraColumnsQuery(
    $filters: FilterGroup
    $count: Int!
    $withCreated: Boolean!
    $withModified: Boolean!
    $withCreatedAt: Boolean!
    $withUpdatedAt: Boolean!
    $withConfidence: Boolean!
    $withCreators: Boolean!
    $withCreatedBy: Boolean!
    $withObjectLabel: Boolean!
    $withObjectMarking: Boolean!
    $withObjectAssignee: Boolean!
    $withObjectParticipant: Boolean!
    $withCustomFieldValues: Boolean!
  ) {
    stixDomainObjects(filters: $filters, first: $count) {
      edges {
        node {
          id
          entity_type
          created @include(if: $withCreated)
          modified @include(if: $withModified)
          created_at @include(if: $withCreatedAt)
          updated_at @include(if: $withUpdatedAt)
          confidence @include(if: $withConfidence)
          creators @include(if: $withCreators) {
            id
            name
          }
          createdBy @include(if: $withCreatedBy) {
            ... on Identity {
              id
              name
              entity_type
            }
          }
          objectLabel @include(if: $withObjectLabel) {
            id
            value
            color
          }
          objectMarking @include(if: $withObjectMarking) {
            id
            definition_type
            definition
            x_opencti_order
            x_opencti_color
          }
          objectAssignee @include(if: $withObjectAssignee) {
            id
            name
            entity_type
          }
          objectParticipant @include(if: $withObjectParticipant) {
            id
            name
            entity_type
          }
          customFieldValues @include(if: $withCustomFieldValues) {
            field_id
            field_name
            int_value
            string_value
            boolean_value
            date_value
            select_value
            select_values
          }
        }
      }
    }
  }
`;

/** What is known of the extra columns of a row: the values, and which fields were asked for. */
export interface ExtraColumnsRow {
  values: Record<string, unknown>;
  fields: ReadonlySet<string>;
}

export type ExtraColumnsRows = Record<string, ExtraColumnsRow>;

const FIELD_FLAGS: Record<string, keyof useDataTableExtraColumnsQuery['variables']> = {
  created: 'withCreated',
  modified: 'withModified',
  created_at: 'withCreatedAt',
  updated_at: 'withUpdatedAt',
  confidence: 'withConfidence',
  creators: 'withCreators',
  createdBy: 'withCreatedBy',
  objectLabel: 'withObjectLabel',
  objectMarking: 'withObjectMarking',
  objectAssignee: 'withObjectAssignee',
  objectParticipant: 'withObjectParticipant',
  customFieldValues: 'withCustomFieldValues',
};

export const buildExtraColumnsVariables = (ids: readonly string[], fields: readonly string[]): useDataTableExtraColumnsQuery['variables'] => {
  const flags = Object.fromEntries(Object.values(FIELD_FLAGS).map((flag) => [flag, false]));
  fields.forEach((field) => {
    const flag = FIELD_FLAGS[field];
    if (flag) flags[flag] = true;
  });
  return {
    filters: { mode: 'and', filters: [{ key: ['ids'], values: [...ids] }], filterGroups: [] },
    count: ids.length,
    ...flags,
  } as useDataTableExtraColumnsQuery['variables'];
};

// A row asked for but not returned (deleted, not visible) is complete too: its cells show no value.
export const mergeExtraColumnsRows = (
  previous: ExtraColumnsRows,
  ids: readonly string[],
  fields: readonly string[],
  nodes: ReadonlyArray<Record<string, unknown> | null | undefined>,
): ExtraColumnsRows => {
  const next = { ...previous };
  const nodesById = new Map(nodes.filter((node) => !!node).map((node) => [(node as { id: string }).id, node as Record<string, unknown>]));
  ids.forEach((id) => {
    const known = previous[id];
    next[id] = {
      values: { ...known?.values, ...nodesById.get(id) },
      fields: new Set([...(known?.fields ?? []), ...fields]),
    };
  });
  return next;
};

const isLoaded = (rows: ExtraColumnsRows, id: string, fields: readonly string[]) => fields.every((field) => rows[id]?.fields.has(field));

/**
 * Loads the extra columns of the given rows. Nothing is requested while no extra column is displayed.
 * The rows are loaded by groups of `chunkSize`, once for the fields they miss, so that showing more rows
 * or another column only requests what is not known yet.
 */
const useDataTableExtraColumns = (
  rowIds: readonly string[],
  columnIds: readonly string[],
  chunkSize: number,
): ExtraColumnsRows => {
  const [rows, setRows] = useState<ExtraColumnsRows>({});
  const rowsRef = useRef<ExtraColumnsRows>({});
  const requested = useRef(new Set<string>());
  const isMounted = useRef(true);
  const fields = useMemo(() => getExtraColumnFields(columnIds), [columnIds.join('|')]);
  const fieldsKey = fields.join(',');
  const rowIdsKey = rowIds.join(',');

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (fields.length === 0) return;
    chunkIds(rowIds, chunkSize).forEach((chunk) => {
      // Only the rows, and the fields, that are not known yet.
      const ids = chunk.filter((id) => !isLoaded(rowsRef.current, id, fields));
      const missingFields = fields.filter((field) => ids.some((id) => !rowsRef.current[id]?.fields.has(field)));
      const requestKey = `${missingFields.join(',')}|${ids.join(',')}`;
      if (ids.length === 0 || requested.current.has(requestKey)) return;
      requested.current.add(requestKey);
      const store = (data: useDataTableExtraColumnsQuery$data | undefined) => {
        if (!isMounted.current) return;
        const nodes = data?.stixDomainObjects?.edges.map((edge) => edge?.node) ?? [];
        rowsRef.current = mergeExtraColumnsRows(rowsRef.current, ids, missingFields, nodes);
        setRows(rowsRef.current);
      };
      fetchQuery<useDataTableExtraColumnsQuery>(extraColumnsQuery, buildExtraColumnsVariables(ids, missingFields))
        .toPromise()
        .then(store)
        // The cells of a failed request show no value instead of waiting forever.
        .catch(() => store(undefined));
    });
  }, [rowIdsKey, fieldsKey, chunkSize]);

  return rows;
};

export default useDataTableExtraColumns;
