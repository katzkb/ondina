// 行単位の差分。変更ブロック（旧範囲と新範囲の対）と、hunk 用の統合形式（' ' / '-' / '+'）を作る。
import { diffArrays } from 'diff';

/** 1始まり・両端含む。片側が空なら end = start - 1 で、start は挿入位置を指す */
export interface ChangeBlock {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
}

/** 末尾の改行で空行を作らない行分割 */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function changeBlocks(oldLines: readonly string[], newLines: readonly string[]): ChangeBlock[] {
  const blocks: ChangeBlock[] = [];
  let oldPos = 1;
  let newPos = 1;
  let current: ChangeBlock | undefined;
  for (const part of diffArrays([...oldLines], [...newLines])) {
    const n = part.value.length;
    if (part.removed) {
      current ??= { oldStart: oldPos, oldEnd: oldPos - 1, newStart: newPos, newEnd: newPos - 1 };
      current.oldEnd += n;
      oldPos += n;
    } else if (part.added) {
      current ??= { oldStart: oldPos, oldEnd: oldPos - 1, newStart: newPos, newEnd: newPos - 1 };
      current.newEnd += n;
      newPos += n;
    } else {
      if (current !== undefined) blocks.push(current);
      current = undefined;
      oldPos += n;
      newPos += n;
    }
  }
  if (current !== undefined) blocks.push(current);
  return blocks;
}

/**
 * 指定した行を全部含む、旧側と新側で同じ区間を指す範囲。変わらない行は反対側の同じ行に写す。
 * 変更ブロックの中の行は反対側に決まった相手が無いので、範囲の端のブロックでは指定した行だけを含める
 */
export function alignedRange(blocks: readonly ChangeBlock[], lines: { old: readonly number[]; new: readonly number[] }): ChangeBlock | undefined {
  const flipped = blocks.map(flip);
  const spans = [...lines.old.map((l) => spanOfOldLine(blocks, l)), ...lines.new.map((l) => flip(spanOfOldLine(flipped, l)))];
  if (spans.length === 0) return undefined;
  const oldEnd = Math.max(...spans.map((s) => s.oldEnd));
  const newEnd = Math.max(...spans.map((s) => s.newEnd));
  // 片側に指定した行が無いと裏返しの範囲のまま残るので、空の範囲（start = end + 1、挿入位置）に直す
  return {
    oldStart: Math.min(oldEnd + 1, ...spans.map((s) => s.oldStart)),
    oldEnd,
    newStart: Math.min(newEnd + 1, ...spans.map((s) => s.newStart)),
    newEnd,
  };
}

/** 変更ブロックの中の行なら、新側は「ブロックの後ろから前まで」の裏返しの範囲。ほかの行と min / max を取ると、新側の行を足さない */
function spanOfOldLine(blocks: readonly ChangeBlock[], line: number): ChangeBlock {
  const block = blocks.find((b) => b.oldStart <= line && line <= b.oldEnd);
  if (block !== undefined) return { oldStart: line, oldEnd: line, newStart: block.newEnd + 1, newEnd: block.newStart - 1 };
  const previous = blocks.filter((b) => b.oldEnd < line).at(-1);
  const newLine = previous === undefined ? line : line - previous.oldEnd + previous.newEnd;
  return { oldStart: line, oldEnd: line, newStart: newLine, newEnd: newLine };
}

function flip(b: ChangeBlock): ChangeBlock {
  return { oldStart: b.newStart, oldEnd: b.newEnd, newStart: b.oldStart, newEnd: b.oldEnd };
}

/** alignedRange の範囲の統合形式。差分を取り直さず、変更ブロックの行だけを '-' / '+' にする */
export function unifiedRange(oldLines: readonly string[], newLines: readonly string[], blocks: readonly ChangeBlock[], range: ChangeBlock): string[] {
  const out: string[] = [];
  const push = (prefix: string, lines: readonly string[], start: number, end: number): void => {
    for (let l = start; l <= end; l++) out.push(prefix + lines[l - 1]!);
  };
  let next = range.oldStart;
  for (const b of blocks) {
    if (b.oldEnd < range.oldStart && b.newEnd < range.newStart) continue;
    if (b.oldStart > range.oldEnd && b.newStart > range.newEnd) break;
    push(' ', oldLines, next, b.oldStart - 1);
    push('-', oldLines, Math.max(b.oldStart, range.oldStart), Math.min(b.oldEnd, range.oldEnd));
    push('+', newLines, Math.max(b.newStart, range.newStart), Math.min(b.newEnd, range.newEnd));
    next = b.oldEnd + 1;
  }
  push(' ', oldLines, next, range.oldEnd);
  return out;
}

/** 設計書 4章 `Hunk.lines`: 1文字目が ' ' | '+' | '-' の統合形式 */
export function unifiedLines(oldLines: readonly string[], newLines: readonly string[]): string[] {
  const out: string[] = [];
  for (const part of diffArrays([...oldLines], [...newLines])) {
    const prefix = part.removed ? '-' : part.added ? '+' : ' ';
    for (const line of part.value) out.push(prefix + line);
  }
  return out;
}
