import React, { Component, ReactNode, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import { chunkIds, getExtraColumnFields } from './extraColumnsConfig';
import DataTableExtraColumnsContext from './DataTableExtraColumnsContext';
import type { DataTableExtraColumnsQuery, DataTableExtraColumnsQuery$data } from './__generated__/DataTableExtraColumnsQuery.graphql';

// The domain objects share these attributes, so one query loads them for the rows of any list of entities.
// Each one is requested only when a displayed column needs it.
const extraColumnsQuery = graphql`
  query DataTableExtraColumnsQuery(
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

type ExtraColumnsFlags = Omit<DataTableExtraColumnsQuery['variables'], 'filters' | 'count'>;

const FIELD_FLAGS: Record<string, keyof ExtraColumnsFlags> = {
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

export const buildExtraColumnsVariables = (ids: readonly string[], fields: readonly string[]): DataTableExtraColumnsQuery['variables'] => {
  const flags = Object.fromEntries(Object.values(FIELD_FLAGS).map((flag) => [flag, false])) as ExtraColumnsFlags;
  fields.forEach((field) => {
    const flag = FIELD_FLAGS[field];
    if (flag) flags[flag] = true;
  });
  return {
    filters: { mode: 'and', filters: [{ key: ['ids'], values: [...ids] }], filterGroups: [] },
    count: ids.length,
    ...flags,
  };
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

type OnLoaded = (ids: readonly string[], fields: readonly string[], nodes: ReadonlyArray<Record<string, unknown> | null | undefined>) => void;

interface ChunkProps {
  ids: readonly string[];
  fields: readonly string[];
  onLoaded: OnLoaded;
}

// Reads the extra columns of a group of rows from the Relay store: the values follow the store, so an edit
// of one of these attributes (e.g. from a drawer) that returns it updates the cells, without a new request.
const ExtraColumnsChunk = ({ ids, fields, onLoaded }: ChunkProps) => {
  const variables = useMemo(() => buildExtraColumnsVariables(ids, fields), [ids, fields]);
  const data = useLazyLoadQuery<DataTableExtraColumnsQuery>(extraColumnsQuery, variables, { fetchPolicy: 'store-and-network' });
  useEffect(() => {
    const { edges } = (data as DataTableExtraColumnsQuery$data).stixDomainObjects ?? { edges: [] };
    onLoaded(ids, fields, edges.map((edge) => edge?.node));
  }, [data]);
  return null;
};

// The cells of a failed request show no value instead of waiting forever, and the table stays usable.
class ExtraColumnsChunkBoundary extends Component<{ onError: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

interface DataTableExtraColumnsProps {
  rowIds: readonly string[];
  columnIds: readonly string[];
  chunkSize: number;
  children: ReactNode;
}

/**
 * Loads the extra columns of the given rows and gives them to the lines of its children.
 * Nothing is requested while no extra column is displayed. The rows are loaded by groups of `chunkSize`,
 * each group by one request that does not make the table wait.
 */
const DataTableExtraColumns = ({ rowIds, columnIds, chunkSize, children }: DataTableExtraColumnsProps) => {
  const [rows, setRows] = useState<ExtraColumnsRows>({});
  const fieldsKey = getExtraColumnFields(columnIds).join(',');
  const fields = useMemo(() => (fieldsKey ? fieldsKey.split(',') : []), [fieldsKey]);
  const chunks = useMemo(() => (fields.length > 0 ? chunkIds(rowIds, chunkSize) : []), [fields, rowIds.join(','), chunkSize]);
  const onLoaded = useCallback<OnLoaded>((ids, loadedFields, nodes) => {
    setRows((previous) => mergeExtraColumnsRows(previous, ids, loadedFields, nodes));
  }, []);

  return (
    <DataTableExtraColumnsContext.Provider value={rows}>
      {chunks.map((chunk) => (
        <ExtraColumnsChunkBoundary key={`${fieldsKey}|${chunk.join(',')}`} onError={() => onLoaded(chunk, fields, [])}>
          <Suspense fallback={null}>
            <ExtraColumnsChunk ids={chunk} fields={fields} onLoaded={onLoaded} />
          </Suspense>
        </ExtraColumnsChunkBoundary>
      ))}
      {children}
    </DataTableExtraColumnsContext.Provider>
  );
};

export default DataTableExtraColumns;
