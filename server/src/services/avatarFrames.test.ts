import { describe, it, expect } from 'vitest';
import {
  AVATAR_FRAMES,
  isValidAvatarFrameId,
  normalizeUnlockedAvatarFrames,
  resolveEffectiveAvatarFrame,
} from './avatarFrames.js';

describe('avatarFrames service', () => {
  it('defines all 14 distinct avatar halo frames including Christmas, Phantom Tide, and Aquarium frames', () => {
    expect(AVATAR_FRAMES).toHaveLength(14);
    const ids = new Set(AVATAR_FRAMES.map((f) => f.id));
    expect(ids.size).toBe(14);
    expect(ids.has('tide_mist')).toBe(true);
    expect(ids.has('ember_flame')).toBe(true);
    expect(ids.has('chrono_orbit')).toBe(true);
    expect(ids.has('void_star')).toBe(true);
    expect(ids.has('omniverse_crown')).toBe(true);
    expect(ids.has('rift_sovereign')).toBe(true);
    expect(ids.has('snow_wreath')).toBe(true);
    expect(ids.has('aurora_antler')).toBe(true);
    expect(ids.has('eternal_night')).toBe(true);
    expect(ids.has('starlit_tree')).toBe(true);
    expect(ids.has('phantom_ripple')).toBe(true);
    expect(ids.has('glaze_prism')).toBe(true);
    expect(ids.has('abyss_eclipse')).toBe(true);
    expect(ids.has('aquarium_glass')).toBe(true);
  });

  it('validates frame ids and normalizes unlocked arrays', () => {
    expect(isValidAvatarFrameId('void_star')).toBe(true);
    expect(isValidAvatarFrameId('unknown_frame')).toBe(false);
    expect(normalizeUnlockedAvatarFrames(['tide_mist', 'tide_mist', 'bad', 'rift_sovereign', 'void_star'])).toEqual([
      'tide_mist',
      'void_star',
    ]);
  });

  it('resolves effective permanent and temporary sovereign frames accurately', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    // Permanent unlocked
    expect(resolveEffectiveAvatarFrame({
      equippedAvatarFrame: 'void_star',
      unlockedAvatarFrames: ['tide_mist', 'void_star'],
      sovereignFrameEndsAt: null,
    }, now)).toBe('void_star');

    // Permanent not unlocked
    expect(resolveEffectiveAvatarFrame({
      equippedAvatarFrame: 'omniverse_crown',
      unlockedAvatarFrames: ['tide_mist'],
      sovereignFrameEndsAt: null,
    }, now)).toBeNull();

    // Temporary sovereign active
    expect(resolveEffectiveAvatarFrame({
      equippedAvatarFrame: 'rift_sovereign',
      unlockedAvatarFrames: [],
      sovereignFrameEndsAt: new Date('2026-12-25T00:00:00Z'),
    }, now)).toBe('rift_sovereign');

    // Temporary sovereign expired
    expect(resolveEffectiveAvatarFrame({
      equippedAvatarFrame: 'rift_sovereign',
      unlockedAvatarFrames: ['tide_mist'],
      sovereignFrameEndsAt: new Date('2026-12-19T23:59:59Z'),
    }, now)).toBeNull();
  });
});
