import { describe, expect, it } from 'vitest';
import {
  bpmInDescription,
  bpmInTitle,
  factsOf,
  isBackingTrackTitle,
  keyInDescription,
  keyInTitle,
  nameInTitle,
  stylesInTitle,
} from '../../../../scripts/jamTrackTitles';

/** The title reader behind `pnpm jam-tracks`. It lives in scripts/, which has no
    test runner of its own; the titles below are real ones. */
describe('jam track titles', () => {
  it('reads name, styles and key off the usual title', () => {
    expect(factsOf('Soulful Blues Groove Guitar Backing Track Jam in A Minor')).toEqual({
      name: 'Soulful Blues Groove',
      styles: ['blues', 'soul', 'groove'],
      key: 'Am',
    });
    expect(factsOf('Wild Majestic Metal | Guitar Backing Track Jam in E Minor')).toEqual({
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
    ).toBe('Ultimate Groovy Guitar Backing Track Collection (Part 2), Groove Series');
  });

  it('tells a track to play over from somebody playing', () => {
    expect(isBackingTrackTitle('Letting Go Guitar Backing Track Jam in E Minor')).toBe(true);
    expect(isBackingTrackTitle('Letting Go | Guitar SOLO')).toBe(false);
    expect(isBackingTrackTitle("My New Guitar! She's a beauty...")).toBe(false);
  });

  it('reads the other ways a key is written', () => {
    const keys = {
      'Jazz Blues Backing Track (Am) - Quist': 'Am',
      'Dusty Funk Guitar Backing Track (E)': 'E',
      'E Dorian Jam | Sexy Guitar Backing Track': 'E dorian',
      'Phrygian Blues Jam | Sexy Guitar Backing Track (A)': 'A phrygian',
      'E Harmonic Minor Scale - Groovy Jam Track': 'Em',
      'Vintage Soul Guitar Backing Track - G Minor': 'Gm',
      'Fast F Blues (Jazz/Swing feel) 240 bpm : Backing Track': 'F',
      '3/4 Gm - Rock Backing Track': 'Gm',
      'Blues shuffle en Mi (110 bpm) : Backing track': 'E',
      'Blues mineur lent en Si NO BASS (Bm Em G7 F#7) : Backing Track': 'Bm',
      'Autumn Leaves (no piano, E minor) - Backing track / Play-along': 'Em',
    };
    for (const [title, key] of Object.entries(keys)) expect(keyInTitle(title), title).toBe(key);
    expect(keyInDescription('Play along.\n\nKey: Eb\nTempo: 190 bpm')).toBe('Eb');
    expect(keyInDescription('Key = A minor (A dorian mode)')).toBe('Am');
    expect(keyInDescription('The key: practice')).toBeUndefined();
  });

  it('takes a chord, a progression or an article for what it is', () => {
    for (const title of [
      'Am B7 E7 Am (180 bpm) - Gypsy jazz Waltz Backing track',
      'Fm7 (jazz/swing) 150 bpm : Backing Track (bass/drums)',
      'A Night in Tunisia (Latin/Swing feel) 140 bpm : Backing Track',
      'A Blues Backing Track',
      '2-5-1 Jazz Practice Backing Track - All 12 Keys in 30 Minutes!',
    ])
      expect(keyInTitle(title), title).toBeUndefined();
  });

  it('reads one tempo, and none where there are two', () => {
    expect(bpmInTitle('Blue Bossa (150bpm) : Backing track')).toBe(150);
    expect(bpmInTitle('F7 - 120 bpm (Jazz/Swing feel) : Backing Track')).toBe(120);
    expect(bpmInTitle('When Day Is Done (115 to 230 bpm) : Backing track')).toBeUndefined();
    expect(bpmInDescription('Key = G\nTempo = 62,5 BPM')).toBe(63);
    expect(bpmInDescription('Tempo = 75 BPM (150 BPM)')).toBe(75);
    expect(bpmInDescription('try it at 90 bpm')).toBeUndefined();
  });

  it('names a tune without what the row shows elsewhere', () => {
    const names = {
      'Webster _ NO BASS (170 bpm) - Gypsy jazz Backing track / Jazz manouche': 'Webster (no bass)',
      'The Autumn Leaves - BASS_DRUMS (Jazz/Swing feel) 110 bpm : Backing Track':
        'The Autumn Leaves (bass/drums)',
      'Autumn Leaves (no piano, E minor) - Backing track / Play-along': 'Autumn Leaves (no piano)',
      'Blues Shuffle in G : Backing Track': 'Blues Shuffle',
      '2-5-1 Medium Swing Jazz Practice Backing Track (C Major) - Quist': '2-5-1 Medium Swing Jazz',
      'Texas Blues Jam | Flamin’ Hot Guitar Backing Track (E)': 'Texas Blues Jam, Flamin’ Hot',
      'A Minor Guitar Backing Track Jam': 'A Minor',
      '♫ Groovy Jazz & Blues Backing Track in F ♫': 'Groovy Jazz & Blues',
    };
    for (const [title, name] of Object.entries(names)) expect(factsOf(title).name).toBe(name);
  });

  it('knows a performance, a talk and an album apart', () => {
    expect(isBackingTrackTitle('All of Me (jazz manouche) + Free TAB + Backing Track')).toBe(false);
    expect(isBackingTrackTitle("10 Years of Guitar Jam Tracks...WHAT'S NEXT?")).toBe(false);
    expect(isBackingTrackTitle('Into The Blues, Vol. 2 - 10 Top Blues Backing Tracks')).toBe(true);
    expect(isBackingTrackTitle('Beatrice - Backing track / Play-along')).toBe(true);
  });

  it('hears jazz in a swing feel, not in a band’s name', () => {
    expect(stylesInTitle('Satin Doll (swing 140 bpm)')).toEqual(['jazz']);
    expect(stylesInTitle('slow Rock (Sultans of swing)')).toEqual(['rock']);
    expect(stylesInTitle('Tears - Gypsy jazz Backing track / Jazz manouche')).toEqual([
      'gypsy-jazz',
    ]);
    expect(stylesInTitle('Wave : Bossa/Jazz Backing Track')).toEqual(['bossa']);
  });
});
