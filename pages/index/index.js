// pages/index/index.js
// 国标麻将算番器（由 桌面版算番核心 mahjong_core.py 移植为纯 JS）
//
// 牌张编码（与桌面版一致）：
//   0..8   B1..B9   筒
//   9..17  T1..T9   索
//   18..26 W1..W9   万
//   27..30 F1..F4   东南西北
//   31..33 J1..J3   中发白
//
// 移植说明：
//   * 暗手牌用「枚举全部分解」的方式匹配（面子/将），并额外处理七对、十三幺、
//     全不靠、七星不靠、组合龙这些非标准牌型；
//   * 每种分解各算一遍番种，取「就高不就低」的最高总番；
//   * 番种的「不计」排除表沿用规则 JSON + 《问答》补充项。

/* ============================ 牌编码 ============================ */

const CN_NUM = '一二三四五六七八九';
const SUIT_CN = ['筒', '索', '万'];
const HONOR_CN = ['东', '南', '西', '北', '中', '发', '白'];

const HONOR_IDS = [27, 28, 29, 30, 31, 32, 33];
const ALL_HONOR_SET = new Set(HONOR_IDS);
const WIND_IDS = [27, 28, 29, 30];
const DRAGON_IDS = [31, 32, 33];

const TILE_CODES = [];
for (let i = 1; i <= 9; i++) TILE_CODES.push('B' + i);
for (let i = 1; i <= 9; i++) TILE_CODES.push('T' + i);
for (let i = 1; i <= 9; i++) TILE_CODES.push('W' + i);
for (let i = 1; i <= 4; i++) TILE_CODES.push('F' + i);
for (let i = 1; i <= 3; i++) TILE_CODES.push('J' + i);

// 绿一色：二三四六八索 + 发
const GREEN_TILES = new Set([10, 11, 12, 14, 16, 32]);
// 推不倒：1234589筒、245689索、白板
const PUSHABLE_TILES = new Set([0, 1, 2, 3, 4, 7, 8, 10, 12, 13, 14, 16, 17, 33]);
// 十三幺
const THIRTEEN_IDS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

const WIND_NAME_TO_ID = { 东: 27, 南: 28, 西: 29, 北: 30 };

function suitOf(tid) {
  if (tid < 27) return Math.floor(tid / 9);
  return tid < 31 ? 3 : 4;
}

function numOf(tid) {
  if (tid < 27) return (tid % 9) + 1;
  if (tid < 31) return tid - 26;
  return tid - 30;
}

function isSuit(tid) {
  return tid < 27;
}

function isHonor(tid) {
  return tid >= 27;
}

function codeOf(tid) {
  return TILE_CODES[tid];
}

function nameOf(tid) {
  if (tid < 27) return CN_NUM[numOf(tid) - 1] + SUIT_CN[suitOf(tid)];
  return HONOR_CN[tid - 27];
}

function countsOf(tiles) {
  const c = new Array(34).fill(0);
  for (let i = 0; i < tiles.length; i++) c[tiles[i]] += 1;
  return c;
}

function sumCounts(c) {
  let s = 0;
  for (let i = 0; i < c.length; i++) s += c[i];
  return s;
}

function isTerminalOrHonor(tid) {
  if (isHonor(tid)) return true;
  const n = numOf(tid);
  return n === 1 || n === 9;
}

/* ============================ 数据结构 ============================ */

function makeSet(kind, tiles, concealed) {
  return { kind: kind, tiles: tiles.slice(), concealed: !!concealed };
}

function makeMeld(kind, tiles, concealed) {
  return { kind: kind, tiles: tiles.slice(), concealed: !!concealed };
}

function setTile(s) {
  return s.tiles[0];
}

function isSetTriplet(s) {
  return s.kind === 'pong' || s.kind === 'kong';
}

function isSetKong(s) {
  return s.kind === 'kong';
}

function isSetExposed(s) {
  // 暗杠仍算「暗」，不影响门前清
  return !s.concealed;
}

function isMeldExposed(m) {
  return !(m.kind === 'kong' && m.concealed);
}

/* ============================ 分解算法 ============================ */

function walkCollect(c, out, need) {
  if (need === 0) {
    if (sumCounts(c) === 0) out.push({ sets: [], pair: -1 });
    return;
  }
  const walk = (c2, start, sets, n) => {
    if (n === 0) {
      if (sumCounts(c2) === 0) out.push({ sets: sets.slice(), pair: -1 });
      return;
    }
    let i = start;
    while (i < 34 && c2[i] === 0) i += 1;
    if (i >= 34) return;
    if (c2[i] >= 3) {
      c2[i] -= 3;
      sets.push(makeSet('pong', [i, i, i], true));
      walk(c2, i, sets, n - 1);
      sets.pop();
      c2[i] += 3;
    }
    if (isSuit(i) && numOf(i) <= 7 && c2[i + 1] && c2[i + 2]) {
      c2[i] -= 1;
      c2[i + 1] -= 1;
      c2[i + 2] -= 1;
      sets.push(makeSet('chi', [i, i + 1, i + 2], true));
      walk(c2, i, sets, n - 1);
      sets.pop();
      c2[i] += 1;
      c2[i + 1] += 1;
      c2[i + 2] += 1;
    }
  };
  walk(c.slice(), 0, [], need);
}

function standardSplits(counts, needSets) {
  const out = [];
  if (needSets < 0 || sumCounts(counts) !== needSets * 3 + 2) return out;
  for (let p = 0; p < 34; p++) {
    if (counts[p] < 2) continue;
    const c = counts.slice();
    c[p] -= 2;
    const tmp = [];
    walkCollect(c, tmp, needSets);
    for (let i = 0; i < tmp.length; i++) out.push({ sets: tmp[i].sets, pair: p });
  }
  return out;
}

const PERMS3 = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2],
  [1, 2, 0], [2, 0, 1], [2, 1, 0]
];

// 组合龙 9 张牌的 6 种合法取法（花色与 147/258/369 的对应不能错位）
function buildLongPatterns() {
  const pats = [];
  for (let pi = 0; pi < PERMS3.length; pi++) {
    const perm = PERMS3[pi];
    const pat = [];
    for (let k = 0; k < 3; k++) {
      const suit = perm.indexOf(k);
      const offs = [0, 3, 6];
      for (let oi = 0; oi < offs.length; oi++) pat.push(suit * 9 + k + offs[oi]);
    }
    pats.push(pat);
  }
  const seen = new Set();
  const uniq = [];
  for (let i = 0; i < pats.length; i++) {
    const sorted = pats[i].slice().sort((a, b) => a - b);
    const key = sorted.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      uniq.push(sorted);
    }
  }
  return uniq;
}

const LONG_PATTERNS = buildLongPatterns();

