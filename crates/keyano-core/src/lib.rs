/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
//! Deterministic performance assessment shared by browser and desktop WebViews.
//! Times are quarter-note beats. The WASM ABI uses private, JS-owned handles;
//! callers must not reuse a handle after `core_free` or retain memory views
//! across calls (the allocator may grow WASM memory).

const WRONG_PITCH: u32 = 1;
const EARLY: u32 = 2;
const LATE: u32 = 3;
const REST: u32 = 4;
const MISSED: u32 = 5;
const HELD: u32 = 6;
const NONE: u32 = u32::MAX;

#[derive(Clone, Copy)]
struct Note {
    pitch: f64,
    start: f64,
    end: f64,
    rest: bool,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Result {
    status: f64, // pending, holding, correct, wrong
    issues: f64, // ordered, nonzero 4-bit reason codes, first reason in low bits
    pressed: f64,
    released: f64,
}

#[derive(Clone, Copy)]
struct Deadline {
    beat: f64,
    inclusive: bool,
    index: usize,
}

pub struct Engine {
    input: Vec<f64>,
    notes: Vec<Note>,
    results: Vec<Result>,
    starts: Vec<usize>,
    pitches: Vec<Vec<usize>>,
    rests: Vec<(f64, f64, usize)>,
    rest_max_end: Vec<f64>,
    deadlines: Vec<Deadline>,
    cursor: usize,
    touched: Vec<usize>,
    dirty: Vec<u32>,
    marked: Vec<bool>,
    onset: f64,
    release: f64,
    grade_release: bool,
    version: u32,
    correct: u32,
    wrong: u32,
}

impl Engine {
    fn new(count: usize, onset: f64, release: f64, grade_release: bool) -> Self {
        Self {
            input: vec![0.0; count * 4],
            notes: Vec::new(),
            results: vec![
                Result {
                    status: 0.0,
                    issues: 0.0,
                    pressed: f64::NAN,
                    released: f64::NAN
                };
                count
            ],
            starts: Vec::new(),
            pitches: (0..128).map(|_| Vec::new()).collect(),
            rests: Vec::new(),
            rest_max_end: Vec::new(),
            deadlines: Vec::new(),
            cursor: 0,
            touched: Vec::new(),
            dirty: Vec::new(),
            marked: vec![false; count],
            onset,
            release,
            grade_release,
            version: 0,
            correct: 0,
            wrong: 0,
        }
    }

    fn seal(&mut self) {
        for (i, row) in self.input.chunks_exact(4).enumerate() {
            let n = Note {
                pitch: row[0],
                start: row[1],
                end: row[1] + row[2],
                rest: row[3] != 0.0,
            };
            self.notes.push(n);
            if n.rest {
                let margin = self.onset.min(row[2] * 0.2);
                self.rests.push((n.start + margin, n.end - margin, i));
                self.deadlines.push(Deadline {
                    beat: n.end,
                    inclusive: true,
                    index: i,
                });
            } else {
                self.starts.push(i);
                self.pitches[n.pitch as usize].push(i);
                self.deadlines.push(Deadline {
                    beat: n.start + self.onset,
                    inclusive: false,
                    index: i,
                });
                self.deadlines.push(Deadline {
                    beat: if self.grade_release {
                        n.end + self.release
                    } else {
                        n.end
                    },
                    inclusive: !self.grade_release,
                    index: i,
                });
            }
        }
        let notes = &self.notes;
        self.starts
            .sort_by(|&a, &b| notes[a].start.total_cmp(&notes[b].start).then(a.cmp(&b)));
        for indices in &mut self.pitches {
            indices.sort_by(|&a, &b| notes[a].start.total_cmp(&notes[b].start).then(a.cmp(&b)));
        }
        self.rests.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut max_end = f64::NEG_INFINITY;
        for &(_, end, _) in &self.rests {
            max_end = max_end.max(end);
            self.rest_max_end.push(max_end);
        }
        self.deadlines.sort_by(|a, b| {
            a.beat
                .total_cmp(&b.beat)
                .then(b.inclusive.cmp(&a.inclusive))
        });
        self.input = Vec::new();
    }

