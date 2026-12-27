"""Measure the visible landing shadow from identically posed review frames."""
from pathlib import Path
import re
import sys

import cv2
import numpy as np


def verify(directory):
    records = (directory / 'run.log').read_text()
    samples = re.findall(r'HUMMER_CONTACT (\w+) x=([.\d]+) y=([.\d]+)', records)
    assert {s[0] for s in samples} == {'story', 'lane'}
    for scene, x, y in samples:
        current = cv2.imread(str(directory / (scene + '-apex.png')), cv2.IMREAD_GRAYSCALE)
        reference = cv2.imread(str(directory / (scene + '-reference.png')), cv2.IMREAD_GRAYSCALE)
        assert current is not None and reference is not None and current.shape == reference.shape
        height, width = current.shape
        cx, cy = round(float(x) * width), round((1-float(y)) * height)
        assert .08 < float(x) < .92 and .145 < float(y) < .9, (scene, x, y)
        radius = max(2, round(height * .016))
        sample = np.s_[cy-radius:cy+radius, cx-radius:cx+radius]
        drop = cv2.subtract(reference, current)[sample]
        contrast = drop / np.maximum(30, reference[sample])
        visible = (drop >= 8).mean()
        print(f'{scene} at {cx},{cy} median attenuation {np.median(contrast):.1%}, visible {visible:.1%}')
        assert np.median(contrast) >= .12 and visible >= .68, scene + ' lost contact shadow'


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
