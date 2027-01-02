/** Every table, for a new database. */
export const TABLES = [
  `CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    moderator_key_hash TEXT NOT NULL,
    status TEXT NOT NULL,
    reveal_on_death INTEGER NOT NULL DEFAULT 1,
    amulet_on INTEGER NOT NULL DEFAULT 0,
    moderator_seen_at INTEGER NOT NULL DEFAULT 0,
    voice_on INTEGER NOT NULL DEFAULT 0,
    voice_applied TEXT NOT NULL DEFAULT '',
    day_seconds INTEGER NOT NULL DEFAULT 600,
    nomination_seconds INTEGER NOT NULL DEFAULT 45,
    vote_seconds INTEGER NOT NULL DEFAULT 60,
    turn_seconds INTEGER NOT NULL DEFAULT 60,
    away_seconds INTEGER NOT NULL DEFAULT 180,
    auto_on INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    seat_no INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    connected INTEGER NOT NULL DEFAULT 0,
    voice_muted INTEGER NOT NULL DEFAULT 0,
    nudged_at INTEGER NOT NULL DEFAULT 0,
    away_since INTEGER NOT NULL DEFAULT 0,
    page TEXT NOT NULL DEFAULT 'open',
    avatar_id TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    account_id TEXT,
    username TEXT,
    UNIQUE(room_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    phase TEXT NOT NULL,
    round INTEGER NOT NULL,
    winner TEXT,
    state_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS assignments (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    role_key TEXT NOT NULL,
    team TEXT NOT NULL,
    alive INTEGER NOT NULL,
    flags_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (game_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS actions (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    actor_id TEXT NOT NULL,
    type TEXT NOT NULL,
    target_id TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS nominations (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    nominee_id TEXT NOT NULL,
    nominator_id TEXT NOT NULL,
    seconder_id TEXT,
    status TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS votes (
    nomination_id TEXT NOT NULL REFERENCES nominations(id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL,
    choice TEXT NOT NULL,
    weight INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (nomination_id, voter_id)
  )`,
  `CREATE TABLE IF NOT EXISTS log_entries (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    time INTEGER NOT NULL,
    type TEXT NOT NULL,
    detail_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS game_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    round INTEGER NOT NULL DEFAULT 0,
    phase TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    state_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reconnect_requests (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    player_id TEXT,
    issued_token TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS spectators (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    role_access TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    account_id TEXT,
    username TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ghost_messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    game_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS avatars (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    data TEXT NOT NULL
  )`,
  // Outlives its room on purpose: this is the history across game nights.
  `CREATE TABLE IF NOT EXISTS game_results (
    id TEXT PRIMARY KEY,
    ended_at INTEGER NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS moderator_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    email_key TEXT UNIQUE NOT NULL,
    username TEXT NOT NULL,
    username_key TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS account_sessions (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS account_codes (
    ticket_hash TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS lost_seats (
    token_hash TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS lineups (
    name_key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    counts_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    resets_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_account_sessions ON account_sessions(account_id)',
  'CREATE INDEX IF NOT EXISTS idx_rooms_expires ON rooms(expires_at)',
  'CREATE INDEX IF NOT EXISTS idx_spectators_room ON spectators(room_id)',
  'CREATE INDEX IF NOT EXISTS idx_avatars_room ON avatars(room_id, player_id)',
  'CREATE INDEX IF NOT EXISTS idx_ghost_game ON ghost_messages(game_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_id)',
  'CREATE INDEX IF NOT EXISTS idx_games_room ON games(room_id)',
  'CREATE INDEX IF NOT EXISTS idx_log_game ON log_entries(game_id)',
  'CREATE INDEX IF NOT EXISTS idx_reconnect_room ON reconnect_requests(room_id, status)',
  'CREATE INDEX IF NOT EXISTS idx_snapshots_game ON game_snapshots(game_id, seq)',
];

/** Columns that came later. They are added to databases that were created before them. */
export const ADDED_COLUMNS = [
  ['rooms', 'day_seconds', 'INTEGER NOT NULL DEFAULT 600'],
  ['rooms', 'nomination_seconds', 'INTEGER NOT NULL DEFAULT 45'],
  ['rooms', 'vote_seconds', 'INTEGER NOT NULL DEFAULT 60'],
  ['rooms', 'turn_seconds', 'INTEGER NOT NULL DEFAULT 60'],
  ['rooms', 'auto_on', 'INTEGER NOT NULL DEFAULT 0'],
  ['rooms', 'away_seconds', 'INTEGER NOT NULL DEFAULT 180'],
  ['rooms', 'voice_on', 'INTEGER NOT NULL DEFAULT 0'],
  ['rooms', 'voice_applied', "TEXT NOT NULL DEFAULT ''"],
  ['players', 'avatar_id', 'TEXT'],
  ['players', 'voice_muted', 'INTEGER NOT NULL DEFAULT 0'],
  ['players', 'nudged_at', 'INTEGER NOT NULL DEFAULT 0'],
  ['players', 'away_since', 'INTEGER NOT NULL DEFAULT 0'],
  ['players', 'page', "TEXT NOT NULL DEFAULT 'open'"],
  ['players', 'account_id', 'TEXT'],
  ['players', 'username', 'TEXT'],
  ['spectators', 'account_id', 'TEXT'],
  ['spectators', 'username', 'TEXT'],
  ['spectators', 'role_access', "TEXT NOT NULL DEFAULT 'pending'"],
  ['games', 'version', 'INTEGER NOT NULL DEFAULT 0'],
  ['reconnect_requests', 'player_id', 'TEXT'],
  ['reconnect_requests', 'issued_token', 'TEXT'],
  ['game_snapshots', 'round', 'INTEGER NOT NULL DEFAULT 0'],
  ['game_snapshots', 'phase', "TEXT NOT NULL DEFAULT ''"],
  ['game_snapshots', 'label', "TEXT NOT NULL DEFAULT ''"],
  ['rooms', 'moderator_seen_at', 'INTEGER NOT NULL DEFAULT 0'],
] satisfies Array<[table: string, column: string, definition: string]>;
