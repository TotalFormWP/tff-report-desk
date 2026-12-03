// Published norms used for ratings. Every number is copied exactly from the team briefing's
// "Norm tables" tab, which was checked line by line against each source. Nothing here is
// estimated, smoothed or filled in between published values.
//
// 5-level tests store the 20th, 40th, 60th and 80th percentiles.
// Shuttle and up-and-go times are "lower is better", so their columns run slower → faster.

export const SOURCES = {
  grip: 'US NHANES 2011–12 (Perna et al., 2016, Table 1)',
  eurofit: 'European youth norms, 2,779,165 results (Tomkinson et al., 2018)',
  pushups: 'US President’s Challenge standards (1985 national school survey, re-checked 1998)',
  sft: 'Senior Fitness Test normal ranges (Jones & Rikli, 2002)',
  sls: 'Unipedal stance averages (Springer et al., 2007)',
};

// Grip strength, best right + best left, pounds. Age groups as published.
export const GRIP = {
  male: [
    [9, 11, 65.8, 76.8, 84.0, 95.3],
    [12, 15, 99.2, 124.2, 147.1, 170.9],
    [16, 19, 163.9, 180.3, 194.3, 209.7],
    [20, 29, 178.2, 200.4, 218.0, 241.4],
    [30, 39, 184.7, 209.5, 224.6, 245.3],
    [40, 49, 180.0, 198.2, 212.4, 234.4],
    [50, 59, 161.9, 188.1, 203.3, 220.2],
    [60, 69, 152.2, 176.5, 191.6, 206.0],
    [70, 200, 128.7, 146.0, 162.1, 178.1],
  ],
  female: [
    [9, 11, 61.9, 71.5, 81.0, 93.9],
    [12, 15, 95.7, 105.1, 114.2, 128.5],
    [16, 19, 107.8, 117.5, 126.6, 141.7],
    [20, 29, 112.7, 125.9, 135.8, 148.4],
    [30, 39, 117.9, 128.8, 139.6, 154.2],
    [40, 49, 114.5, 125.2, 138.1, 154.1],
    [50, 59, 106.9, 117.7, 128.0, 141.7],
    [60, 69, 100.3, 114.0, 119.7, 131.2],
    [70, 200, 76.7, 88.4, 100.2, 113.7],
  ],
};

