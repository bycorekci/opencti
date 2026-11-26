import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import useDataTableExtraColumns, { buildExtraColumnsVariables, mergeExtraColumnsRows } from './useDataTableExtraColumns';
import { fetchQuery } from '../../../relay/environment';

vi.mock('../../../relay/environment', () => ({ fetchQuery: vi.fn() }));

const respond = (nodes: Record<string, unknown>[]) => ({
  toPromise: () => Promise.resolve({ stixDomainObjects: { edges: nodes.map((node) => ({ node })) } }),
});

describe('useDataTableExtraColumns', () => {
  beforeEach(() => {
    vi.resetAllMocks();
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

  describe('the hook', () => {
    it('sends no request while no extra column is displayed', async () => {
      renderHook(() => useDataTableExtraColumns(['r1', 'r2'], [], 25));
      await act(async () => {});
      expect(fetchQuery).not.toHaveBeenCalled();
    });

    it('loads the displayed extra columns of the rows in one request', async () => {
      (fetchQuery as Mock).mockReturnValue(respond([{ id: 'r1', confidence: 80 }, { id: 'r2', confidence: 20 }]));
      const { result } = renderHook(() => useDataTableExtraColumns(['r1', 'r2'], ['confidence'], 25));
      await waitFor(() => expect(result.current.r1?.values.confidence).toBe(80));
      expect(result.current.r2.values.confidence).toBe(20);
      expect(fetchQuery).toHaveBeenCalledTimes(1);
    });

    it('loads by groups of rows', async () => {
      (fetchQuery as Mock).mockReturnValue(respond([]));
      renderHook(() => useDataTableExtraColumns(['r1', 'r2', 'r3'], ['confidence'], 2));
      await waitFor(() => expect(fetchQuery).toHaveBeenCalledTimes(2));
    });

    it('only requests the rows and fields that are not known yet', async () => {
      (fetchQuery as Mock).mockReturnValue(respond([{ id: 'r1', confidence: 80 }]));
      const { result, rerender } = renderHook(
        ({ ids, columns }) => useDataTableExtraColumns(ids, columns, 25),
        { initialProps: { ids: ['r1'], columns: ['confidence'] } },
      );
      await waitFor(() => expect(result.current.r1).toBeDefined());

      // More rows: only the new one is requested.
      (fetchQuery as Mock).mockReturnValue(respond([{ id: 'r2', confidence: 10 }]));
      rerender({ ids: ['r1', 'r2'], columns: ['confidence'] });
      await waitFor(() => expect(result.current.r2).toBeDefined());
      expect(((fetchQuery as Mock).mock.calls[1][1] as { filters: { filters: { values: string[] }[] } }).filters.filters[0].values).toEqual(['r2']);

      // Same rows, nothing new displayed: no request.
      rerender({ ids: ['r1', 'r2'], columns: ['confidence'] });
      await act(async () => {});
      expect(fetchQuery).toHaveBeenCalledTimes(2);

      // Another column: every row is requested for it, and only for it.
      (fetchQuery as Mock).mockReturnValue(respond([{ id: 'r1', created: 'x' }, { id: 'r2', created: 'y' }]));
      rerender({ ids: ['r1', 'r2'], columns: ['confidence', 'created'] });
      await waitFor(() => expect(result.current.r2.values.created).toBe('y'));
      expect(fetchQuery).toHaveBeenCalledTimes(3);
      const lastVariables = (fetchQuery as Mock).mock.calls[2][1] as Record<string, unknown>;
      expect(lastVariables.withCreated).toBe(true);
      expect(lastVariables.withConfidence).toBe(false);
      expect(result.current.r1.values).toEqual({ id: 'r1', confidence: 80, created: 'x' });
    });

    it('completes the rows of a failed request so the cells stop waiting', async () => {
      (fetchQuery as Mock).mockReturnValue({ toPromise: () => Promise.reject(new Error('network')) });
      const { result } = renderHook(() => useDataTableExtraColumns(['r1'], ['confidence'], 25));
      await waitFor(() => expect(result.current.r1?.fields.has('confidence')).toBe(true));
      expect(result.current.r1.values).toEqual({});
    });
  });
});
