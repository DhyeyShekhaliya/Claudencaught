// All the game's tunable numbers live here. Tweak freely — server and client both read this.
export const CONFIG = {
  GAME_NAME: "Claudencaught",

  // Players / rooms
  MIN_PLAYERS: 2, // 2 lets you test with two tabs; real games want 5+
  MAX_PLAYERS: 20,
  PLAYERS_PER_THIEF: 5, // ~1 thief per 5 players (always at least 1)

  // Network / simulation
  TICK_HZ: 15,

  // Movement
  PLAYER_R: 16, // half-size of player hitbox (px)
  SPEED: 230, // px per second
  DASH_MULT: 1.9,

  // Round
  ROUND_MS: 180_000, // 3 minutes
  // Targets scale with team size so 4 players and 20 players both get ~2.5 min rounds
  CLASS_PER_STUDENT: 1000, // class pool target = students × this
  STEAL_PER_THIEF: 1600, // stolen target = thieves × this

  // Credit stations
  STATION_RANGE: 72,
  STATION_CAPACITY: 700,
  STATION_START: 450,
  STATION_REGEN: 18, // credits / s
  CLAIM_RATE: 25, // credits / s for a student at a station
  SIPHON_RATE: 32, // credits / s for a thief at a station
  SIPHON_FLICKER_CHANCE: 0.07, // per tick, station flashes red while siphoned (the "tell")

  // Thief pickpocket
  PICKPOCKET_RANGE: 70,
  PICKPOCKET_CD: 8000,
  PICKPOCKET_PCT: 0.35,
  PICKPOCKET_MAX: 250,

  // Accuse
  ACCUSE_RANGE: 95,
  ACCUSE_CD: 2500,
  FALSE_FREEZE_MS: 10_000,
  BUST_BONUS: 100,
  BUST_CONFISCATE_PCT: 0.5, // half the thief's loot goes to the accuser

  // QR Leak event (the incident!)
  QR_LEAK_AT: 75_000, // ms into the round
  QR_LEAK_MS: 15_000,
  QR_LEAK_MULT: 3,

  // Snack skills
  SKILLS: {
    dhokla: { name: "Dhokla MCP", emoji: "🟨", charges: 1, desc: "Drop a fluffy trap. Thieves who step on it get stuck & glow SUS." },
    gathiya: { name: "Gathiya Dash", emoji: "🥨", charges: 2, desc: "Crunchy speed burst. Thieves leave a crumb trail!" },
    fafda: { name: "Fafda Disguise", emoji: "🥖", charges: 1, desc: "Look like a random student for a few seconds." },
    chai: { name: "Chai Break", emoji: "☕", charges: 1, desc: "Everyone freezes. Team-wide, once per round." },
  },
  TRAP_RADIUS: 28,
  TRAP_STUN_MS: 2200,
  SUS_MS: 7000,
  DASH_MS: 3000,
  CRUMB_MS: 5000,
  DISGUISE_MS: 7000,
  CHAI_MS: 3000,

  EMOTES: ["😂", "😱", "🤨", "🫡"],
  EMOTE_MS: 2200,

  COLORS: [
    "#D97757", "#E8B04B", "#6BBF59", "#4FA3D1", "#9B7BD4", "#E06C9F",
    "#47C1B5", "#F2EDE4", "#C2553F", "#8FB84A", "#3D6FB6", "#B58A5A",
  ],
} as const;

export type SkillKey = keyof typeof CONFIG.SKILLS;
