export interface BootstrapCI {
  low: number | null;
  high: number | null;
}

export interface DimensionStats {
  nPosts: number;
  nRaters: number;
  excludedCannotJudge: number;
  fleissKappa: number | null;
  fleissCI: BootstrapCI;
  krippendorffAlpha: number | null;
  alphaCI: BootstrapCI;
  gwetAC1: number | null;
  ac1CI: BootstrapCI;
  percentAgreement: number | null;
  lightsMeanKappa: number | null;
  prevalenceWarning: boolean;
  dominantCodeProportion: number | null;
  pairwise: PairwiseStats[];
  perCode: PerCodeStats[];
}

export interface PairwiseStats {
  coderAId: number;
  coderAName: string;
  coderBId: number;
  coderBName: string;
  nPosts: number;
  cohensKappa: number | null;
  percentAgreement: number | null;
  categories: string[];
  confusionMatrix: number[][];
}

export interface PerCodeStats {
  codeKey: string;
  label: string;
  count: number;
  proportion: number;
  positiveAgreement: number | null;
  negativeAgreement: number | null;
  binaryFleissKappa: number | null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fleiss' kappa for N items, k categories, and constant n raters per item.
 * matrix[i][j] = number of raters who assigned item i to category j.
 */
export function fleissKappaFromMatrix(matrix: number[][]): {
  kappa: number | null;
  percentAgreement: number | null;
  gwetAC1: number | null;
  maxCategoryProportion: number | null;
  prevalenceWarning: boolean;
} {
  const N = matrix.length;
  if (N === 0) {
    return {
      kappa: null,
      percentAgreement: null,
      gwetAC1: null,
      maxCategoryProportion: null,
      prevalenceWarning: false,
    };
  }
  const k = matrix[0].length;
  if (k === 0) {
    return {
      kappa: null,
      percentAgreement: null,
      gwetAC1: null,
      maxCategoryProportion: null,
      prevalenceWarning: false,
    };
  }

  const n = matrix[0].reduce((a, b) => a + b, 0);
  if (n < 2) {
    return {
      kappa: null,
      percentAgreement: null,
      gwetAC1: null,
      maxCategoryProportion: null,
      prevalenceWarning: false,
    };
  }

  let sumPi = 0;
  const colSums = new Array<number>(k).fill(0);

  for (let i = 0; i < N; i++) {
    let rowSq = 0;
    for (let j = 0; j < k; j++) {
      const val = matrix[i][j];
      rowSq += val * val;
      colSums[j] += val;
    }
    const Pi = (rowSq - n) / (n * (n - 1));
    sumPi += Pi;
  }

  const Pbar = sumPi / N;
  const totalRatings = N * n;
  const pj = colSums.map((s) => s / totalRatings);
  const Pe = pj.reduce((acc, p) => acc + p * p, 0);

  const kappa = Pe === 1 ? (Pbar === 1 ? 1 : 0) : (Pbar - Pe) / (1 - Pe);

  let PeAC1 = 0;
  if (k > 1) {
    PeAC1 = pj.reduce((acc, p) => acc + p * (1 - p), 0) / (k - 1);
  } else {
    PeAC1 = 1;
  }
  const gwetAC1 = PeAC1 === 1 ? (Pbar === 1 ? 1 : 0) : (Pbar - PeAC1) / (1 - PeAC1);

  const maxProp = Math.max(...pj);
  const prevalenceWarning = maxProp >= 0.85 && kappa < Pbar - 0.25;

  return {
    kappa,
    percentAgreement: Pbar,
    gwetAC1,
    maxCategoryProportion: maxProp,
    prevalenceWarning,
  };
}

/**
 * Convert unit-by-rater string ratings into a Fleiss count matrix for units with full/constant raters,
 * or only complete units.
 */
export function buildFleissMatrix(
  ratingsByUnit: (string | null | undefined)[][],
  categories: string[]
): number[][] {
  const catIndex = new Map<string, number>();
  categories.forEach((c, idx) => catIndex.set(c, idx));

  const validUnits = ratingsByUnit.filter((row) => row.every((v) => v !== null && v !== undefined && v !== ""));
  if (validUnits.length === 0) return [];

  const expectedLen = validUnits[0].length;
  const matrix: number[][] = [];
  for (const row of validUnits) {
    if (row.length !== expectedLen) continue;
    const counts = new Array<number>(categories.length).fill(0);
    let allMapped = true;
    for (const val of row) {
      const idx = catIndex.get(val as string);
      if (idx === undefined) {
        allMapped = false;
        break;
      }
      counts[idx] += 1;
    }
    if (allMapped) matrix.push(counts);
  }
  return matrix;
}

/**
 * Krippendorff's alpha for nominal data; supports missing ratings (null/undefined) and varying raters per unit.
 */
export function krippendorffAlphaNominal(ratingsByUnit: (string | null | undefined)[][]): number | null {
  const pairableUnits: string[][] = [];
  for (const unit of ratingsByUnit) {
    const valid = unit.filter((v): v is string => v !== null && v !== undefined && v !== "");
    if (valid.length >= 2) {
      pairableUnits.push(valid);
    }
  }

  if (pairableUnits.length === 0) return null;

  let NTotal = 0;
  const globalCounts = new Map<string, number>();
  let DoNumerator = 0;

  for (const unit of pairableUnits) {
    const mu = unit.length;
    NTotal += mu;
    const unitCounts = new Map<string, number>();
    for (const val of unit) {
      unitCounts.set(val, (unitCounts.get(val) ?? 0) + 1);
      globalCounts.set(val, (globalCounts.get(val) ?? 0) + 1);
    }

    let samePairs = 0;
    for (const count of unitCounts.values()) {
      samePairs += count * (count - 1);
    }
    const totalPairs = mu * (mu - 1);
    const disagreePairs = totalPairs - samePairs;
    DoNumerator += disagreePairs / (mu - 1);
  }

  if (NTotal < 2) return null;

  const Do = DoNumerator / NTotal;

  let sumNcSq = 0;
  for (const nc of globalCounts.values()) {
    sumNcSq += nc * nc;
  }
  const De = (NTotal * NTotal - sumNcSq) / (NTotal * (NTotal - 1));

  if (De === 0) return 1;
  return 1 - Do / De;
}

/**
 * Cohen's kappa and confusion matrix for two raters.
 */
export function cohensKappa(
  raterA: (string | null | undefined)[],
  raterB: (string | null | undefined)[],
  explicitCategories?: string[]
): {
  kappa: number | null;
  percentAgreement: number | null;
  n: number;
  categories: string[];
  confusionMatrix: number[][];
} {
  const pairs: [string, string][] = [];
  const catSet = new Set<string>(explicitCategories ?? []);

  const len = Math.min(raterA.length, raterB.length);
  for (let i = 0; i < len; i++) {
    const a = raterA[i];
    const b = raterB[i];
    if (a !== null && a !== undefined && a !== "" && b !== null && b !== undefined && b !== "") {
      pairs.push([a, b]);
      catSet.add(a);
      catSet.add(b);
    }
  }

  const categories = Array.from(catSet);
  const k = categories.length;
  const confusionMatrix = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  if (pairs.length === 0 || k === 0) {
    return { kappa: null, percentAgreement: null, n: 0, categories, confusionMatrix };
  }

  const idxMap = new Map<string, number>();
  categories.forEach((c, idx) => idxMap.set(c, idx));

  const countA = new Array<number>(k).fill(0);
  const countB = new Array<number>(k).fill(0);
  let agree = 0;

  for (const [a, b] of pairs) {
    const ia = idxMap.get(a)!;
    const ib = idxMap.get(b)!;
    confusionMatrix[ia][ib] += 1;
    countA[ia] += 1;
    countB[ib] += 1;
    if (ia === ib) agree += 1;
  }

  const n = pairs.length;
  const po = agree / n;
  let pe = 0;
  for (let i = 0; i < k; i++) {
    pe += (countA[i] / n) * (countB[i] / n);
  }

  const kappa = pe === 1 ? (po === 1 ? 1 : 0) : (po - pe) / (1 - pe);
  return { kappa, percentAgreement: po, n, categories, confusionMatrix };
}

/**
 * Per-code positive/negative agreement and binary Fleiss' kappa (code vs not-code).
 */
export function computePerCodeStats(
  ratingsByUnit: (string | null | undefined)[][],
  codes: { codeKey: string; label: string }[]
): PerCodeStats[] {
  const validUnits = ratingsByUnit
    .map((u) => u.filter((v): v is string => v !== null && v !== undefined && v !== ""))
    .filter((u) => u.length >= 2);

  if (validUnits.length === 0) {
    return codes.map((c) => ({
      codeKey: c.codeKey,
      label: c.label,
      count: 0,
      proportion: 0,
      positiveAgreement: null,
      negativeAgreement: null,
      binaryFleissKappa: null,
    }));
  }

  const totalAssignments = validUnits.reduce((acc, u) => acc + u.length, 0);

  return codes.map((c) => {
    let countPos = 0;
    let posAgreePairs = 0;
    let posPossiblePairs = 0;
    let negAgreePairs = 0;
    let negPossiblePairs = 0;

    const binaryMatrix: number[][] = [];
    const expectedLen = validUnits[0].length;
    let uniformRaters = true;

    for (const u of validUnits) {
      if (u.length !== expectedLen) uniformRaters = false;
      const nPos = u.filter((v) => v === c.codeKey).length;
      const nNeg = u.length - nPos;
      countPos += nPos;

      posAgreePairs += nPos * (nPos - 1);
      posPossiblePairs += nPos * (u.length - 1);
      negAgreePairs += nNeg * (nNeg - 1);
      negPossiblePairs += nNeg * (u.length - 1);

      if (u.length === expectedLen) {
        binaryMatrix.push([nPos, nNeg]);
      }
    }

    const positiveAgreement = posPossiblePairs > 0 ? posAgreePairs / posPossiblePairs : null;
    const negativeAgreement = negPossiblePairs > 0 ? negAgreePairs / negPossiblePairs : null;
    const binaryFleissKappa =
      uniformRaters && binaryMatrix.length > 0 ? fleissKappaFromMatrix(binaryMatrix).kappa : null;

    return {
      codeKey: c.codeKey,
      label: c.label,
      count: countPos,
      proportion: totalAssignments > 0 ? countPos / totalAssignments : 0,
      positiveAgreement,
      negativeAgreement,
      binaryFleissKappa,
    };
  });
}

/**
 * Seeded bootstrap 95% CI by resampling units (posts) with replacement.
 */
export function bootstrapMetricCI<T>(
  items: T[],
  metricFn: (sample: T[]) => number | null,
  iterations = 2000,
  seed = 42
): BootstrapCI {
  if (items.length < 2) return { low: null, high: null };
  const rng = mulberry32(seed);
  const vals: number[] = [];

  for (let b = 0; b < iterations; b++) {
    const sample: T[] = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const idx = Math.floor(rng() * items.length);
      sample[i] = items[idx];
    }
    const v = metricFn(sample);
    if (v !== null && Number.isFinite(v)) {
      vals.push(v);
    }
  }