function isBuKao(counts) {
  const used = [];
  for (let i = 0; i < 34; i++) if (counts[i]) used.push(i);
  if (used.length !== 14) return false;
  for (let i = 0; i < used.length; i++) if (counts[used[i]] !== 1) return false;
  const numbered = used.filter((t) => isSuit(t));
  const honors = used.filter((t) => isHonor(t));
  for (let i = 0; i < honors.length; i++) if (!ALL_HONOR_SET.has(honors[i])) return false;
  for (let pi = 0; pi < PERMS3.length; pi++) {
    const cols = PERMS3[pi];
    let ok = true;
    for (let i = 0; i < numbered.length; i++) {
      const t = numbered[i];
      if ((numOf(t) - 1) % 3 !== cols[suitOf(t)]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * 枚举暗手牌的全部分解方式
 * 返回 [{ sets, pair, tag, longDragon, lianQi }]
 */
function decompositions(concealed, melds) {
  const counts = countsOf(concealed);
  const m = melds.length;
  const need = 4 - m;
  const res = [];

  if (need >= 0 && sumCounts(counts) === need * 3 + 2) {
    const splits = standardSplits(counts, need);
    for (let i = 0; i < splits.length; i++) {
      res.push({
        sets: melds.concat(splits[i].sets),
        pair: splits[i].pair,
        tag: '',
        longDragon: false,
        lianQi: false
      });
    }
  }

  // 组合龙（占 3 个面子，这 9 张牌本身不成顺子）
  if (need >= 3 && sumCounts(counts) === need * 3 + 2) {
    for (let pi = 0; pi < LONG_PATTERNS.length; pi++) {
      const pat = LONG_PATTERNS[pi];
      let ok = true;
      for (let i = 0; i < pat.length; i++) if (counts[pat[i]] < 1) { ok = false; break; }
      if (!ok) continue;
      const c = counts.slice();
      for (let i = 0; i < pat.length; i++) c[pat[i]] -= 1;
      const longSets = [
        makeSet('long', pat.slice(0, 3).sort((a, b) => a - b), true),
        makeSet('long', pat.slice(3, 6).sort((a, b) => a - b), true),
        makeSet('long', pat.slice(6, 9).sort((a, b) => a - b), true)
      ];
      const splits = standardSplits(c, need - 3);
      for (let i = 0; i < splits.length; i++) {
        res.push({
          sets: melds.concat(longSets).concat(splits[i].sets),
          pair: splits[i].pair,
          tag: '',
          longDragon: true,
          lianQi: false
        });
      }
    }
  }

  // 特殊牌型：只有门前（无副露）才可能
  if (m === 0 && sumCounts(counts) === 14) {
    // 七对（国标口径：4 张相同的牌算两对）
    let seven = true;
    for (let i = 0; i < 34; i++) {
      if (!(counts[i] === 0 || counts[i] === 2 || counts[i] === 4)) { seven = false; break; }
    }
    if (seven) {
      let pairs = 0;
      for (let i = 0; i < 34; i++) pairs += Math.floor(counts[i] / 2);
      if (pairs === 7) {
        const kinds = [];
        for (let i = 0; i < 34; i++) if (counts[i] === 2) kinds.push(i);
        const lian = kinds.length === 7
          && isSuit(kinds[0])
          && suitOf(kinds[6]) === suitOf(kinds[0])
          && numOf(kinds[6]) - numOf(kinds[0]) === 6;
        res.push({
          sets: [],
          pair: -1,
          tag: lian ? '连七对' : '七对',
          longDragon: false,
          lianQi: lian
        });
      }
    }

    // 十三幺
    const need13 = [0, 8, 9, 17, 18, 26].concat(HONOR_IDS);
    let ok13 = true;
    let sum13 = 0;
    for (let i = 0; i < need13.length; i++) {
      const t = need13[i];
      sum13 += counts[t];
      if (counts[t] < 1 || counts[t] > 2) { ok13 = false; break; }
    }
    if (ok13 && sum13 === 14) {
      res.push({ sets: [], pair: -1, tag: '十三幺', longDragon: false, lianQi: false });
    }

    // 全不靠 / 七星不靠
    if (isBuKao(counts)) {
      const hasSeven = HONOR_IDS.every((i) => counts[i] === 1);
      res.push({
        sets: [],
        pair: -1,
        tag: hasSeven ? '七星不靠' : '全不靠',
        longDragon: false,
        lianQi: false
      });
    }
  }

  return res;
}

/* ==================== 快速和牌判定（听牌用） ==================== */

function splitOk(c, need) {
  if (need === 0) return sumCounts(c) === 0;
  let i = 0;
  while (i < 34 && !c[i]) i += 1;
  if (i >= 34) return false;
  if (c[i] >= 3) {
    c[i] -= 3;
    const ok = splitOk(c, need - 1);
    c[i] += 3;
    if (ok) return true;
  }
  if (isSuit(i) && numOf(i) <= 7 && c[i + 1] && c[i + 2]) {
    c[i] -= 1;
    c[i + 1] -= 1;
    c[i + 2] -= 1;
    const ok = splitOk(c, need - 1);
    c[i] += 1;
    c[i + 1] += 1;
    c[i + 2] += 1;
    if (ok) return true;
  }
  return false;
}

function shapeWin(counts, need) {
  if (sumCounts(counts) !== need * 3 + 2) return false;
  for (let p = 0; p < 34; p++) {
    if (counts[p] < 2) continue;
    const c = counts.slice();
    c[p] -= 2;
    if (splitOk(c, need)) return true;
  }
  return false;
}

function specialWinQuick(counts) {
  if (sumCounts(counts) !== 14) return false;
  let pairsOk = true;
  let pairs = 0;
  for (let i = 0; i < 34; i++) {
    if (!(counts[i] === 0 || counts[i] === 2 || counts[i] === 4)) { pairsOk = false; break; }
    pairs += Math.floor(counts[i] / 2);
  }
  if (pairsOk && pairs === 7) return true;
  let sum13 = 0;
  for (let i = 0; i < THIRTEEN_IDS.length; i++) {
    const t = THIRTEEN_IDS[i];
    if (counts[t] < 1) return false;
    sum13 += counts[t];
  }
  if (sum13 === 14) return true;
  return isBuKao(counts);
}

function longDragonWin(counts) {
  if (sumCounts(counts) !== 14) return false;
  for (let pi = 0; pi < LONG_PATTERNS.length; pi++) {
    const pat = LONG_PATTERNS[pi];
    let ok = true;
    for (let i = 0; i < pat.length; i++) if (counts[pat[i]] < 1) { ok = false; break; }
    if (!ok) continue;
    const c = counts.slice();
    for (let i = 0; i < pat.length; i++) c[pat[i]] -= 1;
    if (shapeWin(c, 1)) return true;
  }
  return false;
}

/* ============================ 判定上下文 ============================ */

class Ctx {
  constructor(d, melds, concealedCounts, allCounts, winTile, opts, singleWait) {
    this.d = d;
    this.melds = melds;
    this.concealedCounts = concealedCounts;
    this.allCounts = allCounts;
    this.winTile = winTile;
    this.opts = opts;
    this.singleWait = !!singleWait;
  }

  get sets() { return this.d.sets; }
  get pair() { return this.d.pair; }
  get tag() { return this.d.tag; }
  get special() { return !!this.d.tag; }

  get tiles() {
    const out = [];
    for (let i = 0; i < 34; i++) {
      for (let k = 0; k < this.allCounts[i]; k++) out.push(i);
    }
    return out;
  }

  get suitsPresent() {
    const s = new Set();
    for (let i = 0; i < 34; i++) if (this.allCounts[i]) s.add(suitOf(i));
    return s;
  }

  get hasHonor() {
    return HONOR_IDS.some((i) => this.allCounts[i] > 0);
  }

  nSets(kind) {
    return this.sets.filter((s) => s.kind === kind).length;
  }

  get kongCount() {
    return this.sets.filter(isSetKong).length;
  }

  get exposedKongs() {
    return this.sets.filter((s) => isSetKong(s) && !s.concealed).length;
  }

  get concealedKongs() {
    return this.sets.filter((s) => isSetKong(s) && s.concealed).length;
  }

  // 暗刻个数（暗杠计入）；点炮补成的刻子按明刻处理
  get concealedTriplets() {
    let n = 0;
    for (let i = 0; i < this.sets.length; i++) {
      const s = this.sets[i];
      if (!isSetTriplet(s) || !s.concealed) continue;
      if (!isSetKong(s) && !this.opts.tsumo && setTile(s) === this.winTile) continue;
      n += 1;
    }
    return n;
  }

  get noExposed() {
    return this.sets.every((s) => !isSetExposed(s));
  }

  get allSetsExposed() {
    return this.sets.every((s) => isSetExposed(s)) && this.sets.length === 4;
  }

  get allSetsTriplets() {
    return this.sets.length === 4 && this.sets.every(isSetTriplet);
  }

  get allSetsChow() {
    return this.sets.length === 4 && this.sets.every((s) => s.kind === 'chi');
  }

  roundWindId() {
    return WIND_NAME_TO_ID[this.opts.roundWind] || 27;
  }

  seatWindId() {
    return WIND_NAME_TO_ID[this.opts.seatWind] || 27;
  }

  // {(花色, 起始数字): 副数}
  chowGroups() {
    const g = new Map();
    for (let i = 0; i < this.sets.length; i++) {
      const s = this.sets[i];
      if (s.kind !== 'chi') continue;
      const key = suitOf(setTile(s)) + ',' + numOf(setTile(s));
      g.set(key, (g.get(key) || 0) + 1);
    }
    return g;
  }

  // {数字: [花色…]}
  tripletNums() {
    const g = new Map();
    for (let i = 0; i < this.sets.length; i++) {
      const s = this.sets[i];
      if (!isSetTriplet(s) || !isSuit(setTile(s))) continue;
      const n = numOf(setTile(s));
      if (!g.has(n)) g.set(n, []);
      g.get(n).push(suitOf(setTile(s)));
    }
    return g;
  }
}

function makeOpts(o) {
  const src = o || {};
  return {
    tsumo: !!src.tsumo,
    lastTile: !!src.lastTile,
    robKong: !!src.robKong,
    kongBloom: !!src.kongBloom,
    lastDraw: !!src.lastDraw,
    lastDiscard: !!src.lastDiscard,
    roundWind: src.roundWind || '东',
    seatWind: src.seatWind || '东',
    flowers: Math.max(0, parseInt(src.flowers, 10) || 0)
  };
}

/* ============================ 番种判定 ============================ */

function allTilesIn(ctx, allow) {
  for (let i = 0; i < 34; i++) {
    if (ctx.allCounts[i] && !allow.has(i)) return false;
  }
  return true;
}

function sameSuitId(ctx) {
  if (ctx.hasHonor) return -1;
  const s = new Set();
  for (let i = 0; i < 34; i++) if (ctx.allCounts[i]) s.add(suitOf(i));
  if (s.size !== 1) return -1;
  return s.values().next().value;
}

function oneNumberSuitId(ctx) {
  const s = new Set();
  for (let i = 0; i < 34; i++) {
    if (ctx.allCounts[i] && isSuit(i)) s.add(suitOf(i));
  }
  if (s.size !== 1) return -1;
  return s.values().next().value;
}

function numsWithin(ctx, lo, hi) {
  for (let i = 0; i < 34; i++) {
    if (!ctx.allCounts[i]) continue;
    const n = numOf(i);
    if (n < lo || n > hi) return false;
  }
  return true;
}

function stepSeries(nums, count, steps) {
  const s = Array.from(new Set(nums)).sort((a, b) => a - b);
  for (let i = 0; i < s.length; i++) {
    for (let j = 0; j < steps.length; j++) {
      const start = s[i];
      const step = steps[j];
      let ok = true;
      for (let k = 0; k < count; k++) {
        if (s.indexOf(start + step * k) < 0) { ok = false; break; }
      }
      if (ok) return true;
    }
  }
  return false;
}

function fanDaSiXi(ctx) {
  return ctx.allSetsTriplets && WIND_IDS.every((w) => ctx.allCounts[w] >= 3);
}

function fanDaSanYuan(ctx) {
  if (ctx.special) return false;
  return DRAGON_IDS.every((d) => ctx.allCounts[d] >= 3);
}

function fanLvYiSe(ctx) {
  return allTilesIn(ctx, GREEN_TILES);
}

function fanJiuLian(ctx) {
  if (ctx.melds.length || ctx.special) return false;
  const suit = sameSuitId(ctx);
  if (suit < 0) return false;
  const c = [];
  for (let k = 0; k < 9; k++) c.push(ctx.allCounts[suit * 9 + k]);
  if (!(c[0] >= 3 && c[8] >= 3)) return false;
  for (let k = 1; k <= 7; k++) if (c[k] < 1) return false;
  let total = 0;
  for (let k = 0; k < 9; k++) total += c[k];
  return total >= 14;
}

function fanQingYaoJiu(ctx) {
  if (ctx.hasHonor) return false;
  if (!(ctx.tag === '七对' || ctx.tag === '连七对' || ctx.allSetsTriplets)) return false;
  for (let i = 0; i < 34; i++) {
    if (!ctx.allCounts[i]) continue;
    const n = numOf(i);
    if (n !== 1 && n !== 9) return false;
  }
  return true;
}

function fanXiaoSiXi(ctx) {
  const winds3 = WIND_IDS.filter((w) => ctx.allCounts[w] >= 3).length;
  return winds3 >= 3 && WIND_IDS.indexOf(ctx.pair) >= 0;
}

function fanXiaoSanYuan(ctx) {
  const d3 = DRAGON_IDS.filter((d) => ctx.allCounts[d] >= 3).length;
  return d3 >= 2 && DRAGON_IDS.indexOf(ctx.pair) >= 0;
}

function fanZiYiSe(ctx) {
  return allTilesIn(ctx, ALL_HONOR_SET);
}

function fanSiAnKe(ctx) {
  return ctx.allSetsTriplets && ctx.concealedTriplets === 4;
}

function fanSanAnKe(ctx) {
  return ctx.concealedTriplets >= 3;
}

function fanShuangAnKe(ctx) {
  return ctx.concealedTriplets === 2;
}

function fanYiSeShuangLong(ctx) {
  const suit = sameSuitId(ctx);
  if (suit < 0 || ctx.pair < 0) return false;
  if (!isSuit(ctx.pair) || suitOf(ctx.pair) !== suit || numOf(ctx.pair) !== 5) return false;
  if (ctx.sets.length !== 4) return false;
  const need = [1, 7];
  for (let ni = 0; ni < need.length; ni++) {
    let n = 0;
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && suitOf(setTile(s)) === suit && numOf(setTile(s)) === need[ni]) n += 1;
    }
    if (n < 2) return false;
  }
  return true;
}

function fanYiSeSiTongShun(ctx) {
  const vals = Array.from(ctx.chowGroups().values());
  return vals.some((v) => v >= 4);
}

function fanYiSeSanTongShun(ctx) {
  const vals = Array.from(ctx.chowGroups().values());
  return vals.some((v) => v >= 3);
}

function stepKe(ctx, count) {
  for (let si = 0; si < 3; si++) {
    const suit = si;
    const nums = [];
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (isSetTriplet(s) && isSuit(setTile(s)) && suitOf(setTile(s)) === suit) {
        nums.push(numOf(setTile(s)));
      }
    }
    if (nums.length < count) continue;
    nums.sort((a, b) => a - b);
    for (let i = 0; i + count <= nums.length; i++) {
      if (nums[i + count - 1] - nums[i] === count - 1) return true;
    }
    const u = Array.from(new Set(nums)).sort((a, b) => a - b);
    if (u.length >= count) {
      for (let i = 0; i + count <= u.length; i++) {
        if (u[i + count - 1] - u[i] === count - 1) return true;
      }
    }
  }
  return false;
}

function fanYiSeSiJieGao(ctx) {
  return stepKe(ctx, 4);
}

function fanYiSeSanJieGao(ctx) {
  return stepKe(ctx, 3);
}

function stepShun(ctx, count, steps) {
  for (let si = 0; si < 3; si++) {
    const suit = si;
    const nums = [];
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && suitOf(setTile(s)) === suit) nums.push(numOf(setTile(s)));
    }
    if (nums.length >= count && stepSeries(nums, count, steps)) return true;
  }
  return false;
}

