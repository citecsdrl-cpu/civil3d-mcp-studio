export interface StationElevation {
  station: number;
  elevation: number;
}

export interface BalancedPvi {
  station: number;
  elevation: number;
  egElevation: number;
  cutFillDelta: number; // + fill, - cut
  gradeInPct: number | null;
  gradeOutPct: number | null;
  curveLength: number;
}

export interface BalanceProfileOptions {
  egPoints: StationElevation[];
  maxGradePct: number;
  minGradePct?: number;
  pviCount?: number;
  pviSpacing?: number;
  kCrest?: number;
  kSag?: number;
  fillShrinkFactor?: number; // e.g., 1.10 means 10% extra fill needed
  corridorWidthM?: number; // approximate width to report volumetric cut/fill estimate
}

export interface BalancedProfileResult {
  pvis: BalancedPvi[];
  samples: Array<{
    station: number;
    eg: number;
    fg: number;
    diff: number; // fg - eg (+ fill, - cut)
  }>;
  metrics: {
    startStation: number;
    endStation: number;
    length: number;
    cutAreaM2: number;
    fillAreaM2: number;
    adjustedFillAreaM2: number;
    netAreaM2: number;
    cutVolumeM3: number;
    fillVolumeM3: number;
    balanceRatioPct: number;
    offsetAppliedM: number;
    maxAbsGradePct: number;
    clampedSegments: number;
  };
}

function interpolate(points: StationElevation[], station: number): number {
  if (points.length === 0) return 0;
  if (station <= points[0].station) return points[0].elevation;
  if (station >= points[points.length - 1].station) return points[points.length - 1].elevation;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (station >= a.station && station <= b.station) {
      const span = b.station - a.station;
      if (span <= 1e-9) return a.elevation;
      const t = (station - a.station) / span;
      return a.elevation + (b.elevation - a.elevation) * t;
    }
  }
  return points[points.length - 1].elevation;
}

function smoothWindowElevation(points: StationElevation[], station: number, halfWindow: number): number {
  const start = station - halfWindow;
  const end = station + halfWindow;
  const steps = 6;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const s = start + ((end - start) * i) / steps;
    sum += interpolate(points, s);
  }
  return sum / (steps + 1);
}

function computeBalanceDiff(
  pvis: Array<{ station: number; elevation: number }>,
  egPoints: StationElevation[],
  offset: number,
  fillShrinkFactor: number
): { cutArea: number; fillArea: number; net: number } {
  let cutArea = 0;
  let fillArea = 0;
  for (let i = 0; i < egPoints.length - 1; i++) {
    const s0 = egPoints[i].station;
    const s1 = egPoints[i + 1].station;
    const dx = s1 - s0;
    if (dx <= 0) continue;
    const d0 = interpolate(pvis, s0) + offset - egPoints[i].elevation;
    const d1 = interpolate(pvis, s1) + offset - egPoints[i + 1].elevation;
    const avg = (d0 + d1) * 0.5;
    if (avg >= 0) {
      fillArea += avg * dx;
    } else {
      cutArea += Math.abs(avg) * dx;
    }
  }
  const adjustedFill = fillArea * fillShrinkFactor;
  return { cutArea, fillArea, net: adjustedFill - cutArea };
}

/**
 * Generates an engineering-grade adjusted & cut/fill balanced design profile (FG)
 * from an Existing Ground (EG) station/elevation series.
 */
