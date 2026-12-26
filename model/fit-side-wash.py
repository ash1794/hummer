"""Refit Hummer's side wash using only the numerical annotations below.

Run python model/fit-side-wash.py for validation, or add --write to replace
just the curve table in src/side-wash.js. Requires Python 3 and NumPy.

Coordinates are projected pixels in a fixed 960 x 840 working crop, positive
right and down. To remove hand-held camera motion, track static upholstery
features with pyramidal Lucas-Kanade and refit the seat plane each frame
using a RANSAC homography. The median across frames of the median held-out
feature residual was 0.22 px. The cat sits above that plane, so parallax
remains. This is neither a depth measurement nor a joint-angle ground truth.

Each row gives a 30 Hz frame index, nose x/y, shoulder x, back y, white toe y,
striped toe x/y, visible tongue length, extra jaw opening (all in pixels),
then estimated eyelid closure in tenths. Landmarks used for fitting are

* the nose center located by local red contrast, checked against the muzzle
  and manually corrected where the tongue or lip was more saturated. The
  front of the muzzle substitutes for the nose at deep flexion.
* the rightmost bright shoulder edge (median over y 391..436), dorsal edge
  (median over x 461..488), and low white toe edge (x 665..742), with a
  7 px median filter after thresholding luminance at 164/255.
* the center of the striped leg's white toes, followed via optical flow
  between manual anchors as it uncurls, then by the bright pad silhouette.
* visible tongue length and lid closure graded by eye. Extra jaw opening
  measures the final parting of the lips without a protruding tongue.
  -1 marks missing observations when the face turns into the coat.
  The fit bridges gaps in eyelid closure. Tongue visibility is pinned to
  zero under occlusion. Hidden tongue contact cannot be inferred.

The validation split holds out every fifth frame including frame 2. It tests
temporal interpolation within this performance. Neighboring observations
are correlated, and this says nothing about accuracy on a different take.
All fitted knots, including the ones shipped, exclude the validation rows.
"""
from argparse import ArgumentParser
from io import StringIO
from pathlib import Path

import numpy as np


