import { describe, expect, it } from 'vitest';
import { chunkIds, getExtraColumnField, getExtraColumnFields, isExtraColumnSupported } from './extraColumnsConfig';

describe('extraColumnsConfig', () => {
  describe('getExtraColumnField', () => {
    it('gives the field a shared column reads', () => {
      expect(getExtraColumnField('confidence')).toBe('confidence');
      // The creators column reads the creators of the row.
      expect(getExtraColumnField('creator')).toBe('creators');
    });

    it('loads every custom field from the custom field values', () => {
      expect(getExtraColumnField('x_opencti_cf_risk_score')).toBe('customFieldValues');
    });

    it('does not know a column that cannot be loaded for every entity', () => {
      expect(getExtraColumnField('malware_types')).toBeUndefined();
      expect(isExtraColumnSupported('malware_types')).toBe(false);
      expect(isExtraColumnSupported('objectAssignee')).toBe(true);
    });
  });

  describe('getExtraColumnFields', () => {
    it('lists each field once, sorted, whatever the order of the columns', () => {
      const columns = ['x_opencti_cf_b', 'confidence', 'x_opencti_cf_a', 'creator'];
      expect(getExtraColumnFields(columns)).toEqual(['confidence', 'creators', 'customFieldValues']);
      expect(getExtraColumnFields([...columns].reverse())).toEqual(getExtraColumnFields(columns));
    });

    it('ignores the columns that cannot be loaded', () => {
      expect(getExtraColumnFields(['name', 'malware_types'])).toEqual([]);
    });
  });

  describe('chunkIds', () => {
    it('splits the ids in groups of the given size', () => {
      expect(chunkIds(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
    });

    it('gives no group for no id', () => {
      expect(chunkIds([], 25)).toEqual([]);
    });
  });
});
