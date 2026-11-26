import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { RelayEnvironmentProvider } from 'react-relay';
import { commitLocalUpdate } from 'relay-runtime';
import { createMockEnvironment } from 'relay-test-utils';
import type { RelayMockEnvironment } from 'relay-test-utils/lib/RelayModernMockEnvironment';
import DataTableExtraColumns, { buildExtraColumnsVariables, mergeExtraColumnsRows } from './DataTableExtraColumns';
import { useDataTableExtraColumnsContext } from './DataTableExtraColumnsContext';

const Rows = ({ ids }: { ids: string[] }) => {
  const rows = useDataTableExtraColumnsContext();
  return (
    <ul>
      {ids.map((id) => (
        <li key={id} data-testid={id}>
          {rows[id] ? `${String(rows[id].values.confidence ?? 'empty')}:${[...rows[id].fields].join('+')}` : 'waiting'}
        </li>
      ))}
    </ul>
  );
};

const node = (id: string, confidence: number) => ({ __typename: 'Report', id, entity_type: 'Report', confidence });
const payload = (...nodes: ReturnType<typeof node>[]) => ({ data: { stixDomainObjects: { edges: nodes.map((n) => ({ node: n })) } } });

describe('DataTableExtraColumns', () => {
  let environment: RelayMockEnvironment;

  const renderTable = (ids: string[], columns: string[], chunkSize = 25) => render(
    <RelayEnvironmentProvider environment={environment}>
      <DataTableExtraColumns rowIds={ids} columnIds={columns} chunkSize={chunkSize}>
        <Rows ids={ids} />
      </DataTableExtraColumns>
    </RelayEnvironmentProvider>,
  );

  beforeEach(() => {
    environment = createMockEnvironment();
  });

  describe('buildExtraColumnsVariables', () => {
    it('asks for the ids and only the requested fields', () => {
      const variables = buildExtraColumnsVariables(['r1', 'r2'], ['confidence', 'customFieldValues']) as Record<string, unknown>;
      expect(variables.count).toBe(2);
      expect(variables.filters).toEqual({ mode: 'and', filters: [{ key: ['ids'], values: ['r1', 'r2'] }], filterGroups: [] });
      expect(variables.withConfidence).toBe(true);
      expect(variables.withCustomFieldValues).toBe(true);
      expect(variables.withObjectAssignee).toBe(false);
      expect(variables.withCreated).toBe(false);
    });
  });

  describe('mergeExtraColumnsRows', () => {
    it('keeps what is known and completes the rows, including the ones not returned', () => {
      const previous = { r1: { values: { confidence: 50 }, fields: new Set(['confidence']) } };
      const merged = mergeExtraColumnsRows(previous, ['r1', 'r2'], ['created'], [{ id: 'r1', created: '2026-01-01' }]);
      expect(merged.r1.values).toEqual({ confidence: 50, id: 'r1', created: '2026-01-01' });
      expect([...merged.r1.fields].sort()).toEqual(['confidence', 'created']);
      // r2 was not returned (deleted): it is complete, with no value.
      expect(merged.r2.values).toEqual({});
      expect(merged.r2.fields.has('created')).toBe(true);
    });
  });

  it('sends no request while no extra column is displayed', () => {
    renderTable(['r1', 'r2'], []);
    expect(environment.mock.getAllOperations()).toHaveLength(0);
    expect(screen.getByTestId('r1').textContent).toBe('waiting');
  });

  it('shows the rows right away and loads the displayed columns in one request', async () => {
    renderTable(['r1', 'r2'], ['confidence']);
    // The table is not held back by the request.
    expect(screen.getByTestId('r1').textContent).toBe('waiting');
    const operations = environment.mock.getAllOperations();
    expect(operations).toHaveLength(1);
    expect(operations[0].request.variables).toMatchObject({ count: 2, withConfidence: true, withCreated: false });

    await act(async () => {
      environment.mock.resolveMostRecentOperation(payload(node('r1', 80), node('r2', 20)));
    });
    expect(screen.getByTestId('r1').textContent).toBe('80:confidence');
    expect(screen.getByTestId('r2').textContent).toBe('20:confidence');
  });

  it('loads by groups of rows', () => {
    renderTable(['r1', 'r2', 'r3'], ['confidence'], 2);
    const counts = environment.mock.getAllOperations().map((operation) => operation.request.variables.count);
    expect(counts).toEqual([2, 1]);
  });

  it('follows the store: an edit of a displayed attribute updates the cell without a new request', async () => {
    renderTable(['r1'], ['confidence']);
    await act(async () => {
      environment.mock.resolveMostRecentOperation(payload(node('r1', 80)));
    });
    expect(screen.getByTestId('r1').textContent).toBe('80:confidence');

    // What a mutation of the edit drawer does when it returns the new value.
    await act(async () => {
      commitLocalUpdate(environment, (store) => {
        store.get('r1')?.setValue(10, 'confidence');
      });
    });
    expect(screen.getByTestId('r1').textContent).toBe('10:confidence');
  });

  it('completes the rows of a failed request so the cells stop waiting', async () => {
    renderTable(['r1'], ['confidence']);
    await act(async () => {
      environment.mock.rejectMostRecentOperation(new Error('network'));
    });
    expect(screen.getByTestId('r1').textContent).toBe('empty:confidence');
  });
});