    fn begin(&mut self) {
        for &i in &self.dirty {
            self.marked[i as usize] = false;
        }
        self.dirty.clear();
    }
    fn touch(&mut self, i: usize) {
        if !self.marked[i] {
            self.marked[i] = true;
            self.dirty.push(i as u32);
        }
    }
    fn status(&mut self, i: usize, status: f64) {
        let old = self.results[i].status;
        if old == 2.0 {
            self.correct -= 1;
        }
        if old == 3.0 {
            self.wrong -= 1;
        }
        self.results[i].status = status;
        if status == 2.0 {
            self.correct += 1;
        }
        if status == 3.0 {
            self.wrong += 1;
        }
        self.touch(i);
    }
    fn wrong(&mut self, i: usize, reason: u32) {
        let mut bits = self.results[i].issues as u32;
        let mut shift = 0;
        while bits != 0 {
            if bits & 15 == reason {
                return;
            }
            bits >>= 4;
            shift += 4;
        }
        self.results[i].issues = ((self.results[i].issues as u32) | (reason << shift)) as f64;
        self.status(i, 3.0);
        self.version += 1;
    }
    fn check_rests(&mut self, beat: f64, active: u32) {
        if beat < 0.0 || active == 0 {
            return;
        }
        // Prefix maxima skip all past rests, while preserving overlapping voices.
        let mut cursor = self.rests.partition_point(|r| r.0 <= beat);
        let mut due = Vec::new();
        while cursor > 0 && self.rest_max_end[cursor - 1] > beat {
            cursor -= 1;
            let (_, end, i) = self.rests[cursor];
            if beat < end {
                due.push(i);
            }
        }
        due.sort_unstable();
        for i in due {
            self.wrong(i, REST);
        }
    }
    fn advance(&mut self, beat: f64, active: u32) {
        if beat < 0.0 {
            return;
        }
        self.check_rests(beat, active);
        let mut due = std::mem::take(&mut self.touched);
        while let Some(d) = self.deadlines.get(self.cursor) {
            if !(beat > d.beat || (d.inclusive && beat == d.beat)) {
                break;
            }
            due.push(d.index);
            self.cursor += 1;
        }
        // Preserve the original score order and issue order after a time jump.
        due.sort_unstable();
        due.dedup();
        for i in due {
            let n = self.notes[i];
            let r = self.results[i];
            if n.rest {
                if beat >= n.end && r.issues == 0.0 && r.status != 2.0 {
                    self.status(i, 2.0);
                    self.version += 1;
                }
            } else {
                if r.pressed.is_nan() && beat > n.start + self.onset {
                    self.wrong(i, MISSED);
                }
                if !self.grade_release
                    && !r.pressed.is_nan()
                    && self.results[i].issues == 0.0
                    && beat >= n.end
                    && r.status != 2.0
                {
                    self.status(i, 2.0);
                    self.version += 1;
                }
                if self.grade_release
                    && !r.pressed.is_nan()
                    && r.released.is_nan()
                    && beat > n.end + self.release
                {
                    self.wrong(i, HELD);
                }
                // Input latency can move an event slightly behind the last timer tick.
                // Revisit a touched note until its future deadline is reached.
                if !r.pressed.is_nan() && r.released.is_nan() && beat <= n.end + self.release {
                    self.touched.push(i);
                }
            }
        }
    }
    fn range(&self, indices: &[usize], beat: f64) -> (usize, usize) {
        // Broaden the binary-search bounds by rounding error; the exact absolute
        // comparison below remains authoritative at the tolerance boundary.
        let epsilon = (beat.abs() + self.onset + 1.0) * f64::EPSILON * 4.0;
        let low = indices.partition_point(|&i| self.notes[i].start < beat - self.onset - epsilon);
        let high = indices.partition_point(|&i| self.notes[i].start <= beat + self.onset + epsilon);
        (low, high)
    }
    fn down(&mut self, pitch: f64, beat: f64, active: u32) -> u32 {
        self.advance(beat, active);
        let indices = self
            .pitches
            .get(pitch as usize)
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let (low, high) = self.range(indices, beat);
        let candidate = indices[low..high]
            .iter()
            .copied()
            .filter(|&i| {
                self.results[i].pressed.is_nan() && (self.notes[i].start - beat).abs() <= self.onset
            })
            .min_by(|&a, &b| {
                (self.notes[a].start - beat)
                    .abs()
                    .total_cmp(&(self.notes[b].start - beat).abs())
                    .then(a.cmp(&b))
            });
        let index = if let Some(i) = candidate {
            self.results[i].pressed = beat;
            self.status(
                i,
                if self.results[i].issues == 0.0 {
                    1.0
                } else {
                    3.0
                },
            );
            self.version += 1;
            self.touched.push(i);
            i as u32
        } else {
            self.version += 1; // extra note, stored by the JS adapter
            let (low, high) = self.range(&self.starts, beat);
            let nearest = self.starts[low..high]
                .iter()
                .copied()
                .filter(|&i| (self.notes[i].start - beat).abs() <= self.onset)
                .min_by(|&a, &b| {
                    (self.notes[a].start - beat)
                        .abs()
                        .total_cmp(&(self.notes[b].start - beat).abs())
                        .then(b.cmp(&a))
                });
            if let Some(nearest) = nearest {
                let mut chord: Vec<_> = self.starts[low..high]
                    .iter()
                    .copied()
                    .filter(|&i| {
                        (self.notes[i].start - beat).abs() <= self.onset
                            && (self.notes[i].start - self.notes[nearest].start).abs() < 1e-6
                    })
                    .collect();
                chord.sort_unstable();
                for i in chord {
                    self.wrong(i, WRONG_PITCH);
                }
            }
            NONE
        };
        self.check_rests(beat, active + 1);
        index
    }
    fn up(&mut self, i: usize, beat: f64) {
        self.results[i].released = beat;
        self.touch(i);
        let end = self.notes[i].end;
        if self.grade_release && (beat - end).abs() > self.release {
            self.wrong(i, if beat < end { EARLY } else { LATE });
        }
        if self.results[i].issues == 0.0 {
            self.status(i, 2.0);
            self.version += 1;
        }
    }
}

// Only the trusted JS adapter calls this ABI. Handles are Box<Engine> pointers.
#[no_mangle]
pub extern "C" fn core_abi() -> u32 {
    1
}
#[no_mangle]
pub extern "C" fn core_new(count: u32, onset: f64, release: f64, grade: u32) -> *mut Engine {
    if count > 100_000 {
        return std::ptr::null_mut();
    }
    Box::into_raw(Box::new(Engine::new(
        count as usize,
        onset,
        release,
        grade != 0,
    )))
}
#[no_mangle]
pub unsafe extern "C" fn core_input(p: *mut Engine) -> *mut f64 {
    (*p).input.as_mut_ptr()
}
#[no_mangle]
pub unsafe extern "C" fn core_seal(p: *mut Engine) {
    (*p).seal();
}
#[no_mangle]
pub unsafe extern "C" fn core_free(p: *mut Engine) {
    drop(Box::from_raw(p));
}
#[no_mangle]
pub unsafe extern "C" fn core_results(p: *const Engine) -> *const f64 {
    (*p).results.as_ptr().cast()
}
#[no_mangle]
pub unsafe extern "C" fn core_changes(p: *const Engine) -> *const u32 {
    (*p).dirty.as_ptr()
}
#[no_mangle]
pub unsafe extern "C" fn core_changed(p: *const Engine) -> u32 {
    (*p).dirty.len() as u32
}
#[no_mangle]
pub unsafe extern "C" fn core_version(p: *const Engine) -> u32 {
    (*p).version
}
#[no_mangle]
pub unsafe extern "C" fn core_correct(p: *const Engine) -> u32 {
    (*p).correct
}
#[no_mangle]
pub unsafe extern "C" fn core_wrong_count(p: *const Engine) -> u32 {
    (*p).wrong
}
#[no_mangle]
pub unsafe extern "C" fn core_down(p: *mut Engine, pitch: f64, beat: f64, active: u32) -> u32 {
    (*p).begin();
    (*p).down(pitch, beat, active)
}
#[no_mangle]
pub unsafe extern "C" fn core_up(p: *mut Engine, i: u32, beat: f64) {
    (*p).begin();
    (*p).up(i as usize, beat);
}
#[no_mangle]
pub unsafe extern "C" fn core_advance(p: *mut Engine, beat: f64, active: u32) {
    (*p).begin();
    (*p).advance(beat, active);
}
#[no_mangle]
pub unsafe extern "C" fn core_rests(p: *mut Engine, beat: f64, active: u32) {
    (*p).begin();
    (*p).check_rests(beat, active);
}
#[no_mangle]
pub unsafe extern "C" fn core_wrong(p: *mut Engine, i: u32, reason: u32) {
    (*p).begin();
    (*p).wrong(i as usize, reason);
}

#[cfg(test)]
mod tests {
    use super::*;
    fn engine(rows: &[[f64; 4]], grade: bool) -> Engine {
        let mut e = Engine::new(rows.len(), 0.3, 0.36, grade);
        e.input = rows.iter().flatten().copied().collect();
        e.seal();
        e
    }
    #[test]
    fn chord_and_release() {
        let mut e = engine(&[[60., 0., 1., 0.], [64., 0., 1., 0.]], true);
        assert_eq!(e.down(60., 0.02, 0), 0);
        assert_eq!(e.down(64., 0.04, 1), 1);
        e.up(0, 1.);
        e.up(1, 1.);
        assert_eq!(e.correct, 2);
    }
    #[test]
    fn rests_overlap_and_accept_time_rewind() {
        let mut e = engine(&[[0., 0., 4., 1.], [0., 2., 1., 1.]], true);
        e.advance(3.9, 0);
        e.check_rests(2.5, 1);
        assert_eq!(e.wrong, 2);
    }
    #[test]
    fn late_press_after_consumed_deadline() {
        let mut e = engine(&[[60., 0., 0.1, 0.]], true);
        e.advance(2., 0);
        assert_eq!(e.down(60., 0.1, 0), 0);
        e.advance(2., 1);
        assert_eq!(e.results[0].issues as u32, MISSED | (HELD << 4));
    }
    #[test]
    fn deadline_strictness_and_release_disabled() {
        let mut e = engine(&[[60., 0., 1., 0.]], false);
        e.advance(0.3, 0);
        assert_eq!(e.wrong, 0);
        e.down(60., 0.3, 0);
        e.advance(1., 1);
        assert_eq!(e.correct, 1);
    }
}