function fanYiSeSiBuGao(ctx) {
  return stepShun(ctx, 4, [1, 2]);
}

function fanYiSeSanBuGao(ctx) {
  return stepShun(ctx, 3, [1, 2]);
}

function fanHunYaoJiu(ctx) {
  if (!(ctx.tag === '七对' || ctx.tag === '连七对' || ctx.allSetsTriplets)) return false;
  if (!HONOR_IDS.some((i) => ctx.allCounts[i] > 0)) return false;
  for (let i = 0; i < 34; i++) {
    if (!ctx.allCounts[i]) continue;
    if (!isTerminalOrHonor(i)) return false;
  }
  return true;
}

function fanQuanShuangKe(ctx) {
  if (!ctx.allSetsTriplets || ctx.hasHonor) return false;
  for (let i = 0; i < 34; i++) {
    if (!ctx.allCounts[i]) continue;
    const n = numOf(i);
    if (!(n === 2 || n === 4 || n === 6 || n === 8)) return false;
  }
  return true;
}

function fanQingYiSe(ctx) {
  return sameSuitId(ctx) >= 0;
}

function fanQuanDa(ctx) {
  return !ctx.hasHonor && numsWithin(ctx, 7, 9);
}

function fanQuanZhong(ctx) {
  return !ctx.hasHonor && numsWithin(ctx, 4, 6);
}

function fanQuanXiao(ctx) {
  return !ctx.hasHonor && numsWithin(ctx, 1, 3);
}

function fanQingLong(ctx) {
  for (let si = 0; si < 3; si++) {
    const suit = si;
    const st = new Set();
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && suitOf(setTile(s)) === suit) st.add(numOf(setTile(s)));
    }
    if (st.has(1) && st.has(4) && st.has(7)) return true;
  }
  return false;
}

function fanHuaLong(ctx) {
  const chows = new Set();
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (s.kind === 'chi') chows.add(suitOf(setTile(s)) + ',' + numOf(setTile(s)));
  }
  const perms = [[1, 4, 7], [1, 7, 4], [4, 1, 7], [4, 7, 1], [7, 1, 4], [7, 4, 1]];
  for (let pi = 0; pi < perms.length; pi++) {
    const perm = perms[pi];
    let ok = true;
    for (let suit = 0; suit < 3; suit++) {
      if (!chows.has(suit + ',' + perm[suit])) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

function fanSanSeShuangLong(ctx) {
  if (ctx.pair < 0 || !isSuit(ctx.pair) || numOf(ctx.pair) !== 5) return false;
  const pairSuit = suitOf(ctx.pair);
  const others = [0, 1, 2].filter((s) => s !== pairSuit);
  if (others.length !== 2) return false;
  const chows = new Set();
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (s.kind === 'chi') chows.add(suitOf(setTile(s)) + ',' + numOf(setTile(s)));
  }
  for (let i = 0; i < others.length; i++) {
    for (let k = 0; k < 2; k++) {
      const n = k === 0 ? 1 : 7;
      if (!chows.has(others[i] + ',' + n)) return false;
    }
  }
  return true;
}

function fanQuanDaiWu(ctx) {
  if (ctx.pair < 0 || numOf(ctx.pair) !== 5 || !isSuit(ctx.pair)) return false;
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (s.kind === 'chi') {
      const start = numOf(setTile(s));
      if (!(start <= 5 && 5 <= start + 2)) return false;
    } else {
      if (numOf(setTile(s)) !== 5 || !isSuit(setTile(s))) return false;
    }
  }
  return true;
}

function fanSanTongKe(ctx) {
  const vals = Array.from(ctx.tripletNums().values());
  return vals.some((v) => v.length >= 3);
}

function fanSanFengKe(ctx) {
  let n = 0;
  for (let wi = 0; wi < WIND_IDS.length; wi++) {
    const w = WIND_IDS[wi];
    if (ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === w)) n += 1;
  }
  return n >= 3;
}

function fanTuiBuDao(ctx) {
  return allTilesIn(ctx, PUSHABLE_TILES);
}

function fanSanSeSanTongShun(ctx) {
  for (let n = 1; n <= 7; n++) {
    const suits = new Set();
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && numOf(setTile(s)) === n) suits.add(suitOf(setTile(s)));
    }
    if (suits.size >= 3) return true;
  }
  return false;
}

function fanSanSeSanJieGao(ctx) {
  const per = ctx.tripletNums();
  for (let start = 1; start <= 7; start++) {
    let ok = true;
    for (let k = 0; k < 3; k++) {
      const arr = per.get(start + k);
      if (!arr || !arr.length) { ok = false; break; }
    }
    if (!ok) continue;
    for (let pi = 0; pi < PERMS3.length; pi++) {
      const perm = PERMS3[pi];
      let good = true;
      for (let k = 0; k < 3; k++) {
        const arr = per.get(start + k);
        if (arr.indexOf(perm[k]) < 0) { good = false; break; }
      }
      if (good) return true;
    }
  }
  return false;
}

