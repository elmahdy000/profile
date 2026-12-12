-- Reversible migration DOWN: cleanly rolls back 1v1 Competitive Duels System tables
DROP TABLE IF EXISTS duel_answers;
DROP TABLE IF EXISTS duel_participants;
DROP TABLE IF EXISTS duels;
DROP TABLE IF EXISTS duel_queue;
DROP TABLE IF EXISTS duel_lesson_progress;
DROP TABLE IF EXISTS duel_profiles;
