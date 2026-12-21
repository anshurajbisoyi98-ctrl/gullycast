export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'stumped' | 'runout';

/** What happened off one ball, before it is placed in a match. */
export interface Delivery {
  runsBat: number;
  extras: number;
  extraType: ExtraType | null;
  wicket: { kind: WicketKind; player: string; fielder?: string } | null;
}

export interface Ball extends Delivery {
  type: 'ball';
  matchId: string;
  seq: number;
  /** The demo loops: cycle says which playing of the match this is. */
  cycle: number;
  innings: number;
  /** 1-based over number, the same numbering predictions use. */
  over: number;
  /** 1-6. A ball after a wide or no-ball repeats the number, as in a scorebook. */
  ball: number;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  /** Total runs off the ball, bat and extras. */
  runs: number;
  legal: boolean;
  freeHit: boolean;
  /** Score after this ball. */
  score: { runs: number; wickets: number; overs: string; runRate: number; target: number | null };
  /** 0 to 1: the batting side's chance of winning after this ball. Balls stored by older versions have none. */
  chance?: number;
  /** Server clock, ms. */
  ts: number;
  commentary: string;
  commentaryBy: 'ai' | 'template';
}

export interface Batter { name: string; runs: number; balls: number; fours: number; sixes: number; out: string | null }
export interface Bowler { name: string; legalBalls: number; maidens: number; runs: number; wickets: number }
export interface Over { over: number; bowler: string; runs: number; wickets: number; balls: string[]; complete: boolean }

export interface Innings {
  number: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: Record<ExtraType, number>;
  batters: Batter[];
  bowlers: Bowler[];
  overs: Over[];
  fallOfWickets: { player: string; runs: number; wickets: number; overs: string }[];
  partnership: { runs: number; balls: number };
  striker: string | null;
  nonStriker: string | null;
  freeHitNext: boolean;
  target: number | null;
  complete: boolean;
}

export interface Scorecard { cycle: number; innings: Innings[]; result: string | null }

export type Bucket = '0-5' | '6-10' | '11+';
export interface OpenOver { innings: number; over: number }
export interface LeaderRow { rank: number; userId: number; name: string; points: number; predictions: number; correct: number }
/** Which side a fan supports: the first team or the second. */
export type Side = 'a' | 'b';
export interface ChatMessage { type: 'chat'; id: number; userId: number; name: string; text: string; ts: number; side: Side | null; room: number }
export const CHEERS = ['🔥', '🏏', '🎉', '❤️', '👏'];
/** Who is here right now, and how often each cheer was tapped today. */
export interface FanRoom { room: number; here: number; cheers: number }
export interface RoomList { rooms: FanRoom[]; loudest: FanRoom[]; size: number; empty: number }
export interface Crowd { type: 'crowd'; watching: number; a: number; b: number; cheers: number[] }
export interface InningsSummary { type: 'summary'; cycle: number; innings: number; headline: string; highlights: string[]; by: 'ai' | 'template' }

export interface MatchInfo {
  id: string; title: string; teamA: string; teamB: string; venue: string; status: 'live';
  lastSeq: number; openOver: OpenOver;
}
