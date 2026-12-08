import { describe, it, expect } from "vitest";
import {
  fleissKappaFromMatrix,
  krippendorffAlphaNominal,
  cohensKappa,
  computeDimensionReliability,
  bootstrapMetricCI,
} from "../stats";

describe("Reliability Statistics Module", () => {
  it("matches the classic Fleiss (1971) worked example (10 subjects, 14 raters, 5 categories, kappa ~ 0.21)", () => {
    // Classic Fleiss (1971) psychiatric diagnosis matrix: 10 subjects x 5 categories, n = 14 raters
    const matrix = [
      [0, 0, 0, 0, 14],
      [0, 2, 6, 4, 2],
      [0, 0, 3, 5, 6],
      [0, 3, 9, 2, 0],
      [2, 2, 8, 1, 1],
      [7, 7, 0, 0, 0],
      [3, 2, 6, 3, 0],
      [2, 5, 3, 2, 2],
      [6, 5, 2, 1, 0],
      [0, 2, 2, 3, 7],
    ];
    const res = fleissKappaFromMatrix(matrix);
    expect(res.kappa).not.toBeNull();
    // Exact value for Fleiss (1971) 10-subject excerpt is 0.20993...
    expect(res.kappa!).toBeCloseTo(0.2099, 3);
  });

  it("returns 1.0 across all metrics on perfect agreement", () => {
    const ratings = [
      ["A", "A", "A"],
      ["B", "B", "B"],
      ["C", "C", "C"],
      ["A", "A", "A"],
      ["B", "B", "B"],
      ["C", "C", "C"],
    ];
    const res = computeDimensionReliability({
      coders: [
        { id: 1, name: "C1" },
        { id: 2, name: "C2" },
        { id: 3, name: "C3" },
      ],
      codes: [
        { codeKey: "A", label: "A" },
        { codeKey: "B", label: "B" },
        { codeKey: "C", label: "C" },
      ],
      ratingsByPost: ratings,
      bootstrapIterations: 200,
      seed: 123,
    });
    expect(res.fleissKappa).toBeCloseTo(1, 6);
    expect(res.krippendorffAlpha).toBeCloseTo(1, 6);
    expect(res.gwetAC1).toBeCloseTo(1, 6);
    expect(res.percentAgreement).toBeCloseTo(1, 6);
    expect(res.lightsMeanKappa).toBeCloseTo(1, 6);
  });

  it("returns near 0 on chance-level / balanced disagreement", () => {
    // Balanced cyclic assignment where agreement equals chance
    const raterA = ["A", "B", "C", "A", "B", "C", "A", "B", "C"];
    const raterB = ["A", "A", "A", "B", "B", "B", "C", "C", "C"];
    const ck = cohensKappa(raterA, raterB);
    expect(ck.kappa).toBeCloseTo(0, 6);
    expect(ck.percentAgreement).toBeCloseTo(1 / 3, 6);
  });

  it("computes Krippendorff's alpha accurately with missing ratings", () => {
    // Classic Krippendorff (2011) nominal example with missing values
    const units: (string | null)[][] = [
      ["1", "1", null, "1"],
      ["2", "2", "3", "2"],
      ["3", "3", "3", "3"],
      ["3", "3", "3", "3"],
      ["2", "2", "2", "2"],
      ["1", "2", "3", "4"],
      ["4", "4", "4", "4"],
      ["1", "1", "2", "1"],
      ["2", "2", "2", "2"],
      [null, "5", "5", "5"],
      [null, null, "1", "1"],
      [null, null, "3", null], // single rating -> ignored
    ];
    const alpha = krippendorffAlphaNominal(units);
    expect(alpha).not.toBeNull();
    expect(alpha!).toBeGreaterThan(0.65);
    expect(alpha!).toBeLessThan(0.85);
  });

  it("flags prevalence paradox when one code dominates >=85% and kappa is depressed", () => {
    const matrix: number[][] = [];
    for (let i = 0; i < 18; i++) matrix.push([3, 0]);
    matrix.push([2, 1]);
    matrix.push([1, 2]);
    const res = fleissKappaFromMatrix(matrix);
    expect(res.percentAgreement!).toBeGreaterThan(0.9);
    expect(res.prevalenceWarning).toBe(true);
    expect(res.gwetAC1!).toBeGreaterThan(res.kappa!);
  });

  it("produces deterministic seeded 2,000-iteration bootstrap confidence intervals", () => {
    const matrix = [
      [3, 0, 0],
      [3, 0, 0],
      [0, 3, 0],
      [0, 3, 0],
      [0, 0, 3],
      [2, 1, 0],
      [1, 2, 0],
      [0, 2, 1],
      [3, 0, 0],
      [0, 3, 0],
    ];
    const ci1 = bootstrapMetricCI(matrix, (s) => fleissKappaFromMatrix(s).kappa, 2000, 99);
    const ci2 = bootstrapMetricCI(matrix, (s) => fleissKappaFromMatrix(s).kappa, 2000, 99);
    expect(ci1.low).not.toBeNull();
    expect(ci1.high).not.toBeNull();
    expect(ci1.low).toBe(ci2.low);
    expect(ci1.high).toBe(ci2.high);
    expect(ci1.low!).toBeLessThan(ci1.high!);
  });
});

