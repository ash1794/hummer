"""Inexpensive regression checks independent of an installed Unity license."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import study
from baseline import capture


class FormTests(unittest.TestCase):
    def test_only_a_new_study_may_be_written(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            out = base / "checks/hummer-clay/masters/current"
            out.mkdir(parents=True)
            seal = out / "Hummer.blend"
            seal.write_bytes(b"original")
            with (
                mock.patch.object(study, "ROOT", base),
                mock.patch.object(study, "blender", return_value=[]),
                mock.patch.object(study, "fingerprints", return_value={}),
                mock.patch.object(sys, "argv", ["study.py", "current"]),
                mock.patch.object(study, "run") as run,
            ):
                with self.assertRaises(FileExistsError):
                    study.main()
                run.assert_not_called()
            self.assertEqual(seal.read_bytes(), b"original")

    def test_invalid_paths_fail_before_launch(self):
        for cmd in (["../other"], ["valid", "--views", "../face"], ["valid", "--views", "front,front"]):
            p = subprocess.run([sys.executable, study.__file__, *cmd], capture_output=True, check=False)
            self.assertEqual(p.returncode, 2)

    def test_capture_does_not_accept_a_changed_generated_asset(self):
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / "Unity"
            resources = project / "Assets/Hummer/Generated/Resources"
            resources.mkdir(parents=True)
            files = {name: resources / (name + ".bytes") for name in capture.EXPECTED}
            for name, p in files.items():
                p.write_bytes(name.encode())
            expected = {name: study.digest(p) for name, p in files.items()}
            with (
                mock.patch.object(capture, "EXPECTED", expected),
                mock.patch.object(subprocess, "check_output", return_value=b"") as untracked,
                mock.patch.object(subprocess, "run") as git,
            ):
                capture.verify(project)
                git.assert_called_once()
                untracked.return_value = b"unversioned.cs"
                with self.assertRaisesRegex(ValueError, "untracked"):
                    capture.verify(project)
                untracked.return_value = b""
                for name, p in files.items():
                    p.write_bytes(b"wrong")
                    with self.assertRaisesRegex(ValueError, name):
                        capture.verify(project)
                    p.write_bytes(name.encode())
                git.side_effect = subprocess.CalledProcessError(1, "git")
                with self.assertRaises(subprocess.CalledProcessError):
                    capture.verify(project)

    def test_receipt_covers_the_geometry_and_comparison_inputs(self):
        before = study.fingerprints()
        self.assertIn("model/form/head.hpp", before)
        self.assertIn("model/form/body.hpp", before)
        self.assertIn("model/form/lower.hpp", before)
        self.assertIn("model/form/volumes.cpp", before)
        self.assertIn("model/intended-character.json", before)
        self.assertIn(".agents/skills/character-sculpt/scripts/audit.py", before)
        self.assertTrue(all(len(k) == 64 for k in before.values()))


if __name__ == "__main__":
    unittest.main()