OBSERVATIONS = """\
  0 614 349 760 416 549 714 454  5  0 10
  1 618 347 761 416 560 718 459  7  0 10
  2 621 345 763 416 570 720 464 10  0 10
  3 624 344 764 416 577 723 468 13  0 10
  4 625 344 765 416 583 727 472 14  0 10
  5 624 344 766 416 589 731 475 16  0 10
  6 623 345 766 416 592 733 478 18  0 10
  7 621 347 766 416 595 732 479 12  0  9
  8 619 353 766 416 596 734 480  5  0  9
  9 617 358 766 416 595 734 479  1  0  9
 10 616 361 766 416 593 733 478  0  0  9
 11 614 359 765 416 589 731 475  0  0  9
 12 614 357 764 416 584 729 473  0  0  9
 13 613 353 764 416 580 728 471  6  0  9
 14 613 350 764 416 577 726 470 11  0  9
 15 611 345 764 416 574 725 468 15  0 10
 16 610 339 763 416 570 724 467 19  0 10
 17 610 334 762 416 565 723 464 22  0 10
 18 611 332 762 416 561 721 462 23  0 10
 19 613 334 762 416 560 721 462 21  0 10
 20 616 338 762 415 564 722 463 17  0  9
 21 621 345 762 414 570 722 465 13  0  7
 22 627 348 762 415 579 724 468 10  0  6
 23 634 347 763 414 588 725 472 12  0  4
 24 640 345 764 414 599 727 476 14  0  3
 25 647 345 765 414 609 730 482 16  0  2
 26 653 348 766 414 618 734 488 17  0  2
 27 657 352 767 414 626 736 495 19  0  2
 28 661 355 768 413 631 742 503 21  0  1
 29 664 357 768 413 633 748 511 22  0  1
 30 665 361 768 413 633 752 515 13  0  1
 31 663 366 768 413 633 752 518  2  0  1
 32 660 369 769 412 633 751 518  0  0  2
 33 657 369 769 412 632 750 517  0  0  2
 34 652 367 769 412 631 749 515  0  0  3
 35 645 362 769 413 630 748 513  0  0  4
 36 640 356 769 413 628 747 512  0  0  5
 37 634 350 768 413 627 746 511  6  0  6
 38 629 345 768 414 624 745 511 13  0  7
 39 625 336 767 414 620 744 509 19  0  8
 40 622 330 766 414 613 744 509 24  0 10
 41 620 325 765 414 605 742 508 27  0 10
 42 619 323 764 414 595 740 506 27  0 10
 43 618 325 764 415 587 738 504 26  0 10
 44 619 330 763 415 583 737 503 24  0 10
 45 620 338 764 414 584 736 502 20  0  9
 46 624 347 764 414 589 737 503 17  0  8
 47 629 353 764 414 596 740 505 14  0  6
 48 632 353 765 414 606 743 509 13  0  5
 49 637 351 765 414 616 746 513 15  0  5
 50 642 351 766 414 623 748 517 17  0  4
 51 647 352 766 414 629 749 521 18  0  4
 52 651 353 767 414 631 751 524 19  0  4
 53 654 356 768 413 632 753 528 20  0  4
 54 655 359 768 413 634 755 531 22  0  4
 55 653 363 768 413 635 756 533  9  0  4
 56 648 366 768 413 635 757 535  1  0  4
 57 642 369 768 413 635 758 535  0  0  5
 58 635 369 767 413 635 758 535  0  0  5
 59 627 368 766 413 635 758 534  0  0  5
 60 620 368 764 413 635 757 534  0  0  5
 61 614 371 764 412 635 756 534  0  0  5
 62 609 374 762 412 636 755 533  2  0  5
 63 603 377 760 412 638 752 530 10  0  5
 64 597 379 758 411 639 748 526 14  0  5
 65 592 384 756 412 640 746 524 16  0  5
 66 590 392 752 412 640 747 524 16  0  5
 67 588 400 748 413 639 745 525 15  0  6
 68 586 407 745 414 638 744 527  8  0  7
 69 585 416 742 414 638 748 526  2  0  8
 70 583 422 740 414 638 758 517  0  0  8
 71 579 430 740 416 638 786 513  0  0  8
 72 573 432 739 415 638 815 523  0  0  8
 73 570 434 738 415 638 825 522  0  0  8
 74 566 434 736 415 638 827 524  2  0  8
 75 560 434 734 416 637 827 527  3  0  8
 76 559 432 732 416 636 825 528  4  0  8
 77 558 434 729 416 636 824 530  4  0  8
 78 555 436 728 416 635 821 530  3  0  8
 79 554 439 726 415 635 819 530  0  0  8
 80 554 444 725 414 634 819 530  0  0  8
 81 556 451 724 414 634 823 532  0  0  7
 82 558 460 723 414 635 824 533  0  0  7
 83 561 467 722 414 635 823 534  0  0  7
 84 559 475 720 414 636 819 533  0  0  7
 85 561 478 718 416 637 820 535  2  0  7
 86 562 483 715 414 638 819 536  6  0  7
 87 562 490 712 414 639 819 537  2  0  8
 88 562 493 708 414 639 818 537  0  0  8
 89 565 494 705 415 640 818 538  0  0  9
 90 565 495 702 416 641 817 539 -1  0 -1
 91 563 497 698 416 641 817 539 -1  0 -1
 92 560 497 696 416 641 817 540 -1  0 -1
 93 562 501 694 416 641 817 540 -1  0 -1
 94 562 503 693 416 641 817 540 -1  0 -1
 95 563 504 692 416 641 817 540 -1  0 -1
 96 561 511 692 415 642 817 540 -1  0 -1
 97 560 513 691 414 642 816 540 -1  0 -1
 98 558 516 691 414 642 817 541 -1  0 -1
 99 569 517 690 413 642 817 541 -1  0 -1
100 575 521 690 412 643 817 541 -1  0 -1
101 583 526 690 412 643 816 541 -1  0 -1
102 591 531 688 412 643 817 541 -1  0 -1
103 600 536 688 411 643 816 541 -1  0 -1
104 611 543 688 410 644 816 541 -1  0 -1
105 622 547 689 410 645 816 541 -1  0 -1
106 627 554 689 410 645 818 542  0  0  9
107 632 558 689 410 645 818 542  0  0  9
108 635 560 689 408 645 818 542  0  0  9
109 634 563 690 408 645 818 542  0  0  9
110 630 563 691 408 645 818 542  0  0  9
111 626 562 692 408 645 818 542  0  0  9
112 622 560 694 407 645 818 542  0  0  9
113 619 557 696 408 645 817 541  0  0  9
114 617 554 696 408 645 817 541  0  0  9
115 619 551 696 408 645 817 541  0  0  9
116 619 546 697 408 645 817 541  0  0  9
117 620 542 697 408 645 817 541  0  0  9
118 622 537 697 407 645 817 541  0  0  8
119 627 532 697 406 645 817 541  0  0  8
120 632 527 698 406 645 817 541  0  0  7
121 637 524 698 406 644 817 541  0  0  6
122 642 520 700 406 644 817 541  0  0  6
123 646 517 701 406 644 817 541  0  0  5
124 649 514 702 407 644 818 541  0  0  5
125 653 512 703 408 644 818 541  0  0  5
126 655 509 704 406 644 818 541  0  0  4
127 656 507 704 406 644 818 541  0  0  4
128 659 505 704 406 644 818 541  0  0  4
129 660 502 704 406 644 818 541  0  0  4
130 662 500 706 406 644 818 541  0  0  4
131 663 499 706 406 644 818 541  0  0  4
132 665 498 706 406 644 818 541  0  0  4
133 665 498 707 406 644 818 541  0  0  4
134 665 498 708 406 644 818 541  0  0  4
135 665 497 708 406 644 818 541  0  0  4
136 665 497 708 405 644 818 541  0  0  4
137 665 496 709 404 644 818 541  0  0  4
138 665 496 709 404 644 818 541  0  0  4
139 666 496 709 404 643 819 541  0  0  4
140 666 496 709 404 643 819 541  0  0  4
141 666 496 709 404 643 819 541  0  0  4
142 666 496 709 404 643 819 541  0  0  4
143 666 496 709 404 643 818 541  0  0  4
144 666 496 709 404 643 818 541  0  0  4
145 666 496 709 404 643 819 541  0  0  4
146 666 496 708 404 644 819 541  0  0  4
147 667 496 708 404 644 819 541  0  0  4
148 666 496 708 404 644 819 541  0  0  4
149 666 496 708 404 644 819 541  0  0  4
150 666 496 708 404 644 819 541  0  0  4
151 666 496 708 404 644 819 541  0  0  4
152 666 496 708 404 644 818 541  0  0  4
153 665 497 708 404 644 819 541  0  0  4
154 661 499 708 404 644 819 541  0  0  4
155 651 502 709 404 644 819 541  0  0  4
156 639 507 710 404 644 818 540  0  0  5
157 629 512 710 406 644 818 540  0  0  6
158 616 516 710 406 644 817 540  0  0  6
159 604 520 709 406 644 817 540  0  0  7
160 595 522 708 405 645 817 540  0  0  8
161 585 523 706 405 645 817 540  0  0  8
162 579 524 705 404 645 817 540  0  0  9
163 573 527 704 404 645 817 540  0  0  9
164 571 529 704 404 644 817 540 -1  0 -1
165 574 530 704 406 644 817 540 -1  0 -1
166 577 531 704 404 645 817 540 -1  0 -1
167 582 532 704 404 645 817 540 -1  0 -1
168 587 534 705 404 644 817 540 -1  0 -1
169 586 537 706 406 644 817 540 -1  0 -1
170 588 537 708 406 644 817 540 -1  0 -1
171 586 538 709 405 645 817 540 -1  0 -1
172 586 538 710 405 644 817 540 -1  0 -1
173 592 539 710 405 644 817 540 -1  0 -1
174 596 540 710 404 644 817 540 -1  0 -1
175 602 541 710 404 644 817 540 -1  0 -1
176 613 546 710 404 644 817 540 -1  0 -1
177 627 550 710 404 644 817 540 -1  0 -1
178 637 555 710 404 644 817 540 -1  0 -1
179 645 559 711 404 645 817 540  3  0  9
180 654 562 712 403 645 817 540  5  0  9
181 663 563 713 402 645 817 540  7  0  8
182 671 563 714 402 645 816 540  9  0  8
183 676 560 714 402 645 817 540 11  0  7
184 677 557 716 402 645 817 540 12  0  7
185 675 556 720 402 645 817 540 15  0  6
186 671 555 722 402 645 817 540  8  0  6
187 666 553 724 404 645 818 540  3  0  6
188 663 551 726 404 645 818 540  0  0  5
189 656 546 724 404 644 818 540  0  0  5
190 649 541 725 404 645 818 540  0  0  5
191 643 535 724 402 645 818 540  0  0  4
192 637 528 722 403 645 818 540  0  0  4
193 632 521 722 404 645 818 540  0  2  4
194 629 514 722 404 644 818 540  0  3  4
195 625 507 722 404 645 818 540  0  4  3
196 623 503 722 404 645 817 540  0  5  3
197 622 499 722 404 644 817 540  0  7  2
198 621 496 722 404 644 817 540  0  9  2
199 620 492 723 404 644 818 540  0 10  2
200 620 490 723 404 644 818 540  0 11  2
201 620 488 723 405 644 818 540  0 12  2
202 621 486 724 404 644 818 540  0 12  2
203 623 485 724 406 644 819 540  0 13  2
204 622 484 724 404 645 818 540  0 13  2
205 623 483 724 406 644 818 540  0 13  2
206 624 482 724 405 644 818 540  0 13  2
207 624 482 724 406 644 818 540  0 12  2
208 624 482 724 406 644 818 540  0 10  2
209 624 482 724 405 644 818 540  0 10  2
210 624 482 724 406 644 818 540  0  9  2
211 624 482 723 405 644 818 540  0  8  2
212 624 482 723 406 644 818 540  0  7  2
213 624 483 723 406 644 818 540  0  5  2
214 624 484 722 406 644 818 540  0  4  2
215 624 487 722 408 644 817 539  0  3  2
216 621 487 721 407 644 818 540  0  1  2
217 619 488 721 407 644 817 540  0  0  2
218 618 488 720 408 644 817 540  0  0  2
219 616 487 720 408 644 818 540  0  0  2
220 616 487 720 408 644 818 540  0  0  2
221 616 487 720 408 644 817 540  0  0  2
222 615 486 720 408 644 816 539  0  0  2
223 615 486 720 408 644 816 539  0  0  2
224 615 486 720 406 644 816 539  0  0  2
225 615 486 720 406 644 816 539  0  0  2
226 615 486 720 406 644 816 539  0  0  2
227 615 486 720 406 644 816 539  0  0  2
228 615 486 720 406 644 816 539  0  0  2
229 616 485 721 408 644 816 539  0  0  2
230 616 485 721 408 644 816 539  0  0  2
231 616 485 722 408 644 816 539  0  0  2
232 616 485 722 408 644 816 539  0  0  2
233 617 485 722 408 644 816 539  0  0  2
234 616 485 722 406 644 816 539  0  0  3
235 617 485 722 406 644 816 539  0  0  3
236 617 486 722 406 644 816 539  0  0  3
237 618 487 722 406 644 816 539  0  0  4
238 618 487 722 406 644 816 539  0  0  5
239 618 486 723 405 644 816 539  0  0  6
"""

