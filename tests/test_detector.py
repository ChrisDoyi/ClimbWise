import cv2
import numpy as np

from detector import select_route


def test_tap_selects_connected_same_color_route():
    wall = np.full((280, 420, 3), 128, dtype=np.uint8)
    green = (40, 220, 40)
    red = (40, 40, 220)

    def add_hold(x, y, color):
        outline = np.array(
            [[[x, y]], [[x + 20, y]], [[x + 20, y + 20]], [[x, y + 20]]],
            dtype=np.int32,
        )
        cv2.fillPoly(wall, [outline], color)
        return outline

    # The first and last holds only connect through the middle hold.
    first = [add_hold(30, y, green) for y in (210, 140, 70)]
    second = [add_hold(260, y, green) for y in (210, 140, 70)]
    other_color = add_hold(65, 175, red)
    contours = [*second, other_color, *first]

    for tap, expected in [((40, 220), first), ((270, 220), second)]:
        selected = select_route(wall, contours, tap, tolerance=1.0)
        assert [cv2.boundingRect(hold) for hold in selected] == [
            cv2.boundingRect(hold) for hold in expected
        ]
