// インライン Kotlin での境界ケース。
import { describe, expect, it } from 'vitest';
import { extractHunks, type SemanticHunk } from '../src/hunks/extract.js';

async function kt(before: string[] | null, after: string[] | null, path = 'src/main/kotlin/p/A.kt'): Promise<SemanticHunk[]> {
  return extractHunks({ path, before: before === null ? null : before.join('\n') + '\n', after: after === null ? null : after.join('\n') + '\n' });
}

describe('extractHunks: 境界ケース', () => {
  it('変更が無ければ空', async () => {
    expect(await kt(['package p', 'class A'], ['package p', 'class A'])).toEqual([]);
  });

  it('ファイル削除は各宣言が削除 hunk になり、lnNew は挿入位置（1）を指す', async () => {
    const hunks = await kt(['package p', '', 'class A', 'fun b() = 1'], null);
    expect(hunks.map((h) => [h.symbolFqName, h.lnOld, h.lnNew, h.lines])).toEqual([
      ['src/main/kotlin/p/A.kt', 1, 1, ['-package p']],
      ['p.A', 3, 1, ['-class A']],
      ['p.b', 4, 1, ['-fun b() = 1']],
    ]);
  });

  it('関数本体の中だけの変更は、その関数が hunk になる（ローカル宣言には降りない）', async () => {
    const hunks = await kt(
      ['class A {', '    fun f() {', '        fun local() = 1', '        val x = 1', '    }', '}'],
      ['class A {', '    fun f() {', '        fun local() = 2', '        val x = 1', '    }', '}'],
    );
    expect(hunks.map((h) => h.symbolFqName)).toEqual(['A.f']);
  });

  it('トップレベル関数の削除と追加が隣接して1ブロックになる場合は、共通の親が無いのでファイル hunk に格上げする', async () => {
    const hunks = await kt(['package p', '', 'fun old() = 1', 'fun keep() = 0'], ['package p', '', 'fun new() = 2', 'fun keep() = 0']);
    expect(hunks.map((h) => [h.symbolFqName, h.lnOld, h.lnNew, h.lines])).toEqual([['src/main/kotlin/p/A.kt', 3, 3, ['-fun old() = 1', '+fun new() = 2']]]);
  });

  it('import の変更と宣言の追加が同じブロックにあっても、宣言はファイル hunk に巻き込まれない', async () => {
    const hunks = await kt(
      ['package p', '', 'import a.A', '', 'class K'],
      ['package p', '', 'import a.B', 'class New', '', 'class K'],
    );
    expect(hunks.map((h) => [h.symbolFqName, h.lines])).toEqual([
      ['src/main/kotlin/p/A.kt', ['-import a.A', '+import a.B']],
      ['p.New', ['+class New']],
    ]);
  });

  it('オーバーロードは #2 付きの fqName で別 hunk になる', async () => {
    const hunks = await kt(
      ['class M {', '    fun of(a: Int) = a', '    fun of(a: String) = a', '}'],
      ['class M {', '    fun of(a: Int) = a + 1', '    fun of(a: String) = a + "!"', '}'],
    );
    expect(hunks.map((h) => h.symbolFqName)).toEqual(['M.of', 'M.of#2']);
    expect(hunks.map((h) => h.symbol)).toEqual(['of()', 'of()']);
  });

  it('宣言の外の空行だけの変更は hunk を作らない', async () => {
    expect(await kt(['package p', 'class A'], ['package p', '', 'class A'])).toEqual([]);
  });

  it('Kotlin 以外（.md）はファイル単位の hunk で lang は拡張子', async () => {
    const hunks = await kt(['# a'], ['# b'], 'README.md');
    expect(hunks.map((h) => [h.symbolKind, h.lang, h.symbol, h.lines])).toEqual([['file', 'md', 'README.md', ['-# a', '+# b']]]);
  });
});