# Roughness penalties in squared frame steps and simplification distances
# in the native units of each annotated channel. Smooth the back contour
# more strongly than the fast paw catch or the high-frequency mouth action.
CHANNELS = {
    "noseX": (0.65, 2.5),
    "noseY": (0.55, 2.0),
    "shoulderX": (5.0, 1.6),
    "backY": (34.0, 1.2),
    "whiteY": (0.85, 1.7),
    "stripedX": (0.18, 2.0),
    "stripedY": (0.50, 1.8),
    "tongue": (0.025, 1.0),
    "jaw": (0.18, 0.85),
    "lid": (0.48, 0.65),
}


def evaluate(knots, frames):
    """Shape-preserving cubic Hermite interpolation matching the JS player."""
    t, y = knots.T
    slopes = np.diff(y) / np.diff(t)
    m = np.zeros_like(y, dtype=float)
    a, b = slopes[:-1], slopes[1:]
    # Harmonic mean for consecutive rises or falls. Stop on a change of
    # direction and at either end so the clip can be held indefinitely.
    np.divide(2 * a * b, a + b, out=m[1:-1], where=(a * b > 0))
    k = np.clip(np.searchsorted(t, frames) - 1, 0, len(t) - 2)
    span = t[k+1] - t[k]
    u = np.clip((frames - t[k]) / span, 0, 1)
    return (y[k] + (y[k+1] - y[k]) * u**2 * (3 - 2*u)
            + span * u * (1-u) * ((1-u)*m[k] - u*m[k+1]))