// Youth tests by single year of age, 10–17. [20th, 40th, 60th, 80th]
export const YOUTH = {
  // Standing broad jump, centimetres (the app converts inches × 2.54).
  broad_jump: {
    male: { 10: [124.6, 137.0, 147.7, 160.1], 11: [133.3, 146.3, 157.5, 170.5], 12: [141.2, 154.8, 166.5, 180.1],
      13: [149.3, 163.6, 175.9, 190.2], 14: [159.6, 174.8, 188.0, 203.2], 15: [169.8, 186.0, 199.8, 215.9],
      16: [176.9, 193.6, 207.9, 224.6], 17: [181.6, 198.5, 213.1, 230.1] },
    female: { 10: [114.9, 127.0, 137.5, 149.8], 11: [122.6, 135.2, 146.0, 158.7], 12: [128.6, 141.6, 152.7, 165.8],
      13: [131.6, 144.8, 156.1, 169.3], 14: [133.6, 146.8, 158.3, 171.6], 15: [134.8, 148.1, 159.6, 173.1],
      16: [135.5, 148.8, 160.4, 173.8], 17: [137.2, 150.6, 162.3, 175.8] },
  },
  // 30-second sit-ups, repetitions.
  situps: {
    male: { 10: [15, 18, 20, 23], 11: [16, 19, 22, 24], 12: [17, 20, 22, 25], 13: [18, 21, 23, 26],
      14: [19, 22, 24, 27], 15: [20, 23, 25, 28], 16: [21, 24, 26, 29], 17: [22, 24, 27, 29] },
    female: { 10: [14, 17, 19, 22], 11: [15, 17, 20, 22], 12: [15, 18, 20, 23], 13: [15, 18, 20, 23],
      14: [16, 18, 20, 23], 15: [16, 19, 21, 23], 16: [16, 19, 21, 23], 17: [17, 19, 21, 24] },
  },
  // Flexed-arm hang, seconds.
  flexed_arm_hang: {
    male: { 10: [3.48, 6.20, 10.10, 17.65], 11: [3.66, 6.51, 10.60, 18.46], 12: [3.87, 6.89, 11.19, 19.39],
      13: [4.33, 7.70, 12.44, 21.34], 14: [5.72, 10.05, 15.96, 26.61], 15: [8.26, 14.04, 21.50, 34.18],
      16: [10.98, 17.87, 26.28, 39.77], 17: [13.07, 20.45, 29.04, 42.19] },
    female: { 10: [2.24, 4.03, 6.57, 11.42], 11: [2.23, 4.03, 6.59, 11.48], 12: [2.23, 4.03, 6.60, 11.50],
      13: [2.23, 4.03, 6.62, 11.56], 14: [2.22, 4.06, 6.72, 11.82], 15: [2.23, 4.13, 6.91, 12.34],
      16: [2.27, 4.30, 7.33, 13.33], 17: [2.40, 4.67, 8.11, 15.07] },
  },
  // 10×5 m shuttle, seconds, lower is better: [20th (slower), 40th, 60th, 80th (faster)].
  shuttle_10x5: {
    male: { 10: [24.98, 23.15, 21.78, 20.38], 11: [24.16, 22.55, 21.33, 20.07], 12: [23.39, 21.96, 20.86, 19.72],
      13: [22.70, 21.40, 20.39, 19.33], 14: [22.15, 20.92, 19.96, 18.95], 15: [21.73, 20.53, 19.60, 18.62],
      16: [21.37, 20.20, 19.28, 18.32], 17: [21.07, 19.91, 19.01, 18.06] },
    female: { 10: [25.76, 23.95, 22.63, 21.30], 11: [24.64, 23.15, 22.04, 20.90], 12: [24.13, 22.77, 21.74, 20.68],
      13: [23.90, 22.58, 21.58, 20.54], 14: [23.83, 22.51, 21.51, 20.49], 15: [23.82, 22.51, 21.51, 20.48],
      16: [23.81, 22.49, 21.50, 20.47], 17: [23.79, 22.48, 21.48, 20.46] },
  },
};

// 90° push-ups, ages 10–17: [50th, 85th]. Three levels only.
export const PUSHUPS_90 = {
  male: { 10: [14, 22], 11: [15, 27], 12: [18, 31], 13: [24, 39], 14: [24, 40], 15: [30, 42], 16: [30, 44], 17: [37, 53] },
  female: { 10: [13, 20], 11: [11, 19], 12: [10, 20], 13: [11, 21], 14: [10, 20], 15: [15, 20], 16: [12, 24], 17: [16, 25] },
};