  if (vals.length < 20) return { low: null, high: null };
  vals.sort((a, b) => a - b);
  const lowIdx = Math.floor(0.025 * (vals.length - 1));
  const highIdx = Math.ceil(0.975 * (vals.length - 1));
  return { low: vals[lowIdx], high: vals[highIdx] };
}

/**
 * Full dimension reliability computation across coders.
 */
export function computeDimensionReliability(params: {
  coders: { id: number; name: string }[];
  codes: { codeKey: string; label: string }[];
  ratingsByPost: (string | null | undefined)[][]; // shape: [postIdx][coderIdx]
  excludedCannotJudge?: number;
  bootstrapIterations?: number;
  seed?: number;
}): DimensionStats {
  const {
    coders,
    codes,
    ratingsByPost,
    excludedCannotJudge = 0,
    bootstrapIterations = 2000,
    seed = 42,
  } = params;

  const categories = codes.map((c) => c.codeKey);
  const fleissMatrix = buildFleissMatrix(ratingsByPost, categories);
  const fleissRes = fleissKappaFromMatrix(fleissMatrix);
  const alpha = krippendorffAlphaNominal(ratingsByPost);

  const fleissCI = bootstrapMetricCI(
    fleissMatrix,
    (sample) => fleissKappaFromMatrix(sample).kappa,
    bootstrapIterations,
    seed
  );
  const ac1CI = bootstrapMetricCI(
    fleissMatrix,
    (sample) => fleissKappaFromMatrix(sample).gwetAC1,
    bootstrapIterations,
    seed + 1
  );
  const alphaCI = bootstrapMetricCI(
    ratingsByPost,
    (sample) => krippendorffAlphaNominal(sample),
    bootstrapIterations,
    seed + 2
  );

  const pairwise: PairwiseStats[] = [];
  for (let i = 0; i < coders.length; i++) {
    for (let j = i + 1; j < coders.length; j++) {
      const colA = ratingsByPost.map((row) => row[i] ?? null);
      const colB = ratingsByPost.map((row) => row[j] ?? null);
      const ck = cohensKappa(colA, colB, categories);
      pairwise.push({
        coderAId: coders[i].id,
        coderAName: coders[i].name,
        coderBId: coders[j].id,
        coderBName: coders[j].name,
        nPosts: ck.n,
        cohensKappa: ck.kappa,
        percentAgreement: ck.percentAgreement,
        categories: ck.categories,
        confusionMatrix: ck.confusionMatrix,
      });
    }
  }

  const validPairKappas = pairwise
    .map((p) => p.cohensKappa)
    .filter((k): k is number => k !== null && Number.isFinite(k));
  const lightsMeanKappa =
    validPairKappas.length > 0
      ? validPairKappas.reduce((a, b) => a + b, 0) / validPairKappas.length
      : null;

  const perCode = computePerCodeStats(ratingsByPost, codes);

  return {
    nPosts: ratingsByPost.length,
    nRaters: coders.length,
    excludedCannotJudge,
    fleissKappa: fleissRes.kappa,
    fleissCI,
    krippendorffAlpha: alpha,
    alphaCI,
    gwetAC1: fleissRes.gwetAC1,
    ac1CI,
    percentAgreement: fleissRes.percentAgreement,
    lightsMeanKappa,
    prevalenceWarning: fleissRes.prevalenceWarning,
    dominantCodeProportion: fleissRes.maxCategoryProportion,
    pairwise,
    perCode,
  };
}

