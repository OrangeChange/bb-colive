"""同步回退字体的字符覆盖范围。"""
import re
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
css_path = ROOT / "src/App.css"
css = css_path.read_text(encoding="utf-8")

def update(match):
    block = match[0]
    if not re.search(r'font-family:\s*"MiSans (?:TC|L3)"', block):
        return block
    filename = re.search(r'assets/fonts/([^"\)]+)', block)[1]
    points = sorted(TTFont(ROOT / "src/assets/fonts" / filename).getBestCmap())
    ranges = []
    for point in points:
        if ranges and point == ranges[-1][1] + 1:
            ranges[-1][1] = point
        else:
            ranges.append([point, point])
    value = ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in ranges)
    block = re.sub(r"\n  unicode-range:[^;]+;", "", block)
    return block[:-1] + f"  unicode-range: {value};\n" + "}"

css_path.write_text(re.sub(r"@font-face\s*\{[^}]+\}", update, css), encoding="utf-8")
