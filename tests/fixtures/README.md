# Piano transcription fixture

`piano.mp3` is a 6.5-second, stereo, 128 kbit/s MP3 made from Alexander Holm's
Salamander piano samples, licensed CC BY 3.0. It is trimmed, transposed, faded,
mixed and encoded by [the fixture generator](../../scripts/make-transcription-fixture.py).
See [source attribution and license](../../src/audio/LICENSE.txt).

Known events (seconds, MIDI pitch, duration):

```
0.5 60 .4
1.0 62 .4
1.5 64 .4
2.0 60,64,67 .85
3.5 72 .4
4.0 74 .4
4.5 76 .4
5.0 53,57,60 .85
```

This verifies actual MP3 decoding and polyphonic model inference. It is a
regression fixture, not an accuracy benchmark for commercial music or vocals.

# MusicXML fixture

`score.mxl` contains the exported notation of an original Keyano-rendered
C-major triad, short melody, bass notes and rests. It was generated with
Audiveris before that integration was removed. It contains score data,
not engine code or libraries, and is retained only for compressed MusicXML
reader regression tests. Tests do not install or run a recognition engine.

# Recognition image fixtures

`score.png` is an original Keyano grand-staff rendering with the pitches
C3, C4, E4, G4, D4 and C5, including a C-major chord and rests.
`score.jpg` and the two-page `score.pdf` are encodings of that same rendering.
The notation uses Bravura under SIL OFL; see [font license](../../src/fonts/Bravura-LICENSE.txt).
These are original generated regression inputs, not the user's private image.