export function computeBalancedProfile(options: BalanceProfileOptions): BalancedProfileResult {
  const egSorted = [...options.egPoints]
    .filter((p) => Number.isFinite(p.station) && Number.isFinite(p.elevation))
    .sort((a, b) => a.station - b.station);

  if (egSorted.length < 2) {
    throw new Error('Se requieren al menos 2 estaciones válidas en el perfil de terreno natural (EG).');
  }

  const maxGrade = Math.max(0.5, Math.min(25, options.maxGradePct || 8)) / 100;
  const minGrade = Math.max(0, options.minGradePct ?? 0.3) / 100;
  const kCrest = Math.max(1, options.kCrest ?? 12);
  const kSag = Math.max(1, options.kSag ?? 15);
  const shrink = Math.max(0.7, Math.min(1.6, options.fillShrinkFactor ?? 1.0));
  const width = Math.max(1, options.corridorWidthM ?? 10);

  const startSta = egSorted[0].station;
  const endSta = egSorted[egSorted.length - 1].station;
  const length = Math.max(1, endSta - startSta);

  // Pick PVI stations evenly by spacing or count
  const targetSpacing =
    options.pviSpacing && options.pviSpacing >= 10
      ? options.pviSpacing
      : options.pviCount && options.pviCount >= 2
      ? length / (options.pviCount - 1)
      : Math.max(40, Math.min(150, length / 6));

  const pviStations: number[] = [startSta];
  let curr = startSta + targetSpacing;
  while (curr < endSta - targetSpacing * 0.45) {
    pviStations.push(Number(curr.toFixed(3)));
    curr += targetSpacing;
  }
  pviStations.push(endSta);

  // 1) Initial smoothed elevations at PVIs
  const basePvis = pviStations.map((st, idx) => ({
    station: st,
    elevation:
      idx === 0 || idx === pviStations.length - 1
        ? interpolate(egSorted, st)
        : smoothWindowElevation(egSorted, st, targetSpacing * 0.35),
  }));

  // 2) Enforce max grade constraint (forward + backward relaxation pass)
  let clampedSegments = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < basePvis.length; i++) {
      const dx = basePvis[i].station - basePvis[i - 1].station;
      const maxDz = maxGrade * dx;
      const dz = basePvis[i].elevation - basePvis[i - 1].elevation;
      if (dz > maxDz) {
        basePvis[i].elevation = basePvis[i - 1].elevation + maxDz;
        clampedSegments++;
      } else if (dz < -maxDz) {
        basePvis[i].elevation = basePvis[i - 1].elevation - maxDz;
        clampedSegments++;
      }
    }
    for (let i = basePvis.length - 2; i >= 0; i--) {
      const dx = basePvis[i + 1].station - basePvis[i].station;
      const maxDz = maxGrade * dx;
      const dz = basePvis[i].elevation - basePvis[i + 1].elevation;
      if (dz > maxDz) {
        basePvis[i].elevation = basePvis[i + 1].elevation + maxDz;
        clampedSegments++;
      } else if (dz < -maxDz) {
        basePvis[i].elevation = basePvis[i + 1].elevation - maxDz;
        clampedSegments++;
      }
    }
  }

  // 3) Avoid flat grades below minGrade if requested (gentle nudge on interior segments)
  if (minGrade > 0) {
    for (let i = 1; i < basePvis.length - 1; i++) {
      const dx = basePvis[i].station - basePvis[i - 1].station;
      const dz = basePvis[i].elevation - basePvis[i - 1].elevation;
      const g = dx > 0 ? Math.abs(dz / dx) : 0;
      if (g < minGrade && Math.abs(dz) > 1e-6) {
        const sign = dz >= 0 ? 1 : -1;
        basePvis[i].elevation = basePvis[i - 1].elevation + sign * minGrade * dx;
      }
    }
  }

  // 4) Bisection vertical shift to balance Cut vs. Adjusted Fill
  let lo = -25;
  let hi = 25;
  while (computeBalanceDiff(basePvis, egSorted, lo, shrink).net > 0 && lo > -200) lo *= 2;
  while (computeBalanceDiff(basePvis, egSorted, hi, shrink).net < 0 && hi < 200) hi *= 2;

  let offset = 0;
  for (let iter = 0; iter < 40; iter++) {
    offset = (lo + hi) * 0.5;
    const { net } = computeBalanceDiff(basePvis, egSorted, offset, shrink);
    if (Math.abs(net) < 0.05) break;
    if (net > 0) hi = offset;
    else lo = offset;
  }

  const shiftedPvis = basePvis.map((p) => ({
    station: Number(p.station.toFixed(3)),
    elevation: Number((p.elevation + offset).toFixed(3)),
  }));

  // 5) Compute grades, recommended vertical curve lengths (L = K * A) and metrics
  let maxAbsGradePct = 0;
  const pvis: BalancedPvi[] = shiftedPvis.map((p, idx) => {
    const gradeInPct =
      idx > 0
        ? ((p.elevation - shiftedPvis[idx - 1].elevation) /
            Math.max(1e-6, p.station - shiftedPvis[idx - 1].station)) *
          100
        : null;
    const gradeOutPct =
      idx < shiftedPvis.length - 1
        ? ((shiftedPvis[idx + 1].elevation - p.elevation) /
            Math.max(1e-6, shiftedPvis[idx + 1].station - p.station)) *
          100
        : null;

    if (gradeInPct !== null) maxAbsGradePct = Math.max(maxAbsGradePct, Math.abs(gradeInPct));
    if (gradeOutPct !== null) maxAbsGradePct = Math.max(maxAbsGradePct, Math.abs(gradeOutPct));

    let curveLength = 0;
    if (gradeInPct !== null && gradeOutPct !== null) {
      const a = Math.abs(gradeOutPct - gradeInPct);
      const isCrest = gradeOutPct < gradeInPct;
      const k = isCrest ? kCrest : kSag;
      const maxPrev = (p.station - shiftedPvis[idx - 1].station) * 0.85;
      const maxNext = (shiftedPvis[idx + 1].station - p.station) * 0.85;
      const rawL = Math.max(20, Math.ceil((k * a) / 5) * 5);
      curveLength = Number(Math.min(rawL, maxPrev, maxNext).toFixed(2));
      if (curveLength < 10) curveLength = 0;
    }

    const egElevation = Number(interpolate(egSorted, p.station).toFixed(3));
    return {
      station: p.station,
      elevation: p.elevation,
      egElevation,
      cutFillDelta: Number((p.elevation - egElevation).toFixed(3)),
      gradeInPct: gradeInPct !== null ? Number(gradeInPct.toFixed(2)) : null,
      gradeOutPct: gradeOutPct !== null ? Number(gradeOutPct.toFixed(2)) : null,
      curveLength,
    };
  });

  const finalBalance = computeBalanceDiff(shiftedPvis, egSorted, 0, shrink);
  const adjustedFillArea = finalBalance.fillArea * shrink;
  const maxSide = Math.max(finalBalance.cutArea, adjustedFillArea, 1e-6);
  const balanceRatioPct = Number(((Math.min(finalBalance.cutArea, adjustedFillArea) / maxSide) * 100).toFixed(1));

  const samples = egSorted.map((pt) => {
    const fg = Number(interpolate(shiftedPvis, pt.station).toFixed(3));
    return {
      station: Number(pt.station.toFixed(3)),
      eg: Number(pt.elevation.toFixed(3)),
      fg,
      diff: Number((fg - pt.elevation).toFixed(3)),
    };
  });

  return {
    pvis,
    samples,
    metrics: {
      startStation: Number(startSta.toFixed(3)),
      endStation: Number(endSta.toFixed(3)),
      length: Number(length.toFixed(2)),
      cutAreaM2: Number(finalBalance.cutArea.toFixed(2)),
      fillAreaM2: Number(finalBalance.fillArea.toFixed(2)),
      adjustedFillAreaM2: Number(adjustedFillArea.toFixed(2)),
      netAreaM2: Number(finalBalance.net.toFixed(2)),
      cutVolumeM3: Number((finalBalance.cutArea * width).toFixed(1)),
      fillVolumeM3: Number((adjustedFillArea * width).toFixed(1)),
      balanceRatioPct,
      offsetAppliedM: Number(offset.toFixed(3)),
      maxAbsGradePct: Number(maxAbsGradePct.toFixed(2)),
      clampedSegments,
    },
  };
}
