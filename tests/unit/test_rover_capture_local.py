import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

from src.backend.interfaces.http.v1 import rover_capture as r


class FakeCar:
    def __init__(self, *a, **kw):
        self.writes = []
        self.closed = False

    def write(self, data):
        self.writes.append(data)

    def flush(self):
        pass

    def close(self):
        self.closed = True


class FakeResponse(io.BytesIO):
    pass


class RoverCaptureTest(unittest.TestCase):
    def setUp(self):
        r.stop_event.clear()

    def test_camera_storage_and_listing_use_actual_c100_responses(self):
        storage = ElementTree.fromstring(
            "<Function><Status>3</Status><Free>30476533760</Free></Function>"
        )
        files = ElementTree.fromstring(
            "<LIST><File><FPATH>A:\\DCIM\\Movie\\test.MP4</FPATH><SIZE>5</SIZE></File></LIST>"
        )
        with patch.object(r, "camera", side_effect=[storage, files]):
            self.assertEqual(r.storage_free(), 30476533760)
            self.assertEqual(list(r.listing().values()), [5])

    def test_capture_stops_motor_and_preserves_video(self):
        car = FakeCar()

        def command(cmd, param=None):
            if cmd == 2016:
                return ElementTree.fromstring("<R><Value>0</Value></R>")
            if cmd == 3017:
                return ElementTree.fromstring("<R><Free>90000000</Free></R>")
            return ElementTree.fromstring("<R/>")

        class Opener:
            def open(self, *a, **k):
                return FakeResponse(b"video")

        def ffmpeg(args, **kwargs):
            Path(args[-1].replace("%03d", "001")).write_bytes(b"frame")

        with (
            tempfile.TemporaryDirectory() as d,
            patch.object(r, "command", side_effect=command),
            patch.object(r, "storage_free", return_value=90000000),
            patch.object(r, "listing", side_effect=[{}, {r"A:\DCIM\Movie\test.MP4": 5}]),
            patch.object(r.serial, "Serial", return_value=car),
            patch.object(r.stop_event, "wait", return_value=False),
            patch.object(r, "build_opener", return_value=Opener()),
            patch.object(r.subprocess, "run", side_effect=ffmpeg),
        ):
            r.run_capture("COM8", Path(d), "a" * 32)
            self.assertEqual(r.state["phase"], "complete")
            self.assertEqual(car.writes.count(b"\x04"), 5)
            self.assertGreaterEqual(car.writes.count(b"\x00"), 5)
            self.assertTrue(car.closed)
            captured = Path(d) / "rover-captures" / ("a" * 32) / "capture.mp4"
            self.assertEqual(captured.read_bytes(), b"video")

    def test_motor_error_attempts_stop_and_camera_stop(self):
        car = FakeCar()
        calls = []

        def command(cmd, param=None):
            calls.append((cmd, param))
            if cmd == 2016:
                return ElementTree.fromstring("<R><Value>0</Value></R>")
            if cmd == 3017:
                return ElementTree.fromstring("<R><Free>90000000</Free></R>")
            return ElementTree.fromstring("<R/>")

        def wait(t):
            if t == 0.7:
                raise RuntimeError("test interrupted")
            return False

        with (
            tempfile.TemporaryDirectory() as d,
            patch.object(r, "command", side_effect=command),
            patch.object(r, "storage_free", return_value=90000000),
            patch.object(r, "listing", return_value={}),
            patch.object(r.serial, "Serial", return_value=car),
            patch.object(r.stop_event, "wait", side_effect=wait),
        ):
            r.run_capture("COM8", Path(d), "b" * 32)
        self.assertEqual(r.state["phase"], "error")
        self.assertIn(b"\x00", car.writes)
        self.assertIn((2001, 0), calls)
        self.assertTrue(car.closed)


if __name__ == "__main__":
    unittest.main()
