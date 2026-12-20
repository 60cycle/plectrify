import { describe, expect, it } from 'vitest';
import { decodeModuleLevels } from './moduleLevels';

describe('decodeModuleLevels', () => {
  it('files each reading under the module it names', () => {
    expect(decodeModuleLevels('m-1,0.5000,0;m-2,1.2000,1')).toEqual({
      'm-1': { peak: 0.5, clipped: false },
      'm-2': { peak: 1.2, clipped: true },
    });
  });

  it('reads an empty rack as no levels, and junk as nothing', () => {
    expect(decodeModuleLevels('')).toEqual({});
    expect(decodeModuleLevels(undefined)).toBeNull();
    expect(decodeModuleLevels('broken;m-1,nan,0')).toEqual({ 'm-1': { peak: 0, clipped: false } });
  });
});