def fit(y, train, penalty, tolerance, mouth=False):
    """Penalized least squares, followed by adaptive cubic compression."""
    f = np.arange(len(y))
    second = np.diff(np.eye(len(y)), n=2, axis=0)
    # Missing and validation samples have zero weight in the normal equations.
    normal = np.diag(train.astype(float)) + penalty * second.T @ second
    path = np.linalg.solve(normal, np.where(train, y, 0))
    path = np.clip(path, y[train].min(), y[train].max())
    selected = np.zeros_like(train)
    selected[[0, -1]] = True
    if mouth:
        # Keep a zero sample at each release so an observer sees clearly
        # separate strokes. Never peek at a held-out tongue measurement.
        sampled = f[train]
        seen = y[train] > 0
        for i in np.flatnonzero(seen[1:] != seen[:-1]):
            zero = sampled[i + int(seen[i])]
            selected[zero] = True
            path[zero] = 0
        # Where the muzzle hides the contact, show no exposed tongue.
        for i in np.flatnonzero(np.diff(sampled) > 2):
            a, b = sampled[i], sampled[i+1]
            selected[[a+1, b-1]] = True
            path[a+1:b] = 0
    while True:
        knots = np.column_stack((f[selected], np.rint(path[selected]).astype(int)))
        error = np.abs(path - evaluate(knots, f))
        error[~train | selected] = 0
        if error.max() <= tolerance:
            return knots
        selected[error.argmax()] = True


