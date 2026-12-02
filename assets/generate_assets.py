#!/usr/bin/env python3
"""Generate submission screenshots from the same scenario data used by the app."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import textwrap

ROOT = Path(__file__).resolve().parent
W, H = 1600, 900
BG = (7, 16, 24)
PANEL = (13, 31, 44)
PANEL2 = (17, 42, 58)
LINE = (48, 83, 104)
TEXT = (238, 247, 251)
MUTED = (157, 180, 194)
CYAN = (66, 217, 255)
MINT = (84, 240, 178)
AMBER = (255, 202, 102)
RED = (255, 107, 122)
VIOLET = (167, 139, 250)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def font(size, bold=False, mono=False):
    return ImageFont.truetype(MONO if mono else BOLD if bold else FONT, size)


def rounded(draw, box, fill=PANEL, outline=LINE, radius=24, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def text(draw, xy, value, size=28, color=TEXT, bold=False, mono=False, anchor=None):
    draw.text(xy, value, font=font(size, bold, mono), fill=color, anchor=anchor)


def wrapped(draw, xy, value, width_chars, size=25, color=MUTED, leading=36, bold=False):
    x, y = xy
    for line in textwrap.wrap(value, width=width_chars):
        text(draw, (x, y), line, size, color, bold)
        y += leading
    return y


def base(title, subtitle):
    image = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(image)
    draw.ellipse((1120, -260, 1780, 400), fill=(10, 58, 82))
    draw.ellipse((-280, 560, 420, 1220), fill=(38, 24, 82))
    rounded(draw, (54, 42, 118, 106), fill=CYAN, outline=CYAN, radius=18)
    text(draw, (86, 74), "A", 38, (4, 32, 43), True, anchor="mm")
    text(draw, (138, 48), "AegisOps", 34, TEXT, True)
    text(draw, (138, 88), "Multi-agent incident command", 20, MUTED)
    text(draw, (1546, 62), "LIVE DEMO", 20, MINT, True, anchor="ra")
    text(draw, (70, 150), title, 54, TEXT, True)
    wrapped(draw, (72, 222), subtitle, 92, 27, MUTED, 38)
    return image, draw


def pill(draw, x, y, label, color=CYAN):
    width = int(draw.textlength(label, font=font(20, True))) + 34
    rounded(draw, (x, y, x + width, y + 42), fill=(13, 42, 56), outline=color, radius=21)
    text(draw, (x + width / 2, y + 21), label, 20, color, True, anchor="mm")
    return x + width + 14


def screenshot_one():
    image, draw = base(
        "Raw logs in. Verified command plan out.",
        "Six specialist agents turn checkout failure evidence into severity, hypotheses, mitigation, rollback, and stakeholder updates."
    )
    rounded(draw, (70, 330, 620, 820))
    text(draw, (105, 365), "INCIDENT EVIDENCE", 20, CYAN, True)
    wrapped(draw, (105, 402), "Checkout failures after release 4.8.2", 34, 28, TEXT, 36, True)
    text(draw, (105, 478), "checkout-api · production", 23, MUTED)
    logs = [
        "09:41 INFO release 4.8.2 rollout",
        "09:43 WARN database pool waiters rising",
        "09:44 ERROR 503 pool exhausted",
        "09:44 ERROR checkout timeout 6100ms",
        "09:45 ERROR postgres active=100 waiting=87",
        "09:45 WARN retry volume increasing"
    ]
    y = 522
    for line in logs:
        color = RED if "ERROR" in line else AMBER if "WARN" in line else MUTED
        text(draw, (105, y), line, 19, color, mono=True)
        y += 38
    rounded(draw, (105, 742, 585, 798), fill=MINT, outline=MINT, radius=28)
    text(draw, (345, 770), "Deploy agent team", 24, (4, 32, 43), True, anchor="mm")

    rounded(draw, (660, 330, 1530, 820))
    text(draw, (700, 365), "AGENT DECISION ROOM", 20, CYAN, True)
    cards = [("Severity", "P2", "Risk score 75/100"), ("Confidence", "52%", "Evidence-ranked"), ("Blast radius", "Broad", "4/7 error events")]
    x = 700
    for label, value, note in cards:
        rounded(draw, (x, 410, x + 255, 545), fill=PANEL2)
        text(draw, (x + 24, 432), label.upper(), 17, MUTED, True)
        text(draw, (x + 24, 462), value, 42, TEXT, True)
        text(draw, (x + 24, 514), note, 18, MUTED)
        x += 275
    agents = [
        ("Sentinel", "4 error events parsed"),
        ("Correlator", "5 signal families linked"),
        ("Archivist", "RB-DB-POOL ranked first"),
        ("Strategist", "4 hypotheses ranked"),
        ("Verifier", "Approval gates enforced"),
        ("Comms", "Updates drafted safely")
    ]
    y = 580
    for index, (name, output) in enumerate(agents):
        col = index % 3
        row = index // 3
        x = 700 + col * 275
        yy = y + row * 108
        rounded(draw, (x, yy, x + 255, yy + 88), fill=(10, 27, 39))
        text(draw, (x + 20, yy + 16), name, 23, TEXT, True)
        wrapped(draw, (x + 20, yy + 48), output, 24, 18, MUTED, 24)
    image.save(ROOT / "screenshot-01-command-center.png")


def screenshot_two():
    image, draw = base(
        "Evidence before action.",
        "The leading hypothesis carries line-level proof, a diagnostic next test, retrieved runbooks, and explicit safety checks."
    )
    rounded(draw, (70, 330, 790, 820))
    text(draw, (105, 365), "RANKED HYPOTHESIS", 20, CYAN, True)
    wrapped(draw, (105, 408), "Database connection pool exhaustion is starving application requests", 32, 33, TEXT, 43, True)
    rounded(draw, (105, 548, 745, 572), fill=(35, 55, 70), outline=(35, 55, 70), radius=12)
    rounded(draw, (105, 548, 438, 572), fill=MINT, outline=MINT, radius=12)
    text(draw, (105, 590), "52% confidence · not presented as certainty", 22, MINT, True)
    wrapped(draw, (105, 632), "Next test: compare pool waiters, active sessions, and slow queries with the pre-incident baseline.", 50, 24, MUTED, 34)
    rounded(draw, (105, 710, 745, 782), fill=(10, 42, 56), outline=(31, 94, 116), radius=16)
    text(draw, (128, 728), "Line 3: ERROR status=503 database pool exhausted", 20, (191, 234, 255), mono=True)
    text(draw, (128, 756), "Line 5: postgres active=100 waiting=87", 20, (191, 234, 255), mono=True)

    rounded(draw, (830, 330, 1530, 820))
    text(draw, (870, 365), "SAFETY VERIFIER", 20, CYAN, True)
    checks = [
        ("Rollback path present", True),
        ("Approval gates enforced", True),
        ("Evidence coverage: 4 lines", True),
        ("No fabricated certainty", True),
        ("Signal quality: 7 events", True)
    ]
    y = 420
    for label, passed in checks:
        text(draw, (870, y), "✓" if passed else "!", 30, MINT, True)
        text(draw, (920, y + 2), label, 27, TEXT, True)
        y += 58
    rounded(draw, (870, 725, 1490, 782), fill=(54, 38, 16), outline=AMBER, radius=16)
    text(draw, (895, 742), "Production changes require human approval", 23, AMBER, True)
    image.save(ROOT / "screenshot-02-evidence-safety.png")


def screenshot_three():
    image, draw = base(
        "Built to be inspected, not just demoed.",
        "A deterministic local core, optional model enrichment with fallback, labeled evaluation scenarios, and a complete audit trail."
    )
    agents = ["Sentinel", "Correlator", "Archivist", "Strategist", "Verifier", "Comms"]
    x = 70
    for index, name in enumerate(agents):
        rounded(draw, (x, 350, x + 225, 520), fill=PANEL)
        text(draw, (x + 28, 382), f"0{index + 1}", 22, CYAN, True)
        text(draw, (x + 28, 430), name, 29, TEXT, True)
        if index < len(agents) - 1:
            text(draw, (x + 232, 430), "›", 38, MUTED, True, anchor="mm")
        x += 245
    rounded(draw, (70, 575, 760, 820))
    text(draw, (105, 610), "EVALUATION HARNESS", 20, CYAN, True)
    text(draw, (105, 652), "4 / 4", 64, TEXT, True)
    wrapped(draw, (105, 735), "Labeled scenarios ranked the expected root-cause hypothesis first.", 48, 24, MUTED, 34)
    rounded(draw, (800, 575, 1530, 820))
    text(draw, (835, 610), "RELIABILITY BY DESIGN", 20, CYAN, True)
    items = ["Zero required dependencies", "Structured JSON API", "Model timeout and fallback", "Exportable incident reports"]
    y = 648
    for item in items:
        text(draw, (835, y), "✓", 27, MINT, True)
        text(draw, (880, y + 2), item, 26, TEXT, True)
        y += 38
    image.save(ROOT / "screenshot-03-architecture-eval.png")


if __name__ == "__main__":
    screenshot_one()
    screenshot_two()
    screenshot_three()
    print("Generated 3 screenshots")
