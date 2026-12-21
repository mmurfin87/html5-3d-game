"""Offline tests for the geographic selection rules."""
import runpy
import unittest
from pathlib import Path

api = runpy.run_path(str(Path(__file__).with_name("import-beatty.py")))


class ImportTest(unittest.TestCase):
    def test_runs_preserve_gaps(self):
        nodes = {i: (-116.75, 36.87+i*.001) for i in range(5)}
        nodes[2] = nodes[1]
        self.assertEqual(list(api["runs"]([0, 1, 2, 99, 3, 4], nodes)), [[0, 1], [3, 4]])

    def test_corridor_handles_reversed_and_split_ways(self):
        nodes = {i: (-116.75, 36.86+i*.002) for i in range(4)}
        tags = dict(ref="US 95", highway="trunk")
        ways = {777: ([1, 0], tags), 3: ([1, 2, 3], tags)}

        def route():
            return api["corridor"](ways, nodes, "ref", "US 95", nodes[0], nodes[3])[0]

        self.assertEqual([p[0] for p in route()["points"]], ["0", "1", "2", "3"])
        ways[3] = ([2, 3], tags)
        with self.assertRaisesRegex(ValueError, "Disconnected"):
            route()


if __name__ == "__main__":
    unittest.main()
