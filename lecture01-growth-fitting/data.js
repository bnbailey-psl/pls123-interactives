// Hall, A.J., Connor, D.J., Sadras, V.O. (1995). Radiation-use efficiency of sunflower
// crops: effects of specific leaf nitrogen and ontogeny. Field Crops Research 41:65–77.
//
// Points digitized from Fig. 3: cumulative oil-corrected dry weight (g m^-2) vs.
// cumulative intercepted short-wave radiation (MJ m^-2), one point per harvest.
// Treatments: density d1 = 2.4, d2 = 4.8 plants m^-2; nitrogen n0 = 0, n1 = 5 g N m^-2.
//
// Source files (PLS100b): Hall_etal_1995_RUE.txt        -> d1n0
//                         Hall_etal_1995_N0treatment.txt -> d2n0
//                         Hall_etal_1995_N1treatment.txt -> d2n1
// (matched to the symbols in Fig. 3 by their end-of-season values).

export const DATASETS = [
  {
    id: 'd1n0',
    name: 'Low density, no N',
    detail: '2.4 plants m⁻², 0 g N m⁻²',
    color: 'var(--series-1)',
    R: [120.1703, 221.263, 348.0281, 479.7808, 652.8308, 797.0144, 889.9877],
    W: [60.3611, 148.74, 265.2265, 415.7911, 568.4425, 634.8838, 639.0581],
  },
  {
    id: 'd2n0',
    name: 'High density, no N',
    detail: '4.8 plants m⁻², 0 g N m⁻²',
    color: 'var(--series-2)',
    R: [140.6999, 243.4724, 366.7124, 505.3083, 673.1431, 820.7483, 922.2756],
    W: [84.4503, 180.8486, 313.3601, 471.9545, 634.6155, 715.0716, 719.2831],
  },
  {
    id: 'd2n1',
    name: 'High density, +N',
    detail: '4.8 plants m⁻², 5 g N m⁻²',
    color: 'var(--series-3)',
    R: [134.5248, 246.2079, 372.8686, 527.927, 709.4922, 866.6167, 970.8862],
    W: [86.3585, 185.764, 342.3319, 523.2049, 726.1772, 863.1538, 914.22],
  },
];