function fanSanSeSanBuGao(ctx) {
  for (let start = 1; start <= 7; start++) {
    let ok = true;
    for (let k = 0; k < 3; k++) {
      const n = start + k;
      if (!ctx.sets.some((s) => s.kind === 'chi' && numOf(setTile(s)) === n)) { ok = false; break; }
    }
    if (!ok) continue;
    const suits = [];
    for (let k = 0; k < 3; k++) {
      const n = start + k;
      const set = new Set();
      for (let i = 0; i < ctx.sets.length; i++) {
        const s = ctx.sets[i];
        if (s.kind === 'chi' && numOf(setTile(s)) === n) set.add(suitOf(setTile(s)));
      }
      suits.push(Array.from(set));
    }
    for (let a = 0; a < suits[0].length; a++) {
      for (let b = 0; b < suits[1].length; b++) {
        for (let c = 0; c < suits[2].length; c++) {
          if (new Set([suits[0][a], suits[1][b], suits[2][c]]).size === 3) return true;
        }
      }
    }
  }
  return false;
}

function fanPengPengHe(ctx) {
  return ctx.allSetsTriplets;
}

function fanHunYiSe(ctx) {
  return oneNumberSuitId(ctx) >= 0 && ctx.hasHonor;
}

function fanWuMenQi(ctx) {
  const s = ctx.suitsPresent;
  return s.has(0) && s.has(1) && s.has(2) && s.has(3) && s.has(4);
}

function fanQuanQiuRen(ctx) {
  return ctx.allSetsExposed && !ctx.opts.tsumo && ctx.singleWait;
}

function fanShuangAnGang(ctx) {
  return ctx.concealedKongs === 2 && ctx.kongCount === 2;
}

function fanShuangJianKe(ctx) {
  let n = 0;
  for (let di = 0; di < DRAGON_IDS.length; di++) {
    const d = DRAGON_IDS[di];
    if (ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === d)) n += 1;
  }
  return n >= 2;
}

function fanQuanDaiYao(ctx) {
  if (ctx.special || ctx.pair < 0 || !isTerminalOrHonor(ctx.pair)) return false;
  for (let i = 0; i < ctx.sets.length; i++) {
    const tiles = ctx.sets[i].tiles;
    let has = false;
    for (let k = 0; k < tiles.length; k++) if (isTerminalOrHonor(tiles[k])) { has = true; break; }
    if (!has) return false;
  }
  return true;
}

function fanBuQiuRen(ctx) {
  return ctx.noExposed && ctx.opts.tsumo;
}

function fanShuangMingGang(ctx) {
  return ctx.exposedKongs === 2 && ctx.kongCount === 2;
}

function fanJianKe(ctx) {
  return ctx.sets.some((s) => isSetTriplet(s) && DRAGON_IDS.indexOf(setTile(s)) >= 0);
}

function fanQuanFengKe(ctx) {
  return ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === ctx.roundWindId());
}

function fanMenFengKe(ctx) {
  return ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === ctx.seatWindId());
}

function fanMenQianQing(ctx) {
  return ctx.noExposed && !ctx.opts.tsumo;
}

function fanPingHe(ctx) {
  return ctx.allSetsChow && ctx.pair >= 0 && isSuit(ctx.pair);
}

function countSiGuiYi(ctx) {
  if (ctx.special) return 0;
  const kongTiles = new Set();
  for (let i = 0; i < ctx.sets.length; i++) if (isSetKong(ctx.sets[i])) kongTiles.add(setTile(ctx.sets[i]));
  let n = 0;
  for (let i = 0; i < 34; i++) {
    if (ctx.allCounts[i] === 4 && !kongTiles.has(i)) n += 1;
  }
  return n;
}

function fanSiGuiYi(ctx) {
  return countSiGuiYi(ctx) > 0;
}

// 一般高副数（套算一次原则 → n-1）
function countYiBanGao(ctx) {
  if (ctx.special) return 0;
  let n = 0;
  ctx.chowGroups().forEach((v) => { if (v >= 2) n += v - 1; });
  return n;
}

// 喜相逢副数
function countXiXiangFeng(ctx) {
  if (ctx.special) return 0;
  const byStart = new Map();
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (s.kind !== 'chi') continue;
    const n = numOf(setTile(s));
    if (!byStart.has(n)) byStart.set(n, new Set());
    byStart.get(n).add(suitOf(setTile(s)));
  }
  let total = 0;
  byStart.forEach((v) => { if (v.size >= 2) total += v.size - 1; });
  return total;
}

// 连六副数
function countLianLiu(ctx) {
  if (ctx.special) return 0;
  let n = 0;
  for (let si = 0; si < 3; si++) {
    const suit = si;
    const starts = new Set();
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && suitOf(setTile(s)) === suit) starts.add(numOf(setTile(s)));
    }
    const pairs = [1, 2, 3, 4];
    for (let i = 0; i < pairs.length; i++) {
      if (starts.has(pairs[i]) && starts.has(pairs[i] + 3)) n += 1;
    }
  }
  return n;
}

// 老少副副数
function countLaoShaoFu(ctx) {
  if (ctx.special) return 0;
  let n = 0;
  for (let si = 0; si < 3; si++) {
    const suit = si;
    const starts = new Set();
    for (let i = 0; i < ctx.sets.length; i++) {
      const s = ctx.sets[i];
      if (s.kind === 'chi' && suitOf(setTile(s)) === suit) starts.add(numOf(setTile(s)));
    }
    if (starts.has(1) && starts.has(7)) n += 1;
  }
  return n;
}

// 被更高番种「必然并存」覆盖、不再另计幺九刻的牌张
function yaoJiuCovered(ctx) {
  const cov = new Set(DRAGON_IDS);
  if (ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === ctx.roundWindId())) cov.add(ctx.roundWindId());
  if (ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === ctx.seatWindId())) cov.add(ctx.seatWindId());
  const wind3 = WIND_IDS.filter((w) => ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === w)).length;
  if (wind3 >= 3 || allTilesIn(ctx, ALL_HONOR_SET)) {
    for (let i = 0; i < WIND_IDS.length; i++) cov.add(WIND_IDS[i]);
  }
  if (fanHunYaoJiu(ctx)) {
    for (let i = 0; i < 34; i++) if (ctx.allCounts[i]) cov.add(i);
  }
  if (fanJiuLian(ctx)) {
    const suit = sameSuitId(ctx);
    if (suit >= 0) {
      cov.add(suit * 9);
      cov.add(suit * 9 + 8);
    }
  }
  return cov;
}

function countYaoJiuKe(ctx, excluded) {
  if (ctx.special) return 0;
  let n = 0;
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (isSetTriplet(s) && isTerminalOrHonor(setTile(s)) && !excluded.has(setTile(s))) n += 1;
  }
  return n;
}

function countShuangTongKe(ctx) {
  if (ctx.special) return 0;
  let n = 0;
  ctx.tripletNums().forEach((arr) => {
    const u = new Set(arr);
    if (u.size >= 2) n += u.size - 1;
  });
  return n;
}

// 和张以什么方式成和：边张 / 坎张 / 单钓将
function waitShape(ctx) {
  if (ctx.special) return '';
  for (let i = 0; i < ctx.sets.length; i++) {
    const s = ctx.sets[i];
    if (s.kind === 'chi' && s.tiles.indexOf(ctx.winTile) >= 0) {
      const start = numOf(setTile(s));
      const win = numOf(ctx.winTile);
      if (win === start + 1) return '坎张';
      if (start === 1 && win === 3) return '边张';
      if (start === 7 && win === 7) return '边张';
      break;
    }
  }
  if (ctx.pair === ctx.winTile && ctx.allCounts[ctx.winTile] >= 2) return '单钓将';
  return '';
}

/* ============================ 番种汇总 ============================ */