// Senior Fitness Test normal ranges (25th–75th percentile), ages 60–94 in 5-year groups.
// Up-and-go is lower-is-better: stored as [slow end, fast end] exactly as published.
export const SFT = {
  male: {
    60: { chair_stand: [14, 19], arm_curl: [16, 22], step_2min: [87, 115], up_and_go: [5.6, 3.8], back_scratch: [-6.5, 0.0] },
    65: { chair_stand: [12, 18], arm_curl: [15, 21], step_2min: [86, 116], up_and_go: [5.7, 4.3], back_scratch: [-7.5, -1.0] },
    70: { chair_stand: [12, 17], arm_curl: [14, 21], step_2min: [80, 110], up_and_go: [6.0, 4.2], back_scratch: [-8.0, -1.0] },
    75: { chair_stand: [11, 17], arm_curl: [13, 19], step_2min: [73, 109], up_and_go: [7.2, 4.6], back_scratch: [-9.0, -2.0] },
    80: { chair_stand: [10, 15], arm_curl: [13, 19], step_2min: [71, 103], up_and_go: [7.6, 5.2], back_scratch: [-9.5, -2.0] },
    85: { chair_stand: [8, 14], arm_curl: [11, 17], step_2min: [59, 91], up_and_go: [8.9, 5.3], back_scratch: [-10.0, -3.0] },
    90: { chair_stand: [7, 12], arm_curl: [10, 14], step_2min: [52, 86], up_and_go: [10.0, 6.2], back_scratch: [-10.5, -4.0] },
  },
  female: {
    60: { chair_stand: [12, 17], arm_curl: [13, 19], step_2min: [75, 107], up_and_go: [6.0, 4.4], back_scratch: [-3.0, 1.5] },
    65: { chair_stand: [11, 16], arm_curl: [12, 18], step_2min: [73, 107], up_and_go: [6.4, 4.8], back_scratch: [-3.5, 1.5] },
    70: { chair_stand: [10, 15], arm_curl: [12, 17], step_2min: [68, 101], up_and_go: [7.1, 4.9], back_scratch: [-4.0, 1.0] },
    75: { chair_stand: [10, 15], arm_curl: [11, 17], step_2min: [68, 100], up_and_go: [7.4, 5.2], back_scratch: [-5.0, 0.5] },
    80: { chair_stand: [9, 14], arm_curl: [10, 16], step_2min: [60, 91], up_and_go: [8.7, 5.7], back_scratch: [-5.5, 0.0] },
    85: { chair_stand: [8, 13], arm_curl: [10, 15], step_2min: [55, 85], up_and_go: [9.6, 6.2], back_scratch: [-7.0, -1.0] },
    90: { chair_stand: [4, 11], arm_curl: [8, 13], step_2min: [44, 72], up_and_go: [11.5, 7.3], back_scratch: [-8.0, -1.0] },
  },
};

// Single-leg stance reference averages, seconds (best of 3, 45 s cap).
// [minAge, maxAge, women eyes open, men eyes open, women eyes closed, men eyes closed]
export const SLS = [
  [18, 39, 45.1, 44.4, 13.1, 16.9],
  [40, 49, 42.1, 41.6, 13.5, 12.0],
  [50, 59, 40.9, 41.5, 7.9, 8.6],
  [60, 69, 30.4, 33.8, 3.6, 5.1],
  [70, 79, 16.7, 25.9, 3.7, 2.6],
  [80, 200, 10.6, 8.7, 2.1, 1.8],
];

export function gripCuts(age, sex) {
  const rows = GRIP[sex];
  if (!rows || age < 9) return null;
  const r = rows.find(([lo, hi]) => age >= lo && age <= hi);
  return r ? { group: r[1] >= 200 ? `${r[0]}+` : `${r[0]}–${r[1]}`, cuts: r.slice(2) } : null;
}

export function youthCuts(test, age, sex) {
  const t = YOUTH[test];
  return t && t[sex] && t[sex][age] ? t[sex][age] : null;
}

export function pushupCuts(age, sex) {
  return PUSHUPS_90[sex] && PUSHUPS_90[sex][age] ? PUSHUPS_90[sex][age] : null;
}

export function sftRange(test, age, sex) {
  if (!SFT[sex] || age < 60 || age > 94) return null;
  const lo = age >= 90 ? 90 : Math.floor(age / 5) * 5;
  const row = SFT[sex][lo];
  return row && row[test] ? { group: `${lo}–${lo + 4}`, range: row[test] } : null;
}

export function slsAverage(age, sex, eyes) {
  if (age < 18 || !['male', 'female'].includes(sex)) return null;
  const r = SLS.find(([lo, hi]) => age >= lo && age <= hi);
  if (!r) return null;
  const idx = (eyes === 'closed' ? 4 : 2) + (sex === 'male' ? 1 : 0);
  return { group: r[1] >= 200 ? `${r[0]}+` : `${r[0]}–${r[1]}`, average: r[idx] };
}
