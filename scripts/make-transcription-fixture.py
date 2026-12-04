"""Rebuild the licensed piano MP3 regression fixture with ffmpeg."""
from pathlib import Path
import subprocess
root = Path(__file__).resolve().parent.parent
# Known melody, two triads, repeated pitch, and a silent gap. Seconds, MIDI pitch.
events = [(0.5, 60, .4), (1, 62, .4), (1.5, 64, .4), (2,60,.85),(2,64,.85),(2,67,.85), (3.5,72,.4),(4,74,.4),(4.5,76,.4),(5,53,.85),(5,57,.85),(5,60,.85)]
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error']
filters=[]
for i,(start,pitch,length) in enumerate(events):
    base = 48 if pitch < 60 else 60 if pitch < 72 else 72
    cmd += ['-i', str(root / f'src/audio/C{base//12-1}.mp3')]
    filters.append(f'[{i}:a]asetrate=44100*{2**((pitch-base)/12)},aresample=22050,atrim=duration={length},afade=t=out:st={length-.06}:d=0.06,volume=.5,adelay={round(start*1000)}:all=1[a{i}]')
filters.append(''.join(f'[a{i}]' for i in range(len(events))) + f'amix=inputs={len(events)}:normalize=0,apad,atrim=duration=6.5[out]')
cmd += ['-filter_complex',';'.join(filters),'-map','[out]','-ac','2','-ar','44100','-codec:a','libmp3lame','-b:a','128k','-y',str(root/'tests/fixtures/piano.mp3')]
subprocess.run(cmd, check=True)