function collectFans(ctx) {
  const f = {};
  const o = ctx.opts;

  const put = (name, value) => {
    if (f[name] === undefined) f[name] = value;
    else f[name] = Math.max(f[name], value);
  };

  // ---------- 特殊牌型 ----------
  if (ctx.tag === '十三幺') put('十三幺', 88);
  else if (ctx.tag === '连七对') put('连七对', 88);
  else if (ctx.tag === '七对') put('七对', 24);
  else if (ctx.tag === '七星不靠') put('七星不靠', 24);
  else if (ctx.tag === '全不靠') put('全不靠', 12);
  if (ctx.d.longDragon && ctx.tag !== '七星不靠') put('组合龙', 12);

  // ---------- 88 番 ----------
  if (fanDaSiXi(ctx)) put('大四喜', 88);
  if (fanDaSanYuan(ctx)) put('大三元', 88);
  if (fanLvYiSe(ctx)) put('绿一色', 88);
  if (fanJiuLian(ctx)) put('九莲宝灯', 88);
  if (ctx.kongCount >= 4) put('四杠', 88);

  // ---------- 64 番 ----------
  if (fanQingYaoJiu(ctx)) put('清幺九', 64);
  if (fanXiaoSiXi(ctx)) put('小四喜', 64);
  if (fanXiaoSanYuan(ctx)) put('小三元', 64);
  if (fanZiYiSe(ctx)) put('字一色', 64);
  if (fanSiAnKe(ctx)) put('四暗刻', 64);
  if (fanYiSeShuangLong(ctx)) put('一色双龙会', 64);

  // ---------- 48 番 ----------
  if (fanYiSeSiTongShun(ctx)) put('一色四同顺', 48);
  if (fanYiSeSiJieGao(ctx)) put('一色四节高', 48);

  // ---------- 32 番 ----------
  if (fanYiSeSiBuGao(ctx)) put('一色四步高', 32);
  if (ctx.kongCount === 3) put('三杠', 32);
  if (fanHunYaoJiu(ctx)) put('混幺九', 32);

  // ---------- 24 番 ----------
  if (fanQuanShuangKe(ctx)) put('全双刻', 24);
  if (fanQingYiSe(ctx)) put('清一色', 24);
  if (fanYiSeSanTongShun(ctx)) put('一色三同顺', 24);
  if (fanYiSeSanJieGao(ctx)) put('一色三节高', 24);
  if (fanQuanDa(ctx)) put('全大', 24);
  if (fanQuanZhong(ctx)) put('全中', 24);
  if (fanQuanXiao(ctx)) put('全小', 24);

  // ---------- 16 番 ----------
  if (fanQingLong(ctx)) put('清龙', 16);
  if (fanSanSeShuangLong(ctx)) put('三色双龙会', 16);
  if (fanYiSeSanBuGao(ctx)) put('一色三步高', 16);
  if (fanQuanDaiWu(ctx)) put('全带五', 16);
  if (fanSanTongKe(ctx)) put('三同刻', 16);
  if (fanSanAnKe(ctx)) put('三暗刻', 16);

  // ---------- 12 番 ----------
  if (!ctx.hasHonor && numsWithin(ctx, 6, 9) && hasNum(ctx, 6)) put('大于五', 12);
  if (!ctx.hasHonor && numsWithin(ctx, 1, 4) && hasNum(ctx, 4)) put('小于五', 12);
  if (fanSanFengKe(ctx)) put('三风刻', 12);

  // ---------- 8 番 ----------
  if (fanHuaLong(ctx)) put('花龙', 8);
  if (fanTuiBuDao(ctx)) put('推不倒', 8);
  if (fanSanSeSanTongShun(ctx)) put('三色三同顺', 8);
  if (fanSanSeSanJieGao(ctx)) put('三色三节高', 8);
  if (o.lastDraw) put('妙手回春', 8);
  if (o.lastDiscard) put('海底捞月', 8);
  if (o.kongBloom) put('杠上开花', 8);
  if (o.robKong) put('抢杠和', 8);

  // ---------- 6 番 ----------
  if (fanPengPengHe(ctx)) put('碰碰和', 6);
  if (fanHunYiSe(ctx)) put('混一色', 6);
  if (fanSanSeSanBuGao(ctx)) put('三色三步高', 6);
  if (fanWuMenQi(ctx)) put('五门齐', 6);
  if (fanQuanQiuRen(ctx)) put('全求人', 6);
  if (fanShuangAnGang(ctx)) put('双暗杠', 6);
  if (fanShuangJianKe(ctx)) put('双箭刻', 6);

  // ---------- 4 番 ----------
  if (fanQuanDaiYao(ctx)) put('全带幺', 4);
  if (fanBuQiuRen(ctx)) put('不求人', 4);
  if (fanShuangMingGang(ctx)) put('双明杠', 4);
  if (o.lastTile) put('和绝张', 4);

  // ---------- 2 番 ----------
  let jianKe = 0;
  for (let di = 0; di < DRAGON_IDS.length; di++) {
    const d = DRAGON_IDS[di];
    if (ctx.sets.some((s) => isSetTriplet(s) && setTile(s) === d)) jianKe += 1;
  }
  if (jianKe === 1) put('箭刻', 2);
  if (fanQuanFengKe(ctx)) put('圈风刻', 2);
  if (fanMenFengKe(ctx)) put('门风刻', 2);
  if (fanMenQianQing(ctx)) put('门前清', 2);
  if (fanPingHe(ctx)) put('平和', 2);

  const nSi = countSiGuiYi(ctx);
  if (nSi) put('四归一', 2 * nSi);

  const nShuangTong = countShuangTongKe(ctx);
  if (nShuangTong && !fanSanTongKe(ctx)) put('双同刻', 2 * nShuangTong);

  if (fanShuangAnKe(ctx)) put('双暗刻', 2);
  if (ctx.concealedKongs === 1 && ctx.kongCount === 1) put('暗杠', 2);
  if (!ctx.hasHonor && !anyTerminal(ctx)) put('断幺', 2);

  // ---------- 1 番 ----------
  const nYbg = countYiBanGao(ctx);
  if (nYbg) put('一般高', nYbg);
  const nXxf = countXiXiangFeng(ctx);
  if (nXxf) put('喜相逢', nXxf);
  const nLl = countLianLiu(ctx);
  if (nLl) put('连六', nLl);
  const nLsf = countLaoShaoFu(ctx);
  if (nLsf) put('老少副', nLsf);

  const excluded = yaoJiuCovered(ctx);
  const nYao = countYaoJiuKe(ctx, excluded);
  if (nYao) put('幺九刻', nYao);

  // 杠（《问答》第 41 条：明杠 1 / 暗杠 2 / 双明杠 4 / 一明一暗 6 / 双暗杠 6）
  const kc = ctx.kongCount;
  const ck = ctx.concealedKongs;
  const ek = ctx.exposedKongs;
  if (kc === 1) {
    if (ck) put('暗杠', 2);
    else put('明杠', 1);
  } else if (kc === 2) {
    if (ck === 1 && ek === 1) {
      put('双明杠', 4);
      put('暗杠', 2);
    }
  } else if (kc === 3) {
    if (ck === 1) put('暗杠', 2);
    else if (ck === 2) put('双暗杠', 6);
  }

  const suits = Array.from(ctx.suitsPresent).filter((s) => s <= 2);
  if (suits.length === 2) put('缺一门', 1);
  if (!ctx.hasHonor) put('无字', 1);
  if (ctx.singleWait) {
    const shape = waitShape(ctx);
    if (shape) put(shape, 1);
  }
  if (o.tsumo) put('自摸', 1);

  return f;
}

function hasNum(ctx, n) {
  for (let i = 0; i < 34; i++) {
    if (ctx.allCounts[i] && numOf(i) === n) return true;
  }
  return false;
}

function anyTerminal(ctx) {
  for (let i = 0; i < 34; i++) {
    if (!ctx.allCounts[i]) continue;
    const n = numOf(i);
    if (n === 1 || n === 9) return true;
  }
  return false;
}

/* ============================ 排除表 ============================ */

// 规则 JSON 的「不计」字段（名字对不上的条目自然不会生效）
const RULES_EXCLUDES = {
  大四喜: ['圈风刻', '门风刻', '三风刻', '碰碰和', '幺九刻'],
  大三元: ['箭刻'],
  绿一色: ['混一色'],
  九莲宝灯: ['清一色', '不求人', '门前清', '幺九刻'],
  四杠: ['杠', '碰碰和'],
  连七对: ['清一色', '不求人', '单钓'],
  十三幺: ['五门齐', '不求人', '单钓'],
  清幺九: ['碰碰和', '同刻', '无字'],
  小四喜: ['三风刻'],
  小三元: ['箭刻'],
  字一色: ['碰碰和'],
  四暗刻: ['门前清', '碰碰和'],
  一色双龙会: ['平和', '七对', '清一色'],
  一色四同顺: ['一色三同顺', '一般高', '四归一'],
  一色四节高: ['一色三同顺', '一色三节高', '碰碰和'],
  一色四步高: ['一色三步高'],
  三杠: ['双明杠', '双暗杠'],
  混幺九: ['碰碰和', '幺九刻'],
  七对: ['不求人', '门前清', '单钓将'],
  七星不靠: ['五门齐', '不求人', '单钓'],
  全双刻: ['碰碰和', '断幺'],
  清一色: ['无字'],
  一色三同顺: ['一色三节高'],
  一色三节高: ['一色三同顺'],
  全大: ['无字'],
  全中: ['断幺'],
  全小: ['无字'],
  清龙: ['连六'],
  三色双龙会: ['喜相逢', '老少副', '无字', '平和'],
  全带五: ['断幺'],
  全不靠: ['五门齐', '不求人', '单钓'],
  大于五: ['无字'],
  小于五: ['无字'],
  三风刻: ['幺九刻'],
  花龙: ['连六', '老少副'],
  推不倒: ['缺一门'],
  妙手回春: ['自摸'],
  杠上开花: ['自摸'],
  抢杠和: ['和绝张'],
  混一色: ['缺一门'],
  全求人: ['单钓将'],
  双暗杠: ['暗杠', '双暗刻'],
  双箭刻: ['箭刻'],
  不求人: ['门前清'],
  双明杠: ['明杠'],
  箭刻: ['幺九刻'],
  圈风刻: ['幺九刻'],
  门风刻: ['幺九刻']
};

// 《问答》补充的「不计」项
const EXTRA_EXCLUDES = {
  四暗刻: ['不求人', '三暗刻', '双暗刻'],
  三暗刻: ['双暗刻'],
  四杠: ['三杠', '双明杠', '双暗杠', '明杠', '暗杠'],
  十三幺: ['全带幺', '单钓将', '门前清'],
  连七对: ['七对', '清一色', '不求人', '门前清', '单钓将', '一般高', '连六', '无字'],
  七对: ['四归一'],
  九莲宝灯: ['幺九刻', '无字'],
  清幺九: ['双同刻', '三同刻', '全带幺'],
  字一色: ['幺九刻', '混幺九', '全带幺'],
  混幺九: ['全带幺'],
  一色四同顺: ['一色三节高', '连六', '喜相逢'],
  一色四节高: ['一色三同顺', '一色三节高', '双同刻', '三同刻'],
  一色三节高: ['双同刻', '三同刻'],
  大四喜: ['三风刻', '小四喜'],
  小四喜: ['三风刻'],
  大三元: ['小三元', '双箭刻'],
  小三元: ['双箭刻'],
  全不靠: ['门前清', '单钓将'],
  七星不靠: ['全不靠', '门前清', '单钓将'],
  不求人: ['自摸'],
  推不倒: ['缺一门'],
  混一色: ['缺一门'],
  清一色: ['缺一门', '混一色'],
  全带五: ['无字', '全带幺'],
  全双刻: ['无字', '幺九刻'],
  全大: ['断幺'],
  全中: [],
  全小: ['断幺'],
  大于五: ['断幺'],
  小于五: ['断幺'],
  清龙: ['老少副', '喜相逢'],
  花龙: ['喜相逢'],
  一色四步高: ['一色三步高', '连六', '老少副'],
  一色三步高: ['连六', '老少副'],
  妙手回春: ['自摸'],
  杠上开花: ['自摸'],
  抢杠和: ['和绝张'],
  全求人: ['单钓将'],
  双暗杠: ['双暗刻', '暗杠'],
  双明杠: ['明杠'],
  一色双龙会: ['平和', '七对', '一般高', '老少副'],
  三色双龙会: ['平和'],
  平和: ['无字'],
  断幺: ['无字'],
  碰碰和: []
};