describe('extractHunks: ファイル hunk の +/- の行が行単位の差分と一致する', () => {
  const short = ['plugins {', '    id("a")', '}', '', 'group = "g"', '', 'dependencies {', '    implementation("x")', '}'];
  const long = ['plugins {', '    id("a")', '    id("b")', '}', '', 'group = "g"', '', 'dependencies {', '    implementation("x")', '    implementation("y")', '}'];
  const between = [' }', ' ', ' group = "g"', ' ', ' dependencies {', '     implementation("x")'];

  it('離れた 2 か所への追加だけなら、間の行は変わらない行のまま', async () => {
    const hunks = await kt(short, long, 'build.gradle.kts');
    expect(hunks.map((h) => [h.symbolKind, h.lnOld, h.lnNew, h.lines])).toEqual([['file', 3, 3, ['+    id("b")', ...between, '+    implementation("y")']]]);
  });

  it('離れた 2 か所の削除だけなら、間の行は変わらない行のまま', async () => {
    const hunks = await kt(long, short, 'build.gradle.kts');
    expect(hunks.map((h) => [h.symbolKind, h.lnOld, h.lnNew, h.lines])).toEqual([['file', 3, 3, ['-    id("b")', ...between, '-    implementation("y")']]]);
  });

  it('旧側は先頭の import だけ、新側は末尾にも import が増えたとき、間の import は変わらない行のまま', async () => {
    const hunks = await kt(
      ['package p', '', 'import a.A', 'import b.B', 'import c.C', '', 'class K'],
      ['package p', '', 'import a.X', 'import b.B', 'import c.C', 'import d.D', '', 'class K'],
    );
    expect(hunks.map((h) => [h.symbolKind, h.lnOld, h.lnNew, h.lines])).toEqual([
      ['file', 3, 3, ['-import a.A', '+import a.X', ' import b.B', ' import c.C', '+import d.D']],
    ]);
  });

  it('旧側は末尾の import だけ、新側は先頭にも import が増えたとき、間の import は変わらない行のまま', async () => {
    const hunks = await kt(
      ['package p', '', 'import b.B', 'import c.C', 'import d.D', '', 'class K'],
      ['package p', '', 'import a.A', 'import b.B', 'import c.C', 'import d.X', '', 'class K'],
    );
    expect(hunks.map((h) => [h.symbolKind, h.lnOld, h.lnNew, h.lines])).toEqual([
      ['file', 3, 3, ['+import a.A', ' import b.B', ' import c.C', '-import d.D', '+import d.X']],
    ]);
  });

  it('消した import と同じ場所に宣言を足したとき、ファイル hunk の lnNew はその場所の先頭を指す', async () => {
    const hunks = await kt(['package p', '', 'import a.A', '', 'fun k() = 0'], ['package p', '', 'class New {', '    val x = 1', '}', '', 'fun k() = 0']);
    expect(hunks.filter((h) => h.symbolKind === 'file').map((h) => [h.lnOld, h.lnNew, h.lines])).toEqual([[3, 3, ['-import a.A']]]);
  });
});

describe('extractHunks: importsOnly（package と import の行だけが変わったファイル hunk）', () => {
  it('import の追加だけなら立つ', async () => {
    const hunks = await kt(['package p', '', 'import a.A', '', 'class K'], ['package p', '', 'import a.A', 'import a.B', '', 'class K']);
    expect(hunks.map((h) => [h.symbolKind, h.importsOnly])).toEqual([['file', true]]);
  });

  it('旧側の import を消して新側の import を足しても立つ。変更の途中の空行も許す', async () => {
    const hunks = await kt(['package p', '', 'import a.A', '', 'import b.B', '', 'class K'], ['package p', '', 'import a.C', 'import b.B', '', 'class K']);
    expect(hunks.map((h) => [h.symbolKind, h.importsOnly])).toEqual([['file', true]]);
  });

  it('新規ファイルの package 行だけでも立つ。宣言の hunk には立たない', async () => {
    const hunks = await kt(null, ['package p', '', 'class K']);
    expect(hunks.map((h) => [h.symbolKind, h.importsOnly])).toEqual([
      ['file', true],
      ['class', undefined],
    ]);
  });

  it('import と同じ hunk にコメントの変更があれば立たない', async () => {
    const hunks = await kt(['package p', '', 'import a.A', '', '// old', '', 'class K'], ['package p', '', 'import a.B', '', '// new', '', 'class K']);
    expect(hunks.map((h) => [h.symbolKind, h.lines, h.importsOnly])).toEqual([
      ['file', ['-import a.A', '+import a.B', ' ', '-// old', '+// new'], undefined],
    ]);
  });

  it('ファイル先頭のアノテーションの変更は import ではないので立たない', async () => {
    const hunks = await kt(['@file:JvmName("A")', 'package p', 'class K'], ['@file:JvmName("B")', 'package p', 'class K']);
    expect(hunks.map((h) => [h.symbolKind, h.importsOnly])).toEqual([['file', undefined]]);
  });

  it('トップレベル関数の置き換えがファイル hunk に格上げされたものには立たない', async () => {
    const hunks = await kt(['package p', '', 'fun old() = 1', 'fun keep() = 0'], ['package p', '', 'fun new() = 2', 'fun keep() = 0']);
    expect(hunks.map((h) => [h.symbolKind, h.importsOnly])).toEqual([['file', undefined]]);
  });

  it('立たないときはフィールドごと無い', async () => {
    const hunks = await kt(['package p', '// a'], ['package p', '// b']);
    expect('importsOnly' in hunks[0]!).toBe(false);
  });

  it('Kotlin 以外のファイルには立たない', async () => {
    const hunks = await kt(['import a'], ['import b'], 'script.py');
    expect(hunks.map((h) => [h.symbolKind, 'importsOnly' in h])).toEqual([['file', false]]);
  });
});
