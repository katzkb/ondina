import { describe, expect, it } from 'vitest';
import { centerShift } from '../src/map/zoom.js';

// 枠は 100〜500（真ん中 300）
describe('centerShift', () => {
  it('全部見えていれば動かさない。端にちょうど付いていても見えている', () => {
    expect(centerShift(100, 500, 200, 300)).toBe(0);
    expect(centerShift(100, 500, 100, 200)).toBe(0);
    expect(centerShift(100, 500, 400, 500)).toBe(0);
  });

  it('はみ出していれば、箱の真ん中を枠の真ん中へ', () => {
    expect(centerShift(100, 500, 450, 550)).toBe(200);
    expect(centerShift(100, 500, 0, 100)).toBe(-250);
  });

  it('枠より大きい箱も真ん中どうしを合わせる。もう合っていれば動かない', () => {
    expect(centerShift(100, 500, 100, 700)).toBe(100);
    expect(centerShift(100, 500, 0, 600)).toBe(0);
  });
});
