-- Reversible migration UP: 1v1 Competitive Duels System (Phase 1-4 foundation)
-- Non-destructive: adds new tables only, leaves all existing curriculum, quizzes, and question_bank rows untouched.

CREATE TABLE IF NOT EXISTS duel_profiles (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT 'البرمجة والذكاء الاصطناعي',
  track VARCHAR(16) NOT NULL DEFAULT 'ar',
  total_points INTEGER NOT NULL DEFAULT 0,
  weekly_points INTEGER NOT NULL DEFAULT 0,
  week_key VARCHAR(16) NOT NULL DEFAULT '',
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_active_date VARCHAR(16),
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS duel_profiles_student_subject_track_uidx
  ON duel_profiles (student_id, subject, track);
CREATE INDEX IF NOT EXISTS duel_profiles_weekly_idx
  ON duel_profiles (subject, track, week_key, weekly_points DESC);
CREATE INDEX IF NOT EXISTS duel_profiles_total_idx
  ON duel_profiles (subject, track, total_points DESC);

CREATE TABLE IF NOT EXISTS duel_lesson_progress (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT 'البرمجة والذكاء الاصطناعي',
  track VARCHAR(16) NOT NULL DEFAULT 'ar',
  unit TEXT NOT NULL,
  lesson TEXT NOT NULL,
  lesson_order INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  wins_count INTEGER NOT NULL DEFAULT 0,
  duels_played INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_time_ms INTEGER,
  unlocked_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS duel_lesson_progress_uidx
  ON duel_lesson_progress (student_id, subject, track, unit, lesson);
CREATE INDEX IF NOT EXISTS duel_lesson_progress_unit_idx
  ON duel_lesson_progress (subject, track, unit);

CREATE TABLE IF NOT EXISTS duel_queue (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT 'البرمجة والذكاء الاصطناعي',
  track VARCHAR(16) NOT NULL DEFAULT 'ar',
  unit TEXT NOT NULL,
  lesson TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(24) NOT NULL DEFAULT 'waiting',
  matched_duel_id INTEGER,
  joined_at TIMESTAMP NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS duel_queue_student_status_idx
  ON duel_queue (student_id, status);
CREATE INDEX IF NOT EXISTS duel_queue_lobby_idx
  ON duel_queue (subject, track, unit, lesson, status);

CREATE TABLE IF NOT EXISTS duels (
  id SERIAL PRIMARY KEY,
  mode VARCHAR(24) NOT NULL DEFAULT 'live_1v1',
  subject TEXT NOT NULL DEFAULT 'البرمجة والذكاء الاصطناعي',
  track VARCHAR(16) NOT NULL DEFAULT 'ar',
  unit TEXT NOT NULL,
  lesson TEXT NOT NULL,
  challenger_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  opponent_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  total_questions INTEGER NOT NULL DEFAULT 10,
  question_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMP,
  finished_at TIMESTAMP,
  winner_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  expires_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS duels_challenger_idx ON duels (challenger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS duels_opponent_idx ON duels (opponent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS duels_status_idx ON duels (status, subject, track);

CREATE TABLE IF NOT EXISTS duel_participants (
  id SERIAL PRIMARY KEY,
  duel_id INTEGER NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  order_map JSONB NOT NULL,
  current_index INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  total_time_ms INTEGER NOT NULL DEFAULT 0,
  question_started_at TIMESTAMP,
  finished_at TIMESTAMP,
  is_winner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS duel_participants_duel_student_uidx
  ON duel_participants (duel_id, student_id);
CREATE INDEX IF NOT EXISTS duel_participants_student_idx
  ON duel_participants (student_id);

CREATE TABLE IF NOT EXISTS duel_answers (
  id SERIAL PRIMARY KEY,
  duel_id INTEGER NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  question_bank_id INTEGER REFERENCES question_bank(id) ON DELETE SET NULL,
  question_index INTEGER NOT NULL,
  display_index INTEGER NOT NULL,
  submitted_answer JSONB NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  is_first_time_correct BOOLEAN NOT NULL DEFAULT FALSE,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  speed_bonus INTEGER NOT NULL DEFAULT 0,
  time_ms INTEGER NOT NULL DEFAULT 0,
  answered_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS duel_answers_duel_student_q_uidx
  ON duel_answers (duel_id, student_id, question_index);
CREATE INDEX IF NOT EXISTS duel_answers_student_qb_correct_idx
  ON duel_answers (student_id, question_bank_id, is_correct);
CREATE INDEX IF NOT EXISTS duel_answers_qb_correct_idx
  ON duel_answers (question_bank_id, is_correct);
