---
"@web-kits/audio": patch
---

Sequences that don't loop now play every step, and their timer stops once they're done. A velocity below 1 now scales a filter's configured cutoff instead of the 350 Hz default. Sound-level `chorus`, `flanger`, `phaser`, `tremolo` and `vibrato` now stop their LFOs when the sound ends.
