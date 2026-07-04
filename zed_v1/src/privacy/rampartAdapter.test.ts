// Rampart adapter unit tests.
//
// These cover the pure, geometry-only pieces of rampartAdapter.ts that the Smart
// Scrub pipeline depends on for correctness - span merging and overlap dedup - and
// run with zero network/model dependency, so they exercise the exact logic used in
// production without needing to mock the `@nationaldesignstudio/rampart` ESM import
// (this repo's test setup has no mocking framework to do that with; see
// scrubber.smart-scrub.test.ts for the higher-level integration checks, and
// TESTING_CHECKLIST.md / the PR description for the manual end-to-end verification
// performed against real fake-and-real Rampart modules).

import { mergeAdjacent, filterOverlapping, RampartCandidateSpan } from './rampartAdapter';

function span(overrides: Partial<RampartCandidateSpan>): RampartCandidateSpan {
  return {
    start: 0,
    end: 0,
    rawMatch: '',
    type: 'NAME',
    rampartLabel: 'GIVEN_NAME',
    score: 0.9,
    ...overrides
  };
}

describe('rampartAdapter: mergeAdjacent', () => {
  it('merges adjacent GIVEN_NAME + SURNAME into a single NAME span', () => {
    const text = 'Alex Rivera called yesterday.';
    // "Alex" = [0,4), "Rivera" = [5,11)
    const spans = [
      span({ start: 0, end: 4, rawMatch: 'Alex', type: 'NAME', rampartLabel: 'GIVEN_NAME' }),
      span({ start: 5, end: 11, rawMatch: 'Rivera', type: 'NAME', rampartLabel: 'SURNAME' })
    ];

    const merged = mergeAdjacent(spans, text);

    expect(merged.length).toBe(1);
    expect(merged[0].start).toBe(0);
    expect(merged[0].end).toBe(11);
    expect(merged[0].rawMatch).toBe('Alex Rivera');
    expect(merged[0].rampartLabel).toBe('GIVEN_NAME+SURNAME');
  });

  it('does not merge same-type spans separated by more than a couple characters', () => {
    const text = 'Alex mentioned that Rivera called.';
    // "Alex" = [0,4), "Rivera" = [21,27) - far apart, different people
    const spans = [
      span({ start: 0, end: 4, rawMatch: 'Alex', type: 'NAME', rampartLabel: 'GIVEN_NAME' }),
      span({ start: 21, end: 27, rawMatch: 'Rivera', type: 'NAME', rampartLabel: 'SURNAME' })
    ];

    const merged = mergeAdjacent(spans, text);

    expect(merged.length).toBe(2);
  });

  it('does not merge spans of different mergeable types', () => {
    const text = 'Alex 123 Main Street';
    const spans = [
      span({ start: 0, end: 4, rawMatch: 'Alex', type: 'NAME', rampartLabel: 'GIVEN_NAME' }),
      span({ start: 5, end: 20, rawMatch: '123 Main Street', type: 'ADDRESS', rampartLabel: 'BUILDING_NUMBER+STREET_NAME' })
    ];

    const merged = mergeAdjacent(spans, text);

    expect(merged.length).toBe(2);
  });

  it('does not merge types outside the mergeable set (e.g. EMAIL, EMAIL)', () => {
    const text = 'a@x.com b@y.com';
    const spans = [
      span({ start: 0, end: 7, rawMatch: 'a@x.com', type: 'EMAIL', rampartLabel: 'EMAIL' }),
      span({ start: 8, end: 15, rawMatch: 'b@y.com', type: 'EMAIL', rampartLabel: 'EMAIL' })
    ];

    const merged = mergeAdjacent(spans, text);

    // EMAIL is not in MERGE_ADJACENT_TYPES, so these two distinct emails must stay separate
    expect(merged.length).toBe(2);
  });
});

describe('rampartAdapter: filterOverlapping', () => {
  it('drops a Rampart candidate that overlaps an existing deterministic span', () => {
    const candidates = [
      span({ start: 10, end: 20, rawMatch: 'overlapping', type: 'EMAIL' }),
      span({ start: 50, end: 60, rawMatch: 'clear-of-everything', type: 'NAME' })
    ];
    const existing = [{ start: 15, end: 25 }]; // overlaps the first candidate only

    const result = filterOverlapping(candidates, existing);

    expect(result.length).toBe(1);
    expect(result[0].rawMatch).toBe('clear-of-everything');
  });

  it('keeps every candidate when there are no existing spans', () => {
    const candidates = [span({ start: 0, end: 5 }), span({ start: 10, end: 15 })];

    const result = filterOverlapping(candidates, []);

    expect(result.length).toBe(2);
  });

  it('drops a candidate fully contained inside an existing span', () => {
    const candidates = [span({ start: 12, end: 14, rawMatch: 'in', type: 'NAME' })];
    const existing = [{ start: 0, end: 30 }];

    const result = filterOverlapping(candidates, existing);

    expect(result.length).toBe(0);
  });

  it('keeps a candidate that only touches (not overlaps) an existing span boundary', () => {
    const candidates = [span({ start: 10, end: 20, rawMatch: 'adjacent', type: 'NAME' })];
    const existing = [{ start: 0, end: 10 }]; // ends exactly where the candidate starts

    const result = filterOverlapping(candidates, existing);

    expect(result.length).toBe(1);
  });
});
