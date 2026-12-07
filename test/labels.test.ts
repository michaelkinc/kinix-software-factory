import { describe, expect, it } from './expect.ts';
import { applyLabelChange, parseLabel, taxonomy, todoReadiness } from '../src/core/labels.ts';

const AREAS = ['backend', 'frontend'];

describe('labels', () => {
  it('accepts the taxonomy and rejects anything else', () => {
    expect(parseLabel('type:feature', AREAS)).toMatchObject({ group: 'type', value: 'feature' });
    expect(parseLabel('released:v0.2.0', AREAS)).toEqual({ name: 'released:v0.2.0' });
    expect(() => parseLabel('type:spike', AREAS)).toThrow(/not a valid type/);
    expect(() => parseLabel('area:mobile', AREAS)).toThrow(/Unknown area/);
    expect(() => parseLabel('wontfix', AREAS)).toThrow(/Unknown label/);
    expect(() => parseLabel('colour:red', AREAS)).toThrow(/Unknown label group/);
  });

  it('replaces exclusive groups instead of stacking them', () => {
    expect(applyLabelChange(['size:S', 'area:backend'], { add: ['size:L', 'area:frontend'] }, { areas: AREAS })).toEqual([
      'area:backend',
      'area:frontend',
      'size:L',
    ]);
  });

  it('release-blocker forces P0', () => {
    expect(applyLabelChange(['priority:P2'], { add: ['release-blocker'] }, { areas: AREAS })).toEqual(['priority:P0', 'release-blocker']);
  });

  it('agents cannot set risk or the kill switch', () => {
    expect(() => applyLabelChange([], { add: ['risk:low'] }, { areas: AREAS })).toThrow(/risk scorer/);
    expect(applyLabelChange(['risk:low'], { add: ['risk:high'] }, { areas: AREAS, allowRisk: true })).toEqual(['risk:high']);
    expect(() => applyLabelChange([], { add: ['ksf:stop'] }, { areas: AREAS })).toThrow(/human-only/);
  });

  it('todo readiness lists missing groups', () => {
    expect(todoReadiness(['type:feature', 'area:backend'], AREAS)).toEqual(['missing size:* label', 'missing priority:* label', 'missing source:* label']);
    expect(todoReadiness(['type:bug', 'area:backend', 'size:S', 'priority:P1', 'source:human'], AREAS)).toEqual([]);
  });

  it('taxonomy contains areas and flags', () => {
    const t = taxonomy(AREAS);
    expect(t).toContain('area:frontend');
    expect(t).toContain('release-blocker');
    expect(t).not.toContain('type:spike');
  });
});
