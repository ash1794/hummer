"""Fit projected tail and weight-shift cues from one recorded sit.

Run with Python and NumPy. --write updates only the numeric observations in
src/sit.js. This is a timing study from a moving, oblique rear view. It cannot
determine joint depth, bone length or metric dimensions. The limb and spine
constraints belong to the game. No photographs or recordings are required.

64 manually marked observations at 15 Hz in a 264 x 248 working crop starting
33.900 s into the tunnel clip. Coordinates increase rightwards and downwards.
Each row records frame, visible tail root, approximate middle of the plume,
dark tip centre, leading shoulder marking, and floor at the rear foot. The tip
is obscured near the end. Missing coordinates are not used for training or
scoring. The rear foot and root move together with small camera adjustments.
"""
import argparse
from pathlib import Path
import numpy as np

MARKS = """
 0 104  51 104 101 126 140  76 22 162
 1 104  52 104 102 121 140  76 23 163
 2 105  53 104 102 110 139  77 24 164
 3 105  55 103 103  99 138  77 25 167
 4 105  57 100 104  83 138  77 27 168
 5 105  59  96 105  67 136  78 28 169
 6 105  61  91 105  54 131  77 30 170
 7 105  63  86 105  42 126  76 31 172
 8 105  66  83 105  35 125  76 33 173
 9 105  68  82 108  36 131  76 35 174
10 105  71  84 113  42 141  76 37 175
11 106  73  86 118  57 152  76 39 176
12 107  75  92 125  79 164  76 41 177
13 108  77 101 128 105 173  77 43 178
14 109  78 108 132 136 175  77 44 179
15 110  80 112 137 161 173  77 46 180
16 110  81 120 147 173 163  77 49 183
17 110  82 122 148 173 150  77 51 183
18 110  83 122 149 162 140  77 55 184
19 110  84 123 150 150 138  77 58 185
20 112  86 122 151 157 152  77 59 186
21 115  88 119 150 161 176  77 60 186
22 119  91 116 151 141 195  77 62 187
23 121  94 114 151 107 198  77 65 187
24 123  97 109 150  84 180  77 70 188
25 125  99 108 150  65 165  77 76 188
26 129 104 108 149  54 154  77 82 188
27 129 106 109 150  51 146  77 82 188
28 130 105 111 150  60 147  77 82 187
29 131 104 111 149  68 147  78 81 187
30 133 104 115 148  74 144  79 81 186
31 137 104 117 147  80 141  80 81 186
32 140 104 145 128  83 134  83 84 185
33 142 106 156  92 102  92  83 86 184
34 145 108 170  89 143  49  86 89 184
35 149 110 182  84 179  44  86 88 184
36 151 111 202  88 196  46  87 87 184
37 151 112 210  92 207  48  87 86 184
38 149 115 216  93 212  49  87 84 184
39 148 119 220  99 220  53  88 83 184
40 147 125 212 111 225  57  89 86 184
41 146 132 210 120 234  66  90 86 185
42 146 143 212 130 247  77  91 87 187
43 145 153 210 150 248  96  95 88 189
44 146 161 202 165 239 125  98 85 190
45 146 166 195 172 245 140 103 81 191
46 144 171 193 179 241 154 108 77 191
47 144 173 191 182 236 160 112 75 192
48 144 174 190 184 231 164 113 72 192
49 144 175 190 187 226 169 113 70 192
50 144 176 187 191  nan nan 114 70 192
51 144 177 178 197  nan nan 114 70 192
52 144 177 164 201 142 211 114 70 192
53 144 177 138 207  84 210 115 69 192
54 144 176 118 207  68 199 116 69 192
55 144 176 117 207  63 196 116 69 192
56 144 175 116 207  64 195 116 68 191
57 145 175 117 206  65 196 117 68 191
58 145 175 118 206  65 196 117 68 191
59 146 174 119 205  67 195 118 68 191
60 148 174 120 205  69 193 119 67 191
61 151 173 122 204  72 192 120 66 190
62 153 172 124 203  74 191 121 65 189
63 155 171 127 201  76 189 123 64 188
"""
NAMES = ('root x', 'root y', 'middle x', 'middle y', 'tip x', 'tip y',
         'shoulder x', 'shoulder y', 'floor')


def fit(data, train):
    """Regularized least squares on a uniform grid with a bending penalty."""
    n, channels = data.shape
    second = np.diff(np.eye(n), n=2, axis=0)
    penalty = second.T @ second
    result = np.empty_like(data)
    # Marking uncertainty is higher for the moving tip and shoulder than
    # for the large, slowly changing rump and floor contact.
    for i, strength in enumerate((2, 2, .35, .35, .09, .09, 3, 1, 4)):
        valid = train & np.isfinite(data[:, i])
        matrix = np.diag(valid.astype(float)) + strength*penalty
        result[:, i] = np.linalg.solve(matrix, np.where(valid, data[:, i], 0))
    return result


def motion(fitted):
    x, y, mx, my, tx, ty, _, shoulder, floor = fitted.T
    # Express projected heights relative to the supporting floor. Normalize
    # with the pre-sit and end holds. Keep lateral signs in cat coordinates.
    clearance = floor-y
    down = np.clip((93-clearance)/(93-15), 0, 1)
    chest = np.clip((floor-shoulder-98)/24, 0, 1)
    # Each projected section is roughly 65 px when seen broadside. The
    # offsets are screen directions, not reconstructed rotations.
    return np.column_stack([down, chest, (x-mx)/68, (y-my)/68, (mx-tx)/62, (my-ty)/62])


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--write', action='store_true')
    args = cli.parse_args()
    records = np.array([[float(k) for k in row.split()]
                        for row in MARKS.strip().splitlines()])
    n = len(records)
    assert records.shape == (64, 10) and np.array_equal(records[:, 0], np.arange(n))
    data = records[:, 1:]
    withheld = np.arange(n) % 5 == 3
    predicted = fit(data, ~withheld)
    error = abs(data[withheld] - predicted[withheld])
    print(f'{n} frames, {n-withheld.sum()} for fitting, {withheld.sum()} held out')
    print('Held-out coordinate MAE (working pixels)')
    for name, value in zip(NAMES, np.nanmean(error, axis=0)):
        print(f'{name:>12} {value:.2f}')
    print('Peak tip residual', round(float(np.nanmax(error[:, 4:6])), 2))
    values = motion(fit(data, np.ones(n, dtype=bool)))
    assert np.isfinite(values).all()
    print('First half descent frame', np.argmax(values[:, 0] > .5))
    print('Highest observed tip', np.nanargmin(data[:, 5]))
    print('Tip crosses root on return', 47+np.argmax(data[47:, 4] < data[47:, 0]))
    path = Path(__file__).resolve().parents[1] / 'src' / 'sit.js'
    source = path.read_text()
    first = source.index('// START FIT')+len('// START FIT')
    last = source.index('// END FIT')
    rows = ['  ' + ','.join(f'{x:.4f}' for x in row) + ',' for row in values]
    updated = source[:first] + '\n' + '\n'.join(rows) + '\n' + source[last:]
    if args.write:
        path.write_text(updated)
    else:
        assert updated == source, 'Run with --write and review the changed observations.'


if __name__ == '__main__':
    main()