const EXCLUDE_KEEP = new Set(['幺九刻']);
const EXCLUDE_DROP = new Set(['三杠|双暗杠']);

function buildExcludes() {
  const map = {};
  const merge = (src) => {
    const names = Object.keys(src);
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      const list = (map[name] || []).slice();
      const add = src[name] || [];
      for (let k = 0; k < add.length; k++) {
        if (list.indexOf(add[k]) < 0) list.push(add[k]);
      }
      map[name] = list;
    }
  };
  merge(RULES_EXCLUDES);
  merge(EXTRA_EXCLUDES);
  return map;
}

const EXCLUDES = buildExcludes();

/* ============================ 算番主类 ============================ */

const FLOWER_NAME = '花牌';

function handleExclusions(fans, dropped) {
  const out = {};
  const keys = Object.keys(fans);
  for (let i = 0; i < keys.length; i++) out[keys[i]] = fans[keys[i]];

  let changed = true;
  while (changed) {
    changed = false;
    const names = Object.keys(out).sort((a, b) => out[b] - out[a]);
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      if (!(name in out)) continue;
      const bads = EXCLUDES[name] || [];
      for (let k = 0; k < bads.length; k++) {
        const bad = bads[k];
        if (EXCLUDE_KEEP.has(bad) || !(bad in out)) continue;
        if (EXCLUDE_DROP.has(name + '|' + bad)) continue;
        const val = out[bad];
        delete out[bad];
        if (dropped) dropped.push([bad, val, name]);
        changed = true;
      }
    }
  }
  return out;
}

function makeScore() {
  return {
    fans: [],
    total: 0,
    base: 0,
    flowers: 0,
    ok: false,
    message: '',
    pattern: '',
    dropped: []
  };
}

/** 听牌集合：暗手牌应有 13 - 3m 张 */
function waitingTiles(melds, concealed) {
  const need = 4 - melds.length;
  const cnt = countsOf(concealed);
  const out = [];
  for (let t = 0; t < 34; t++) {
    if (cnt[t] >= 4) continue;
    cnt[t] += 1;
    let ok = shapeWin(cnt, need);
    if (!ok && need === 4) ok = specialWinQuick(cnt) || longDragonWin(cnt);
    cnt[t] -= 1;
    if (ok) out.push(t);
  }
  return out;
}

/**
 * 核心算番
 * @param {Array} melds      副露（本页面只用空数组＝门清 14 张）
 * @param {Array} concealed  暗手牌（牌 id 数组，含和张）
 * @param {number} winTile   和张（牌 id）
 * @param {object} opts      选项
 */
function scoreHand(melds, concealed, winTile, opts) {
  const o = makeOpts(opts);
  const mds = (melds || []).slice();
  const hand = (concealed || []).slice();

  const want = 14 - 3 * mds.length;
  if (hand.length !== want) {
    const s = makeScore();
    s.message = '手牌张数不足，无法算番（当前 ' + hand.length + ' 张，应为 ' + want + ' 张）';
    return s;
  }

  let win = winTile;
  if (win === undefined || win === null) win = hand[hand.length - 1];
  if (hand.indexOf(win) < 0) {
    const s = makeScore();
    s.message = '和张不在手牌中';
    return s;
  }

  // 每种牌不超过 4 张
  const total = countsOf(hand);
  for (let i = 0; i < mds.length; i++) {
    const tiles = mds[i].tiles || [];
    for (let k = 0; k < tiles.length; k++) total[tiles[k]] += 1;
  }
  if (total.some((c) => c > 4)) {
    const s = makeScore();
    s.message = '有牌超过 4 张，请检查输入';
    return s;
  }

  const decs = decompositions(hand, mds);
  if (!decs.length) {
    const s = makeScore();
    s.message = '牌型不能和牌';
    return s;
  }

  // 和牌前的手牌 → 判断是否单听（边/坎/钓 只在单听时计）
  const pre = hand.slice();
  pre.splice(pre.indexOf(win), 1);
  const single = waitingTiles(mds, pre).length === 1;

  let best = null;
  for (let di = 0; di < decs.length; di++) {
    const d = decs[di];
    const ctx = new Ctx(d, mds, countsOf(hand), total, win, o, single);
    let fans = collectFans(ctx);
    const dropped = [];
    fans = handleExclusions(fans, dropped);
    let base = 0;
    const names = Object.keys(fans);
    for (let i = 0; i < names.length; i++) base += fans[names[i]];
    if (base === 0) {
      fans = { 无番和: 8 };
      base = 8;
      dropped.length = 0;
    }
    const flowers = Math.max(0, o.flowers || 0);
    const totalFan = base + flowers;

    const list = Object.keys(fans).map((n) => [n, fans[n]]);
    list.sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    if (flowers) list.push([FLOWER_NAME, flowers]);

    const pattern = d.tag || (d.longDragon ? '组合龙' : '基本牌型');
    const res = {
      fans: list,
      total: totalFan,
      base: base,
      flowers: flowers,
      ok: base >= 8,
      message: '',
      pattern: pattern,
      dropped: dropped.slice().sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    };
    if (best === null || res.total > best.total) best = res;
  }

  if (best && !best.ok) {
    best.message = '番种合计 ' + best.base + ' 分，未达 8 分起和标准';
  }
  return best;
}

/* ============================ 牌池与页面 ============================ */

const FAN_GROUPS = require('./fan_data.js');

// 牌池四行：索、筒、万、字
const POOL_ROWS = [
  [9, 10, 11, 12, 13, 14, 15, 16, 17],       // 一索~九索
  [0, 1, 2, 3, 4, 5, 6, 7, 8],               // 一筒~九筒
  [18, 19, 20, 21, 22, 23, 24, 25, 26],      // 一万~九万
  [27, 28, 29, 30, 31, 32, 33]               // 东南西北中发白
];

const MODE_BUTTONS = [
  { key: 'stand', name: '立牌' },
  { key: 'chi', name: '吃' },
  { key: 'pong', name: '碰' },
  { key: 'minggang', name: '明杠' },
  { key: 'angang', name: '暗杠' }
];

// 选项行固定 4 个：自摸 / 和绝张 / 以及随自摸切换的两个
//   没勾自摸 → 抢杠和、海底捞月（点炮类和牌）
//   勾上自摸 → 杠上开花、妙手回春（自摸类和牌）
const OPT_NOT_TSUMO = [
  { key: 'robKong', name: '抢杠和' },
  { key: 'lastDiscard', name: '海底捞月' }
];

const OPT_TSUMO_ON = [
  { key: 'kongBloom', name: '杠上开花' },
  { key: 'lastDraw', name: '妙手回春' }
];

const WINDS = ['东', '南', '西', '北'];

