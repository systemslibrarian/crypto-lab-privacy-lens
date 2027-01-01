import {
  readingEntries,
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly catalogId: string | null;
  readonly checkedUtc: string;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

/** The Scope & sources panel and the Challenge card also point at papers from inside their own
 * panels. They name each paper by its DOI (or official source) in the Further reading list, with
 * the short name the card's links show. */

const NDSS = 'https://www.ndss-symposium.org/wp-content/uploads/2017/09/nara.pdf';
const LIPMAA = '10.1007/978-3-540-40061-5_27';
const ELGAMAL = '10.1109/TIT.1985.1057074';
const GELLES = '10.1007/978-3-642-31585-5_48';
const PATSAKIS = '10.1007/978-3-319-24858-5_11';
const POLAKIS = '10.1145/2810103.2813605';
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [NDSS]: 'Narayanan, Thiagarajan, Lakhani, Hamburg and Boneh (NDSS 2011)',
  [LIPMAA]: 'Lipmaa (ASIACRYPT 2003)',
  [ELGAMAL]: 'ElGamal (IEEE Trans. Inf. Theory 1985)',
  [GELLES]: 'Gelles, Ostrovsky and Winoto (ICALP 2012)',
  [PATSAKIS]: 'Patsakis, Kotzanikolaou and Bouroche (STM 2015)',
  [POLAKIS]: 'Polakis et al. (ACM CCS 2015)',
};

const keyOf = (record: ReadingRecord): string => record.doi ?? record.officialSource ?? '';

function paperFromList(key: string): ReadingPaper {
  const record = READING_LIST.find((entry) => keyOf(entry) === key);
  const short = SHORT_NAMES[key];
  if (!record || !short) throw new Error(`An exhibit cites ${key}, which is not in src/reading.json.`);
  return {
    ...(record.doi ? { doi: record.doi } : { url: record.officialSource }),
    cite: record.citation.replace(/\.$/, ''),
    short,
    library: record.catalogId ?? key,
    checkedUtc: record.checkedUtc,
  };
}

/** Exhibit id (an element id on the page) to the Further reading entries its panel cites, with the
 * panel's own sentence. The same sentences, each after its exhibit label, make up those entries'
 * notes in src/reading.json. */
export const EXHIBIT_NOTES = {
  'panel-question': [
    { paper: NDSS, why: 'The source of the whole design: proximity testing reduced to private equality tests on the cells of three offset hexagonal grids, so that each phone learns only whether its friend is near.' },
  ],
  'panel-naive': [
    { paper: NDSS, why: 'Starts from location services that make each phone send its position to a server, and sets the goal of revealing nothing about either friend’s location beyond proximity; even an ideal “within a distance” answer, it notes, lets a friend who moves around find a stationary user.' },
  ],
  'panel-pet': [
    { paper: LIPMAA, why: 'The homomorphic private equality test (Protocol 3): the chooser sends an encryption of her value, the sender multiplies the encrypted difference by a random s and re-randomizes it, and the chooser learns only whether it decrypts to zero. Theorem 4 gives its correctness and sender privacy for a group of public prime order.' },
    { paper: NDSS, why: 'Section 3.1, Protocol 1: the same test in the asymmetric two-message form used here, with s chosen non-zero, and the warning that a malicious Bob can send an encryption of zero to look nearby.' },
    { paper: ELGAMAL, why: 'The public-key encryption underneath, here with the message in the exponent so that ciphertexts can be added and scaled; decryption gives g^m, and the test only asks whether that is the identity.' },
    { paper: GELLES, why: 'Builds proximity testing for groups of friends from equality tests on ElGamal ciphertexts, with no honest majority — the direction this page names and does not build.' },
  ],
  'panel-grids': [
    { paper: NDSS, why: 'Section 3: three hexagonal grids offset from one another; friends within δ, half a cell’s height, always share a cell in some grid, and friends at least γδ apart, γ = 4/√3, learn nothing beyond “not within δ”. It also explains why two grids are not enough.' },
    { paper: PATSAKIS, why: 'Keeps the idea that proximity is one bit of information and replaces the discrete-log equality test with a faster one based on the NTRU lattice cryptosystem.' },
  ],
  'panel-leak': [
    { paper: POLAKIS, why: 'Attacks deployed location-proximity services: answers to “is this user near?” asked from attacker-chosen places pinpoint users, with proved bounds on how many queries it takes — the danger this exhibit measures against a private test.' },
    { paper: NDSS, why: 'Defines its functionality on cells precisely because a “within distance δ” answer lets a friend triangulate by moving, and notes that crossing a grid boundary while moving can still be observed.' },
  ],
  challenge: [
    { paper: POLAKIS, why: 'The attack the Challenge asks for: choose where to ask from so that each one-bit answer cuts the possible positions, and count the questions it takes.' },
    { paper: NDSS, why: 'The three grids the Challenge answers with, and the triangles their edges cut the plane into — the finest region any set of answers can reach.' },
  ],
} as const;

/** The exhibit names that head each note in the Further reading list. */
export const EXHIBIT_LABELS: Readonly<Record<keyof typeof EXHIBIT_NOTES, string>> = {
  'panel-question': 'The question',
  'panel-naive': 'The naive approach',
  'panel-pet': 'The private equality test',
  'panel-grids': 'Choosing the grid',
  'panel-leak': 'What the bit leaks',
  challenge: 'Challenge',
};

const EXHIBIT_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((key) => [key, paperFromList(key)])),
  exhibits: EXHIBIT_NOTES,
  labels: EXHIBIT_LABELS,
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(EXHIBIT_READING, id, card);
}

/** The papers the exhibits cite, each with its exhibit notes. */
export function readingSources() {
  return readingEntries(EXHIBIT_READING);
}