def format_curve(name, knots):
    # Pairs of frame number and fitted value, twelve pairs per line.
    chunks = [",".join(f"{t},{y}" for t, y in knots[i:i+12])
              for i in range(0, len(knots), 12)]
    return f"  {name}: [" + ",\n    ".join(chunks) + "],"


def main():
    parser = ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    obs = np.loadtxt(StringIO(OBSERVATIONS), dtype=int)
    frames = np.arange(240)
    assert obs.shape == (len(frames), 1+len(CHANNELS))
    assert np.array_equal(obs[:, 0], frames)
    held = frames % 5 == 2
    lines = []
    print("channel      train test knots     MAE    RMSE  95% abs")
    for j, (name, (penalty, tol)) in enumerate(CHANNELS.items(), 1):
        valid = obs[:, j] >= 0
        train, test = valid & ~held, valid & held
        knots = fit(obs[:, j], train, penalty, tol, name in ("tongue", "jaw"))
        predicted = evaluate(knots, frames)
        err = abs(predicted[test] - obs[test, j])
        print(f"{name:12} {train.sum():5} {test.sum():4} {len(knots):5} "
              f"{err.mean():7.3f} {np.mean(err**2)**.5:7.3f} {np.quantile(err,.95):8.3f}")
        lines.append(format_curve(name, knots))
    target = Path(__file__).resolve().parents[1] / "src" / "side-wash.js"
    src = target.read_text()
    opening, closing = "// BEGIN FIT\n", "// END FIT\n"
    assert src.count(opening) == src.count(closing) == 1
    before, after = src.split(opening)[0], src.split(closing)[1]
    table = "const curves = {\n" + "\n".join(lines) + "\n}\n"
    fitted = before + opening + table + closing + after
    if args.write:
        target.write_text(fitted)
    elif src != fitted:
        raise SystemExit("Table differs from fit. Rerun with --write to refresh.")


if __name__ == "__main__":
    main()