// 花牌：春夏秋冬 梅兰竹菊（每张 1 番）
const FLOWERS = ['春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];

const USAGE_BLOCKS = [
  {
    title: '选牌',
    lines: [
      '立牌模式：点上面的牌池加牌，点「已选牌」里的牌可以删掉。',
      '碰 / 明杠 / 暗杠：切到对应模式后，点一下牌池里的那张牌就直接成组（同一种牌只点一次）。',
      '吃：切到「吃」后依次点同一花色的连续三张，凑满自动成组。',
      '暗杠在「已选牌」里按惯例显示为 明-背-背-明 四张。',
      '副露算 3 张，所以有 1 组副露时立牌填 11 张，2 组填 8 张，以此类推。'
    ]
  },
  {
    title: '算番与听牌',
    lines: [
      '立牌填满时自动算番：显示和张、总番与命中的番种。',
      '差一张时显示「听 N 张牌」，点其中任意一张就当作和张，直接算番。',
      '立牌的最后一张默认是和张，直接点这张牌可以取消它（退回差一张的状态）。',
      '番种合计满 8 分才算起和，花牌每张 1 番但不计入起和分。',
      '算出番后会自动念出「合计 N 番」，番数变了才会重念。'
    ]
  },
  {
    title: '选项',
    lines: [
      '勾上「自摸」后，后两项会换成杠上开花、妙手回春；取消自摸则换回抢杠和、海底捞月。',
      '切换自摸时，原来勾着的那两项会被清掉，需要重新按实际和牌情况勾。',
      '风圈 / 风位影响圈风刻、门风刻；花牌点春夏秋冬梅兰竹菊，点几张算几张。'
    ]
  },
  {
    title: '说明',
    lines: [
      '算番口径按《中国麻将竞赛规则》（1998）与杜维忠《问答》整理。',
      '「番表」页是全部 81 个番种的分值与定义。'
    ]
  }
];

function tilesOf(tids, prefix) {
  const out = [];
  for (let i = 0; i < tids.length; i++) {
    out.push({ k: prefix + i, code: codeOf(tids[i]) });
  }
  return out;
}

// roleMap：牌 id -> { stand/win/chi/pong/minggang/angang: 张数 }
// 转成右上角角标数组，一类一个色块
function makePool(roleMap) {
  const rows = [];
  for (let r = 0; r < POOL_ROWS.length; r++) {
    const row = [];
    for (let i = 0; i < POOL_ROWS[r].length; i++) {
      const tid = POOL_ROWS[r][i];
      const m = (roleMap && roleMap[tid]) || null;
      const marks = [];
      if (m) {
        if (m.stand) marks.push({ k: 's', n: m.stand, cls: 'badge-stand' });
        if (m.win) marks.push({ k: 'w', n: m.win, cls: 'badge-win' });
        if (m.chi) marks.push({ k: 'c', n: m.chi, cls: 'badge-chi' });
        if (m.pong) marks.push({ k: 'p', n: m.pong, cls: 'badge-pong' });
        if (m.minggang) marks.push({ k: 'mk', n: m.minggang, cls: 'badge-minggang' });
        if (m.angang) marks.push({ k: 'ak', n: m.angang, cls: 'badge-angang' });
      }
      row.push({ tid: tid, code: codeOf(tid), marks: marks });
    }
    rows.push(row);
  }
  return rows;
}

function makeAltItems(tsumo) {
  const src = tsumo ? OPT_TSUMO_ON : OPT_NOT_TSUMO;
  return src.map((o) => ({ key: o.key, name: o.name, on: false }));
}

function makeWinds(suffix) {
  return WINDS.map((w, i) => ({ i: i, name: w + suffix, on: i === 0 }));
}

function makeFlowerList() {
  return FLOWERS.map((n, i) => ({ i: i, name: n, code: 'f' + (i + 1), on: false }));
}

// ---------- 读番语音 ----------
// 素材在 assets/audio（晓辰语音包）：d0~d9 / shi(十) / bai(百) / heji(合计) / fan(番)
// 念法：合计 + 中文读法 + 番，例 123 → 合计一百二十三番，15 → 合计十五番
function numberClips(n) {
  const v = Math.floor(Math.abs(n || 0));
  if (!v) return ['d0'];
  if (v >= 1000) {
    // 素材里没有「千」，四位数以上逐位念
    return String(v).split('').map((ch) => 'd' + ch);
  }
  const out = [];
  const bai = Math.floor(v / 100);
  const rest = v % 100;
  if (bai) out.push('d' + bai, 'bai');
  if (rest) {
    if (bai && rest < 10) out.push('d0');   // 105 → 一百零五
    const shi = Math.floor(rest / 10);
    const ge = rest % 10;
    if (shi) {
      if (!(shi === 1 && !bai)) out.push('d' + shi);   // 15 → 十五；110 → 一百一十
      out.push('shi');
    }
    if (ge) out.push('d' + ge);
  }
  return out;
}

function scoreVoiceClips(total) {
  return ['heji'].concat(numberClips(total), ['fan']);
}

// 全部片段清单：用来预建播放实例（见 initVoice）
const VOICE_FILES = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'shi', 'bai', 'heji', 'fan'];

