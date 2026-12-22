import { describe, expect, it } from 'vitest';
import {
  factsInTitle,
  isBackingTrackTitle,
  keyInTitle,
  nameInTitle,
  stylesInTitle,
} from '../../../../scripts/jamTrackTitles';

/** The title reader behind `pnpm jam-tracks`. It lives in scripts/, which has no
    test runner of its own; the titles below are real ones. */
describe('jam track titles', () => {
  it('reads name, styles and key off the usual title', () => {
    expect(factsInTitle('Soulful Blues Groove Guitar Backing Track Jam in A Minor')).toEqual({
      name: 'Soulful Blues Groove',
      styles: ['blues', 'soul', 'groove'],
      key: 'Am',
    });
    expect(factsInTitle('Wild Majestic Metal | Guitar Backing Track Jam in E Minor')).toEqual({
      name: 'Wild Majestic Metal',
      styles: ['metal'],
      key: 'Em',
    });
  });

  it('reads every way a key is written', () => {
    const keys = {
      'X Guitar Backing Track Jam in Dm': 'Dm',
      'X Guitar Backing Track Jam in C#m': 'C#m',
      'X Guitar Backing Track in F#m': 'F#m',
      'X Backing Track in A#m': 'A#m',
      'X Guitar Backing Track Jam in Bbm': 'Bbm',
      'X Guitar Backing Track Jam in Bb Minor': 'Bbm',
      'X Guitar Backing Track Jam in B minor': 'Bm',
      'X Guitar Backing Track Jam in Bb': 'Bb',
      'X Guitar Backing Track Jam in G #': 'G#',
      'X Guitar Backing Track in E Major': 'E',
      'X Guitar Backing Track Jam in B Dorian': 'B dorian',
      'X Guitar Backing Track Jam in A Minor | RevivalDRIVE Compact': 'Am',
      'X Guitar Backing Track Jam in G Minor (ft. Tommy Emmanuel)': 'Gm',
    };
    for (const [title, key] of Object.entries(keys)) expect(keyInTitle(title), title).toBe(key);
  });

  it('gives no key rather than guess one', () => {
    expect(keyInTitle('Ultimate Groovy Guitar Backing Track Collection (Part 2)')).toBeUndefined();
    expect(keyInTitle('X Backing Track in Standard Tuning')).toBeUndefined();
    expect(keyInTitle('Lost in Elysium Guitar Backing Track')).toBeUndefined();
    expect(keyInTitle('Made in Abbey Road')).toBeUndefined();
  });

  it('names a compound style once', () => {
    expect(stylesInTitle('Dirty Blues Rock')).toEqual(['blues-rock']);
    expect(stylesInTitle('Bluesy Hard Rock')).toEqual(['blues-rock', 'hard-rock']);
    expect(stylesInTitle('Epic Cinematic Rock Ballad')).toEqual(['rock', 'cinematic', 'ballad']);
    expect(stylesInTitle('Golden Hour')).toEqual([]);
  });

  it('keeps a credit, and the whole title of a collection', () => {
    expect(
      nameInTitle('Dirty Blues Rock | Guitar Backing Track Jam in G Minor (ft. Tommy Emmanuel)'),
    ).toBe('Dirty Blues Rock (ft. Tommy Emmanuel)');
    expect(nameInTitle('Dreamy Uplifting Rock Ballad - Guitar Backing Track in G')).toBe(
      'Dreamy Uplifting Rock Ballad',
    );
    expect(
      nameInTitle('Ultimate Groovy Guitar Backing Track Collection (Part 2) | Groove Series'),
    ).toBe('Ultimate Groovy Guitar Backing Track Collection (Part 2) | Groove Series');
  });

  it('tells a track to play over from somebody playing', () => {
    expect(isBackingTrackTitle('Letting Go Guitar Backing Track Jam in E Minor')).toBe(true);
    expect(isBackingTrackTitle('Letting Go | Guitar SOLO')).toBe(false);
    expect(isBackingTrackTitle("My New Guitar! She's a beauty...")).toBe(false);
  });
});
