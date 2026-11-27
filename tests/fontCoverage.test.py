import re
import unittest
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]

class FontCoverage(unittest.TestCase):
    def test_fallback_ranges_preserve_every_character(self):
        css = (ROOT / "src/App.css").read_text(encoding="utf-8")
        blocks = re.findall(r"@font-face\s*\{([^}]+)\}", css)
        count = 0
        for block in blocks:
            if not re.search(r'font-family:\s*"MiSans (?:TC|L3)"', block):
                continue
            filename = re.search(r'assets/fonts/([^"\)]+)', block)[1]
            descriptor = re.search(r'unicode-range:\s*([^;]+);', block)
            self.assertIsNotNone(descriptor, filename)
            actual = set()
            for item in descriptor[1].split(','):
                bounds = item.strip().removeprefix('U+').split('-')
                actual.update(range(int(bounds[0], 16), int(bounds[-1], 16) + 1))
            expected = set(TTFont(ROOT / "src/assets/fonts" / filename).getBestCmap())
            self.assertEqual(actual, expected, filename)
            self.assertNotIn(0x1F979, actual)
            count += 1
        self.assertEqual(count, 4)

if __name__ == '__main__':
    unittest.main()