Page({
  data: {
    landscape: false,
    // 竖屏底部标签栏：默认收起，点 🔺 展开、🔻 收起
    tabbarOpen: false,
    view: 'calc',
    pool: makePool(),
    modeButtons: MODE_BUTTONS,
    mode: 'stand',
    tsumo: false,
    lastTileOn: false,
    altOpts: makeAltItems(false),
    roundWinds: makeWinds('风圈'),
    seatWinds: makeWinds('风位'),
    flowerList: makeFlowerList(),
    flowers: 0,
    meldGroups: [],
    pending: [],
    slots: [],
    emptySlots: [],
    flowerSelected: [],
    winTile: null,
    score: null,
    waits: null,
    statusText: '',
    hint: '',
    fanGroups: FAN_GROUPS,
    usage: USAGE_BLOCKS
  },

  onLoad() {
    // 内部状态：立牌 / 副露 / 正在拼的那一组
    this.s = { stand: [], melds: [], pending: [] };
    this.initVoice();
    this._onResize = (res) => this.applyOrientation(res);
    if (wx.onWindowResize) wx.onWindowResize(this._onResize);
    this.applyOrientation();
    this.recalc();
  },

  onUnload() {
    if (wx.offWindowResize && this._onResize) wx.offWindowResize(this._onResize);
    this.destroyVoice();
  },

  // 横屏（宽 > 高）：牌池排 2 行 2 列，按键与标签栏压扁
  applyOrientation(res) {
    let w = 0;
    let h = 0;
    if (res && res.size) {
      w = res.size.windowWidth;
      h = res.size.windowHeight;
    } else {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      w = info.windowWidth;
      h = info.windowHeight;
    }
    const landscape = w > h;
    if (landscape !== this.data.landscape) this.setData({ landscape: landscape });
  },

  /* ---------------- 交互 ---------------- */

  onMode(e) {
    const key = e.currentTarget.dataset.key;
    this.s.pending = [];
    this.setData({ mode: key }, () => this.recalc());
  },

  onReset() {
    this.s = { stand: [], melds: [], pending: [] };
    // 四个区域全部回到初始状态：模式 / 选项 / 风圈 / 风位
    this.setData({
      mode: 'stand',
      tsumo: false,
      lastTileOn: false,
      altOpts: makeAltItems(false),
      roundWinds: makeWinds('风圈'),
      seatWinds: makeWinds('风位'),
      flowerList: makeFlowerList(),
      flowers: 0
    }, () => this.recalc());
  },

  onPickTile(e) {
    const tid = Number(e.currentTarget.dataset.tid);
    const mode = this.data.mode;

    if (mode === 'stand') {
      if (this.countTile(tid) >= 4) {
        this.setData({ hint: '这种牌已经 4 张了' });
        return;
      }
      const need = 14 - 3 * this.s.melds.length;
      if (this.s.stand.length >= need) {
        this.setData({ hint: '立牌已满 ' + need + ' 张，可切到吃/碰/杠' });
        return;
      }
      this.s.stand.push(tid);
      this.recalc();
      return;
    }

    if (mode === 'chi') {
      // 吃是三张不同的顺子，必须一张一张点
      if (this.countTile(tid) >= 4) {
        this.setData({ hint: '这种牌已经 4 张了' });
        return;
      }
      this.s.pending.push(tid);
      if (this.s.pending.length > 3) this.s.pending = this.s.pending.slice(-3);
      if (this.s.pending.length === 3) this.commitChi();
      this.recalc();
      return;
    }

    // 碰 / 明杠 / 暗杠：都是同一种牌，点一张就成组
    const size = mode === 'pong' ? 3 : 4;
    if (this.countTile(tid) + size > 4) {
      this.setData({ hint: '这种牌剩不到 ' + size + ' 张了' });
      return;
    }
    if (this.s.melds.length >= 4) {
      this.setData({ hint: '副露最多 4 组' });
      return;
    }
    if (mode === 'pong') {
      this.s.melds.push(makeMeld('pong', [tid, tid, tid], false));
    } else {
      this.s.melds.push(makeMeld('kong', [tid, tid, tid, tid], mode === 'angang'));
    }
    this.trimStand();
    this.recalc();
  },

  // 吃：三张同花色连续才算成组
  commitChi() {
    const tiles = this.s.pending.slice().sort((a, b) => a - b);
    const ok = tiles.length === 3 && isSuit(tiles[0])
      && suitOf(tiles[2]) === suitOf(tiles[0])
      && numOf(tiles[1]) === numOf(tiles[0]) + 1
      && numOf(tiles[2]) === numOf(tiles[0]) + 2;

    if (!ok) {
      this.s.pending = [];
      this.setData({ hint: '吃要同花色连续三张，已清空' });
      return false;
    }
    if (this.s.melds.length >= 4) {
      this.s.pending = [];
      this.setData({ hint: '副露最多 4 组' });
      return false;
    }
    this.s.melds.push(makeMeld('chi', tiles, false));
    this.s.pending = [];
    this.trimStand();
    return true;
  },

  // 副露变多后立牌上限变小
  trimStand() {
    const need = 14 - 3 * this.s.melds.length;
    if (this.s.stand.length > need) this.s.stand = this.s.stand.slice(0, need);
  },

  onRemoveStand(e) {
    const idx = Number(e.currentTarget.dataset.index);
    this.s.stand.splice(idx, 1);
    this.recalc();
  },

  onRemoveMeld(e) {
    const idx = Number(e.currentTarget.dataset.index);
    this.s.melds.splice(idx, 1);
    this.recalc();
  },

  // 点「和张」取消这张：退回差一张的状态（显示听牌），再点牌池即可换成别的和张
  onRemoveWin() {
    if (!this.s.stand.length) return;
    this.s.stand.pop();
    this.recalc();
  },

  // 点听牌里的某一张：直接当作和张加进立牌并算番
  onPickWait(e) {
    const tid = Number(e.currentTarget.dataset.tid);
    if (this.countTile(tid) >= 4) {
      this.setData({ hint: '这种牌已经 4 张了' });
      return;
    }
    this.s.stand.push(tid);
    this.recalc();
  },

  // 自摸：勾上后后两项换成 杠上开花 / 妙手回春，取消则换回 抢杠和 / 海底捞月
  onToggleTsumo() {
    const tsumo = !this.data.tsumo;
    this.setData({ tsumo: tsumo, altOpts: makeAltItems(tsumo) }, () => this.recalc());
  },

  onToggleLastTile() {
    this.setData({ lastTileOn: !this.data.lastTileOn }, () => this.recalc());
  },

  // 后两项（随自摸切换）
  onToggleAlt(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const list = this.data.altOpts.map((o, i) => (
      i === idx ? { key: o.key, name: o.name, on: !o.on }
        : { key: o.key, name: o.name, on: o.on }
    ));
    this.setData({ altOpts: list }, () => this.recalc());
  },

  onRoundWind(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const list = this.data.roundWinds.map((w) => (
      { i: w.i, name: w.name, on: w.i === idx }
    ));
    this.setData({ roundWinds: list }, () => this.recalc());
  },

  onSeatWind(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const list = this.data.seatWinds.map((w) => (
      { i: w.i, name: w.name, on: w.i === idx }
    ));
    this.setData({ seatWinds: list }, () => this.recalc());
  },

  // 花牌：点一张勾一张（每张 1 番）
  onToggleFlower(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const list = this.data.flowerList.map((f) => (
      f.i === idx
        ? { i: f.i, name: f.name, code: f.code, on: !f.on }
        : { i: f.i, name: f.name, code: f.code, on: f.on }
    ));
    const count = list.filter((f) => f.on).length;
    this.setData({ flowerList: list, flowers: count }, () => this.recalc());
  },

  onSwitchView(e) {
    this.setData({ view: e.currentTarget.dataset.view });
  },

  onToggleTabbar() {
    this.setData({ tabbarOpen: !this.data.tabbarOpen });
  },

  /* ---------------- 读番语音 ---------------- */

  initVoice() {
    this._clips = [];
    this._lastSpoken = null;
    this._voicePool = {};
    if (!wx.createInnerAudioContext) return;
    // 每段一个实例并预加载：复用一个实例来回换 src 要重新解码，
    // onEnded 到下一段出声之间会空出 100~300ms，念「合计八十番」听着像一顿一顿
    VOICE_FILES.forEach((f) => {
      const ac = wx.createInnerAudioContext({ useWebAudioImplement: true });
      ac.autoplay = false;
      // 一段念完接着念下一段；出错也跳过，别卡住
      ac.onEnded(() => this.playNextClip());
      ac.onError(() => this.playNextClip());
      ac.src = '/assets/audio/' + f + '.mp3';
      this._voicePool[f] = ac;
    });
  },

  playNextClip() {
    const f = this._clips && this._clips.shift();
    if (!f) return;
    const ac = this._voicePool && this._voicePool[f];
    if (!ac) return;
    // 预加载好的实例直接播，把段间空档压到最小
    if (ac.currentTime > 0) ac.seek(0);
    ac.play();
  },

  stopVoice() {
    const pool = this._voicePool;
    if (!pool) return;
    for (const f in pool) {
      try {
        pool[f].stop();
      } catch (e) {
        // 没在播的实例 stop 会报错，忽略
      }
    }
  },

  destroyVoice() {
    const pool = this._voicePool;
    if (!pool) return;
    for (const f in pool) {
      try {
        pool[f].destroy();
      } catch (e) {}
    }
    this._voicePool = null;
  },

  // 念「合计 N 番」；番数变了才重念
  speakTotal(total) {
    if (!this._voicePool) return;
    this.stopVoice();
    this._clips = scoreVoiceClips(total);
    this._lastSpoken = total;
    this.playNextClip();
  },

  /* ---------------- 派生数据 ---------------- */

  countTile(tid) {
    let n = this.s.pending.filter((t) => t === tid).length;
    n += this.s.stand.filter((t) => t === tid).length;
    for (let i = 0; i < this.s.melds.length; i++) {
      n += this.s.melds[i].tiles.filter((t) => t === tid).length;
    }
    return n;
  },

  buildOpts() {
    // altOpts 里的 key 已经随自摸切换好了，直接用
    const alt = {};
    for (let i = 0; i < this.data.altOpts.length; i++) {
      alt[this.data.altOpts[i].key] = this.data.altOpts[i].on;
    }
    const rw = this.data.roundWinds.filter((w) => w.on)[0] || this.data.roundWinds[0];
    const sw = this.data.seatWinds.filter((w) => w.on)[0] || this.data.seatWinds[0];
    return {
      tsumo: !!this.data.tsumo,
      lastTile: !!this.data.lastTileOn,
      robKong: !!alt.robKong,
      lastDiscard: !!alt.lastDiscard,
      kongBloom: !!alt.kongBloom,
      lastDraw: !!alt.lastDraw,
      roundWind: WINDS[rw.i],
      seatWind: WINDS[sw.i],
      flowers: this.data.flowers
    };
  },

  /* ---------------- 重算 ---------------- */

  recalc() {
    const melds = this.s.melds;
    const stand = this.s.stand;
    const need = 14 - 3 * melds.length;
    const opts = this.buildOpts();

    let score = null;
    let waits = null;
    let winTile = null;
    let hint = '';

    if (this.s.pending.length) {
      hint = '继续点牌，凑满这一组';
    } else if (stand.length === need && need >= 2) {
      const s = scoreHand(melds, stand.slice(), stand[stand.length - 1], opts);
      if (s.fans.length) {
        score = {
          total: s.total,
          pattern: s.pattern,
          ok: s.ok,
          okText: s.ok ? '已达到起和标准（8 分）' : '未达到 8 分起和标准',
          chips: s.fans.map((kv, i) => ({ k: 'c' + i, value: kv[1], name: kv[0] }))
        };
        winTile = { code: codeOf(stand[stand.length - 1]) };
      } else {
        hint = s.message || '这副牌不能和牌';
      }
    } else if (stand.length === need - 1 && need >= 2) {
      const list = waitingTiles(melds, stand.slice());
      if (list.length) {
        const items = [];
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const s2 = scoreHand(melds, stand.concat([t]), t, opts);
          items.push({ k: 'w' + t, tid: t, code: codeOf(t), fan: s2.ok ? s2.total : s2.base });
        }
        items.sort((a, b) => b.fan - a.fan);
        waits = { count: items.length, tiles: items };
      } else {
        hint = '当前不是听牌';
      }
    } else if (stand.length < need) {
      hint = '';
    } else {
      hint = '张数超出，点已选的牌删掉几张';
    }

    const meldGroups = [];
    for (let i = 0; i < melds.length; i++) {
      const m = melds[i];
      const tiles = [];
      for (let j = 0; j < m.tiles.length; j++) {
        // 暗杠：第 1、4 张明牌，中间两张盖着（牌背）
        const back = m.kind === 'kong' && m.concealed && (j === 1 || j === 2);
        tiles.push({ k: 'g' + i + '-' + j, code: codeOf(m.tiles[j]), back: back });
      }
      meldGroups.push({ k: 'g' + i, tiles: tiles });
    }

    // 和张单独渲染（横屏跟在立牌右侧、竖屏单独一行），立牌里不再重复那一张
    const slots = [];
    for (let i = 0; i < stand.length; i++) {
      if (score && i === stand.length - 1) continue;
      slots.push({ k: 's' + i, code: codeOf(stand[i]) });
    }
    const emptySlots = [];
    for (let i = 0; i < Math.max(0, need - stand.length); i++) {
      emptySlots.push({ k: 'e' + i });
    }

    const flowerSelected = [];
    const fl = this.data.flowerList;
    for (let i = 0; i < fl.length; i++) {
      if (fl[i].on) flowerSelected.push({ k: 'f' + fl[i].i, code: fl[i].code });
    }

    const picked = stand.length + 3 * melds.length;
    let statusText = '立牌还差 ' + Math.max(0, need - stand.length) + ' 张；已选 '
      + picked + ' 张';
    if (melds.length) statusText += '（副露 ' + melds.length + ' 组）';

    // 牌池角标：按来源分类统计（立牌 / 和牌 / 吃 / 碰 / 明杠 / 暗杠 各一色）
    const roleMap = {};
    const mark = (tid, role) => {
      if (!roleMap[tid]) roleMap[tid] = {};
      roleMap[tid][role] = (roleMap[tid][role] || 0) + 1;
    };
    // 正在拼的那一组，按当前模式上色
    for (let i = 0; i < this.s.pending.length; i++) mark(this.s.pending[i], this.data.mode);
    for (let i = 0; i < stand.length; i++) {
      mark(stand[i], score && i === stand.length - 1 ? 'win' : 'stand');
    }
    for (let i = 0; i < melds.length; i++) {
      const m = melds[i];
      const role = m.kind === 'kong' ? (m.concealed ? 'angang' : 'minggang') : m.kind;
      for (let j = 0; j < m.tiles.length; j++) mark(m.tiles[j], role);
    }

    this.setData({
      pool: makePool(roleMap),
      meldGroups: meldGroups,
      pending: tilesOf(this.s.pending, 'p-'),
      slots: slots,
      emptySlots: emptySlots,
      flowerSelected: flowerSelected,
      winTile: winTile,
      score: score,
      waits: waits,
      statusText: statusText,
      hint: hint
    });

    // 出番就念一遍；番数没变不重复念，手牌清空后下次重新念
    if (score) {
      if (score.total !== this._lastSpoken) this.speakTotal(score.total);
    } else {
      this._lastSpoken = null;
    }
  }
});
