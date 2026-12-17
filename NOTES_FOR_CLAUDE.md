# Move sequencing and edited hold roles

The hold editor preserves explicit start, finish and foot roles. `build_moves()`
already skips footholds. It orders all hand holds by image height, so a start
or finish marked above or below another hand hold can appear mid-sequence.
When you revise move sequencing, honor explicitly marked start and finish
holds as endpoints and define how to handle multiple holds with either role.
